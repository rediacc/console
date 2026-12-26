/**
 * check:ci-import-order -- every import block is in the order biome's organizeImports action writes.
 *
 * WHY THIS GATE EXISTS. `biome.json` turns the `source/organizeImports` assist action on, but the assist
 * is not a lint rule: `biome lint` never runs it, and `biome format` does not either. No script ran
 * `biome check`, so a misordered import block went unreported until someone ran `fix:imports` by hand
 * (measured 2026-12-07: 134 files carried one). This gate runs ONLY that action over the whole tree and
 * is red on any file it would rewrite.
 *
 * THE RULE. `biome check --only=source/organizeImports .` reports no `assist/source/organizeImports`
 * diagnostic. The repair is `biome check --only=source/organizeImports --write -- <file>`, named files
 * only (a bare `--write` over the tree is an operator decision).
 *
 * EXEMPTIONS ARE LISTED, NOT INFERRED (review bc52d577.2). `--only=source/organizeImports` forces the action
 * on every file, so the gate honours biome.json's organizeImports-off overrides itself. biome.json is a file any
 * PR edits, so an override alone would let one line remove files from this gate with no reason anywhere. An
 * override counts only when its include string is in .ci/policy/import-order-exemptions.json with a reason that
 * passes the BLOCKER quality rules (docs/agent-reference/suppressions.md). The gate is red on an unlisted off
 * override, on an entry with a missing or low-effort reason, on an entry no off override answers to, and on a
 * DEAD entry whose glob reaches no path (a reason that is no longer true about anything). A committed
 * reasoned list rather than a shrink-only count, because a count only bounds the total: swapping one exempted
 * glob for another keeps it level and carries no reason for the new one.
 *
 * THE CONTROL. `--selftest` writes a misordered and an ordered block into a scratch directory with its own
 * minimal biome config and requires the first to be reported and the second not; it then drives the exemption
 * judgment both ways (unlisted override red, listed with a reason green, listed without one red, stale entry
 * red) and requires a listed glob-form override to exempt its file in a real biome scan. The scan itself refuses
 * to pass when biome checked fewer than MIN_FILES files, so an empty or moved include set is not a clean tree.
 *
 * THE SCAN RUNS IN A STAGED COPY. Run in the repository, biome's project scanner (switched on by the type-aware
 * lint rules of biome.json, whatever `--only` says) opened every ignored build output, `agent/**` and `.ci/cache`
 * and took 2.9 GB to judge import order, which needs none of it; `--linter-enabled=false` does not stop it. So the
 * gate copies what biome.json's `files.includes` can reach, as git sees it (tracked plus untracked and not
 * ignored), with every `.gitignore` that governs it, into a temp dir, and runs the same biome there under the same
 * config minus its lint rules, plugins and formatter (`stagedConfig`). The copy is a SUPERSET by root and extension; biome's
 * own include, ignore and size rules still pick the files, so the judged set is the one a scan in place judges
 * (2026-12-23: 8,244 files both ways). The selftest plants a tracked, an untracked, an ignored and an excluded file.
 *
 * ---- gate ----
 * step: Import order
 * needs: node
 * lane: quality-code
 * selftest: true
 * why: biome's organizeImports assist runs in no script, so misordered imports were never reported
 * ---- end gate ----
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validateBlockerQuality } from '../lib/blocker-validator.js';
import { dispatchSelftest, selftestFailer } from '../lib/controls.js';
import { isEntryPoint } from '../lib/entry-point.js';
import { policyPath } from '../lib/policy-paths.js';
import { removeTree, runDir } from '../lib/runtmp.js';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const BIOME = path.join(ROOT, 'node_modules', '.bin', 'biome');
const CATEGORY = 'assist/source/organizeImports';
/** Anti-vacuity floor: biome's include set covers about 7,000 files today. */
const MIN_FILES = 1000;
const EXEMPTIONS_PATH = policyPath('import-order-exemptions.json', ROOT);
const EXEMPTIONS_REL = path.relative(ROOT, EXEMPTIONS_PATH).split(path.sep).join('/');
const byCodeUnit = (a: string, b: string) => Number(a > b) - Number(a < b);

