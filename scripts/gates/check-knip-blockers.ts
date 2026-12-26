/**
 * Validate that every suppression entry in knip.jsonc carries a substantive
 * BLOCKER comment, per the repo-wide BLOCKER convention (see docs/agent-reference/suppressions.md).
 *
 * Suppression contexts: the `ignore`, `ignoreDependencies`, `ignoreBinaries`
 * and `ignoreUnresolved` arrays, both top-level and per-workspace. `entry` /
 * `project` globs are configuration, not suppressions, and are exempt.
 *
 * Comment semantics mirror rediacc_ci/core/allowlist.py's
 * parse_blockered_list: a `// BLOCKER: <reason>` line covers every entry
 * after it until a blank line or the end of the array; an inline
 * `"entry", // BLOCKER: <reason>` form is also accepted. Reason quality is
 * enforced by the shared validator (30-char floor, banned-phrase list).
 *
 * Staleness (an ignore entry that no longer suppresses anything) is NOT
 * checked here — knip itself reports that as a configuration hint, and CI
 * runs knip with --treat-config-hints-as-errors.
 *
 * Usage: tsx scripts/gates/check-knip-blockers.ts [--config <path>]
 *
 * ---- gate ----
 * step: knip BLOCKER reasons
 * needs: node
// why: knip's own ignore entries are BLOCKER-gated
 * ---- end gate ----
 */

import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { type BlockeredEntry, verifyAllBlockers } from '../lib/blocker-validator.js';
import { refuseIfEmpty } from '../lib/controls.js';
import { removeTree } from '../lib/runtmp.js';

const SUPPRESSION_KEYS = new Set([
  'ignore',
  'ignoreDependencies',
  'ignoreBinaries',
  'ignoreUnresolved',
]);

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const CONSOLE_ROOT = path.resolve(SCRIPT_DIR, '..', '..');

function resolveConfigPath(): string {
  const argIdx = process.argv.indexOf('--config');
  if (argIdx >= 0) {
    const given = process.argv[argIdx + 1];
    if (!given) {
      console.error('check-knip-blockers: --config requires a path argument');
      process.exit(2);
    }
    return path.resolve(given);
  }
  return path.join(CONSOLE_ROOT, 'knip.jsonc');
}

interface ParsedSuppression extends BlockeredEntry {
  context: string;
}

/**
 * Line-based JSONC walk. Tracks the nearest object key for context labels and
 * collects string entries inside suppression arrays together with the BLOCKER
 * comment (block-level, blank-line reset, or inline) that covers them.
 */
export function parseKnipSuppressions(configPath: string): ParsedSuppression[] {
  const lines = fs.readFileSync(configPath, 'utf-8').split('\n');
  const results: ParsedSuppression[] = [];

  let inSuppression = false;
  let arrayKey = '';
  let scope = 'top-level';
  let currentBlocker = '';

  const keyOpenArray = /^\s*"([^"]+)":\s*\[\s*$/;
  const keyOpenObject = /^\s*"([^"]+)":\s*\{\s*$/;
  const blockBlocker = /^\s*\/\/\s*BLOCKER:\s*(.+)$/;
  const plainComment = /^\s*\/\//;
  const arrayClose = /^\s*\]/;
  const entryLine = /^\s*"([^"]*)"\s*,?\s*(?:\/\/\s*(.*))?$/;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? '';
    const stripped = raw.trim();

    if (!inSuppression) {
      const objMatch = stripped.match(keyOpenObject);
      if (objMatch) {
        scope = objMatch[1] === 'workspaces' ? scope : (objMatch[1] as string);
        continue;
      }
      const arrMatch = stripped.match(keyOpenArray);
      if (arrMatch && SUPPRESSION_KEYS.has(arrMatch[1] as string)) {
        inSuppression = true;
        arrayKey = arrMatch[1] as string;
        currentBlocker = '';
      }
      continue;
    }

    if (arrayClose.test(stripped)) {
      inSuppression = false;
      currentBlocker = '';
      continue;
    }
    if (stripped === '') {
      currentBlocker = '';
      continue;
    }
    const blockerMatch = stripped.match(blockBlocker);
    if (blockerMatch) {
      currentBlocker = (blockerMatch[1] as string).trim();
      continue;
    }
    if (plainComment.test(stripped)) {
      continue; // plain comment — preserve the tracked BLOCKER
    }
    const entryMatch = stripped.match(entryLine);
    if (entryMatch) {
      const entry = entryMatch[1] as string;
      let blocker = currentBlocker;
      const inline = entryMatch[2]?.match(/^BLOCKER:\s*(.+)$/);
      if (!blocker && inline) blocker = (inline[1] as string).trim();
      results.push({
        entry: `${scope} ${arrayKey} "${entry}"`,
        blocker,
        line: i + 1,
        context: `${scope}.${arrayKey}`,
      });
    }
  }

  return results;
}

