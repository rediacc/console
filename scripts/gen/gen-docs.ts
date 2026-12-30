/**
 * gen-docs -- documentation regions are DERIVED from the tree, never typed by hand.
 *
 * WHY THIS EXISTS, AND WHY IT IS PHASE 0 OF THE DOCS WORKSTREAM (W11).
 *
 * Documents in this repository quote registry numbers by hand, and a hand-typed number goes
 * stale in SILENCE. Three found and corrected in a single session on 2026-09-06:
 *
 *   - `.dead-bash-allowlist` said "the 17 gate scripts". There are 131.
 *   - scripts/gates/check-ci-parity.ts said "runs 57 gate tests".
 *   - docs/agent-reference/ci-gates.md said "254 fast gates" against a live 312.
 *
 * Each was true when written. Nothing re-derived any of them, so each decayed into a confident
 * falsehood that the next reader inherits and does not re-check. A generated region cannot do
 * that: it is rewritten from the tree, and a region that has drifted is a hard red rather than
 * a sentence nobody questions.
 *
 * WHY THE SNAPSHOT IS A SET AND NOT A COUNT. This is the load-bearing decision of the whole
 * phase, so it is stated here and again in the snapshot file itself.
 *
 * A COUNT FLOOR CANNOT CATCH A SILENT DROP. Suppose the gate registry holds 388 entries and a
 * floor is set at 300. A port that loses 88 of them -- a glob that stopped matching, a
 * collapsed loop, a rename nobody chased -- leaves 300 entries and the floor still PASSES. The
 * report is green, the coverage is gone, and the only symptom arrives months later as a defect
 * nothing caught. Worse: a port that drops 88 and adds 88 different ones keeps the count
 * EXACTLY equal, so even an equality-on-count check passes.
 *
 * Only a recorded SET catches that, because it compares membership: it names the 88 keys that
 * vanished. And it must be recorded BEFORE the ports run, because after a port there is nothing
 * left to compare against -- the tree only ever knows what it currently is.
 *
 * `--selftest` proves exactly this, by construction: it builds a 388-key baseline and a 388-key
 * perturbation with 88 members swapped, asserts the count comparison sees no difference, and
 * asserts the set diff names all 88. A control that fires is the only reason to believe the
 * instrument.
 *
 * USAGE
 *   tsx scripts/gen/gen-docs.ts            verify: exit non-zero if any region has drifted
 *   tsx scripts/gen/gen-docs.ts --write    rewrite every discovered region
 *   tsx scripts/gen/gen-docs.ts --list     provider row counts, nothing written
 *   tsx scripts/gen/gen-docs.ts --selftest prove the generator can fail
 *   tsx scripts/gen/gen-docs.ts --snapshot record the pre-port row SET (refuses to overwrite)
 *   tsx scripts/gen/gen-docs.ts --diff-snapshot   compare live rows against that record
 *   node scripts/gen/gen-docs.ts --affected    staged paths that could move a region, as JSON
 *   node scripts/gen/gen-docs.ts --could-affect [paths]  which providers a path set could move
 *                                              (paths from stdin, one per line, when none follow)
 *   tsx scripts/gen/gen-docs.ts --check-inputs prove every provider's declared `inputs` by trace
 *
 * `--could-affect` exists for the pre-agent guard `warn_writer_brief`, which asks it about a
 * writer brief's `Owns:` paths before the writer starts.
 *
 * `--affected` and `--check-inputs` exist for the pre-commit hook in
 * .claude/rediacc_hooks/git/githooks.py, which refuses a commit that stages a provider input
 * and leaves a region drifted. The `inputs` section below says how the declarations are kept true.
 *
 * DETERMINISM IS A REQUIREMENT, NOT A NICETY. Two `--write` runs on a clean tree must produce
 * byte-identical files, or verify mode reds on noise and everyone learns to ignore it. So:
 * every sort uses `byCodePoint` (UTF-16 code units) rather than `localeCompare` (host ICU
 * collation, which differs between machines), and NOTHING here embeds a timestamp, a duration,
 * a hostname or a run id.
 *
 * NO GATE HEADER: its default (verify) mode is a leg of check:ci-gen-gates
 * (`npm run gen:gates -- --check`, CHECK_LEGS in scripts/gen/gen-manifest.ts), and `--write`
 * is the doc-tables producer of `gen:gates -- --write`.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';

// `.ts` SPECIFIERS, so plain `node` (type stripping, Node 24) runs this file as well as tsx does. The pre-commit hook runs `--affected` on every commit in this repository, and `node` starts in about 0.1 s where `npx tsx` takes 0.8 s.
import {
  byCodePoint,
  firstSentence,
  GATES_LOCK,
  type InputChange,
  isMechanismCandidate,
  mcpToolsLocalProvider,
  mcpToolsProvider,
  namerText,
  PROVIDERS,
  type Provider,
  type ProviderRow,
  providerById,
  providersReading,
  reachability,
  readGatesLock,
  readMcpRegistryTools,
  type SeamReader,
} from '../lib/doc-providers.ts';
import { findRegions, isSelftestProbe, OPEN_RE, rewriteRegions } from '../lib/doc-regions.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const WWW_FX = 'packages/www/src';
/** The resolve hook the commit hook loads (scripts/lib/node-ts-resolve.mjs): a child run of this script under plain node needs it to read a shared source file whose imports spell `.js`. */
const RESOLVE_FLAGS = ['--import', path.join(ROOT, 'scripts/lib/node-ts-resolve.mjs')];

/** The lines of a `--check` report that judge drift: each DRIFT line with its on-disk and derived lines, so a plant that changes what an already-stale region derives to is told apart from one that leaves it alone (review 08861a0c.1). */
function driftLines(stderr: string): string {
  return stderr
    .split('\n')
    .filter((l) => /^(DRIFT |\s+(on disk|derived):)/.test(l))
    .join('\n');
}

const SNAPSHOT = 'scripts/data/doc-registry-preport.json';

/**
 * TEST-ONLY CONTENT OVERRIDE, keyed by repo-relative target path.
 *
 * `test_gate_docs_gen.py`'s drift control (`test_gate_docs_gen.py`, case B) has to prove verify
 * reports DRIFT on a perturbed generated row, and the row lives in a TRACKED file. Every other
 * seam in this generator resolves against the real ROOT -- `targets()` and every provider's
 * `.rows(root)` shell out to `git ls-files` there -- so faking the perturbation by pointing the
 * whole generator at a copy would mean cloning the repository just to satisfy that one call.
 * This overrides only what `build()` treats as a target's CURRENT bytes, which is the one read
 * the control needs to fake; the DERIVED half still comes from the real tree, so the control
 * still proves the real thing.
 *
 * `GEN_DOCS_OVERRIDE_FILE` NAMES A FILE RATHER THAN CARRYING THE JSON ITSELF, and that is a
 * measured constraint, not a style choice: `doc-registry.md` alone is over 130 KB, an env VALUE
 * that size hit this sandbox's ~128 KB single-variable ceiling (`OSError: Argument list too
 * long`, well under the 2 MB `ARG_MAX` `getconf` reports -- some container runtimes cap a lot
 * lower), and a control that only works on machines with a generous env limit is not one. A file
 * has no such ceiling. Unset (the only shape any real invocation, including CI's, ever sees)
 * `OVERRIDES` is `{}` and every read falls through to disk exactly as before.
 */
const OVERRIDES: Record<string, string> = (() => {
  const file = process.env.GEN_DOCS_OVERRIDE_FILE;
  if (!file) return {};
  const parsed: unknown = JSON.parse(fs.readFileSync(file, 'utf-8'));
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error(
      'GEN_DOCS_OVERRIDE_FILE must name a JSON file holding an object of {path: content}'
    );
  }
  return parsed as Record<string, string>;
})();

/** A target's CURRENT bytes: the override when the test set one, disk otherwise. */
function readTargetContent(root: string, f: string): string {
  return Object.prototype.hasOwnProperty.call(OVERRIDES, f)
    ? OVERRIDES[f]
    : fs.readFileSync(path.join(root, f), 'utf-8');
}

const RED = process.stdout.isTTY ? '\u001b[0;31m' : '';
const GREEN = process.stdout.isTTY ? '\u001b[0;32m' : '';
const NC = process.stdout.isTTY ? '\u001b[0m' : '';

/* ------------------------------------------------------------- rendering */

/**
 * A markdown table cell.
 *
 * `|` ends a cell in GitHub-flavoured markdown, so an unescaped one in a value silently splits
 * the row and shifts every column after it. A newline would end the ROW. Both are neutralised
 * here rather than being assumed absent, because the values come from the tree and the tree
 * eventually contains everything.
 */
const cell = (s: string): string => s.replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');

/** One region body: what the provider scans, the table, the provider's note if it has one, and the row count. */
export function render(p: Provider, rows: ProviderRow[]): string[] {
  const out: string[] = [''];
  out.push(`Scans: ${p.scans}.`);
  out.push('');
  out.push(`| ${p.columns.map(cell).join(' | ')} |`);
  out.push(`|${p.columns.map(() => '---').join('|')}|`);
  for (const r of rows) out.push(`| ${r.cells.map(cell).join(' | ')} |`);
  out.push('');
  if (p.note) {
    out.push(p.note);
    out.push('');
  }
  out.push(
    `${rows.length} row(s). Generated by \`npx tsx scripts/gen/gen-docs.ts --write\`; do not hand-edit.`
  );
  out.push('');
  return out;
}

/* --------------------------------------------------------------- targets */

/**
 * Every file that OPTS IN by carrying an opening marker.
 *
 * Tracked and untracked markdown both count. Untracked matters here specifically: this repo's
 * standing rule is that work stays uncommitted until the operator asks, so a document that
 * exists only in the working tree is the normal case, not the exception. Discovering targets by
 * scanning means adding a generated region to any document requires no edit to this file.
 */
function targets(root: string): string[] {
  const list = (args: string[]): string[] =>
    execFileSync('git', ['-C', root, 'ls-files', '-z', ...args], {
      encoding: 'utf-8',
      maxBuffer: 64 * 1024 * 1024,
    })
      .split('\0')
      .filter((f) => f !== '');

  const candidates = new Set([
    ...list(['--', '*.md']),
    ...list(['--others', '--exclude-standard', '--', '*.md']),
  ]);
  const found: string[] = [];
  for (const f of [...candidates].sort(byCodePoint)) {
    const abs = path.join(root, f);
    let st: fs.Stats;
    try {
      st = fs.statSync(abs);
    } catch {
      continue; // in the index, gone from the worktree -- see doc-providers.ts on section 5b
    }
    if (!st.isFile() || st.size > 4 * 1024 * 1024) continue;
    // A TARGET IS A FILE WITH A REAL MARKER LINE, not one that merely contains the string.
    //
    // The first version tested `text.includes('>>> gen-docs:')`, and the document that DOCUMENTS this mechanism immediately became a target of it: 07-tooling-decisions.md quotes the marker syntax inside a table cell, so the generator adopted it, found no region in it, and reported `ok <file> ()` -- a target with an empty provider list, which reads as success and is really "I
    // scanned a file that was never mine". Any future document explaining the idiom would have done the same.
    //
    // OPEN_RE is anchored to a whole line, so a quotation inside prose or a table cell is not a marker and a marker is never a quotation. That is the same predicate findRegions uses, which is the point: discovery and parsing must agree, or a file can be adopted by one and refused by the other.
    let text: string;
    try {
      text = fs.readFileSync(abs, 'utf-8');
    } catch {
      continue; // gone since the stat above: a check running beside this one removed its own file
    }
    if (text.split('\n').some((l) => OPEN_RE.test(l))) found.push(f);
  }
  return found;
}