interface Diagnostic {
  category?: string;
  location?: { path?: string | { file?: string } };
}
interface Report {
  summary?: { unchanged?: number; errors?: number };
  diagnostics?: Diagnostic[];
}

export interface Verdict {
  files: string[];
  checked: number;
}

function diagnosticPath(d: Diagnostic): string {
  const p = d.location?.path;
  if (typeof p === 'string') return p;
  return p?.file ?? '(unknown file)';
}

interface BiomeOverride {
  includes?: string[];
  assist?: {
    enabled?: boolean;
    actions?: { source?: { organizeImports?: string | { level?: string } } };
  };
}

/** Whether an override turns organizeImports off for its files, by any of the three spellings the biome schema allows: `{ level: 'off' }`, the plain string `'off'`, or `assist.enabled: false` (review f43c7921.2). */
function overrideTurnsOff(o: BiomeOverride): boolean {
  if (o.assist?.enabled === false) return true;
  const org = o.assist?.actions?.source?.organizeImports;
  return (typeof org === 'string' ? org : org?.level) === 'off';
}

/** The include strings (biome globs, or plain paths) a biome config turns organizeImports off for. `--only=source/organizeImports` forces the action on every file and ignores those overrides, so the gate must honour them itself (persist-unification.test.ts keeps its config-redirect import first on purpose; review 6b2e53f5.1). Only an include listed in the exemptions file is honoured; see judgeExemptions. */
export function organizeImportsOff(config: { overrides?: BiomeOverride[] }): Set<string> {
  const off = new Set<string>();
  for (const o of config.overrides ?? []) {
    if (!overrideTurnsOff(o)) continue;
    for (const inc of o.includes ?? []) off.add(inc);
  }
  return off;
}

export interface ExemptionEntry {
  include?: unknown;
  reason?: unknown;
}
export interface ExemptionList {
  exempt?: ExemptionEntry[];
}
export interface ExemptionJudgment {
  /** Off overrides that are listed with an acceptable reason: the only ones the scan honours. */
  honoured: Set<string>;
  /** Each a full, actionable failure line. Any entry here makes the gate red. */
  problems: string[];
}

/** Check biome.json's organizeImports-off overrides against the committed list, in both directions. `reasonProblem` returns null for an acceptable reason, else why not; the default is the shared BLOCKER quality rules. */
export function judgeExemptions(
  off: Set<string>,
  list: ExemptionList,
  reasonProblem: (include: string, reason: string) => string | null = (inc, r) =>
    validateBlockerQuality(inc, r, EXEMPTIONS_REL)?.message ?? null
): ExemptionJudgment {
  const honoured = new Set<string>();
  const problems: string[] = [];
  const listed = new Map<string, string>();
  for (const [i, e] of (list.exempt ?? []).entries()) {
    if (typeof e.include !== 'string' || e.include === '') {
      problems.push(`${EXEMPTIONS_REL}: entry ${i} has no include string`);
      continue;
    }
    if (listed.has(e.include)) {
      problems.push(`${EXEMPTIONS_REL}: "${e.include}" is listed twice; keep one entry`);
      continue;
    }
    listed.set(e.include, typeof e.reason === 'string' ? e.reason.trim() : '');
  }
  for (const inc of [...off].sort(byCodeUnit)) {
    const reason = listed.get(inc);
    if (reason === undefined) {
      problems.push(
        `biome.json turns organizeImports off for "${inc}", which ${EXEMPTIONS_REL} does not list. ` +
          'An override alone exempts nothing: fix the import order and drop the override, or add an entry with the include and a reason that names why the order must differ.'
      );
      continue;
    }
    if (reason === '') {
      problems.push(
        `${EXEMPTIONS_REL}: "${inc}" carries no reason. Every exemption names why its import order must differ.`
      );
      continue;
    }
    const bad = reasonProblem(inc, reason);
    if (bad !== null) {
      problems.push(bad);
      continue;
    }
    honoured.add(inc);
  }
  for (const inc of [...listed.keys()].sort(byCodeUnit)) {
    if (!off.has(inc))
      problems.push(
        `${EXEMPTIONS_REL}: "${inc}" is listed, but no biome.json override turns organizeImports off for it. Delete the entry.`
      );
  }
  return { honoured, problems };
}