/**
 * In-code knip exceptions use `@public` JSDoc tags (knip skips @public-tagged
 * exports). The convention requires the BLOCKER reason on the same line:
 *   `@public BLOCKER: <reason>`. Scans the console tree and the
 * private/account submodule (a submodule's files are listed from its own index).
 *
 * The tracked `*.ts`/`*.tsx` names come from a name-only `git ls-files` and each
 * file is read here, line by line, which is what `git grep -n -e @public` printed
 * (`.gitattributes` marks both suffixes `text`, so git never took one as binary).
 * A `git grep` reads the index for what files hold, and path-trace judges that
 * whole-tree; a name list plus the reads it sees is traceable
 * (PLAN-ciquick-gate-contract.md K1).
 */
export function collectPublicTagEntries(repoRoot: string): BlockeredEntry[] {
  const entries: BlockeredEntry[] = [];
  const scanRoots = [repoRoot, path.join(repoRoot, 'private/account')];
  // This validator's own source mentions @public in patterns and docs.
  const self = 'scripts/gates/check-knip-blockers.ts';
  for (const root of scanRoots) {
    if (!fs.existsSync(path.join(root, '.git'))) continue;
    let listed = '';
    try {
      listed = execFileSync('git', ['ls-files', '-z', '--', '*.ts', '*.tsx'], {
        cwd: root,
        encoding: 'utf-8',
        maxBuffer: 64 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      // A checked-out root whose file list cannot be read is never skipped: its `@public BLOCKER` entries would vanish and the gate would pass without scanning them (review 8c6afadd.1). Only an absent root (no `.git`, above) is a legitimate skip.
      throw new Error(
        `check-knip-blockers: git ls-files failed in ${root}, so its @public tags cannot be scanned: ${(err as Error).message.split('\n')[0]}`
      );
    }
    for (const file of listed.split('\0')) {
      if (!file || (root === repoRoot && file === self)) continue;
      let text: string;
      try {
        text = fs.readFileSync(path.join(root, file), 'utf-8');
      } catch {
        continue; // deleted from the worktree but still in the index: git grep skipped it too
      }
      const rel = path.relative(repoRoot, path.join(root, file));
      text.split('\n').forEach((line, i) => {
        if (!line.includes('@public')) return;
        const blockerMatch = line.match(/@public\s+BLOCKER:\s*(.+?)(?:\s*\*\/)?\s*$/);
        entries.push({
          entry: `@public tag at ${rel}:${i + 1}`,
          blocker: blockerMatch ? (blockerMatch[1] as string).trim() : '',
          line: i + 1,
        });
      });
    }
  }
  return entries;
}

/**
 * Controls for collectPublicTagEntries, run on every invocation (review 8c6afadd.3 / .1): a throwaway repository drives the line parsing, the self-skip and the refusal on an unreadable file list, so a regression in any of them fails the gate itself.
 */
function publicTagControls(): void {
  const fail = (what: string): never => {
    console.error(`check-knip-blockers: CONTROL FAILED: ${what}`);
    process.exit(1);
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-blockers-ctl-'));
  try {
    const git = (...args: string[]): void => {
      execFileSync('git', args, { cwd: tmp, stdio: 'ignore' });
    };
    git('init', '-q');
    fs.mkdirSync(path.join(tmp, 'scripts/gates'), { recursive: true });
    fs.writeFileSync(
      path.join(tmp, 'scripts/gates/check-knip-blockers.ts'),
      '// @public BLOCKER: this file is skipped as the validator itself\n'
    );
    fs.writeFileSync(
      path.join(tmp, 'a.ts'),
      'export const a = 1;\n/** @public BLOCKER: consumed by the plugin loader at runtime */\nexport const b = 2;\n'
    );
    fs.writeFileSync(path.join(tmp, 'b.tsx'), '/** @public */\nexport const c = 3;\n');
    git('add', '.');
    const got = collectPublicTagEntries(tmp);
    const a = got.find((e) => e.entry.includes('a.ts:2'));
    const b = got.find((e) => e.entry.includes('b.tsx:1'));
    if (got.length !== 2) fail(`expected 2 tagged entries (self skipped), got ${got.length}`);
    if (a?.blocker !== 'consumed by the plugin loader at runtime')
      fail(`a BLOCKER reason was not parsed (got ${JSON.stringify(a?.blocker)})`);
    if (b === undefined || b.blocker !== '') fail('a bare @public was not reported with no reason');
    // An unreadable index: the root exists with a .git, and the list cannot be read.
    const broken = fs.mkdtempSync(path.join(os.tmpdir(), 'knip-blockers-broken-'));
    try {
      fs.mkdirSync(path.join(broken, '.git'));
      let threw = false;
      try {
        collectPublicTagEntries(broken);
      } catch {
        threw = true;
      }
      if (!threw) fail('an unreadable file list was skipped instead of refused');
    } finally {
      fs.rmSync(broken, { recursive: true, force: true });
    }
  } finally {
    removeTree(tmp);
  }
}

function main(): void {
  publicTagControls();
  const configPath = resolveConfigPath();
  if (!fs.existsSync(configPath)) {
    console.error(`check-knip-blockers: config not found: ${configPath}`);
    process.exit(1);
  }

  // Typed as the BASE shape, which is all verifyAllBlockers consumes. The
  // parsed entries carry an extra `context` label that nothing reads, so
  // requiring it here only made the public-tag entries below unassignable.
  const entries: BlockeredEntry[] = parseKnipSuppressions(configPath);

  // TWO READINGS THAT MUST AGREE, because this gate's corpus is not a file list
  // and `check:ci-enumeration-vacuity` therefore never saw it. Every subject here
  // comes out of parseKnipSuppressions(), a line-based JSONC walk over four
  // hand-written regexes. Reformat knip.jsonc -- put an array on one line, change
  // the quoting, let a formatter touch it -- and `keyOpenArray` stops matching, the
  // walk yields nothing, `failures` is empty, and this gate prints
  // "0 suppression entries validated" and exits 0. That tick is indistinguishable
  // from a config with nothing to suppress.
  //
  // The second reading is deliberately NOT a count and NOT the same parser: it asks
  // the raw bytes whether the file declares any suppression key at all. A declared
  // key with zero extracted entries is a parser regression and nothing else. A
  // config that genuinely declares no suppressions still passes, which is why this
  // is an agreement check rather than a floor -- driver contract section 6, floors
  // are set-based or corpus-derived, never a typed count.
  const declaresSuppressionKey = fs
    .readFileSync(configPath, 'utf-8')
    .split('\n')
    .some((line) => {
      const m = line.trim().match(/^"([^"]+)":\s*\[/);
      return m !== null && SUPPRESSION_KEYS.has(m[1] as string);
    });
  if (declaresSuppressionKey) {
    refuseIfEmpty(
      entries,
      `suppression entries parsed from ${path.basename(configPath)}`,
      `${path.basename(configPath)} declares at least one of ${[...SUPPRESSION_KEYS].join(', ')}, ` +
        'but parseKnipSuppressions() extracted nothing. That is a parser regression, not a clean ' +
        'config: check whether the array formatting still matches keyOpenArray/entryLine.'
    );
  }

  if (!process.argv.includes('--config')) {
    entries.push(...collectPublicTagEntries(CONSOLE_ROOT));
  }
  const failures = verifyAllBlockers(entries, path.basename(configPath));

  if (failures.length > 0) {
    for (const failure of failures) console.error(failure);
    console.error(
      `\ncheck-knip-blockers: ${failures.length} suppression entr${failures.length === 1 ? 'y' : 'ies'} without a valid BLOCKER in ${configPath}`
    );
    process.exit(1);
  }

  console.log(
    `check-knip-blockers: ${entries.length} suppression entries validated in ${path.basename(configPath)}`
  );
}

main();