interface Rendered {
  file: string;
  current: string;
  next: string;
  providers: string[];
}

/** Whether git has the file in its index. */
function inIndex(root: string, f: string): boolean {
  const args = ['-C', root, '--literal-pathspecs', 'ls-files', '-z', '--', f];
  return execFileSync('git', args, { encoding: 'utf-8' }) !== '';
}

function build(root: string): { rendered: Rendered[] } | { errors: string[] } {
  const cache = new Map<string, string[]>();
  const renderProvider = (id: string): string[] | null => {
    const cached = cache.get(id);
    if (cached !== undefined) return cached;
    const p = providerById(id);
    if (p === undefined) return null;
    const body = render(p, p.rows(root));
    cache.set(id, body);
    return body;
  };

  const rendered: Rendered[] = [];
  const errors: string[] = [];
  for (const f of targets(root)) {
    // Only the page a selftest lays down: one of that name in the index is a document like any other.
    if (isSelftestProbe(f) && !inIndex(root, f)) continue;
    const current = readTargetContent(root, f);
    const res = rewriteRegions(current, renderProvider);
    if ('errors' in res) {
      for (const e of res.errors) errors.push(`${f}:${e.line}: ${e.message}`);
      continue;
    }
    rendered.push({ file: f, current, next: res.text, providers: res.providers });
  }
  return errors.length > 0 ? { errors } : { rendered };
}

/* --------------------------------------------------------------- snapshot */

interface Snapshot {
  format: number;
  why: string[];
  recorded_at_commit: string;
  providers: Record<string, { rows: number; keys: string[] }>;
  /**
   * Recorded rows whose subject is legitimately GONE, each with the reason it went.
   *
   * WHY THIS EXISTS RATHER THAN `--snapshot --force`. The snapshot is a PRE-PORT record
   * kept so a later wave can prove it lost nothing; re-recording it to clear two real
   * removals would discard that proof for all 900-odd other rows to silence two. So a
   * removal is acknowledged HERE, one key at a time, and the reason is mandatory -- an
   * empty one is refused, because a retirement without a reason is a suppression and
   * `docs/agent-reference/suppressions.md` is the file that governs those.
   *
   * It cannot hide a regression: an acknowledged row is still PRINTED on every run, just
   * not counted, so the list stays visible and reviewable in the diff.
   */
  retired?: Record<string, Record<string, string>>;
  /** Provider sets re-taken by `--re-record`, keeping the superseded rows readable. */
  superseded?: Record<
    string,
    {
      at: string;
      why: string;
      was: { rows: number; keys: string[] };
      previously_recorded_at: string;
    }
  >;
}

const liveSets = (root: string): Record<string, { rows: number; keys: string[] }> => {
  const out: Record<string, { rows: number; keys: string[] }> = {};
  for (const p of PROVIDERS) {
    const keys = p
      .rows(root)
      .map((r) => r.key)
      .sort(byCodePoint);
    out[p.id] = { rows: keys.length, keys };
  }
  return out;
};

/**
 * The two verdicts a set diff produces, and why only one of them is fatal.
 *
 * MISSING is the dangerous direction: a key that was recorded and is now gone means the tree
 * lost something a port was supposed to carry across. ADDED is normal growth -- the manifest
 * gained two gates during the planning session itself -- so it is reported and not failed on.
 */
export function setDiff(
  before: string[],
  after: string[]
): { missing: string[]; added: string[]; countEqual: boolean } {
  const b = new Set(before);
  const a = new Set(after);
  return {
    missing: before.filter((k) => !a.has(k)).sort(byCodePoint),
    added: after.filter((k) => !b.has(k)).sort(byCodePoint),
    countEqual: before.length === after.length,
  };
}

/**
 * Re-record ONE provider's set, leaving every other provider's pre-port rows alone.
 *
 * WHY THIS IS NOT `--force`. A provider can be re-keyed or re-scoped so completely that
 * its recorded key set can never match again -- `hook-guards` went from hook-relative to
 * repo-relative keys AND dropped `.claude/oracles/` from its scan, so all 132 of its rows
 * became unmatchable at once. Retiring them one by one is honest but leaves that provider
 * with no signal: a genuine future drop would arrive among 132 acknowledged lines. The
 * answer is to re-take THAT provider and nothing else, which is what `--force` cannot do,
 * since it rewrites all of them to silence one.
 *
 * The old set is not simply discarded. It moves to `superseded`, with the commit it was
 * taken at and the reason, so the pre-port rows remain readable rather than deleted --
 * this file's whole purpose is that a later wave can see what was there before.
 */
function reRecordProvider(root: string, id: string, why: string): number {
  const abs = path.join(root, SNAPSHOT);
  if (!fs.existsSync(abs)) {
    console.error(`${RED}no snapshot${NC} at ${SNAPSHOT}; run --snapshot first`);
    return 1;
  }
  if (!why.trim()) {
    console.error(`${RED}--re-record needs --why "<reason>"${NC}`);
    console.error('  Re-taking a provider throws away the comparison that finds a silent drop.');
    console.error('  An unexplained one is indistinguishable from hiding a regression.');
    return 1;
  }
  const snap = JSON.parse(fs.readFileSync(abs, 'utf-8')) as Snapshot;
  const live = liveSets(root);
  if (!snap.providers[id]) {
    console.error(`${RED}${id} is not in the snapshot${NC}; nothing to re-record`);
    return 1;
  }
  if (!live[id]) {
    console.error(
      `${RED}${id} is not a live provider${NC}; a vanished provider is a DROP, not a re-key`
    );
    return 1;
  }
  let commit = 'unknown';
  try {
    commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf-8' }).trim();
  } catch {
    commit = 'unknown';
  }
  snap.superseded ??= {};
  snap.superseded[id] = {
    at: commit,
    why,
    was: snap.providers[id],
    previously_recorded_at: snap.recorded_at_commit,
  };
  snap.providers[id] = live[id];
  if (snap.retired?.[id]) delete snap.retired[id];
  fs.writeFileSync(abs, `${JSON.stringify(snap, null, 2)}\n`);
  console.log(
    `re-recorded ${id}: ${snap.superseded[id].was.keys.length} -> ${live[id].keys.length} row(s); ` +
      `the old set is kept under superseded.${id}`
  );
  return 0;
}

function writeSnapshot(root: string, force: boolean): number {
  const abs = path.join(root, SNAPSHOT);
  if (fs.existsSync(abs) && !force) {
    console.error(`${RED}refusing to overwrite${NC} ${SNAPSHOT}`);
    console.error('  This file is the PRE-PORT record. Rewriting it destroys the only copy of');
    console.error('  what the sets looked like before the ports moved rows around, which is the');
    console.error('  single thing a later wave has to diff against. Pass --force only if you are');
    console.error('  deliberately re-baselining, and say so out loud when you do.');
    return 1;
  }
  let commit = 'unknown';
  try {
    commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf-8' }).trim();
  } catch {
    commit = 'unknown';
  }
  const snap: Snapshot = {
    format: 1,
    why: [
      'The PRE-PORT row SET of every gen-docs provider, recorded before the tooling',
      'transformation ports move rows between files.',
      '',
      'WHY A SET AND NOT A COUNT FLOOR. A floor of 300 over 388 gate entries still PASSES',
      'after 88 of them silently vanish, and a port that drops 88 while adding 88 different',
      'ones keeps the count exactly equal, so even count-equality passes. Membership is the',
      'only comparison that names what was lost. It has to be recorded BEFORE the ports run,',
      'because afterwards the tree only knows what it currently is.',
      '',
      'MISSING keys are fatal to `--diff-snapshot`; ADDED keys are reported as normal growth.',
      'Regenerate ONLY with `tsx scripts/gen/gen-docs.ts --snapshot --force`, deliberately.',
    ],
    recorded_at_commit: commit,
    providers: liveSets(root),
  };
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, `${JSON.stringify(snap, null, 2)}\n`);
  console.log(`${GREEN}wrote${NC} ${SNAPSHOT} at ${commit}`);
  for (const p of PROVIDERS) console.log(`  ${p.id}: ${snap.providers[p.id]?.rows ?? 0} row(s)`);
  return 0;
}

export interface ProviderVerdict {
  id: string;
  before: number;
  after: number;
  missing: string[];
  added: string[];
  countEqual: boolean;
  /** Recorded in the snapshot, and no provider by that id exists any more. */
  gone: boolean;
}

/**
 * Every recorded provider compared against every live one, over the UNION of their ids.
 *
 * THE UNION IS THE FIX FOR A HOLE THIS FUNCTION USED TO HAVE, and it is worth naming because it
 * is the same failure the snapshot exists to prevent, one level up. The first draft looped over
 * the LIVE provider list, so a provider deleted from doc-providers.ts was never compared to its
 * recorded set at all: 411 gate rows would drop out of the record and `--diff-snapshot` would
 * print three cheerful `ok` lines and exit 0. An instrument that only inspects what still exists
 * cannot report a disappearance. Looping over the union means a vanished provider surfaces as
 * every one of its recorded rows missing, which is exactly what happened.
 */
export function diffAll(
  recorded: Record<string, { rows: number; keys: string[] }>,
  live: Record<string, { rows: number; keys: string[] }>
): ProviderVerdict[] {
  const ids = [...new Set([...Object.keys(recorded), ...Object.keys(live)])].sort(byCodePoint);
  return ids.map((id) => {
    const before = recorded[id]?.keys ?? [];
    const after = live[id]?.keys ?? [];
    const d = setDiff(before, after);
    return {
      id,
      before: before.length,
      after: after.length,
      missing: d.missing,
      added: d.added,
      countEqual: d.countEqual,
      gone: recorded[id] !== undefined && live[id] === undefined,
    };
  });
}

