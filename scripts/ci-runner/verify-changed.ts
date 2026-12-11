#!/usr/bin/env tsx
/**
 * `npx tsx scripts/ci-runner/verify-changed.ts --changed [--base <ref>] [--dry-run]`: the one verify command for a unit of work.
 *
 * WHY (agent/plans/PLAN-drain-throughput.md DT6, Design B). A writer used to assemble its own checks from three selectors and a typecheck, one command per step and several turns per unit. This maps the changed files to the three step kinds and runs them one after another (CPU stays low), one summary line per step, one exit code.
 *
 *   1. vitest: a changed `.ts`/`.tsx` file under a vitest package runs its sibling test (`__tests__/<name>.test.ts` or `<name>.test.ts`); a changed test runs itself; a file with no sibling falls back to `vitest related`.
 *   2. pytest: any changed `.py` runs the files `rediacc_ci.pytest_impact` selects (the existing selector, not a copy). A FULL verdict is printed and skipped, since the full suite is the CI backstop.
 *   3. typecheck: one `tsc --noEmit` per touched project, through an incremental buildinfo in CACHE_DIR (typecheck-incremental.ts). A package-less file touches no project.
 *
 * THE CHANGE SET. In a lease (the git dir differs from the common dir) it is the commit the lease was cut at, read from its record (`<common>/rediacc-worktrees/<id>.json`), against the working tree, so the lease's own commits count; only a lease with no record falls back to the merge-base of HEAD with the main checkout's HEAD, and a record that exists but cannot be read stops the run. In the main checkout it is the working tree against HEAD plus untracked files. `--base <ref>` overrides the base in both.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEntryPoint } from '../lib/entry-point.js';
import { CACHE_DIR, cacheFile } from './typecheck-cache-dir';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Packages whose tests run under their own vitest config (the root config refuses to run). */
const VITEST_PACKAGES = ['packages/cli', 'packages/shared', 'packages/provisioning'] as const;

/** Project roots a changed file can belong to, with the tsconfig that judges it. */
const PROJECTS: readonly { dir: string; config: string }[] = [
  { dir: 'packages/cli', config: 'packages/cli/tsconfig.test.json' },
  { dir: 'packages/shared', config: 'packages/shared/tsconfig.test.json' },
  {
    dir: 'packages/provisioning',
    config: 'packages/provisioning/tsconfig.test.json',
  },
  { dir: 'packages/e2e-tests', config: 'packages/e2e-tests/tsconfig.json' },
  { dir: 'private/account', config: 'private/account/tsconfig.json' },
  { dir: 'scripts', config: 'scripts/tsconfig.json' },
];

export type Step =
  | { kind: 'vitest'; label: string; cwd: string; args: string[] }
  | { kind: 'pytest'; label: string }
  | { kind: 'typecheck'; label: string; config: string };

const TS_RE = /\.(ts|tsx|mts)$/;
const TEST_RE = /\.test\.(ts|tsx)$/;
/** A tsconfig or a package manifest changes how its project typechecks as surely as a source file does. */
const PROJECT_CONFIG_RE = /(^|\/)(tsconfig[^/]*\.json|package\.json)$/;

function projectOf(file: string): { dir: string; config: string } | undefined {
  return PROJECTS.find((p) => file.startsWith(`${p.dir}/`));
}

/** The sibling test of a source file, when one exists on disk. */
export function siblingTest(file: string, exists: (p: string) => boolean): string | undefined {
  const dir = path.posix.dirname(file);
  const base = path.posix.basename(file).replace(TS_RE, '');
  return [`${dir}/__tests__/${base}.test.ts`, `${dir}/${base}.test.ts`].find(exists);
}

function put(map: Map<string, Set<string>>, key: string, value: string): void {
  map.set(key, (map.get(key) ?? new Set()).add(value));
}