/** True when `file` (repo-relative, forward slashes) matches any of the include globs. biome resolves includes against the config root, as path.matchesGlob does against the same relative path. */
export function exemptByGlob(file: string, includes: Set<string>): boolean {
  for (const inc of includes) if (inc === file || path.matchesGlob(file, inc)) return true;
  return false;
}

/** The leading path of a glob before its first wildcard segment: the directory (or file) that must exist for the glob to reach anything. */
export function globRoot(include: string): string {
  const segs = include.split('/');
  const cut = segs.findIndex((s) => /[*?[{]/.test(s));
  return (cut < 0 ? segs : segs.slice(0, cut)).join('/');
}

/** The honoured includes whose literal root does not exist, so the exemption covers nothing and its reason is about nothing. */
export function deadIncludes(honoured: Set<string>, exists: (rel: string) => boolean): string[] {
  return [...honoured].filter((inc) => !exists(globRoot(inc))).sort(byCodeUnit);
}

/** The files a biome JSON report names for a misordered import block, leaving out those an honoured include glob covers. */
export function misordered(report: Report, honoured: Set<string> = new Set()): Verdict {
  const files = (report.diagnostics ?? [])
    .filter((d) => d.category === CATEGORY)
    .map(diagnosticPath)
    .filter((f) => !exemptByGlob(f, honoured))
    .sort(byCodeUnit);
  const checked = (report.summary?.unchanged ?? 0) + (report.summary?.errors ?? 0);
  return { files, checked };
}

/** A missing biome binary is a loud failure with the fix in the message, never a spawn stack trace. */
export function biomeMissingMessage(biome: string, exists: boolean): string | null {
  return exists
    ? null
    : `✗ biome is not installed at ${biome}; the gate cannot judge import order without it. Fix: npm install && npm run install:natives`;
}

/** Thrown by runBiome when the binary is absent, so main prints it and exits 1 and the selftest can drive the real guard (review 7209e071.1). */
export class BiomeMissing extends Error {}

/** `biome` is injectable only so the selftest can point the real guard at a missing binary; every gate run uses BIOME. */
export function runBiome(cwd: string, args: string[], biome: string = BIOME): Report {
  const missing = biomeMissingMessage(biome, fs.existsSync(biome));
  if (missing) throw new BiomeMissing(missing);
  const res = spawnSync(
    biome,
    [
      'check',
      '--only=source/organizeImports',
      '--reporter=json',
      '--max-diagnostics=none',
      ...args,
    ],
    { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  );
  if (res.error) throw res.error;
  try {
    return JSON.parse(res.stdout) as Report;
  } catch {
    throw new Error(
      `biome printed no JSON report (rc ${res.status}): ${(res.stderr || res.stdout).slice(0, 400)}`
    );
  }
}

/** One place biome.json's `files.includes` reaches: the literal leading path of a positive glob and the extension its last segment ends in ('' for any file). */
export interface IncludeScope {
  root: string;
  ext: string;
}

/** The scopes of the positive includes. Negations are left to biome: a scope only ever widens what is staged. */
export function includeScopes(includes: readonly string[]): IncludeScope[] {
  return includes
    .filter((inc) => !inc.startsWith('!'))
    .map((inc) => ({ root: globRoot(inc), ext: path.posix.extname(inc) }));
}

const under = (file: string, root: string): boolean =>
  root === '' || file === root || file.startsWith(`${root}/`);

export function inScopes(file: string, scopes: readonly IncludeScope[]): boolean {
  return scopes.some((s) => under(file, s.root) && file.endsWith(s.ext));
}

type BiomeConfig = Record<string, unknown> & {
  files?: { includes?: string[] };
  overrides?: Record<string, unknown>[];
};

/** The repository's config without what only the linter and the formatter read. Everything that decides which files are judged or how imports are sorted (`files`, `vcs`, `assist`, the parsers, the override includes) stays as written. */
export function stagedConfig(config: BiomeConfig): BiomeConfig {
  const { plugins: _plugins, linter: _linter, formatter: _formatter, ...rest } = config;
  return {
    ...rest,
    linter: { enabled: false },
    formatter: { enabled: false },
    overrides: (config.overrides ?? []).map(({ plugins: _p, linter: _l, ...o }) => o),
  };
}

/** The files git sees under `dir` (tracked, plus untracked and not ignored by a .gitignore), relative to `dir`. Run inside `dir`, so a submodule lists its own files. */
function gitVisible(dir: string): string[] {
  const res = spawnSync(
    'git',
    // `-- .` changes nothing git prints; it names the scan's extent, so path-trace.ts folds it to this directory and not to the whole tracked name set.
    ['ls-files', '-z', '--cached', '--others', '--exclude-per-directory=.gitignore', '--', '.'],
    { cwd: dir, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  );
  if (res.error) throw res.error;
  if (res.status !== 0)
    throw new Error(
      `git ls-files in ${dir} exited ${res.status}; the gate cannot see the tree: ${res.stderr.trim()}`
    );
  return [...new Set(res.stdout.split('\0').filter(Boolean))];
}

/** Every directory above `rel`, the repository root ('') included. */
function ancestors(rel: string): string[] {
  const out: string[] = [];
  for (let d = path.posix.dirname(rel); d !== '.'; d = path.posix.dirname(d)) out.push(d);
  return [...out, ''];
}

/** Copy what the config's includes can reach, the ignore files that govern it and the staged config into `dest`; returns the number of candidate files. A listed file that is gone from disk, and anything that is not a regular file, is left out, as a scan in place leaves it out. */
export function stageTree(root: string, config: BiomeConfig, dest: string): number {
  const scopes = includeScopes(config.files?.includes ?? []);
  const roots = [...new Set(scopes.map((s) => s.root))].filter(
    (r, _i, all) => !all.some((o) => o !== r && under(r, o))
  );
  const made = new Set<string>();
  const copy = (rel: string): boolean => {
    const from = path.join(root, rel);
    if (!fs.lstatSync(from, { throwIfNoEntry: false })?.isFile()) return false;
    const to = path.join(dest, rel);
    const dir = path.dirname(to);
    if (!made.has(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      made.add(dir);
    }
    fs.copyFileSync(from, to, fs.constants.COPYFILE_FICLONE);
    return true;
  };
  let staged = 0;
  for (const dir of new Set(roots.flatMap(ancestors))) copy(path.posix.join(dir, '.gitignore'));
  for (const r of roots) {
    const stat = fs.statSync(path.join(root, r), { throwIfNoEntry: false });
    if (stat?.isDirectory()) {
      for (const name of gitVisible(path.join(root, r))) {
        const rel = path.posix.join(r, name);
        if (path.posix.basename(rel) === '.gitignore') copy(rel);
        else if (inScopes(rel, scopes) && copy(rel)) staged++;
      }
    } else if (stat !== undefined && copy(r)) staged++;
  }
  fs.writeFileSync(path.join(dest, 'biome.json'), JSON.stringify(stagedConfig(config)));
  return staged;
}

/** Judge the tree at `root` in a staged copy, removed afterwards. */
export function scanTree(root: string): { report: Report; staged: number } {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'biome.json'), 'utf8')) as BiomeConfig;
  const dest = runDir('import-order-');
  try {
    const staged = stageTree(root, config, dest);
    return { report: runBiome(dest, ['.']), staged };
  } finally {
    removeTree(dest);
  }
}

/** The staged scan against a planted repository: it reports a misordered file git tracks and one it does not track yet, and never an ignored, an excluded or an out-of-scope one. */
function stagedScanControl(tmp: string, fail: (m: string) => void): void {
  const repo = path.join(tmp, 'repo');
  const bad = "import { b } from './b';\nimport fs from 'node:fs';\n\nconsole.log(fs, b);\n";
  const write = (rel: string, text: string) => {
    fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true });
    fs.writeFileSync(path.join(repo, rel), text);
  };
  write('.gitignore', 'dist/\n');
  write('src/.gitignore', '*.local.ts\n');
  write('src/tracked.ts', bad);
  write('src/ordered.ts', "import fs from 'node:fs';\n\nconsole.log(fs);\n");
  write('src/dist/built.ts', bad);
  write('src/scratch.local.ts', bad);
  write('src/kept.local.ts', bad);
  write('src/skip/excluded.ts', bad);
  write('other/outside.ts', bad);
  write(
    'biome.json',
    JSON.stringify({
      vcs: { enabled: true, clientKind: 'git', useIgnoreFile: true },
      files: { includes: ['src/**/*.ts', '!src/skip/**'] },
      linter: { enabled: true },
      assist: { actions: { source: { organizeImports: { level: 'on' } } } },
      // Not on disk: the staged config must drop it, as it holds lint rules only.
      plugins: ['no-such-plugin.grit'],
    })
  );
  for (const args of [
    ['init', '-q'],
    ['add', '.'],
    // Tracked although a nested .gitignore names it: biome skips it in place, so the ignore files must be staged too.
    ['add', '-f', 'src/kept.local.ts'],
  ]) {
    const res = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
    if (res.status !== 0) fail(`git ${args.join(' ')} failed in the control: ${res.stderr}`);
  }
  write('src/untracked.ts', bad);
  const { report, staged } = scanTree(repo);
  const got = misordered(report);
  if (got.files.join() !== 'src/tracked.ts,src/untracked.ts')
    fail(
      `the staged scan reported [${got.files.join(', ')}], expected src/tracked.ts and src/untracked.ts`
    );
  // Staged: tracked, ordered, untracked, the excluded one and the tracked ignored one. Judged: the first three and biome.json, which biome always reads.
  const judged = report.summary?.unchanged;
  if (staged !== 5 || judged !== 4)
    fail(`the staged scan copied ${staged} and judged ${judged} file(s), expected 5 and 4`);
  console.log(
    '  PASS  the staged scan reports tracked and untracked files, not ignored, excluded or outside ones'
  );
}