function diffSnapshot(root: string): number {
  const abs = path.join(root, SNAPSHOT);
  if (!fs.existsSync(abs)) {
    console.error(`${RED}no pre-port snapshot${NC} at ${SNAPSHOT}; run --snapshot first`);
    return 1;
  }
  const snap = JSON.parse(fs.readFileSync(abs, 'utf-8')) as Snapshot;
  const verdicts = diffAll(snap.providers, liveSets(root));
  const retired = snap.retired ?? {};
  let bad = 0;
  for (const v of verdicts) {
    const reasons = retired[v.id] ?? {};
    const acknowledged = v.missing.filter((k) => (reasons[k] ?? '').trim().length > 0);
    const unexplained = v.missing.filter((k) => (reasons[k] ?? '').trim().length === 0);

    // Acknowledged rows are PRINTED whether or not anything is wrong, so a retirement list cannot quietly grow into a place regressions go to hide.
    for (const k of acknowledged)
      console.log(`${GREEN}retired${NC} ${v.id}: ${k} -- ${reasons[k]}`);

    if (unexplained.length === 0) {
      console.log(
        `${GREEN}ok${NC}   ${v.id}: ${v.before} recorded, ${v.after} live, ` +
          `+${v.added.length} added, ${acknowledged.length} retired`
      );
      continue;
    }
    bad += 1;
    console.error(
      `${RED}DROPPED${NC} ${v.id}: ${unexplained.length} recorded row(s) are gone` +
        (v.gone ? ' -- THE WHOLE PROVIDER NO LONGER EXISTS' : '') +
        (v.countEqual ? ' (and the COUNT is unchanged, which is why a floor would pass)' : '')
    );
    for (const k of unexplained) console.error(`       - ${k}`);
    console.error(
      `       If the subject is legitimately gone, add it to \`retired.${v.id}\` in ` +
        `${SNAPSHOT} WITH THE REASON. Do not run \`--snapshot --force\`: that discards ` +
        `the pre-port record for every other row to silence these.`
    );
  }
  return bad === 0 ? 0 : 1;
}

/* ----------------------------------------------------------------- inputs */

/**
 * The CJS face of `node:child_process`. Patching a property here, then calling
 * `syncBuiltinESMExports()`, is what reaches the NAMED `execFileSync` binding doc-providers.ts
 * imports; patching the ESM namespace directly is not possible.
 */
const childProcess = createRequire(import.meta.url)(
  'node:child_process'
) as typeof import('node:child_process');

interface Traced<T> {
  value: T;
  /** Repo-relative paths whose content was read. */
  read: Set<string>;
  /** Repo-relative paths a `git ls-files` returned, or a stat or existence probe touched. */
  listed: Set<string>;
  /** Reads the trace cannot attribute to a repo path: outside the root, or a process other than `git ls-files`. */
  unseen: Set<string>;
}

/**
 * Run `fn` with every `fs` read and every `git ls-files` listing it makes recorded, optionally
 * serving `plant[rel]` in place of a file's real content.
 *
 * WHY A TRACE. The pre-commit hook trusts each provider's declared `inputs`, and a declaration
 * is a hand-written list: the failure this generator exists to abolish. So the declaration is
 * checked against what the provider ACTUALLY touches, on the real tree, every selftest run. A new
 * seam that lands without its declaration reds here, and at commit time, because the hook runs
 * `--check-inputs` whenever the generator's own modules are staged.
 *
 * `unseen` is the anti-vacuity half: a read this trace cannot attribute is not a pass, it is a
 * path the hook would be blind to. Any process but `git ls-files` lands there, by name.
 */
function traced<T>(root: string, fn: () => T, plant: Record<string, string> = {}): Traced<T> {
  const read = new Set<string>();
  const listed = new Set<string>();
  const unseen = new Set<string>();
  const rel = (p: unknown): string | null => {
    if (typeof p !== 'string' && !(p instanceof URL) && !Buffer.isBuffer(p)) return null;
    const r = path.relative(root, path.resolve(root, p instanceof URL ? p.pathname : String(p)));
    if (r === '' || r.startsWith('..') || path.isAbsolute(r)) {
      unseen.add(`outside the root: ${String(p)}`);
      return null;
    }
    return r.split(path.sep).join('/');
  };
  const real = {
    readFileSync: fs.readFileSync,
    statSync: fs.statSync,
    existsSync: fs.existsSync,
    execFileSync: childProcess.execFileSync,
  };
  // One mutable view of each module: `@types/node` declares `statSync` read-only, and the patch is the point.
  const fsMut = fs as unknown as Record<'readFileSync' | 'statSync' | 'existsSync', unknown>;
  const cpMut = childProcess as unknown as Record<'execFileSync', unknown>;
  const restore = (): void => {
    fsMut.readFileSync = real.readFileSync;
    fsMut.statSync = real.statSync;
    fsMut.existsSync = real.existsSync;
    cpMut.execFileSync = real.execFileSync;
    syncBuiltinESMExports();
  };
  fsMut.readFileSync = (p: fs.PathOrFileDescriptor, ...rest: unknown[]): unknown => {
    const r = rel(p);
    if (r !== null) {
      read.add(r);
      if (Object.prototype.hasOwnProperty.call(plant, r)) return plant[r];
    }
    return (real.readFileSync as (...a: unknown[]) => unknown)(p, ...rest);
  };
  fsMut.statSync = (p: fs.PathLike, ...rest: unknown[]): unknown => {
    const r = rel(p);
    if (r !== null) listed.add(r);
    return (real.statSync as (...a: unknown[]) => unknown)(p, ...rest);
  };
  fsMut.existsSync = (p: fs.PathLike): boolean => {
    const r = rel(p);
    if (r !== null) listed.add(r);
    return real.existsSync(p);
  };
  cpMut.execFileSync = (file: string, args?: readonly string[], opts?: unknown): unknown => {
    const out = (real.execFileSync as (...a: unknown[]) => unknown)(file, args, opts);
    if (file === 'git' && args?.includes('ls-files')) {
      for (const entry of String(out).split(args.includes('-z') ? '\0' : '\n')) {
        if (entry === '') continue;
        const tab = entry.indexOf('\t');
        listed.add(args.includes('-s') && tab >= 0 ? entry.slice(tab + 1) : entry);
      }
    } else {
      unseen.add(`a process: ${file} ${(args ?? []).join(' ')}`);
    }
    return out;
  };
  syncBuiltinESMExports();
  try {
    return { value: fn(), read, listed, unseen };
  } finally {
    restore();
  }
}

/** A seam reader over the working tree at `root`. */
const diskSeams =
  (root: string): SeamReader =>
  (rel) => {
    try {
      return fs.readFileSync(path.join(root, rel), 'utf-8');
    } catch {
      return null;
    }
  };

/** Every traced path outside `p`'s declared scope, sorted, plus whatever the trace could not see. */
function undeclared(p: Provider, t: Traced<unknown>, read: SeamReader): string[] {
  const decl = p.inputs;
  if (decl === undefined) return ['(no `inputs` declared at all)'];
  const out = [...new Set([...t.read, ...t.listed])].filter((r) => !decl.scope(r, read));
  return [...out.sort(byCodePoint), ...[...t.unseen].sort(byCodePoint)];
}

/**
 * The generator's own modules: this file and its relative imports, transitively.
 *
 * DERIVED, NOT LISTED, for the reason every provider above gives. A staged change to any of these
 * can change every region at once, and can change the `inputs` declarations themselves, so the
 * hook treats one as touching every provider and re-runs the trace.
 */
export function machinery(root: string): string[] {
  const entry = import.meta.filename;
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length > 0) {
    const abs = queue.pop() as string;
    if (seen.has(abs)) continue;
    seen.add(abs);
    const text = fs.readFileSync(abs, 'utf-8');
    for (const m of text.matchAll(/(?:from|import)\s*\(?\s*['"](\.[^'"\n]+)['"]/g)) {
      const base = path.resolve(path.dirname(abs), m[1] as string);
      const hit = [base, base.replace(/\.js$/, '.ts'), `${base}.ts`].find((c) => {
        try {
          return fs.statSync(c).isFile();
        } catch {
          return false;
        }
      });
      if (hit === undefined) {
        throw new Error(`${path.relative(root, abs)} imports ${m[1]}, and no file answers it`);
      }
      queue.push(hit);
    }
  }
  return [...seen]
    .map((abs) => path.relative(root, abs).split(path.sep).join('/'))
    .sort(byCodePoint);
}

/** `git diff-index --cached` against HEAD, or the empty tree on a first commit. */
function stagedChanges(): { changes: InputChange[]; seams: SeamReader } {
  const git = (args: string[], input?: string): Buffer =>
    execFileSync('git', args, { maxBuffer: 1024 * 1024 * 1024, input });
  let base = '4b825dc642cb6eb9a060e54bf8d69288fbee4904';
  try {
    base = git(['rev-parse', '--verify', '-q', 'HEAD^{tree}']).toString().trim() || base;
  } catch {
    // no HEAD yet: diff against the empty tree
  }
  const raw = git(['diff-index', '--cached', '--raw', '-z', '--no-renames', '--full-index', base])
    .toString('utf-8')
    .split('\0');
  const entries: { path: string; status: string; src: string; dst: string }[] = [];
  for (let i = 0; i + 1 < raw.length; i += 2) {
    const meta = raw[i] as string;
    if (!meta.startsWith(':')) break;
    const [srcMode, dstMode, src, dst, status] = meta.slice(1).split(' ');
    // A submodule gitlink is a commit id, not a file; every provider drops them (`lsFiles`).
    if (srcMode === '160000' || dstMode === '160000') continue;
    entries.push({
      path: raw[i + 1] as string,
      status: (status ?? 'M').charAt(0),
      src: srcMode === '000000' ? '' : (src as string),
      dst: dstMode === '000000' ? '' : (dst as string),
    });
  }
  // ONE `cat-file --batch` for every blob, rather than a process per lazy read.
  const want = [...new Set(entries.flatMap((e) => [e.src, e.dst]).filter((s) => s !== ''))];
  const blobs = new Map<string, string>();
  if (want.length > 0) {
    const buf = git(['cat-file', '--batch'], `${want.join('\n')}\n`);
    let at = 0;
    while (at < buf.length) {
      const nl = buf.indexOf(10, at);
      const [sha, type, size] = buf.subarray(at, nl).toString('utf-8').split(' ');
      if (type === 'missing' || size === undefined) {
        throw new Error(`git cat-file --batch: ${sha} is missing from the object store`);
      }
      const end = nl + 1 + Number(size);
      blobs.set(sha as string, buf.subarray(nl + 1, end).toString('utf-8'));
      at = end + 1;
    }
  }
  const text = (sha: string): string | null => (sha === '' ? null : (blobs.get(sha) ?? null));
  const cache = new Map<string, string | null>();
  const seams: SeamReader = (rel) => {
    if (!cache.has(rel)) {
      try {
        cache.set(rel, git(['cat-file', 'blob', `:${rel}`]).toString('utf-8'));
      } catch {
        cache.set(rel, null);
      }
    }
    return cache.get(rel) ?? null;
  };
  return {
    changes: entries.map((e) => ({
      path: e.path,
      status: e.status,
      before: () => text(e.src),
      after: () => text(e.dst),
    })),
    seams,
  };
}

const hasMarker = (text: string | null): boolean =>
  (text ?? '').split('\n').some((l) => OPEN_RE.test(l));

/**
 * `--affected`: which staged paths could move a generated region, as JSON on stdout.
 *
 * The pre-commit hook's fast path. Run from the repository with cwd at its top, it reads the
 * commit's index (`GIT_INDEX_FILE` when git sets one, as `git commit -- <paths>` does) and asks
 * three questions of every staged path: is it one of the generator's own modules, is it a
 * document carrying a region (before or after), and which providers' declared inputs could it
 * move. Nothing here runs a provider, which is what keeps it near 0.2 s.
 */