/** The plan for a change set: vitest steps per package, one pytest step when a `.py` changed, one typecheck per touched project. */
export function planSteps(changed: readonly string[], exists: (p: string) => boolean): Step[] {
  const steps: Step[] = [];
  const direct = new Map<string, Set<string>>();
  const related = new Map<string, Set<string>>();
  const touched = new Set<string>();
  let anyPy = false;
  for (const file of [...changed].sort((a, b) => a.localeCompare(b))) {
    if (file.endsWith('.py')) anyPy = true;
    const project = projectOf(file);
    if (project && (TS_RE.test(file) || PROJECT_CONFIG_RE.test(file))) touched.add(project.config);
    const pkg = VITEST_PACKAGES.find((p) => file.startsWith(`${p}/`));
    if (!pkg || !TS_RE.test(file) || !exists(file)) continue;
    const rel = (f: string): string => f.slice(pkg.length + 1);
    if (TEST_RE.test(file)) {
      put(direct, pkg, rel(file));
      continue;
    }
    const sibling = siblingTest(file, exists);
    if (sibling) put(direct, pkg, rel(sibling));
    else put(related, pkg, rel(file));
  }
  for (const [pkg, files] of direct)
    steps.push({
      kind: 'vitest',
      label: `vitest ${pkg} (${[...files].join(' ')})`,
      cwd: pkg,
      args: ['vitest', 'run', '--reporter=dot', ...files],
    });
  for (const [pkg, files] of related)
    steps.push({
      kind: 'vitest',
      label: `vitest related ${pkg} (${[...files].join(' ')})`,
      cwd: pkg,
      args: ['vitest', 'related', '--run', '--passWithNoTests', '--reporter=dot', ...files],
    });
  if (anyPy) steps.push({ kind: 'pytest', label: 'pytest (pytest_impact selection)' });
  for (const config of [...touched].sort((a, b) => a.localeCompare(b)))
    steps.push({ kind: 'typecheck', label: `typecheck ${config}`, config });
  return steps;
}

function gitIn(root: string, args: string[]): string {
  const r = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0)
    throw new Error(`git ${args.join(' ')}: ${r.error?.message ?? r.stderr.trim()}`);
  return r.stdout;
}

const lines = (s: string): string[] => s.split('\n').filter(Boolean);

/** The paths of the gitlinks (submodules) the checkout records, from the index. */
function gitlinkPaths(root: string): string[] {
  return lines(gitIn(root, ['ls-files', '--stage']))
    .filter((l) => l.startsWith('160000 '))
    .map((l) => l.slice(l.indexOf('\t') + 1));
}

/**
 * The files changed inside one submodule, prefixed with its path: its working tree (so its own commits and dirty edits both count) against the commit the base ref pins for it, plus its untracked files.
 * A submodule that is not checked out returns nothing; one whose pinned commit its object store lacks falls back to its own HEAD as the base.
 */
function submoduleChanges(root: string, from: string, sub: string): string[] {
  const subRoot = path.join(root, sub);
  if (!fs.existsSync(path.join(subRoot, '.git'))) return [];
  let pinned = 'HEAD';
  try {
    const sha = gitIn(root, ['rev-parse', `${from}:${sub}`]).trim();
    gitIn(subRoot, ['cat-file', '-e', `${sha}^{commit}`]);
    pinned = sha;
  } catch {
    // The base has no gitlink here (a new submodule) or the object is absent: HEAD is the best base left.
  }
  const out = new Set(lines(gitIn(subRoot, ['diff', '--name-only', '--diff-filter=d', pinned])));
  for (const f of lines(gitIn(subRoot, ['ls-files', '--others', '--exclude-standard']))) out.add(f);
  return [...out].map((f) => `${sub}/${f}`);
}

/** Whether a directory entry named FILE exists, a dangling symlink included. */
function isLink(file: string): boolean {
  try {
    fs.lstatSync(file);
    return true;
  } catch {
    return false;
  }
}

/**
 * The commit a lease was cut at, from its record (`<common>/rediacc-worktrees/<id>.json`, `base["."]`), or '' when the lease has no record.
 * The main checkout's HEAD is no base: once it is rebased or reset it shares only an old ancestor with the lease, and every file changed since then reads as the lease's own change.
 * A record that exists but is unreadable, unparseable or holds no object name (40 hex for SHA-1, 64 for SHA-256) throws, since the merge-base fallback would be the wrong base taken silently (reviews e609e670.2, 55313fc8.1).
 */
export function leaseBase(common: string, root: string): string {
  const file = path.join(common, 'rediacc-worktrees', `${path.basename(root)}.json`);
  let base: unknown;
  try {
    const record = JSON.parse(fs.readFileSync(file, 'utf8')) as { base?: Record<string, unknown> };
    base = record.base?.['.'];
  } catch (err) {
    // Only a name that is truly absent is "no record"; a dangling symlink or an unsearchable directory is an unreadable one (review fdafb2f5.1).
    if ((err as NodeJS.ErrnoException).code === 'ENOENT' && !isLink(file)) return '';
    throw new Error(`lease record ${file} cannot be read: ${(err as Error).message}`);
  }
  if (typeof base !== 'string' || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(base)) {
    throw new Error(
      `lease record ${file} holds no base commit at base["."]: ${JSON.stringify(base)}`
    );
  }
  return base;
}