function selftest(): void {
  const fail = selftestFailer((m) => `  FAIL  ${m}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'import-order-control-'));
  try {
    fs.writeFileSync(
      path.join(tmp, 'biome.json'),
      JSON.stringify({
        formatter: { enabled: false },
        linter: { enabled: false },
        assist: { actions: { source: { organizeImports: { level: 'on' } } } },
      })
    );
    fs.writeFileSync(
      path.join(tmp, 'ordered.ts'),
      "import fs from 'node:fs';\nimport { b } from './b';\n\nconsole.log(fs, b);\n"
    );
    fs.writeFileSync(
      path.join(tmp, 'planted.ts'),
      "import { b } from './b';\nimport fs from 'node:fs';\n\nconsole.log(fs, b);\n"
    );
    const both = misordered(runBiome(tmp, ['.']));
    if (both.checked < 2) fail(`the control scan saw ${both.checked} file(s), expected 2`);
    if (both.files.join() !== 'planted.ts')
      fail(`expected exactly planted.ts to be reported, got [${both.files.join(', ')}]`);
    console.log('  PASS  a misordered import is reported and an ordered one is not');
    const clean = misordered(runBiome(tmp, ['ordered.ts']));
    if (clean.files.length !== 0) fail('an ordered import block was reported');
    console.log('  PASS  CONTROL: an ordered file alone is accepted');
    // Exemption judgment, both directions (review bc52d577.2). The stub reason check keeps these pure; the shared BLOCKER rules are driven once below.
    const offOf = (...incs: string[]) =>
      organizeImportsOff({
        overrides: [
          {
            includes: incs,
            assist: { actions: { source: { organizeImports: { level: 'off' } } } },
          },
        ],
      });
    const okReason = () => null;
    const REASON =
      'the redirect import must run before the module under test captures its config dir';
    const unlisted = judgeExemptions(offOf('planted.ts'), { exempt: [] }, okReason);
    if (unlisted.problems.length !== 1 || unlisted.honoured.size !== 0)
      fail(
        `an unlisted organizeImports-off override was not red: ${JSON.stringify(unlisted.problems)}`
      );
    console.log('  PASS  an organizeImports-off override missing from the exemptions list is red');
    const plainOff = organizeImportsOff({
      overrides: [
        { includes: ['src/plain/**'], assist: { actions: { source: { organizeImports: 'off' } } } },
      ],
    });
    const assistOff = organizeImportsOff({
      overrides: [{ includes: ['src/assist/**'], assist: { enabled: false } }],
    });
    if (judgeExemptions(plainOff, { exempt: [] }, okReason).problems.length !== 1)
      fail('an unlisted override spelling organizeImports off as a plain string was not red');
    if (judgeExemptions(assistOff, { exempt: [] }, okReason).problems.length !== 1)
      fail('an unlisted override with assist.enabled false was not red');
    console.log(
      '  PASS  the plain-string and assist.enabled false spellings of off are judged too'
    );
    const listed = judgeExemptions(
      offOf('planted.ts'),
      { exempt: [{ include: 'planted.ts', reason: REASON }] },
      okReason
    );
    if (listed.problems.length !== 0 || !listed.honoured.has('planted.ts'))
      fail(`a listed override with a reason was not honoured: ${JSON.stringify(listed.problems)}`);
    console.log('  PASS  CONTROL: a listed override with a reason is green and honoured');
    for (const reason of [undefined, '', '   ']) {
      const r = judgeExemptions(
        offOf('planted.ts'),
        { exempt: [{ include: 'planted.ts', reason }] },
        okReason
      );
      if (r.problems.length !== 1 || r.honoured.size !== 0)
        fail(`a listed override with reason ${JSON.stringify(reason)} was not red`);
    }
    const lowEffort = judgeExemptions(offOf('planted.ts'), {
      exempt: [{ include: 'planted.ts', reason: 'TODO' }],
    });
    if (lowEffort.problems.length !== 1 || lowEffort.honoured.size !== 0)
      fail('a listed override with a low-effort reason passed the shared BLOCKER rules');
    if (
      judgeExemptions(offOf('planted.ts'), { exempt: [{ include: 'planted.ts', reason: REASON }] })
        .problems.length !== 0
    )
      fail('the shared BLOCKER rules refused a substantive reason');
    console.log('  PASS  a listed override with no, a blank or a low-effort reason is red');
    const stale = judgeExemptions(
      new Set(),
      { exempt: [{ include: 'planted.ts', reason: REASON }] },
      okReason
    );
    if (stale.problems.length !== 1) fail('an entry no override answers to was not red');
    console.log('  PASS  an exemptions entry with no matching override is red');
    // The honoured set exempts through a real scan, in glob form too (review bc52d577.1).
    const viaGlob = judgeExemptions(
      offOf('plant*.ts'),
      { exempt: [{ include: 'plant*.ts', reason: REASON }] },
      okReason
    );
    if (misordered(runBiome(tmp, ['.']), viaGlob.honoured).files.length !== 0)
      fail('a file a listed glob override covers was reported');
    if (misordered(runBiome(tmp, ['.']), unlisted.honoured).files.join() !== 'planted.ts')
      fail('a file whose override is unlisted was exempted from the scan');
    console.log(
      '  PASS  a listed glob override exempts its file in a real scan, an unlisted one does not'
    );
    if (
      globRoot('packages/cli/tests/**/*.ts') !== 'packages/cli/tests' ||
      globRoot('a/b.ts') !== 'a/b.ts'
    )
      fail('globRoot did not return the leading literal path');
    const there = (rel: string) => rel === 'packages/cli/src';
    const deadOnes = deadIncludes(
      new Set(['packages/cli/tests/**/*.ts', 'packages/cli/src/**/*.ts']),
      there
    );
    if (deadOnes.join() !== 'packages/cli/tests/**/*.ts')
      fail(`expected only the glob with no root on disk to be DEAD, got [${deadOnes.join(', ')}]`);
    console.log('  PASS  an exemption whose glob root is gone is DEAD, a live one is not');
    if (biomeMissingMessage('/nonexistent/biome', false) === null)
      fail('a missing biome binary produced no message');
    if (biomeMissingMessage(BIOME, true) !== null)
      fail('a present biome binary produced a message');
    let thrown: unknown = null;
    try {
      runBiome(tmp, ['.'], path.join(tmp, 'no-such-biome'));
    } catch (e) {
      thrown = e;
    }
    if (!(thrown instanceof BiomeMissing) || !thrown.message.includes('npm run install:natives'))
      fail(`runBiome on a missing binary did not raise the install fix: ${String(thrown)}`);
    console.log('  PASS  a missing biome binary is a loud failure, a present one is not');
    stagedScanControl(tmp, fail);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

function main(): void {
  try {
    gate();
  } catch (e) {
    if (!(e instanceof BiomeMissing)) throw e;
    console.error(e.message);
    process.exit(1);
  }
}

function gate(): void {
  if (dispatchSelftest('check-import-order', selftest, ' (11 controls)')) return;
  const off = organizeImportsOff(
    JSON.parse(fs.readFileSync(path.join(ROOT, 'biome.json'), 'utf8'))
  );
  const listPath = EXEMPTIONS_PATH;
  if (!fs.existsSync(listPath)) {
    console.error(
      `✗ ${EXEMPTIONS_REL} is missing; the gate cannot tell a reasoned exemption from a quiet one.`
    );
    process.exit(1);
  }
  const { honoured, problems } = judgeExemptions(
    off,
    JSON.parse(fs.readFileSync(listPath, 'utf8')) as ExemptionList
  );
  const dead = deadIncludes(honoured, (rel) => fs.existsSync(path.join(ROOT, rel)));
  for (const inc of dead)
    problems.push(
      `DEAD: ${inc} reaches no path; delete its override from biome.json and its entry from ${EXEMPTIONS_REL}`
    );
  for (const inc of [...honoured].sort(byCodeUnit))
    if (!dead.includes(inc)) console.log(`  EXEMPT  ${inc}  (listed in ${EXEMPTIONS_REL})`);
  if (problems.length > 0) {
    for (const p of problems) console.error(`✗ ${p}`);
    console.error(
      `\n  ${problems.length} exemption problem(s). Do not widen biome.json's overrides without a listed reason.`
    );
    process.exit(1);
  }
  const { report, staged } = scanTree(ROOT);
  const { files, checked } = misordered(report, honoured);
  if (checked < MIN_FILES) {
    console.error(
      `✗ VACUOUS: biome checked ${checked} of ${staged} staged file(s), below the floor of ${MIN_FILES}; the include set in biome.json moved or collapsed.`
    );
    process.exit(1);
  }
  if (files.length > 0) {
    for (const f of files) console.error(`✗ ${f}  imports are not in organizeImports order`);
    console.error(
      `\n  ${files.length} file(s). Repair with: npx biome check --only=source/organizeImports --write -- <file>...`
    );
    process.exit(1);
  }
  console.log(
    `✓ import order: ${checked} file(s) checked of ${staged} staged, none misordered, ${honoured.size} listed exemption(s)`
  );
}

if (isEntryPoint(import.meta.filename)) main();