function affected(): number {
  const { changes, seams } = stagedChanges();
  const own = new Set(machinery(ROOT));
  const hits: { path: string; why: string; providers: string[] }[] = [];
  for (const c of changes) {
    if (own.has(c.path)) {
      hits.push({ path: c.path, why: 'machinery', providers: PROVIDERS.map((p) => p.id) });
      continue;
    }
    if (c.path.endsWith('.md') && (hasMarker(c.before()) || hasMarker(c.after()))) {
      hits.push({ path: c.path, why: 'target', providers: [] });
      continue;
    }
    const ids = providersReading(c, seams);
    if (ids.length > 0) hits.push({ path: c.path, why: 'input', providers: ids });
  }
  process.stdout.write(
    `${JSON.stringify({
      staged: changes.length,
      providers: PROVIDERS.length,
      hits,
      machinery: hits.some((h) => h.why === 'machinery'),
    })}\n`
  );
  return 0;
}

/** One path a writer may edit, and why it could move a generated region. */
export interface CouldHit {
  path: string;
  why: 'machinery' | 'target' | 'input';
  providers: string[];
}

/**
 * THE INDEX THE COMMIT HOOK WILL SEE. Providers enumerate `git ls-files`, so an untracked provider input (a new
 * `.claude/rediacc_hooks/tests/guard_cases/*.py`) is invisible to a bare `--check` and the commit-policy hook finds the
 * drift only once the file is staged. This points `GIT_INDEX_FILE` at a throwaway copy of the index with every untracked
 * path that `couldAffect` calls an input added, so `--check` judges the same rows the hook will once they are staged (`--write` does not use it). Paths no
 * provider reads stay out, which keeps another session's scratch files from reading as drift. Returns the staged paths
 * and a restore function; with nothing to stage it changes nothing.
 */
function viewUntrackedInputsAsStaged(
  root: string,
  /** The control seam: a throwing copy proves the failure path removes its temp directory (review 12ddf0a9.1). */
  copy: (from: string, to: string) => void = fs.copyFileSync
): { staged: string[]; restore: () => void } {
  const others = execFileSync(
    'git',
    ['-C', root, 'ls-files', '-z', '--others', '--exclude-standard'],
    {
      encoding: 'utf-8',
      maxBuffer: 64 * 1024 * 1024,
    }
  )
    .split('\0')
    .filter((f) => f !== '');
  let staged = couldAffect(root, others)
    .filter((h) => h.why === 'input')
    .map((h) => h.path);
  if (staged.length === 0) return { staged, restore: () => undefined };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-docs-index-'));
  const index = path.join(tmp, 'index');
  const previous = process.env.GIT_INDEX_FILE;
  const restore = (): void => {
    if (previous === undefined) delete process.env.GIT_INDEX_FILE;
    else process.env.GIT_INDEX_FILE = previous;
    fs.rmSync(tmp, { recursive: true, force: true });
  };
  // Review 7e682a29.1: a throw between the mkdtemp and the return would leave the directory behind, so the failure path removes it.
  try {
    const real = execFileSync(
      'git',
      ['-C', root, 'rev-parse', '--path-format=absolute', '--git-path', 'index'],
      {
        encoding: 'utf-8',
      }
    ).trim();
    copy(real, index);
    // An untracked file belongs to somebody else and can go between the listing and here; `git add` refuses the whole set for one missing path. So what is gone is left out, and a refusal is repeated only when another one went meanwhile.
    for (;;) {
      const here = staged.filter((f) => fs.existsSync(path.join(root, f)));
      if (here.length === 0) {
        restore();
        return { staged: [], restore: () => undefined };
      }
      try {
        execFileSync('git', ['-C', root, 'add', '--', ...here.map((f) => `:(literal)${f}`)], {
          env: { ...process.env, GIT_INDEX_FILE: index },
          stdio: ['ignore', 'ignore', 'pipe'],
        });
        staged = here;
        break;
      } catch (err) {
        if (here.every((f) => fs.existsSync(path.join(root, f)))) throw err;
      }
    }
    process.env.GIT_INDEX_FILE = index;
  } catch (err) {
    restore();
    throw err;
  }
  return { staged, restore };
}

/**
 * `--could-affect`: which providers a PATH SET could move, before any edit exists
 * (agent/plans/PLAN-experience-feedback.md P4, box A3).
 *
 * The pre-agent guard `warn_writer_brief` asks this about a writer brief's `Owns:` paths, so the
 * writer is told up front to run `--write` in its lease rather than learning it from the commit
 * hook. It answers the same three questions as `--affected`, about a hypothetical change rather
 * than a staged one: the path is one of the generator's own modules, a document carrying a region,
 * or an input some provider's declared `inputs` could see.
 *
 * THE HYPOTHETICAL CHANGE IS AN ADD of the file as it stands now (before: absent, after: its
 * current text), judged by each provider's `scope` and then its `moves`, as the commit hook's
 * `providersReading` judges a staged path. That counts a listing-only provider for every path in
 * its scope, since a writer may add or delete files in its Owns, and a content provider when the
 * file's text matters to it today. Where an add answers too broadly (json-inventory: nearly every
 * code file carries some `.json` token) the provider declares `could` instead, built from the
 * helpers its `rows` calls. Neither foresees an edit that makes a file NEWLY matter; the commit
 * hook still refuses that drift, so this is advice and the hook stays the gate.
 */
export function couldAffect(
  root: string,
  paths: readonly string[],
  providers: readonly Provider[] = PROVIDERS
): CouldHit[] {
  const own = new Set(machinery(root));
  const seams = diskSeams(root);
  const hits: CouldHit[] = [];
  for (const rel of [...new Set(paths)].sort(byCodePoint)) {
    if (own.has(rel)) {
      hits.push({ path: rel, why: 'machinery', providers: providers.map((p) => p.id) });
      continue;
    }
    if (rel.endsWith('.md') && hasMarker(seams(rel))) {
      hits.push({ path: rel, why: 'target', providers: [] });
      continue;
    }
    const c: InputChange = { path: rel, status: 'A', before: () => null, after: () => seams(rel) };
    const ids = providers
      .filter((p) => {
        const decl = p.inputs;
        if (decl === undefined) return true;
        if (!decl.scope(rel, seams)) return false;
        if (decl.could !== undefined) return decl.could(rel, seams, root);
        return decl.moves?.(c, seams) ?? true;
      })
      .map((p) => p.id);
    if (ids.length > 0) hits.push({ path: rel, why: 'input', providers: ids });
  }
  return hits;
}

/**
 * All of stdin, synchronously, from a file, a terminal or a PIPE.
 *
 * NOT `fs.readFileSync(0)`. On a pipe whose writer is still sending, fd 0 can be non-blocking and
 * that call throws EAGAIN; the first cut of `--could-affect` caught it as "no stdin", so the spawn
 * guard's 1,988 www paths read as zero and the refusal below named the wrong cause (2026-11-10).
 * EAGAIN waits 5 ms and reads again; end of input ends the loop; anything else propagates.
 */
function readStdin(): string {
  const chunks: Buffer[] = [];
  const buf = Buffer.alloc(1 << 16);
  const nap = new Int32Array(new SharedArrayBuffer(4));
  for (;;) {
    let n = 0;
    try {
      n = fs.readSync(0, buf, 0, buf.length, null);
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'EAGAIN') {
        Atomics.wait(nap, 0, 0, 5);
        continue;
      }
      if (code === 'EOF') break;
      throw err;
    }
    if (n === 0) break;
    chunks.push(Buffer.from(buf.subarray(0, n)));
  }
  return Buffer.concat(chunks).toString('utf-8');
}

/** A glob-looking argument that is really a path: on disk, or tracked (a bracketed route like `[slug].astro`). */
function isLiteralPath(p: string): boolean {
  if (fs.existsSync(path.join(ROOT, p))) return true;
  // Tracked-only on purpose: an untracked path already answers through the existsSync above.
  return (
    execFileSync('git', ['ls-files', '-z', '--', `:(literal)${p}`], {
      cwd: ROOT,
      maxBuffer: 256 * 1024 * 1024,
    }).length > 0
  );
}

/**
 * An argument with a glob character becomes the files it matches, tracked or not yet added (a `:(glob)` pathspec, so `**` works), unless the argument is itself an existing or tracked path (a bracketed route). The CLI used to judge a glob as a literal path, so `packages/www/src/**` read no file and the report said `affected: []` with exit 0: a green it never earned. A glob that matches nothing is named on stderr and contributes nothing.
 */
function expandGlobs(paths: string[]): string[] {
  const out = new Set<string>();
  for (const p of paths) {
    if (!/[*?[]/.test(p) || isLiteralPath(p)) {
      out.add(p);
      continue;
    }
    const hit = execFileSync(
      'git',
      ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', `:(glob)${p}`],
      {
        cwd: ROOT,
        maxBuffer: 256 * 1024 * 1024,
      }
    )
      .toString('utf-8')
      .split('\0')
      .filter((f) => f !== '');
    if (hit.length === 0) {
      console.error(
        `${RED}✗${NC} --could-affect: the glob ${p} matches no tracked or untracked file`
      );
    }
    for (const f of hit) out.add(f);
  }
  return [...out];
}

/** The CLI face of `couldAffect`: paths from argv after the flag, else one per stdin line; JSON on stdout. */
function couldAffectMain(argv: string[]): number {
  const at = argv.indexOf('--could-affect');
  let paths = argv.slice(at + 1).filter((a) => !a.startsWith('--'));
  if (paths.length === 0) {
    const text = readStdin();
    paths = text
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l !== '');
  }
  paths = expandGlobs(paths);
  if (paths.length === 0) {
    // A verdict over zero paths would read as "nothing could move", which is a green it never earned.
    console.error(
      `${RED}✗${NC} --could-affect got no paths (argv after the flag, or one per stdin line); an answer over nothing would mean nothing.`
    );
    return 64;
  }
  const hits = couldAffect(ROOT, paths);
  const ids = [...new Set(hits.flatMap((h) => h.providers))].sort(byCodePoint);
  process.stdout.write(
    `${JSON.stringify({
      paths: new Set(paths).size,
      providers: PROVIDERS.length,
      affected: ids,
      hits,
      machinery: hits.some((h) => h.why === 'machinery'),
      targets: hits.filter((h) => h.why === 'target').map((h) => h.path),
    })}\n`
  );
  return 0;
}

/** A line no provider extracts anything from: no `BLOCKER:`, no `.json`, no path, no key. */
const NEUTRAL = '\nneutral gen-docs inputs probe line\n';
/** The selftest's opposite probe: a line every suppression census counts. */
const BLOCKER_PROBE = '\n# BLOCKER: planted by the gen-docs selftest\n';

/**
 * The `moves` differential: plant a neutral edit in the files a provider read, keep the ones its
 * `moves` calls inert, and prove its rows do not change. Returns the violations.
 *
 * `moves` is the one part of a declaration the trace cannot check: the trace proves WHICH files
 * a provider reads, never which edits to them matter. Every `moves` is built from the helper its
 * `rows` calls, and this is what notices if the two ever part. Membership (an add or a delete) is
 * not planted: those `moves` clauses either count every add and delete, or route `null` through
 * the same helper that judges content.
 */