/**
 * The ref the change set is read against: `base` when given, else a lease's own base (its record, else the merge-base with the main checkout), else undefined for the working tree against HEAD.
 * The pytest selector takes the same ref, so a lease never reads the whole branch as changed.
 */
export function resolveBase(base?: string, root: string = REPO_ROOT): string | undefined {
  if (base) return base;
  const git = (args: string[]): string => gitIn(root, args);
  const gitDir = git(['rev-parse', '--git-dir']).trim();
  const commonDir = git(['rev-parse', '--git-common-dir']).trim();
  if (gitDir === commonDir) return undefined;
  const common = path.resolve(root, commonDir);
  const recorded = leaseBase(common, root);
  if (recorded) return recorded;
  // No lease record: the main checkout is the parent of the common git dir.
  // A failed read must stop the run: a silent fall back to HEAD would drop the lease's own commits from the change set.
  const tip = git(['-C', path.dirname(common), 'rev-parse', 'HEAD']).trim();
  return git(['merge-base', 'HEAD', tip]).trim();
}

/** The changed paths of the lease or the working tree, deleted files left out; a submodule gitlink is expanded into the files changed inside it. */
export function changedFiles(base?: string, root: string = REPO_ROOT): string[] {
  const git = (args: string[]): string => gitIn(root, args);
  const from = resolveBase(base, root);
  const set = new Set(lines(git(['diff', '--name-only', '--diff-filter=d', from ?? 'HEAD'])));
  for (const f of lines(git(['ls-files', '--others', '--exclude-standard']))) set.add(f);
  // A gitlink path carries no file a step can map: replace it with what changed inside the submodule.
  for (const sub of gitlinkPaths(root)) {
    set.delete(sub);
    for (const f of submoduleChanges(root, from ?? 'HEAD', sub)) set.add(f);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

interface Result {
  label: string;
  rc: number;
  ms: number;
  note?: string;
  /** The step ran nothing and says so; the summary may not call that verified. */
  skipped?: boolean;
}

/**
 * The closing line and exit code: OK only when every step ran and passed; a skipped step makes it PARTIAL, never OK.
 * A run in which every step was skipped ran nothing, so it is NOTHING RAN with rc 1: the writer's `FLOOR verify-changed rc=<n>` line (read by `wl_planbox.parse_floor` / `floor_missing`, which treats any rc other than 0 as missing floor evidence) then cannot read green.
 */
export function summarize(results: readonly Pick<Result, 'rc' | 'skipped'>[]): {
  line: string;
  rc: number;
} {
  const bad = results.filter((r) => r.rc !== 0).length;
  const skipped = results.filter((r) => r.skipped).length;
  if (bad > 0) return { line: `verify: FAILED (${bad} step(s))`, rc: 1 };
  if (results.length > 0 && skipped === results.length)
    return {
      line: `verify: NOTHING RAN (all ${skipped} step(s) skipped); name the unit's own acceptance check`,
      rc: 1,
    };
  if (skipped > 0)
    return {
      line: `verify: PARTIAL (${skipped} step(s) skipped, nothing ran for them; name their own acceptance check)`,
      rc: 0,
    };
  return { line: 'verify: OK', rc: 0 };
}

function run(cmd: string, args: string[], cwd: string, env?: NodeJS.ProcessEnv): number {
  const r = spawnSync(cmd, args, {
    cwd,
    stdio: 'inherit',
    env: { ...process.env, ...env },
  });
  return r.status ?? 1;
}

/** The pytest command: the repo's own uv-tools pytest (this tree's cache, else the main checkout's), else `python3 -m pytest`; a lease drops the `addopts` that name xdist's `--dist`. */
export function pytestCommand(
  files: readonly string[],
  root: string = REPO_ROOT,
  exists: (p: string) => boolean = fs.existsSync
): { cmd: string; args: string[] } {
  const rel = path.join('.ci', 'cache', 'toolchain', 'uv-tools', 'bin', 'pytest');
  const candidates = [path.join(root, rel)];
  try {
    const common = path.resolve(root, gitIn(root, ['rev-parse', '--git-common-dir']).trim());
    candidates.push(path.join(path.dirname(common), rel));
  } catch {
    // not a git tree: the root's own cache is the only candidate
  }
  const bin = candidates.find((c) => exists(c));
  const tail = ['-q', ...(isLeaseRoot(root) ? ['-o', 'addopts='] : []), ...files];
  return bin ? { cmd: bin, args: tail } : { cmd: 'python3', args: ['-m', 'pytest', ...tail] };
}

function isLeaseRoot(root: string): boolean {
  try {
    return (
      gitIn(root, ['rev-parse', '--git-dir']).trim() !==
      gitIn(root, ['rev-parse', '--git-common-dir']).trim()
    );
  } catch {
    return false;
  }
}

function runPytest(base?: string): Omit<Result, 'label' | 'ms'> {
  const env = { ...process.env, PYTHONPATH: '.ci' };
  // The selector gets the same base the change set was read against, so a lease is judged on its own commits.
  const from = resolveBase(base);
  const args = ['-m', 'rediacc_ci.pytest_impact', '--json', ...(from ? ['--base', from] : [])];
  const sel = spawnSync('python3', args, {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    env,
  });
  if (sel.status !== 0) {
    process.stderr.write(sel.stderr);
    return { rc: sel.status ?? 1, note: 'selector failed' };
  }
  const out = JSON.parse(sel.stdout) as {
    pytestScope: string;
    reason: string;
    files: string[];
  };
  if (out.pytestScope === 'full')
    return {
      rc: 0,
      skipped: true,
      note: `SKIPPED: selector says FULL (${out.reason}); CI runs the whole suite`,
    };
  if (out.files.length === 0) return { rc: 0, note: 'no test file selected' };
  const { cmd, args: pargs } = pytestCommand(out.files);
  const rc = run(cmd, pargs, REPO_ROOT, { PYTHONPATH: '.ci' });
  return { rc, note: `${out.files.length} file(s)` };
}

function execute(step: Step, base?: string): Omit<Result, 'label' | 'ms'> {
  if (step.kind === 'vitest') return { rc: run('npx', step.args, path.join(REPO_ROOT, step.cwd)) };
  if (step.kind === 'pytest') return runPytest(base);
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const info = cacheFile(step.config);
  return {
    rc: run(
      'npx',
      ['tsc', '--noEmit', '--incremental', '--tsBuildInfoFile', info, '-p', step.config],
      REPO_ROOT
    ),
  };
}

export function main(argv: string[]): number {
  if (!argv.includes('--changed')) {
    process.stderr.write(
      'usage: npx tsx scripts/ci-runner/verify-changed.ts --changed [--base <ref>] [--dry-run]\n'
    );
    return 2;
  }
  const bi = argv.indexOf('--base');
  const base = bi >= 0 ? argv[bi + 1] : undefined;
  if (bi >= 0 && !base) {
    process.stderr.write('--base needs a ref\n');
    return 2;
  }
  const changed = changedFiles(base);
  const steps = planSteps(changed, (p) => fs.existsSync(path.join(REPO_ROOT, p)));
  process.stdout.write(`verify: ${changed.length} changed file(s), ${steps.length} step(s)\n`);
  for (const f of changed) process.stdout.write(`  changed ${f}\n`);
  // An OK over zero steps would read as a verified unit while nothing ran.
  if (steps.length === 0) {
    process.stderr.write(
      `verify: VACUOUS: ${changed.length === 0 ? 'no changed file' : 'no step maps to the changed files'}, so nothing would be verified; name the unit's own acceptance check instead.\n`
    );
    return 1;
  }
  if (argv.includes('--dry-run')) {
    for (const s of steps) process.stdout.write(`  plan ${s.label}\n`);
    return 0;
  }
  const results: Result[] = [];
  for (const step of steps) {
    const t0 = Date.now();
    const r = execute(step, base);
    results.push({ label: step.label, ms: Date.now() - t0, ...r });
  }
  for (const r of results)
    process.stdout.write(
      `verify: rc=${r.rc} ${(r.ms / 1000).toFixed(1)}s ${r.label}${r.note ? ` [${r.note}]` : ''}\n`
    );
  const sum = summarize(results);
  process.stdout.write(`${sum.line}\n`);
  return sum.rc;
}

if (isEntryPoint(import.meta.filename)) process.exit(main(process.argv.slice(2)));