function movesDifferential(
  root: string,
  p: Provider,
  base: Traced<ProviderRow[]>,
  cap = 60,
  probe = NEUTRAL
): { inert: number; problems: string[] } {
  const moves = p.inputs?.moves;
  if (moves === undefined) return { inert: 0, problems: [] };
  const seams = diskSeams(root);
  // Content reads first, since those are the edits a provider can see, each half in code-point order so the pick is the same on every machine.
  const pool = [
    ...[...base.read].sort(byCodePoint),
    ...[...base.listed].filter((r) => !base.read.has(r)).sort(byCodePoint),
  ];
  const plant: Record<string, string> = {};
  for (const r of pool) {
    if (Object.keys(plant).length >= cap) break;
    if (!(p.inputs?.scope(r, seams) ?? true)) continue;
    const before = seams(r);
    if (before === null || before.includes('\0')) continue;
    const after = before + probe;
    const c: InputChange = { path: r, status: 'M', before: () => before, after: () => after };
    if (!moves(c, seams)) plant[r] = after;
  }
  const inert = Object.keys(plant).length;
  if (inert === 0) return { inert, problems: [] };
  const again = traced(root, () => p.rows(root), plant).value;
  const problems =
    JSON.stringify(again) === JSON.stringify(base.value)
      ? []
      : [
          `${p.id}: \`moves\` called ${inert} neutral edit(s) inert and the rows changed anyway: ` +
            Object.keys(plant).sort(byCodePoint).slice(0, 8).join(', '),
        ];
  return { inert, problems };
}

/** `--check-inputs`: the trace and the `moves` differential over every provider, on the real tree. */
function checkInputs(root: string): number {
  let bad = 0;
  const seams = diskSeams(root);
  for (const p of PROVIDERS) {
    const t = traced(root, () => p.rows(root));
    const out = undeclared(p, t, seams);
    const touched = new Set([...t.read, ...t.listed]).size;
    if (touched === 0) {
      bad += 1;
      console.error(`${RED}VACUOUS${NC} ${p.id}: the trace saw no read at all`);
      continue;
    }
    if (out.length > 0) {
      bad += 1;
      console.error(`${RED}UNDECLARED${NC} ${p.id}: ${out.length} path(s) read outside its inputs`);
      for (const r of out.slice(0, 12)) console.error(`       - ${r}`);
      console.error('       Declare them in its `inputs` (scripts/lib/doc-providers.ts).');
      continue;
    }
    const d = movesDifferential(root, p, t);
    for (const problem of d.problems) console.error(`${RED}MOVES LIES${NC} ${problem}`);
    bad += d.problems.length;
    console.log(
      `${GREEN}ok${NC}   ${p.id}: ${touched} path(s) traced, all declared` +
        (p.inputs?.moves ? `; ${d.inert} neutral edit(s) planted, rows unchanged` : '')
    );
  }
  return bad === 0 ? 0 : 1;
}

/* --------------------------------------------------------------- selftest */

function selftest(): number {
  let bad = 0;
  const ck = (label: string, ok: boolean, detail?: unknown): void => {
    console.log(`${ok ? 'PASS' : 'FAIL'}\t${label}`);
    if (!ok) {
      bad += 1;
      console.log(`\t\t${JSON.stringify(detail)}`);
    }
  };

  // #0f094555.1: a standalone post-bash `test-*.py` is reached through test_hooks_delegates.py's glob; a non-test post-bash file nothing names is not.
  {
    const probeRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-docs-reach-'));
    try {
      const testRel = '.claude/hooks/post-bash/test-x.py';
      const plainRel = '.claude/hooks/post-bash/plain-y.py';
      for (const rel of [testRel, plainRel]) {
        fs.mkdirSync(path.dirname(path.join(probeRoot, rel)), { recursive: true });
        fs.writeFileSync(path.join(probeRoot, rel), '# probe\n');
      }
      const reached = reachability(probeRoot, new Set<string>(), [testRel, plainRel]);
      ck(
        'reachability reaches a post-bash test-*.py through the delegates glob',
        reached.get(testRel) === 'via test_hooks_delegates.py (glob)',
        [...reached]
      );
      ck(
        'CONTROL: reachability leaves a non-test post-bash file unreached',
        !reached.has(plainRel),
        [...reached]
      );
    } finally {
      fs.rmSync(probeRoot, { recursive: true, force: true });
    }
  }

  // #4960f2e8: a per-commit review record quoting BLOCKER: is prose, not a suppression mechanism; a real allowlist still is.
  ck(
    'suppressions census skips agent/reviews records',
    !isMechanismCandidate('agent/reviews/0101-9/clean.jsonl')
  );
  ck(
    'CONTROL: suppressions census keeps a real allowlist',
    isMechanismCandidate('.ci/config/carried-reds.json')
  );

  // 1684f2ec.3: the generated input arrays of manifest.ts are cut before namer tokens are read, in both shapes; every other line stays.
  const cut = namerText(
    'scripts/ci-runner/manifest.ts',
    [
      '    run: "a",',
      '    paths: [],',
      "    lists: ['x'],",
      '    names: [',
      "      'y/**',",
      '    ],',
      '    paths: [',
      "      'z',",
      '    ],',
      '    leaves: [],',
    ].join('\n')
  );
  ck(
    'namerText cuts single-line and multi-line paths/lists/names arrays and keeps the other lines',
    cut === ['    run: "a",', '', '', '', '', '    leaves: [],'].join('\n'),
    cut
  );
  ck(
    'CONTROL: namerText leaves any other file untouched',
    namerText('scripts/ci-runner/other.ts', '    paths: [],') === '    paths: [],'
  );
  // 170a1479.1: only review PROSE records are skipped; a config under agent/reviews still counts.
  ck(
    'CONTROL: suppressions census keeps a non-record file under agent/reviews',
    isMechanismCandidate('agent/reviews/0101-9/allow.json')
  );

  const P: Provider = {
    id: 'fixture',
    scans: 'a fixture',
    columns: ['A', 'B'],
    rows: () => [
      { key: 'b', cells: ['b', 'two'] },
      { key: 'a', cells: ['a', 'one'] },
    ],
    inputs: { scope: () => false },
  };
  const body = render(P, P.rows(''));
  const doc = [
    '# title',
    '',
    '<!-- >>> gen-docs: fixture -->',
    '<!-- explanatory prose -->',
    '| STALE | ROW |',
    '<!-- <<< gen-docs -->',
    '',
    'hand-written tail',
  ].join('\n');
  const rw = rewriteRegions(doc, (id) => (id === 'fixture' ? body : null));

  ck(
    'a region is rewritten, its prose kept, its stale body dropped',
    'text' in rw &&
      rw.text.includes('<!-- explanatory prose -->') &&
      !rw.text.includes('STALE') &&
      rw.text.includes('| a | one |') &&
      rw.text.includes('hand-written tail'),
    rw
  );
  ck(
    'rewriting is IDEMPOTENT -- a second pass changes nothing',
    'text' in rw &&
      (() => {
        const again = rewriteRegions(rw.text, (id) => (id === 'fixture' ? body : null));
        return 'text' in again && again.text === rw.text;
      })()
  );

  // --- planted defects. Each must be REFUSED, by line, rather than half-applied. ---
  const unterminated = ['<!-- >>> gen-docs: fixture -->', 'body'].join('\n');
  ck('planted: an unterminated region is refused', 'errors' in findRegions(unterminated));
  const nested = [
    '<!-- >>> gen-docs: fixture -->',
    '<!-- >>> gen-docs: other -->',
    '<!-- <<< gen-docs -->',
    '<!-- <<< gen-docs -->',
  ].join('\n');
  ck('planted: a nested region is refused', 'errors' in findRegions(nested));
  ck('planted: a close with no open is refused', 'errors' in findRegions('<!-- <<< gen-docs -->'));
  ck(
    'planted: an unknown provider is refused, NOT emptied',
    'errors' in rewriteRegions(doc, () => null)
  );
  ck(
    'planted: a perturbed row makes the rewrite differ from the file (verify goes red)',
    'text' in rw &&
      (() => {
        const perturbed = rw.text.replace('| a | one |', '| a | ONE |');
        const check = rewriteRegions(perturbed, (id) => (id === 'fixture' ? body : null));
        return 'text' in check && check.text !== perturbed && check.text === rw.text;
      })()
  );

  // --- determinism controls ---
  ck(
    'rows sort by CODE POINT, not by host collation',
    ['a', 'Z'].sort(byCodePoint).join(',') === 'Z,a'
  );
  ck(
    'a pipe in a cell is escaped, so it cannot shift every column after it',
    render({ ...P, rows: () => [{ key: 'x', cells: ['a|b', 'c'] }] }, [
      { key: 'x', cells: ['a|b', 'c'] },
    ]).some((l) => l.includes('a\\|b'))
  );
  ck(
    'no output embeds a timestamp, a duration or a run id',
    !/\d{4}-\d{2}-\d{2}|\bms\b|run[ -]?id/i.test(render(P, P.rows('')).join('\n'))
  );

  // --- THE control this whole phase turns on: a count passes where a set fails. ---
  const before = Array.from({ length: 388 }, (_, i) => `gate-${String(i).padStart(3, '0')}`);
  const after = [...before.slice(88), ...Array.from({ length: 88 }, (_, i) => `new-${i}`)];
  const d = setDiff(before, after);
  ck(
    'a count floor of 300 PASSES over a tree that lost 88 of 388 rows',
    before.length >= 300 && after.length >= 300
  );
  ck('and count EQUALITY passes too, because 88 were swapped, not removed', d.countEqual);
  ck('but the SET diff names all 88 dropped rows', d.missing.length === 88, d.missing.slice(0, 3));
  ck('and reports the 88 additions separately', d.added.length === 88);

  // --- the union control: a provider that VANISHES must not be skipped ---
  const recorded = { gates: { rows: 2, keys: ['x', 'y'] }, gone: { rows: 1, keys: ['z'] } };
  const stillLive = { gates: { rows: 2, keys: ['x', 'y'] } };
  const verdicts = diffAll(recorded, stillLive);
  ck(
    'planted: a provider deleted from the code is still compared to its recorded set',
    verdicts.some((v) => v.id === 'gone' && v.gone && v.missing.join(',') === 'z'),
    verdicts
  );
  ck(
    'and a provider whose rows are unchanged is not accused',
    verdicts.some((v) => v.id === 'gates' && v.missing.length === 0)
  );

  // --- target discovery must not adopt a document that merely QUOTES the marker ---
  ck(
    'planted: a marker quoted inside prose or a table cell is NOT a marker',
    !OPEN_RE.test('| T-2 | scans for a `<!-- >>> gen-docs: fixture -->` marker | why |') &&
      !OPEN_RE.test('the opening form is <!-- >>> gen-docs: fixture --> and it opens a region')
  );
  ck(
    'and a real marker line, alone on its line, still IS one',
    OPEN_RE.test('<!-- >>> gen-docs: fixture -->')
  );
  ck(
    'discovery and parsing use the SAME predicate, so nothing is adopted then refused',
    targets(ROOT).every((f) => {
      const r = findRegions(fs.readFileSync(path.join(ROOT, f), 'utf-8'));
      return 'regions' in r && r.regions.length > 0;
    }),
    targets(ROOT)
  );
  {
    // Control for target discovery in a throwaway repo: an UNTRACKED marker file is a target, a gitignored one is not, and a tracked one still is.
    const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-docs-targets-'));
    // A hook run exports GIT_DIR/GIT_INDEX_FILE: left in place they would send the fixture's `git init/add` at the CALLER's repository. The control plants a decoy index to prove the fixture ignores them.
    const decoyIndex = path.join(repo, 'decoy-index');
    const gitEnv = ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE'];
    const savedEnv = gitEnv.map((k) => process.env[k]);
    process.env.GIT_INDEX_FILE = decoyIndex; // the simulated hook environment
    const hookEnv = { ...process.env };
    for (const k of gitEnv) delete process.env[k];
    try {
      const run = (...a: string[]): void => {
        execFileSync('git', ['-C', repo, ...a], { stdio: 'ignore' });
      };
      run('init', '-q');
      const marker = '<!-- >>> gen-docs: fixture -->\n<!-- <<< gen-docs: fixture -->\n';
      fs.writeFileSync(path.join(repo, '.gitignore'), 'ignored.md\n');
      fs.writeFileSync(path.join(repo, 'tracked.md'), marker);
      run('add', '.gitignore', 'tracked.md');
      fs.writeFileSync(path.join(repo, 'untracked.md'), marker);
      fs.writeFileSync(path.join(repo, 'ignored.md'), marker);
      const seen = targets(repo);
      ck(
        'planted: GIT_INDEX_FILE from a hook environment never reaches the fixture repository (the decoy index is not created)',
        hookEnv.GIT_INDEX_FILE === decoyIndex && !fs.existsSync(decoyIndex)
      );
      ck(
        'planted: an untracked marker file is discovered as a target, a tracked one still is, a gitignored one is not',
        seen.includes('untracked.md') &&
          seen.includes('tracked.md') &&
          !seen.includes('ignored.md'),
        seen
      );
    } finally {
      gitEnv.forEach((k, i) => {
        if (savedEnv[i] === undefined) delete process.env[k];
        else process.env[k] = savedEnv[i];
      });
      fs.rmSync(repo, { recursive: true, force: true });
    }
  }

  // --- the gate catalogue's source is a FILE now, so prove it refuses a broken one ---
  const refuses = (label: string, body: string | null): void => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-docs-lock-'));
    try {
      if (body !== null) {
        fs.mkdirSync(path.join(dir, path.dirname(GATES_LOCK)), { recursive: true });
        fs.writeFileSync(path.join(dir, GATES_LOCK), body);
      }
      let threw = false;
      try {
        readGatesLock(dir);
      } catch {
        threw = true;
      }
      ck(label, threw);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
  refuses('planted: a MISSING gates lock is refused, not rendered as an empty catalogue', null);
  refuses('planted: an EMPTY gates lock is refused', '[]\n');
  refuses('planted: a gates lock that is an object, not an array, is refused', '{}\n');
  refuses('planted: a gates lock entry with no id is refused', '[{"ci":{"kind":"step"}}]\n');
  refuses('planted: a gates lock entry with no ci.kind is refused', '[{"id":"check:x"}]\n');
  refuses('planted: a gates lock that is not JSON is refused', 'not json\n');
  ck(
    'and the real lock is accepted, so the refusals above are not refusing everything',
    readGatesLock(ROOT).length > 0
  );

  // --- the trace that holds every `inputs` declaration honest, and proof that it can fire ---
  const seams = diskSeams(ROOT);
  const sneaky: Provider = {
    ...P,
    rows: (root) => {
      fs.readFileSync(path.join(root, 'package.json'), 'utf-8');
      // Tracked-only on purpose: a planted undeclared listing for the trace control, not an input read.
      execFileSync('git', ['-C', root, 'ls-files', '-z', '--', '.ci/config'], {
        encoding: 'utf-8',
        maxBuffer: 256 * 1024 * 1024,
      });
      return [];
    },
  };
  const caught = undeclared(
    sneaky,
    traced(ROOT, () => sneaky.rows(ROOT)),
    seams
  );
  ck(
    'planted: a provider reading a file its inputs do not declare is caught by the trace',
    caught.includes('package.json'),
    caught.slice(0, 3)
  );
  ck(
    'planted: a provider listing the index outside its inputs is caught by the trace',
    caught.includes('.ci/config/env-manifest.json'),
    caught.slice(0, 3)
  );
  const viaProcess = traced(ROOT, () => execFileSync('git', ['-C', ROOT, 'rev-parse', 'HEAD']));
  ck(
    'planted: a process the trace cannot attribute is reported, never passed',
    [...viaProcess.unseen].some((u) => u.includes('rev-parse')),
    [...viaProcess.unseen]
  );
  const planted = traced(ROOT, () => fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8'), {
    'package.json': 'planted',
  });
  ck('planted content reaches the reader under trace', planted.value === 'planted');
  ck(
    'and the real reader is restored afterwards',
    fs.readFileSync(path.join(ROOT, 'package.json'), 'utf-8') !== 'planted'
  );
  const own = machinery(ROOT);
  ck(
    "the generator's machinery closure reaches both modules it imports",
    own.includes('scripts/gen/gen-docs.ts') &&
      own.includes('scripts/lib/doc-providers.ts') &&
      own.includes('scripts/lib/doc-regions.ts'),
    own
  );
  // The real policy provider with a `moves` that lies: it calls every edit inert. A probe line that adds a BLOCKER moves its `BLOCKER lines` cell, so the differential must report it. Policy rather than suppressions because it counts the same thing in 40 ms instead of 1.5 s.
  const real = providerById('policy') as Provider;
  const liar: Provider = { ...real, inputs: { scope: () => true, moves: () => false } };
  const lie = movesDifferential(
    ROOT,
    liar,
    traced(ROOT, () => liar.rows(ROOT)),
    1,
    BLOCKER_PROBE
  );
  ck(
    'planted: a `moves` that calls a row-moving edit inert is caught by the differential',
    lie.inert === 1 && lie.problems.length === 1,
    lie
  );

  ck(
    'planted: a provider with no `inputs` at all is refused by the trace check',
    undeclared(
      { ...P, inputs: undefined },
      traced(ROOT, () => []),
      seams
    ).length === 1
  );
  ck(
    'every registered provider declares its `inputs`',
    PROVIDERS.every((p) => p.inputs !== undefined),
    PROVIDERS.filter((p) => p.inputs === undefined).map((p) => p.id)
  );

  // --- `--could-affect`, the spawn guard's question (PLAN-experience-feedback P4), controls first ---
  // `--cached --others --exclude-standard`: an unstaged www page may carry a region, so the control's population includes it (same listing as listSubjects and expandGlobs).
  const www = execFileSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard', 'packages/www/src/**'],
    { cwd: ROOT, maxBuffer: 256 * 1024 * 1024 }
  )
    .toString('utf-8')
    .split('\0')
    .filter((f) => f !== '');
  ck(`could-affect: the www source tree is seen at all (${www.length} path(s))`, www.length > 100);
  // A www page MAY carry a region (the MCP tool tables of ai-agents-mcp.md do), and a writer owning that page is rightly told so. What must stay true is that NO PROVIDER READS the www tree: every www hit is a marker-bearing target, never an input or the machinery.
  const wwwHits = couldAffect(ROOT, www);
  // BLOCKER: json-inventory's namer corpus counts any non-prose file whose text writes a tracked `.json` path down, and two www files do: the translation-keys build plugin (commit 6d05d76939) reads each ancestor's `package.json` while walking up to the monorepo root, and the scenario-replay renderer (commit dcf65480a7) names `.ci/config/scenario-replay-not-shown.json` in its header comment. That is a true over-approximation (a wiring namer outranks a code one, so no row can move), not a provider reading the www tree. Fixing it at the root would mean teaching `namerText` to drop comments, which changes every provider row, so each entry is exempt by path, provider AND the json path it must still name, and the liveness control below proves the reason is still true.
  const WWW_KNOWN_NAMERS: ReadonlyMap<string, { provider: string; names: string }> = new Map([
    [
      'packages/www/src/plugins/translation-keys.mjs',
      { provider: 'json-inventory', names: 'package.json' },
    ],
    [
      'packages/www/src/components/scenario-replay/render.ts',
      { provider: 'json-inventory', names: '.ci/config/scenario-replay-not-shown.json' },
    ],
  ]);
  type NamerHit = { path: string; why: string; providers: string[] };
  const isKnownNamer = (h: NamerHit): boolean =>
    h.why === 'input' &&
    h.providers.length === 1 &&
    WWW_KNOWN_NAMERS.get(h.path)?.provider === h.providers[0];
  // The ONE filter the control and its plants both drive, so a plant fails if the filter stops using `isKnownNamer`. Generic over the fields it reads, so a plant needs no cast to the full hit type.
  const splitWwwHits = <H extends NamerHit>(hits: H[]): { nonTargets: H[]; exempt: H[] } => ({
    nonTargets: hits.filter((h) => h.why !== 'target' && !isKnownNamer(h)),
    exempt: hits.filter(isKnownNamer),
  });
  const { nonTargets: wwwNonTargets, exempt: wwwExempt } = splitWwwHits(wwwHits);
  ck(
    `control: an Owns of packages/www/src/** could move no provider (${wwwHits.length} region target(s) named, ${wwwExempt.length} named namer exemption(s) [${wwwExempt.map((h) => h.path).join(', ')}], ${wwwNonTargets.length} other hit(s))`,
    wwwNonTargets.length === 0,
    wwwNonTargets.slice(0, 6)
  );
  // Liveness and truth of the BLOCKER reason: each exemption must still be a real hit AND its file must still write the json path it is exempt for (the namer's own test is a text match over the whole file, so the check is the same text match). A stale or untrue entry fails here instead of silently widening the allowlist. The predicate takes the exempt hits and the file reader, so a plant drives it.
  const staleNamers = (exempt: NamerHit[], read: (rel: string) => string): string[] =>
    [...WWW_KNOWN_NAMERS]
      .filter(([k, v]) => !exempt.some((h) => h.path === k) || !read(k).includes(v.names))
      .map(([k]) => k);
  const readReal = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf-8');
  const wwwStale = staleNamers(wwwExempt, readReal);
  ck(
    `control: every WWW_KNOWN_NAMERS entry is still a live hit and still names its json path (${WWW_KNOWN_NAMERS.size} entr(ies))`,
    wwwStale.length === 0,
    wwwStale
  );
  // Planted: an entry whose file no longer names its json path, and an entry that is no longer a hit, are each reported; the real, live state reports none.
  const liveHits: NamerHit[] = [...WWW_KNOWN_NAMERS].map(([k, v]) => ({
    path: k,
    why: 'input',
    providers: [v.provider],
  }));
  const [firstKnown] = [...WWW_KNOWN_NAMERS.keys()];
  ck(
    'planted: the liveness predicate reports an entry whose file lost its json path, and one that stopped being a hit',
    staleNamers(liveHits, (rel) => [...WWW_KNOWN_NAMERS].map(([, v]) => v.names).join('\n') + rel)
      .length === 0 &&
      staleNamers(liveHits, () => 'no json path here').length === WWW_KNOWN_NAMERS.size &&
      staleNamers(
        liveHits.filter((h) => h.path !== firstKnown),
        (rel) => [...WWW_KNOWN_NAMERS].map(([, v]) => v.names).join('\n') + rel
      ).join() === firstKnown
  );
  // Planted, through the real filter: the same exemption fields, but a path outside the list, a second provider, and a non-input reason each stay in `nonTargets`, while the exact listed row leaves it.
  const plantHit = (path_: string, why: string, providers: string[]): (typeof wwwHits)[number] =>
    ({ path: path_, why, providers }) as (typeof wwwHits)[number];
  const wwwPlant = splitWwwHits([
    plantHit(`${WWW_FX}/lib/other.ts`, 'input', ['json-inventory']),
    plantHit('packages/www/src/plugins/translation-keys.mjs', 'input', ['json-inventory', 'gates']),
    plantHit('packages/www/src/plugins/translation-keys.mjs', 'machinery', ['json-inventory']),
    plantHit('packages/www/src/plugins/translation-keys.mjs', 'input', ['json-inventory']),
  ]);
  ck(
    'planted: the real filter keeps an unlisted, multi-provider or non-input www hit and exempts only the listed row',
    wwwPlant.nonTargets.length === 3 &&
      wwwPlant.exempt.length === 1 &&
      wwwPlant.exempt[0].path === 'packages/www/src/plugins/translation-keys.mjs'
  );
  const anyPath: Provider = { ...P, id: 'reads-everything', inputs: { scope: () => true } };
  ck(
    'planted: a provider scoped to every path makes that same www set fire',
    couldAffect(ROOT, www, [anyPath]).length === www.length
  );
  const globbed = execFileSync(
    process.execPath,
    [
      ...RESOLVE_FLAGS,
      path.join(ROOT, 'scripts/gen/gen-docs.ts'),
      '--could-affect',
      '.ci/config/env-manifes?.json',
    ],
    { cwd: ROOT }
  ).toString('utf-8');
  const globDoc = JSON.parse(globbed) as { affected: string[]; paths: number };
  ck(
    'the CLI expands a glob: a pattern naming the env manifest reaches the env-manifest provider',
    globDoc.paths === 1 && globDoc.affected.includes('env-manifest'),
    globDoc
  );
  const bracketed = JSON.parse(
    execFileSync(
      process.execPath,
      [
        ...RESOLVE_FLAGS,
        path.join(ROOT, 'scripts/gen/gen-docs.ts'),
        '--could-affect',
        'packages/www/src/pages/[lang]/blog/[slug].astro',
      ],
      { cwd: ROOT }
    ).toString('utf-8')
  ) as { paths: number };
  ck(
    'the CLI keeps a bracketed literal path as that path, not a character class',
    bracketed.paths === 1,
    bracketed
  );
  const untracked = path.join(ROOT, 'scripts/gen/.selftest-untracked-probe.json');
  fs.writeFileSync(untracked, '{}');
  try {
    const un = JSON.parse(
      execFileSync(
        process.execPath,
        [
          ...RESOLVE_FLAGS,
          path.join(ROOT, 'scripts/gen/gen-docs.ts'),
          '--could-affect',
          'scripts/gen/.selftest-untracked-prob?.json',
        ],
        { cwd: ROOT }
      ).toString('utf-8')
    ) as { paths: number };
    ck('the CLI expands a glob over a not-yet-added file like a literal one', un.paths === 1, un);
  } finally {
    fs.rmSync(untracked, { force: true });
  }
  // Reggate debt 890ef66d3353: an untracked markdown page under the www tree is named by the could-affect answer as a target, so a writer owning it is told, and the answer comes from the working tree, not the tracked set alone.
  const wwwProbe = path.join(ROOT, `${WWW_FX}/.selftest-untracked-www-probe.md`);
  fs.writeFileSync(
    wwwProbe,
    '<!-- >>> gen-docs: selftest-probe -->\n<!-- <<< gen-docs: selftest-probe -->\n'
  );
  try {
    const wp = JSON.parse(
      execFileSync(
        process.execPath,
        [
          ...RESOLVE_FLAGS,
          path.join(ROOT, 'scripts/gen/gen-docs.ts'),
          '--could-affect',
          `${WWW_FX}/.selftest-untracked-www-prob?.md`,
        ],
        { cwd: ROOT }
      ).toString('utf-8')
    ) as { paths: number; targets: string[] };
    ck(
      'the could-affect answer names an untracked www markdown page as a target',
      wp.paths === 1 && wp.targets.includes(`${WWW_FX}/.selftest-untracked-www-probe.md`),
      wp
    );
    const beside = build(ROOT);
    ck(
      'CONTROL: a check that runs while the selftest page lies in the tree neither reads nor judges it',
      targets(ROOT).some(isSelftestProbe) &&
        ('errors' in beside
          ? !beside.errors.some((e) => e.includes('.selftest-untracked-'))
          : !beside.rendered.some((x) => isSelftestProbe(x.file))),
      'errors' in beside ? beside.errors : beside.rendered.length
    );
  } finally {
    fs.rmSync(wwwProbe, { force: true });
  }
  // Review 1922eaad.1: the name alone is no way out of the check, a page of that name in the index is judged like any other.
  const namedTree = fs.mkdtempSync(path.join(os.tmpdir(), 'gen-docs-named-'));
  try {
    execFileSync('git', ['init', '-q', namedTree]);
    fs.writeFileSync(
      path.join(namedTree, '.selftest-untracked-x.md'),
      '<!-- >>> gen-docs: x -->\n'
    );
    const untrackedOne = build(namedTree);
    execFileSync('git', ['-C', namedTree, 'add', '.selftest-untracked-x.md']);
    const trackedOne = build(namedTree);
    ck(
      'CONTROL: a page of that name is left out only while it is not in the index',
      !('errors' in untrackedOne) && 'errors' in trackedOne,
      trackedOne
    );
  } finally {
    fs.rmSync(namedTree, { recursive: true, force: true });
  }
  // An untracked provider input is named in a note and never turns `--check` red (finding 28650e21, revised 2026-11-29).
  // Judged against an unplanted run of the same tree, not against a clean one: a region another commit left stale is the doc-tables leg's finding, and reading it here as the plant's drift failed this control on every drifted tree (2026-12-03, c20c21f0c0 left two regions stale).
  // Review 08861a0c.1: a plant that moves what an already-stale region derives to leaves the DRIFT file lines alone and changes only the derived line, so the comparison must read the derived lines too.
  const staleBefore =
    'DRIFT a.md first differs at line 3\n       on disk:  "x"\n       derived:  "y"\n';
  const staleAfter =
    'DRIFT a.md first differs at line 3\n       on disk:  "x"\n       derived:  "z"\n';
  ck(
    'CONTROL: the drift comparison tells apart a plant that changes an already-stale region',
    driftLines(staleBefore) !== driftLines(staleAfter) &&
      driftLines(staleBefore) === driftLines(staleBefore),
    { before: driftLines(staleBefore), after: driftLines(staleAfter) }
  );
  const unplanted = spawnSync(
    process.execPath,
    [...RESOLVE_FLAGS, path.join(ROOT, 'scripts/gen/gen-docs.ts'), '--check'],
    { cwd: ROOT, encoding: 'utf-8' }
  );
  const plant = path.join(
    ROOT,
    '.claude/rediacc_hooks/tests/guard_cases/zz_selftest_plant_probe.py'
  );
  fs.writeFileSync(plant, 'x = 1\n');
  try {
    const planted = spawnSync(
      process.execPath,
      [...RESOLVE_FLAGS, path.join(ROOT, 'scripts/gen/gen-docs.ts'), '--check'],
      {
        cwd: ROOT,
        encoding: 'utf-8',
      }
    );
    ck(
      'CONTROL: an untracked provider input is named in the note and not judged as drift',
      planted.status === unplanted.status &&
        planted.stdout.includes('untracked provider input(s) would move') &&
        driftLines(planted.stderr) === driftLines(unplanted.stderr),
      {
        status: planted.status,
        unplantedStatus: unplanted.status,
        stderr: planted.stderr.slice(0, 300),
      }
    );
    // Review 12ddf0a9.1: a copy that throws removes the temp directory and puts GIT_INDEX_FILE back; without the cleanup the directory is left behind.
    const tmpDirs = (): string[] =>
      fs.readdirSync(os.tmpdir()).filter((n) => n.startsWith('gen-docs-index-'));
    const dirsBefore = new Set(tmpDirs());
    const indexBefore = process.env.GIT_INDEX_FILE;
    let threw = false;
    try {
      viewUntrackedInputsAsStaged(ROOT, () => {
        throw new Error('selftest: forced copy failure');
      });
    } catch {
      threw = true;
    }
    ck(
      'CONTROL: a failing index copy rethrows, leaves no gen-docs-index directory and restores GIT_INDEX_FILE',
      threw &&
        tmpDirs().every((n) => dirsBefore.has(n)) &&
        process.env.GIT_INDEX_FILE === indexBefore,
      { threw, leaked: tmpDirs().filter((n) => !dirsBefore.has(n)) }
    );
    // Review 7e682a29.2: the note counts what any untracked input would move, so the planted file itself is shown to be the one the view stages (the printed list is cut at five).
    const view = viewUntrackedInputsAsStaged(ROOT);
    view.restore();
    ck(
      'CONTROL: the untracked-input view stages the planted file, not just some other untracked input',
      view.staged.includes('.claude/rediacc_hooks/tests/guard_cases/zz_selftest_plant_probe.py'),
      view.staged
    );
    // 2026-12-25: a test's probe file went between the listing and the `git add`, and the full check was red. The copy seam runs in between, so it can take a second planted file away.
    const gone = path.join(
      ROOT,
      '.claude/rediacc_hooks/tests/guard_cases/zz_selftest_gone_probe.py'
    );
    fs.writeFileSync(gone, '# planted by the gen-docs selftest, gone before it is staged\n');
    let without: { staged: string[]; restore: () => void } | undefined;
    let refusal = '';
    try {
      without = viewUntrackedInputsAsStaged(ROOT, (from, to) => {
        fs.copyFileSync(from, to);
        fs.rmSync(gone, { force: true });
      });
    } catch (err) {
      refusal = (err as Error).message;
    } finally {
      fs.rmSync(gone, { force: true });
      without?.restore();
    }
    ck(
      'an untracked input that vanishes before it is staged is left out, and the others still count',
      without !== undefined &&
        !without.staged.some((f) => f.endsWith('zz_selftest_gone_probe.py')) &&
        without.staged.some((f) => f.endsWith('zz_selftest_plant_probe.py')),
      refusal === '' ? without?.staged : refusal
    );
    // Review 002e779c.1 / 4c5449ca.1: `--write` judges the committed tree too. Had it judged the plant, its rows would differ from the ones `--check` just accepted and it would print `wrote`.
    // Only over a tree `--check` accepted: on a drifted one `--write` would legitimately write, and a selftest must not rewrite documents to find that out.
    if (planted.status === 0) {
      // A regressed writer must not leave the committed documents rewritten by a selftest (review 12ddf0a9.2): every markdown file is read first and put back when `--write` changed it, and the control then fails.
      const docs = new Map<string, Buffer>();
      for (const f of execFileSync('git', ['-C', ROOT, 'ls-files', '-z', '--', '*.md'], {
        encoding: 'utf-8',
        maxBuffer: 64 * 1024 * 1024,
      })
        .split('\0')
        .filter((f) => f !== ''))
        docs.set(f, fs.readFileSync(path.join(ROOT, f)));
      const written = spawnSync(
        process.execPath,
        [...RESOLVE_FLAGS, path.join(ROOT, 'scripts/gen/gen-docs.ts'), '--write'],
        { cwd: ROOT, encoding: 'utf-8' }
      );
      const changed: string[] = [];
      for (const [f, bytes] of docs) {
        const now = fs.readFileSync(path.join(ROOT, f));
        if (!now.equals(bytes)) {
          fs.writeFileSync(path.join(ROOT, f), bytes);
          changed.push(f);
        }
      }
      ck(
        'CONTROL: --write does not rewrite a region for an untracked provider input',
        written.status === 0 && !written.stdout.includes('wrote') && changed.length === 0,
        { status: written.status, stdout: written.stdout.slice(0, 300), restored: changed }
      );
    }
  } finally {
    fs.rmSync(plant, { force: true });
  }
  // The zero-hit branch: a glob matching nothing names itself on stderr, and with no other path the answer is refused (64), never an empty verdict.
  const zero = spawnSync(
    process.execPath,
    [
      ...RESOLVE_FLAGS,
      path.join(ROOT, 'scripts/gen/gen-docs.ts'),
      '--could-affect',
      'scripts/gen/no-such-fil?.json',
    ],
    { cwd: ROOT, encoding: 'utf-8' }
  );
  ck(
    'the CLI names a glob that matches no file and refuses to answer over nothing',
    zero.status === 64 &&
      zero.stderr.includes(
        'the glob scripts/gen/no-such-fil?.json matches no tracked or untracked file'
      ) &&
      zero.stdout === '',
    { status: zero.status, stderr: zero.stderr, stdout: zero.stdout }
  );
  const env = couldAffect(ROOT, ['.ci/config/env-manifest.json']);
  ck(
    'the env manifest could move the env-manifest provider',
    env.length === 1 && env[0]?.why === 'input' && env[0].providers.includes('env-manifest'),
    env
  );
  // The MCP tool tables: the sentence cut and the remote/local split (review dc9a49b0.3).
  ck(
    'firstSentence cuts at a sentence end before an upper-case letter, keeps `e.g. foo` and `0.5 s` whole, and returns a text with no break unchanged',
    firstSentence('Runs a job. Then waits.') === 'Runs a job.' &&
      firstSentence('Waits up to 0.5 s, e.g. for a lock. More.') ===
        'Waits up to 0.5 s, e.g. for a lock.' &&
      firstSentence('no sentence break here') === 'no sentence break here' &&
      firstSentence('Is it? Yes.') === 'Is it?',
    firstSentence('Waits up to 0.5 s, e.g. for a lock. More.')
  );
  {
    const registry = readMcpRegistryTools(ROOT);
    const remote = mcpToolsProvider.rows(ROOT).map((r) => r.key);
    const local = mcpToolsLocalProvider.rows(ROOT).map((r) => r.key);
    ck(
      'the remote and local MCP tool tables partition the registry: no tool in both, none dropped, local rows are the local surface',
      remote.length + local.length === registry.length &&
        !remote.some((k) => local.includes(k)) &&
        local.length === registry.filter((t) => t.surface === 'local').length &&
        local.length > 0 &&
        remote.length > 0,
      { remote: remote.length, local: local.length, registry: registry.length }
    );
  }
  const self = couldAffect(ROOT, ['scripts/lib/doc-providers.ts']);
  ck(
    "the generator's own module could move every provider",
    self[0]?.why === 'machinery' && self[0].providers.length === PROVIDERS.length,
    self
  );
  const target = couldAffect(ROOT, ['scripts/data/doc-registry.md']);
  ck('a document carrying a region is named as a target', target[0]?.why === 'target', target);
  // `could` is a declaration, so it is held to the rows: every file json-inventory names today must answer true.
  const inv = providerById('json-inventory');
  const named = new Set<string>();
  for (const r of inv?.rows(ROOT) ?? []) {
    named.add(r.key);
    const m = /`([^`]+)`/.exec(r.cells[2] ?? '');
    if (m) named.add(m[1] as string);
  }
  const unnamed = [...named].filter(
    (f) => !couldAffect(ROOT, [f]).some((h) => h.providers.includes('json-inventory'))
  );
  ck(
    `every file json-inventory's rows name today could move it (${named.size} file(s))`,
    inv !== undefined && named.size > 0 && unnamed.length === 0,
    unnamed.slice(0, 8)
  );
  const someNamer = [...named].find((f) => !f.endsWith('.json') && !f.endsWith('.jsonc'));
  const deaf: Provider | undefined =
    inv?.inputs === undefined
      ? undefined
      : { ...inv, inputs: { ...inv.inputs, could: () => false } };
  ck(
    'planted: a `could` answering false drops a real namer, which the check above would name',
    deaf !== undefined &&
      someNamer !== undefined &&
      couldAffect(ROOT, [someNamer], [deaf]).length === 0,
    someNamer
  );

  // --- every provider must actually see the tree ---
  for (const p of PROVIDERS) {
    const t = traced(ROOT, () => p.rows(ROOT));
    const rows = t.value;
    const out = undeclared(p, t, seams);
    ck(
      `provider "${p.id}" reads nothing outside its declared inputs (${new Set([...t.read, ...t.listed]).size} path(s) traced)`,
      out.length === 0 && t.read.size + t.listed.size > 0,
      out.slice(0, 10)
    );
    ck(`provider "${p.id}" is not vacuous (${rows.length} rows)`, rows.length > 0);
    ck(`provider "${p.id}" has unique keys`, new Set(rows.map((r) => r.key)).size === rows.length);
    ck(
      `provider "${p.id}" is stable across two calls`,
      JSON.stringify(p.rows(ROOT)) === JSON.stringify(rows)
    );
  }

  console.log(bad === 0 ? `${GREEN}selftest: all controls fired${NC}` : `${RED}${bad} failed${NC}`);
  return bad;
}

/* ------------------------------------------------------------------- main */

function main(argv: string[]): number {
  if (argv.includes('--write') && Object.keys(OVERRIDES).length > 0) {
    // GEN_DOCS_OVERRIDE_FILE exists to fake a target's CURRENT bytes for verify; combined with `--write` it would fake the "before" half of a real file and then write the DERIVED half over it for real, which is the opposite of what a read-only test override is for. Refuse rather than silently doing the one thing it must never do.
    console.error(
      `${RED}✗${NC} GEN_DOCS_OVERRIDE_FILE is set; refusing --write (it exists for verify only).`
    );
    return 1;
  }
  if (argv.includes('--selftest')) return selftest() === 0 ? 0 : 1;
  if (argv.includes('--affected')) return affected();
  if (argv.includes('--could-affect')) return couldAffectMain(argv);
  if (argv.includes('--check-inputs')) return checkInputs(ROOT);
  if (argv.includes('--re-record')) {
    const at = argv.indexOf('--re-record');
    const w = argv.indexOf('--why');
    return reRecordProvider(ROOT, argv[at + 1] ?? '', w >= 0 ? (argv[w + 1] ?? '') : '');
  }
  if (argv.includes('--snapshot')) return writeSnapshot(ROOT, argv.includes('--force'));
  if (argv.includes('--diff-snapshot')) return diffSnapshot(ROOT);

  if (argv.includes('--list')) {
    // A provider that yields nothing is a BROKEN provider, not an empty subject. Every one of the four scans a part of the tree that cannot legitimately be empty: a repository with no gates, no hooks, no BLOCKER mechanism and no `.ci` directory is not this repository. So `--list` reporting `gates 0` and exiting 0 would be a green that means the opposite of what it says, which is
    // the whole shape TRAPS.md is about. Refuse instead.
    let vacuous = 0;
    for (const p of PROVIDERS) {
      const rows = p.rows(ROOT);
      console.log(`${p.id}\t${rows.length}\t${p.scans}`);
      if (rows.length === 0) {
        vacuous += 1;
        console.error(
          `  ${RED}VACUOUS:${NC} provider "${p.id}" scanned the tree and found nothing`
        );
      }
      for (const m of p.missing?.(ROOT) ?? []) {
        console.error(`  ${RED}in the index, absent from the worktree:${NC} ${m}`);
      }
    }
    return vacuous === 0 ? 0 : 1;
  }

  // Untracked provider inputs are NAMED, never judged: the verdict is the committed tree's (what the commit hook re-derives), and another session's untracked file must not turn a check or a write red (2026-11-29: two untracked .ci/config baselines made it 83 vs 81, and test_gate_docs_gen asserts an untracked file under a provider scope is not drift).
  // The note says what would drift once staged.
  const view = viewUntrackedInputsAsStaged(ROOT);
  view.restore();
  if (view.staged.length > 0) {
    console.log(
      `note: ${view.staged.length} untracked provider input(s) would move a generated region once staged (not judged here): ${view.staged.slice(0, 5).join(', ')}${view.staged.length > 5 ? ', ...' : ''}`
    );
  }
  const built = build(ROOT);
  if ('errors' in built) {
    for (const e of built.errors) console.error(`${RED}✗${NC} ${e}`);
    return 1;
  }
  if (built.rendered.length === 0) {
    // A generator with nothing to generate reports success it never earned. Refuse.
    console.error(`${RED}✗${NC} no document carries a \`>>> gen-docs:\` marker.`);
    console.error('  Nothing was checked, so a pass here would mean nothing.');
    return 1;
  }

  const write = argv.includes('--write');
  const drifted: string[] = [];
  for (const r of built.rendered) {
    if (r.next === r.current) {
      if (!write) console.log(`${GREEN}ok${NC}   ${r.file} (${r.providers.join(', ')})`);
      continue;
    }
    if (write) {
      fs.writeFileSync(path.join(ROOT, r.file), r.next);
      console.log(`${GREEN}wrote${NC} ${r.file} (${r.providers.join(', ')})`);
      continue;
    }
    drifted.push(r.file);
    const cur = r.current.split('\n');
    const nxt = r.next.split('\n');
    const i = cur.findIndex((l, n) => l !== nxt[n]);
    console.error(`${RED}DRIFT${NC} ${r.file} first differs at line ${i + 1}`);
    console.error(`       on disk:  ${JSON.stringify(cur[i] ?? '(end of file)')}`);
    console.error(`       derived:  ${JSON.stringify(nxt[i] ?? '(end of file)')}`);
  }
  if (drifted.length > 0) {
    console.error(
      `\n${RED}${drifted.length} file(s) drifted.${NC} Run: npx tsx scripts/gen/gen-docs.ts --write`
    );
    return 1;
  }
  return 0;
}

process.exit(main(process.argv.slice(2)));
