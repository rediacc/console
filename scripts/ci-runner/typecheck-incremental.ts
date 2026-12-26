#!/usr/bin/env tsx
/**
 * The quick lane's typecheck: the SAME project set `check:types` covers, through tsc's incremental caches.
 *
 * WHY IT EXISTS. On 2026-10-01 a TS2322 in packages/cli/src/commands/__tests__/repo-container.test.ts reached CI. `check:types` is `slow: true` (CI step p90 124.8 s, local samples 100-690 s contended), so `npm run ci:quick` deferred it, and nothing else in the quick lane reads a test tsconfig: `build:cli` compiles packages/cli/tsconfig.json, which excludes `**\/*.test.ts`.
 *
 * WHY A MIRROR AND NOT A SECOND LIST. The project set is READ from package.json's `check:types` at run time, clause by clause, so it cannot drift from the gate it stands in for. A clause this file does not recognise is a refusal, never a skip: a mirror that quietly checks fewer projects than its original is the vacuity this gate exists to close.
 *
 * HOW EACH CLAUSE IS MIRRORED:
 *   - `tsc -b <dirs>` runs verbatim. Build mode is already incremental; its tsbuildinfo lives in each package's dist.
 *   - `tsc --noEmit -p <config>` gains `--incremental --tsBuildInfoFile <CACHE_DIR>/<slug>.tsbuildinfo`. The cache sits outside the repository (see CACHE_DIR), so no tsconfig changes and nothing lands in the tree.
 *   - `npm run typecheck --workspace packages/www` becomes the `tsc --noEmit` half of that script over packages/www/tsconfig.json. `astro sync` runs only when packages/www/.astro is absent or older than src/content.config.ts (7.8 s, measured 2026-10-01); a warm tree reads the types as last synced.
 *   - the workers clause (`rediacc_ci.quality.typecheck_workers`) becomes one incremental project per `workers/<x>/tsconfig.json`, discovered at the same depth the Python gate uses. A worker with no node_modules is a loud failure naming the install command, because its types resolve from its own node_modules.
 *
 * Measured 2026-10-01 on 24 cores, one project at a time: cold 2.1-20.7 s per project, warm 1.6-5.0 s.
 *
 * THE STAMP: A PROJECT WHOSE INPUTS ARE UNCHANGED SINCE ITS LAST CLEAN RUN IS NOT RE-RUN. Warm incremental tsc still rebuilds the whole program (5-6 s and about 8 CPU-s per project), which put this gate at 25-29 s in the lane and over check:ci-gate-manifest's tier ceiling. After a run exits 0, a stamp records every input that run could have read, and the next run skips the project only when all of them still match:
 *   - every file in the program, as `tsc --listFiles` printed it on that clean run (lib files, node_modules declarations, the workspace dist), by size and mtime, falling back to a sha1 of the content when the mtime moved;
 *   - the ROOT file set, re-expanded from the include/exclude globs by `tsc --showConfig` on every run, so a NEW file the globs pick up is a change even though no stamped file moved;
 *   - the tsconfig and its whole `extends` chain, the nearest package.json above every program file (an `exports` or `types` change re-routes resolution without touching a listed file), and the root and project lockfiles plus node_modules/.package-lock.json (an install can add an `@types` package that tsc includes automatically);
 *   - the TypeScript version and the exact tsc arguments.
 * A run that fails deletes the stamp, so a red project is re-checked until it is green. A clean run whose output names no program file writes NO stamp: a stamp over zero files would match forever, which is a vacuous green.
 *
 * RESIDUAL, named rather than hidden: a module-resolution lookup that FAILED quietly on the clean run (a candidate path probed and absent, then a later candidate used) is not recorded, so a file appearing at an earlier candidate outside the root globs, the lockfiles and the stamped package.json files would be missed; and a content change that keeps both size and mtime identical is read as unchanged, as make and `tsc -b` read it. The full `check:types` in CI runs uncached and is the backstop for both.
 */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluate, parse as momoaParse } from '@humanwhocodes/momoa';
import { isEntryPoint } from '../lib/entry-point.js';
import { grantedCores } from './lease-client';
import { CACHE_DIR, cacheFile } from './typecheck-cache-dir';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const WORKERS_CLAUSE = 'PYTHONPATH=.ci python3 -m rediacc_ci.quality.typecheck_workers';
const MOBILE_INSTALL_CLAUSE = 'npm ci --prefix packages/mobile';
const PKG_FX = 'packages';
const WWW_CLAUSE = 'npm run typecheck --workspace packages/www';
const WWW_EXPECTED = 'astro sync && tsc --noEmit';
const WORKERS_INSTALL = 'PYTHONPATH=.ci python3 -m rediacc_ci.quality.typecheck_workers --install';
/**
 * The fewest project steps the REAL check:types may yield. Measured 2026-10-01: 12 (1 build-mode clause, 6 `--noEmit -p` clauses, packages/www, 4 workers). Fewer means the parse or the discovery lost projects, and a green over the remainder would claim the whole set.
 */
export const MIN_PROJECTS = 10;

/** One tsc invocation. `build` runs first and alone, because the noEmit projects resolve the workspace packages through the dist it writes. */
export interface TscStep {
  readonly label: string;
  readonly phase: 'build' | 'check';
  readonly args: readonly string[];
  /** The tsconfig a `check` step reads, for the stamp. */
  readonly config?: string;
}

export interface Plan {
  readonly steps: readonly TscStep[];
  /** Named, printed on every run: what this mirror does NOT do that the original does. */
  readonly skipped: readonly string[];
}

export class PlanRefusal extends Error {}

function checkStep(label: string, config: string, dir: string = CACHE_DIR): TscStep {
  return {
    label,
    phase: 'check',
    args: ['--noEmit', '--incremental', '--tsBuildInfoFile', cacheFile(config, dir), '-p', config],
    config,
  };
}

/** Refuses a real plan below MIN_PROJECTS (or `floor`), naming it VACUOUS. */
export function refuseBelowFloor(plan: Plan, floor: number = MIN_PROJECTS): void {
  if (plan.steps.length < floor) {
    throw new PlanRefusal(
      `VACUOUS: check:types yielded ${plan.steps.length} project step(s), below the floor of ${floor} (MIN_PROJECTS). The parse or the worker discovery lost projects, so a green here would claim a set it did not check.`
    );
  }
}

interface FileStamp {
  readonly size: number;
  readonly mtimeMs: number;
  readonly sha1: string;
}

interface Stamp {
  readonly v: 1;
  readonly tsc: string;
  readonly args: readonly string[];
  readonly roots: readonly string[];
  /** Absolute path -> fingerprint, or null for an input that was ABSENT (a lockfile a project does not have); its appearance is a change. */
  readonly files: Readonly<Record<string, FileStamp | null>>;
}

/** The stamp beside the step's own tsbuildinfo. */
export function stampPath(step: TscStep): string {
  const at = step.args.indexOf('--tsBuildInfoFile');
  return (step.args[at + 1] ?? '').replace(/\.tsbuildinfo$/, '.stamp.json');
}

/** The step's tsbuildinfo, or undefined for a step that keeps none (`tsc -b`). */
export function buildInfoPath(step: TscStep): string | undefined {
  const at = step.args.indexOf('--tsBuildInfoFile');
  return at === -1 ? undefined : step.args[at + 1];
}

const sha1 = (buf: Buffer): string => createHash('sha1').update(buf).digest('hex');

function fingerprint(abs: string): FileStamp | null {
  try {
    const st = fs.statSync(abs);
    if (!st.isFile()) return null;
    return { size: st.size, mtimeMs: st.mtimeMs, sha1: sha1(fs.readFileSync(abs)) };
  } catch {
    return null;
  }
}

function unchanged(abs: string, want: FileStamp | null): boolean {
  let st: fs.Stats;
  try {
    st = fs.statSync(abs);
  } catch {
    return want === null;
  }
  if (want === null || !st.isFile() || st.size !== want.size) return false;
  if (st.mtimeMs === want.mtimeMs) return true;
  return sha1(fs.readFileSync(abs)) === want.sha1;
}

/** A tsconfig's `extends` targets: relative paths resolve beside the file, bare specifiers (`astro/tsconfigs/strict`) through node resolution from it. */
function extendsChain(abs: string, seen: Set<string> = new Set()): string[] {
  if (seen.has(abs)) return [];
  seen.add(abs);
  let value: unknown;
  try {
    value = evaluate(momoaParse(fs.readFileSync(abs, 'utf-8'), { mode: 'jsonc' }));
  } catch {
    return [];
  }
  // A config that parses to null or a scalar names no `extends`.
  if (typeof value !== 'object' || value === null) return [];
  const ext = (value as { extends?: unknown }).extends;
  const targets = typeof ext === 'string' ? [ext] : Array.isArray(ext) ? ext : [];
  const out: string[] = [];
  for (const raw of targets) {
    if (typeof raw !== 'string') continue;
    const dir = path.dirname(abs);
    const candidates =
      raw.startsWith('.') || path.isAbsolute(raw)
        ? [path.resolve(dir, raw), path.resolve(dir, `${raw}.json`)]
        : [];
    if (candidates.length === 0) {
      const req = createRequire(abs);
      // Each spelling resolves on its own: a bare specifier without the `.json` suffix throws, and that must not drop the suffixed candidate.
      for (const spelling of [raw, `${raw}.json`]) {
        try {
          candidates.push(req.resolve(spelling));
        } catch {
          // resolved below as absent
        }
      }
    }
    const hit = candidates.find((c) => fs.existsSync(c) && fs.statSync(c).isFile());
    if (hit !== undefined) out.push(hit, ...extendsChain(hit, seen));
  }
  return out;
}

/**
 * Root files (the include/exclude expansion) and the config chain. TypeScript 7 ships no JavaScript compiler API, so the roots come from tsc's own `--showConfig` (its `files` array is the expanded include/exclude set) and the chain from reading each `extends` link. Undefined on any config error, which makes the project run.
 */
export function projectShape(
  cwd: string,
  config: string
): { roots: string[]; configs: string[] } | undefined {
  const abs = path.resolve(cwd, config);
  const tsc = tscPath(REPO_ROOT);
  if (tsc === undefined) return undefined;
  const r = spawnSync(process.execPath, [tsc, '--showConfig', '-p', abs], {
    cwd,
    encoding: 'utf-8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (r.status !== 0) return undefined;
  try {
    const shown = JSON.parse(r.stdout) as { files?: unknown };
    if (!Array.isArray(shown.files)) return undefined;
    return {
      roots: shown.files
        .filter((f): f is string => typeof f === 'string')
        .map((f) => path.resolve(path.dirname(abs), f))
        .sort(),
      configs: [abs, ...extendsChain(abs)],
    };
  } catch {
    return undefined;
  }
}

function tscVersion(tsc: string): string {
  try {
    const pkg = path.join(path.dirname(tsc), '..', 'package.json');
    return (JSON.parse(fs.readFileSync(pkg, 'utf-8')) as { version?: string }).version ?? '?';
  } catch {
    return '?';
  }
}

/** The program files `--listFiles` printed: absolute paths that exist. Diagnostics never start with a path separator. */
function listedFiles(output: string): string[] {
  return output
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => path.isAbsolute(l) && fs.existsSync(l));
}

/** The nearest package.json above `file`, memoised per directory. */
function nearestPackageJson(file: string, memo: Map<string, string | null>): string | null {
  const seen: string[] = [];
  let dir = path.dirname(file);
  for (;;) {
    const hit = memo.get(dir);
    if (hit !== undefined) {
      for (const d of seen) memo.set(d, hit);
      return hit;
    }
    seen.push(dir);
    const candidate = path.join(dir, 'package.json');
    if (fs.existsSync(candidate)) {
      for (const d of seen) memo.set(d, candidate);
      return candidate;
    }
    const up = path.dirname(dir);
    if (up === dir) {
      for (const d of seen) memo.set(d, null);
      return null;
    }
    dir = up;
  }
}

/** Every input of a clean run, per the THE STAMP list in this file's header. */
function stampInputs(cwd: string, config: string, programFiles: readonly string[]): string[] {
  const shape = projectShape(cwd, config);
  const configDir = path.dirname(path.resolve(cwd, config));
  const memo = new Map<string, string | null>();
  const packageJsons = programFiles
    .map((f) => nearestPackageJson(f, memo))
    .filter((p): p is string => p !== null);
  const locks = [cwd, configDir].flatMap((d) => [
    path.join(d, 'package-lock.json'),
    path.join(d, 'node_modules', '.package-lock.json'),
  ]);
  return [...new Set([...programFiles, ...(shape?.configs ?? []), ...packageJsons, ...locks])];
}

/**
 * Writes the stamp for a CLEAN run: undefined when it did, else WHY NOT. Refuses when the output listed no program file, or fewer than the roots: a stamp that records nothing would never go stale. Refuses too when any input was modified from one second before `startedAt` onward: tsc may have read the earlier content, and stamping the later one would let the next run skip a version nothing checked.
 *
 * THE REASON IS PRINTED (PLAN-ciquick-cpu A6). A refused stamp makes the NEXT run re-check the project at an unchanged tree, and before this the refusal was silent, so a project re-running on every ci:quick looked like a volatile skip key with no way to tell which input moved. The run line now says `no stamp: <why>`, naming the input file when one input is the cause (a modified-during-run input); the parse and program-count refusals name the count instead.
 */
export function writeStamp(
  cwd: string,
  tsc: string,
  step: TscStep,
  output: string,
  startedAt: number
): string | undefined {
  if (step.config === undefined) return 'not a stamped step';
  const file = stampPath(step);
  const shape = projectShape(cwd, step.config);
  const program = listedFiles(output);
  if (shape === undefined || program.length === 0 || program.length < shape.roots.length) {
    // tree-write: safe the stamp sits beside its tsbuildinfo in CACHE_DIR, under the home directory (the selftest passes a temp dir)
    fs.rmSync(file, { force: true });
    return shape === undefined
      ? 'the tsconfig did not parse cleanly'
      : `the run listed ${program.length} program file(s) for ${shape.roots.length} root(s)`;
  }
  const files: Record<string, FileStamp | null> = {};
  for (const f of stampInputs(cwd, step.config, program)) {
    const fp = fingerprint(f);
    if (fp !== null && fp.mtimeMs >= startedAt - 1000) {
      // tree-write: safe the stamp sits beside its tsbuildinfo in CACHE_DIR, under the home directory (the selftest passes a temp dir)
      fs.rmSync(file, { force: true });
      return `${path.relative(cwd, f)} was modified during the run`;
    }
    files[f] = fp;
  }
  const stamp: Stamp = {
    v: 1,
    tsc: tscVersion(tsc),
    args: [...step.args],
    roots: shape.roots,
    files,
  };
  // tree-write: safe the stamp sits beside its tsbuildinfo in CACHE_DIR, under the home directory (the selftest passes a temp dir)
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // tree-write: safe the stamp sits beside its tsbuildinfo in CACHE_DIR, under the home directory (the selftest passes a temp dir)
  fs.writeFileSync(file, JSON.stringify(stamp));
  return undefined;
}

/** Why the project must run, or undefined when every stamped input still matches. */
export function staleReason(cwd: string, tsc: string, step: TscStep): string | undefined {
  if (step.config === undefined) return 'not a stamped step';
  let stamp: Stamp;
  try {
    stamp = JSON.parse(fs.readFileSync(stampPath(step), 'utf-8')) as Stamp;
  } catch {
    return 'no stamp from a clean run';
  }
  if (stamp.v !== 1 || stamp.tsc !== tscVersion(tsc)) return 'TypeScript version changed';
  if (JSON.stringify(stamp.args) !== JSON.stringify(step.args)) return 'tsc arguments changed';
  const shape = projectShape(cwd, step.config);
  if (shape === undefined) return 'the tsconfig did not parse cleanly';
  if (JSON.stringify(shape.roots) !== JSON.stringify(stamp.roots))
    return 'the root file set changed';
  const entries = Object.entries(stamp.files);
  if (entries.length === 0) return 'the stamp records no inputs';
  for (const [f, want] of entries) {
    if (!unchanged(f, want)) return `${path.relative(cwd, f)} changed`;
  }
  return undefined;
}

/**
 * The plan for a `check:types` script body. Pure apart from the two injected readers, so the selftest drives it with fixtures.
 *
 * `wwwTypecheck` is packages/www's own `typecheck` script; `workerConfigs` lists `workers/<x>/tsconfig.json` paths.
 */
export function planFrom(
  script: string,
  wwwTypecheck: string | undefined,
  workerConfigs: readonly string[]
): Plan {
  const steps: TscStep[] = [];
  const skipped: string[] = [];
  const clauses = script
    .split('&&')
    .map((c) => c.trim().replace(/\s+/g, ' '))
    .filter((c) => c !== '');
  for (const clause of clauses) {
    const build = /^tsc -b (.+)$/.exec(clause);
    // A flag among the operands (`tsc -b --force a`) changes what build mode does, so it falls through to the refusal below rather than being mirrored by a guess.
    if (build !== null && !build[1].split(' ').some((d) => d.startsWith('-'))) {
      const dirs = build[1].split(' ');
      steps.push({ label: `tsc -b ${dirs.join(' ')}`, phase: 'build', args: ['-b', ...dirs] });
      continue;
    }
    const check = /^tsc --noEmit -p (\S+)$/.exec(clause);
    if (check !== null) {
      steps.push(checkStep(check[1], check[1]));
      continue;
    }
    if (clause === WWW_CLAUSE) {
      if (wwwTypecheck?.trim().replace(/\s+/g, ' ') !== WWW_EXPECTED) {
        throw new PlanRefusal(
          `packages/www's typecheck script is '${wwwTypecheck ?? '(absent)'}', not '${WWW_EXPECTED}', so the mirror no longer knows what it runs. Update planFrom() in scripts/ci-runner/typecheck-incremental.ts.`
        );
      }
      steps.push(checkStep('packages/www/tsconfig.json', 'packages/www/tsconfig.json'));
      skipped.push(
        'astro sync for packages/www (run only when .astro is absent or older than the content config)'
      );
      continue;
    }
    // The install is not a tsc project: the mirror reads node_modules as last installed, like the astro sync above.
    if (clause === MOBILE_INSTALL_CLAUSE) {
      skipped.push('npm ci for packages/mobile (its node_modules read as last installed)');
      continue;
    }
    if (clause === WORKERS_CLAUSE) {
      if (workerConfigs.length === 0) {
        throw new PlanRefusal(
          'check:types typechecks workers/*/tsconfig.json and this mirror found none, so its worker half would check nothing. The layout moved; update the discovery here and in rediacc_ci.quality.typecheck_workers together.'
        );
      }
      for (const config of workerConfigs) steps.push(checkStep(config, config));
      continue;
    }
    throw new PlanRefusal(
      `check:types gained a clause this mirror does not understand: '${clause}'. Teach planFrom() in scripts/ci-runner/typecheck-incremental.ts to mirror it; skipping it would make the quick lane check less than its name says.`
    );
  }
  if (steps.length === 0) {
    throw new PlanRefusal(
      'the check:types script yielded ZERO tsc projects, so this gate would check nothing. Its green would mean nothing.'
    );
  }
  return { steps, skipped };
}

/** `workers/<x>/tsconfig.json` at depth 2, sorted, the set rediacc_ci.quality.typecheck_workers discovers. */
function workerConfigs(root: string): string[] {
  const dir = path.join(root, 'workers');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, 'tsconfig.json')))
    .map((d) => `workers/${d.name}/tsconfig.json`)
    .sort();
}

interface StepResult {
  readonly step: TscStep;
  readonly code: number | null;
  readonly ms: number;
  readonly output: string;
  /** Skipped by the stamp: every input matched the last clean run. */
  readonly unchanged?: boolean;
  /** Why a stamped step ran instead of skipping: `staleReason`'s answer, the field of the skip key that moved. */
  readonly why?: string;
  /** Why a clean run left no stamp (`writeStamp`), so the next run re-checks it too. */
  readonly noStamp?: string;
}

function runTsc(tsc: string, step: TscStep, cwd: string): Promise<StepResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [tsc, ...step.args], { cwd, env: process.env });
    let output = '';
    child.stdout.on('data', (b: Buffer) => {
      output += b.toString();
    });
    child.stderr.on('data', (b: Buffer) => {
      output += b.toString();
    });
    child.on('error', (err) => {
      resolve({ step, code: null, ms: Date.now() - started, output: String(err) });
    });
    child.on('close', (code) => {
      resolve({ step, code, ms: Date.now() - started, output });
    });
  });
}

/** One `check` step behind the stamp: skipped when nothing it reads changed, else run with `--listFiles` so a clean run can be stamped and a red one un-stamped. */
type TscRunner = (tsc: string, step: TscStep, cwd: string) => Promise<StepResult>;

async function runChecked(
  tsc: string,
  step: TscStep,
  cwd: string,
  runner: TscRunner = runTsc
): Promise<StepResult> {
  const started = Date.now();
  const why = staleReason(cwd, tsc, step);
  if (why === undefined) {
    return { step, code: 0, ms: Date.now() - started, output: '', unchanged: true };
  }
  const listing = { ...step, args: [...step.args, '--listFiles'] };
  const buildInfo = buildInfoPath(step);
  // Read BEFORE the run: tsc writes a tsbuildinfo even when it fails, so afterwards every red would look cached.
  const fromCache = buildInfo !== undefined && fs.existsSync(buildInfo);
  let r = await runner(tsc, listing, cwd);
  if (r.code !== 0 && buildInfo !== undefined && fromCache) {
    // A RED IS NEVER JUDGED FROM THE CACHE ALONE. On 2026-10-08 tsc --incremental kept reporting TS1192 for plyr's default import after the package moved from packages/www/node_modules to the hoisted node_modules, while the same tsc without the tsbuildinfo found 0 errors. A failure is retried once from no tsbuildinfo: it stands only if a clean program reproduces it.
    // tree-write: safe the tsbuildinfo sits in CACHE_DIR, under the home directory (the selftest passes a temp dir)
    fs.rmSync(buildInfo, { force: true });
    const clean = await runner(tsc, listing, cwd);
    r =
      clean.code === 0
        ? {
            ...clean,
            output: `typecheck-incremental: ${step.config ?? 'step'} failed from its tsbuildinfo and passed from none; the cache was stale and is rebuilt\n${clean.output}`,
          }
        : clean;
  }
  let noStamp: string | undefined;
  if (r.code === 0) {
    // A step with no config has no stamp to refuse, so it has no reason to print either.
    if (step.config !== undefined) noStamp = writeStamp(cwd, tsc, step, r.output, started);
  } else if (step.config !== undefined) {
    // tree-write: safe the stamp sits beside its tsbuildinfo in CACHE_DIR, under the home directory (the selftest passes a temp dir)
    fs.rmSync(stampPath(step), { force: true });
  }
  // The file list is the stamp's input, not something a reader needs beside a diagnostic.
  const shown = r.output
    .split('\n')
    .filter((l) => !(path.isAbsolute(l.trim()) && fs.existsSync(l.trim())))
    .join('\n');
  return { ...r, step, output: shown, why, ...(noStamp === undefined ? {} : { noStamp }) };
}

/** Runs every `build` step in order, then the `check` steps `width` at a time. A failed build stops the run: the checks would read a stale dist and report against it. */
async function execute(tsc: string, plan: Plan, cwd: string, width: number): Promise<StepResult[]> {
  const results: StepResult[] = [];
  for (const step of plan.steps.filter((s) => s.phase === 'build')) {
    const r = await runTsc(tsc, step, cwd);
    results.push(r);
    if (r.code !== 0) return results;
  }
  const queue = plan.steps.filter((s) => s.phase === 'check');
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const workers = Array.from({ length: Math.max(1, Math.min(width, queue.length)) }, async () => {
    for (let step = queue.shift(); step !== undefined; step = queue.shift()) {
      results.push(await runChecked(tsc, step, cwd));
    }
  });
  await Promise.all(workers);
  return results;
}

const secs = (ms: number): string => `${(ms / 1000).toFixed(1)}s`;

/** The tail of one result line: skipped, or which input moved and whether the clean run could be stamped. */
export function describeRun(r: StepResult): string {
  if (r.unchanged === true) return '  (unchanged since its last clean run)';
  const parts: string[] = [];
  if (r.why !== undefined) parts.push(`ran: ${r.why}`);
  if (r.noStamp !== undefined) parts.push(`no stamp: ${r.noStamp}`);
  return parts.length === 0 ? '' : `  (${parts.join('; ')})`;
}

function tscPath(root: string): string | undefined {
  const p = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc');
  return fs.existsSync(p) ? p : undefined;
}

/** Whether `dir` lies outside `root`: its relative path is `..` itself, climbs by a `..` SEGMENT, or is absolute (another drive). A first segment merely spelled `..cache` is inside. */
function isOutside(root: string, dir: string): boolean {
  const rel = path.relative(root, dir);
  return rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
}

async function selftest(): Promise<number> {
  const failures: string[] = [];
  const require_ = (cond: boolean, message: string): void => {
    if (!cond) failures.push(message);
  };
  let assertions = 0;
  const check = (cond: boolean, message: string): void => {
    assertions += 1;
    require_(cond, message);
  };
  const refuses = (fn: () => unknown): boolean => {
    try {
      fn();
      return false;
    } catch (err) {
      return err instanceof PlanRefusal;
    }
  };

  // THE REAL SCRIPT PARSES, and into the projects named. A parser that returned [] would turn this gate green over nothing.
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf-8')) as {
    scripts: Partial<Record<string, string>>;
  };
  const www = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'packages', 'www', 'package.json'), 'utf-8')
  ) as { scripts: Record<string, string> };
  const real = planFrom(
    pkg.scripts['check:types'] ?? '',
    www.scripts.typecheck,
    workerConfigs(REPO_ROOT)
  );
  const labels = real.steps.map((s) => s.label);
  check(
    isOutside('/r', '/x/y') &&
      isOutside('/r/a', '/r/b') &&
      !isOutside('/r', '/r/..cache') &&
      !isOutside('/r', '/r'),
    "CONTROL: isOutside reads a first segment spelled '..cache' as inside, and a sibling or foreign path as outside"
  );
  // The `tree-write: safe` pragmas cite CACHE_DIR as outside every tree; this is the assertion they lean on.
  check(
    CACHE_DIR.startsWith(`${os.homedir()}${path.sep}`) && isOutside(REPO_ROOT, CACHE_DIR),
    `CACHE_DIR (${CACHE_DIR}) must sit under the home directory and outside the repository, or the tree-write pragmas are false`
  );
  check(
    labels.includes('packages/cli/tsconfig.test.json'),
    'the real plan must include packages/cli/tsconfig.test.json, the project the 2026-10-01 TS2322 lived in'
  );
  check(
    real.steps.some((s) => s.phase === 'build'),
    'the real plan must keep the tsc -b build-mode clause'
  );
  check(
    real.steps.length >= MIN_PROJECTS && !refuses(() => refuseBelowFloor(real)),
    `the real plan holds only ${real.steps.length} step(s), below MIN_PROJECTS ${MIN_PROJECTS}`
  );
  // THE FLOOR FIRES: the real plan with its workers lost (the discovery collapsing to nothing beyond a single worker) drops below MIN_PROJECTS and is refused as VACUOUS.
  const shrunk: Plan = {
    ...real,
    steps: real.steps.filter((st) => !st.label.startsWith('workers/')).slice(0, MIN_PROJECTS - 1),
  };
  let vacuous = '';
  try {
    refuseBelowFloor(shrunk);
  } catch (err) {
    vacuous = (err as Error).message;
  }
  check(vacuous.startsWith('VACUOUS'), 'a plan below MIN_PROJECTS must be refused as VACUOUS');

  check(
    wwwSyncReason({}, undefined) !== undefined,
    'absent generated types must trigger astro sync'
  );
  check(
    wwwSyncReason({ types: 1, content: 1 }, 2) !== undefined,
    'a content config newer than content.d.ts must trigger astro sync'
  );
  check(
    wwwSyncReason({ types: 2, content: 2 }, 1) === undefined,
    'fresh generated types must not trigger astro sync'
  );

  // Both directions on the parser: a known clause becomes a step, an unknown one is REFUSED rather than skipped.
  const one = planFrom('tsc --noEmit -p a/tsconfig.json', undefined, []);
  check(
    one.steps.length === 1 && one.steps[0].args.includes('--incremental'),
    'a --noEmit clause must become one incremental step'
  );
  check(
    refuses(() => planFrom('tsc --noEmit -p a.json && eslint .', undefined, [])),
    'an unknown clause must be refused, not skipped'
  );
  check(
    refuses(() => planFrom('', undefined, [])),
    'an empty script must be refused'
  );
  const withInstall = planFrom(
    `${MOBILE_INSTALL_CLAUSE} && tsc --noEmit -p packages/mobile/tsconfig.json`,
    undefined,
    []
  );
  check(
    withInstall.steps.length === 1 &&
      withInstall.steps[0].label === 'packages/mobile/tsconfig.json' &&
      withInstall.skipped.some((x) => x.startsWith('npm ci for packages/mobile')),
    'the packages/mobile install clause must be skipped with a note and its tsc clause kept as a step'
  );
  check(
    refuses(() =>
      planFrom(`npm ci --prefix ${PKG_FX}/other && tsc --noEmit -p a/tsconfig.json`, undefined, [])
    ),
    'an install clause for another prefix must still be refused'
  );
  check(
    refuses(() => planFrom(WORKERS_CLAUSE, undefined, [])),
    'a workers clause with no workers must be refused'
  );
  check(
    refuses(() => planFrom(WWW_CLAUSE, 'astro check', [])),
    'a changed www typecheck script must be refused, or the mirror checks something else than the original'
  );

  // THE INCREMENTAL CACHE MUST NOT SWALLOW AN ERROR. tsc stores diagnostics in tsbuildinfo, so a WARM second run over an unchanged bad file has to fail again; then a fixed file must pass on the same cache. Driven through the same runTsc() the real run uses, on the motivating shape.
  const tsc = tscPath(REPO_ROOT);
  if (tsc === undefined) {
    failures.push(
      'typescript is not installed (node_modules/typescript/bin/tsc missing). Run `npm install && npm run install:natives`.'
    );
  } else {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'typecheck-incremental-'));
    try {
      fs.writeFileSync(
        path.join(dir, 'tsconfig.json'),
        JSON.stringify({
          compilerOptions: { strict: true, types: [], lib: ['ES2022'], skipLibCheck: true },
          include: ['*.ts'],
        })
      );
      const bad =
        'const maybe: string | undefined = process.env.X;\nexport const r: Record<string, unknown> = maybe;\n';
      fs.writeFileSync(
        path.join(dir, 'probe.ts'),
        `declare const process: { env: Record<string, string | undefined> };\n${bad}`
      );
      const step = checkStep('probe', 'tsconfig.json', path.join(dir, '.cache'));
      const later = runTsc;
      const cold = await runTsc(tsc, step, dir);
      const warm = await later(tsc, step, dir);
      check(
        cold.code !== 0 && cold.output.includes('TS2322'),
        `a planted TS2322 must fail the cold run, got exit ${cold.code}: ${cold.output.slice(0, 200)}`
      );
      check(
        fs.existsSync(cacheFile('tsconfig.json', path.join(dir, '.cache'))),
        'CONTROL: the cold run must write its tsbuildinfo, or the warm run below is not warm'
      );
      check(
        warm.code !== 0 && warm.output.includes('TS2322'),
        `the WARM run over the same bad file must fail again, got exit ${warm.code}`
      );
      fs.writeFileSync(
        path.join(dir, 'probe.ts'),
        'export const r: Record<string, unknown> = { ok: true };\n'
      );
      const fixed = await later(tsc, step, dir);
      check(
        fixed.code === 0,
        `CONTROL: the fixed file must pass on the same cache, got exit ${fixed.code}: ${fixed.output.slice(0, 200)}`
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }

    // THE EXTENDS CHAIN, link by link: a relative link, an absolute one, a bare specifier that only resolves with `.json` appended, and a config that parses to null.
    const cdir = fs.mkdtempSync(path.join(os.tmpdir(), 'typecheck-extends-'));
    try {
      const pkg = path.join(cdir, 'node_modules', 'fx-base');
      fs.mkdirSync(pkg, { recursive: true });
      // The exports map exposes `./base.json` and not `./base`, so `require.resolve('fx-base/base')` throws and only the suffixed spelling resolves: without that, Node's own `.json` extension probing finds the file and the case passes on the unfixed code too.
      fs.writeFileSync(
        path.join(pkg, 'package.json'),
        '{"name":"fx-base","version":"1.0.0","exports":{"./base.json":"./base.json"}}'
      );
      fs.writeFileSync(path.join(pkg, 'base.json'), '{}');
      fs.writeFileSync(path.join(cdir, 'rel.json'), '{}');
      fs.writeFileSync(path.join(cdir, 'abs.json'), '{}');
      fs.writeFileSync(path.join(cdir, 'bare.json'), '{"extends":"fx-base/base"}');
      fs.writeFileSync(path.join(cdir, 'multi.json'), '{"extends":["./rel",""]}');
      fs.writeFileSync(
        path.join(cdir, 'absolute.json'),
        JSON.stringify({ extends: path.join(cdir, 'abs.json') })
      );
      fs.writeFileSync(path.join(cdir, 'null.json'), 'null');
      check(
        extendsChain(path.join(cdir, 'bare.json')).includes(
          fs.realpathSync(path.join(pkg, 'base.json'))
        ),
        'extends: a bare specifier that resolves only with .json appended must be followed'
      );
      check(
        extendsChain(path.join(cdir, 'multi.json')).includes(path.join(cdir, 'rel.json')),
        'extends: an array link without the suffix must be followed'
      );
      check(
        extendsChain(path.join(cdir, 'absolute.json')).includes(path.join(cdir, 'abs.json')),
        'extends: an absolute link must be followed'
      );
      check(
        extendsChain(path.join(cdir, 'null.json')).length === 0,
        'extends CONTROL: a config that parses to null names no link and must not throw'
      );
    } finally {
      fs.rmSync(cdir, { recursive: true, force: true });
    }

    // THE STAMP IS SOUND ONLY IF EVERY KIND OF INPUT CHANGE RE-CHECKS. Each case changes one kind of input after a clean, stamped run and requires the next run to RE-CHECK (and, where the change is an error, to FAIL); the unchanged case requires a SKIP, or the stamp saves nothing and the cases prove nothing about it. Fixture mtimes are set into the past because a stamp refuses inputs modified inside its own run window.
    const sdir = fs.mkdtempSync(path.join(os.tmpdir(), 'typecheck-stamp-'));
    let age = 1000;
    const put = (rel: string, text: string): void => {
      const abs = path.join(sdir, rel);
      fs.writeFileSync(abs, text);
      age -= 10;
      const when = new Date(Date.now() - age * 1000);
      fs.utimesSync(abs, when, when);
    };
    try {
      put(
        'base.json',
        JSON.stringify({
          compilerOptions: { strict: true, types: [], noLib: true, skipLibCheck: true },
        })
      );
      put('tsconfig.json', JSON.stringify({ extends: './base.json', include: ['src/*.ts'] }));
      fs.mkdirSync(path.join(sdir, 'src'));
      // `noLib` with the eight global types tsc demands: the fixtures need only primitives, and parsing the ES2022 lib on every one of thirteen runs was most of their cost.
      put(
        'src/shim.d.ts',
        ['Array<T>', 'Boolean', 'Function', 'IArguments', 'Number', 'Object', 'RegExp', 'String']
          .map((t) => `interface ${t} {}`)
          .concat(['interface CallableFunction {}', 'interface NewableFunction {}'])
          .join('\n')
      );
      put('src/a.ts', "export const a: string = 'a';\n");
      const step = checkStep('stamp', 'tsconfig.json', path.join(sdir, '.cache'));
      const run = () => runChecked(tsc, step, sdir, runTsc);
      const first = await run();
      check(
        first.code === 0 && first.unchanged !== true,
        `stamp: the first run must CHECK and pass, got exit ${first.code}: ${first.output.slice(0, 300)}`
      );
      check(fs.existsSync(stampPath(step)), 'stamp: a clean run must write its stamp');
      check(
        (await run()).unchanged === true,
        'stamp CONTROL: an unchanged project must be SKIPPED'
      );
      put('src/a.ts', 'export const a: string = 1;\n');
      const edited = await run();
      check(
        edited.unchanged !== true && edited.code !== 0 && edited.output.includes('TS2322'),
        `stamp: an EDITED file must be re-checked and its error caught, got exit ${edited.code}`
      );
      check(!fs.existsSync(stampPath(step)), 'stamp: a red run must delete the stamp');
      check((await run()).code !== 0, 'stamp: a red project must stay red on the next run');
      put('src/a.ts', "export const a: string = 'a';\n");
      check((await run()).code === 0, 'stamp CONTROL: the repaired file passes');
      put('src/b.ts', 'export const b: number = "b";\n');
      const added = await run();
      check(
        added.unchanged !== true && added.code !== 0,
        `stamp: a NEW file the include globs pick up must be re-checked and fail, got exit ${added.code}`
      );
      fs.rmSync(path.join(sdir, 'src', 'b.ts'));
      check((await run()).code === 0, 'stamp CONTROL: removing the bad file passes again');
      check((await run()).unchanged === true, 'stamp CONTROL: and the next run skips');
      // SAME SIZE, different content: `string` and `number` are both six bytes, so only the mtime and the content hash can see this edit.
      put('src/a.ts', "export const a: number = 'a';\n");
      const sameSize = await run();
      check(
        sameSize.unchanged !== true && sameSize.code !== 0,
        `stamp: a SAME-SIZE edit must be re-checked and fail, got exit ${sameSize.code}`
      );
      put('src/a.ts', "export const a: string = 'a';\n");
      check((await run()).code === 0, 'stamp CONTROL: the same-size repair passes');
      check(
        (await run()).unchanged === true,
        'stamp CONTROL: settled again before the next change'
      );
      put(
        'tsconfig.json',
        JSON.stringify({ extends: './base.json', include: ['src/*.ts'] }, null, 1)
      );
      check((await run()).unchanged !== true, 'stamp: a changed tsconfig must re-check');
      check(
        (await run()).unchanged === true,
        'stamp CONTROL: settled again before the next change'
      );
      put(
        'base.json',
        JSON.stringify({
          compilerOptions: { strict: false, types: [], noLib: true, skipLibCheck: true },
        })
      );
      check(
        (await run()).unchanged !== true,
        'stamp: a changed config in the extends chain must re-check'
      );
      check(
        (await run()).unchanged === true,
        'stamp CONTROL: settled again before the next change'
      );
      put('package-lock.json', '{}\n');
      check((await run()).unchanged !== true, 'stamp: a lockfile appearing must re-check');
      check(
        (await run()).unchanged === true,
        'stamp CONTROL: settled again before the next change'
      );
      // A6: A TOUCH IS NOT A CHANGE. The same bytes rewritten (a clone refresh, a rebuild of an identical dist) move the mtime only, and the skip key falls back to the content hash, so the project still skips.
      put('src/a.ts', "export const a: string = 'a';\n");
      const touched = await run();
      check(
        touched.unchanged === true,
        `stamp A6: a file rewritten with the SAME bytes (mtime moved) must still skip, got ${describeRun(touched)}`
      );
      put('src/a.ts', "export const a: string = 'b';\n");
      const moved = await run();
      check(
        moved.unchanged !== true && describeRun(moved).includes('ran: src/a.ts changed'),
        `stamp A6 CONTROL: a content change re-runs tsc and the line names the input that moved, got ${describeRun(moved)}`
      );
      put('src/a.ts', "export const a: string = 'a';\n");
      check((await run()).unchanged !== true, 'stamp A6: restoring the content re-checks once');
      check((await run()).unchanged === true, 'stamp A6 CONTROL: then settles');
      // Inside the run window: an input modified during the run must not be stamped.
      fs.writeFileSync(path.join(sdir, 'src', 'a.ts'), "export const a: string = 'b';\n");
      const racing = await run();
      check(
        racing.code === 0 &&
          !fs.existsSync(stampPath(step)) &&
          describeRun(racing).includes('no stamp: src/a.ts was modified during the run'),
        `stamp: an input modified inside the run window must leave NO stamp, and the line must say which input, got ${describeRun(racing)}`
      );
      const bare = await runChecked(
        tsc,
        { ...step, config: undefined } as TscStep,
        sdir,
        async (_t, s) => ({ code: 0, output: '', step: s, ms: 0 })
      );
      check(
        bare.noStamp === undefined && !describeRun(bare).includes('no stamp'),
        `stamp: a step with no config prints no stamp refusal, got ${describeRun(bare)}`
      );
      check(
        writeStamp(sdir, tsc, step, 'no paths here\n', 0) !== undefined,
        'stamp: a clean run whose output lists no program file must NOT be stamped (it would never go stale)'
      );
    } finally {
      fs.rmSync(sdir, { recursive: true, force: true });
    }
  }

  // A red from the cache is retried from no tsbuildinfo (2026-10-08, the plyr TS1192). The fake runner fails exactly while a tsbuildinfo exists, so it models a poisoned cache without a real tsc.
  {
    const rdir = fs.mkdtempSync(path.join(os.tmpdir(), 'tci-retry-'));
    try {
      const step = checkStep('retry', 'tsconfig.json', rdir);
      const info = buildInfoPath(step) ?? '';
      let calls = 0;
      const fake =
        (fails: (poisoned: boolean) => boolean): TscRunner =>
        (_tsc, s) => {
          calls += 1;
          const poisoned = fs.existsSync(info);
          // tree-write: safe the retry selftest's tsbuildinfo sits in its own mkdtemp directory under os.tmpdir()
          fs.writeFileSync(info, 'built');
          return Promise.resolve({ step: s, code: fails(poisoned) ? 1 : 0, ms: 0, output: '' });
        };
      // tree-write: safe the retry selftest's tsbuildinfo sits in its own mkdtemp directory under os.tmpdir()
      fs.writeFileSync(info, 'stale');
      const healed = await runChecked(
        tsc ?? '',
        step,
        rdir,
        fake((p) => p)
      );
      check(
        healed.code === 0 && calls === 2 && healed.output.includes('the cache was stale'),
        `retry: a red from a poisoned tsbuildinfo must be retried from none and pass, got exit ${healed.code} after ${calls} call(s)`
      );
      calls = 0;
      // tree-write: safe the retry selftest's tsbuildinfo sits in its own mkdtemp directory under os.tmpdir()
      fs.writeFileSync(info, 'stale');
      const real = await runChecked(
        tsc ?? '',
        step,
        rdir,
        fake(() => true)
      );
      check(
        real.code === 1 && calls === 2,
        `retry: a red that a clean program reproduces must stand, got exit ${real.code} after ${calls} call(s)`
      );
      calls = 0;
      // tree-write: safe the retry selftest's tsbuildinfo sits in its own mkdtemp directory under os.tmpdir()
      fs.rmSync(info, { force: true });
      const uncached = await runChecked(
        tsc ?? '',
        step,
        rdir,
        fake(() => true)
      );
      check(
        uncached.code === 1 && calls === 1,
        `retry CONTROL: a red with no tsbuildinfo to blame runs once, got ${calls} call(s)`
      );
    } finally {
      fs.rmSync(rdir, { recursive: true, force: true });
    }
  }

  if (failures.length > 0) {
    process.stderr.write('CONTROL FAILED: typecheck-incremental --selftest did not fire\n');
    for (const f of failures) process.stderr.write(`  - ${f}\n`);
    return 1;
  }
  process.stdout.write(`typecheck-incremental: selftest ok (${assertions} assertions)\n`);
  return 0;
}

/** Why packages/www/.astro needs an `astro sync`, or undefined when the generated types exist and are newer than the content config. Pure over the file times, so the selftest drives it. */
export function wwwSyncReason(
  generated: { readonly types?: number; readonly content?: number },
  configMtime: number | undefined
): string | undefined {
  if (generated.types === undefined || generated.content === undefined) {
    return 'packages/www/.astro/types.d.ts or content.d.ts is absent';
  }
  if (configMtime !== undefined && configMtime > generated.content) {
    return 'src/content.config.ts is newer than .astro/content.d.ts';
  }
  return undefined;
}

function mtime(file: string): number | undefined {
  try {
    return fs.statSync(file).mtimeMs;
  } catch {
    return undefined;
  }
}

/** Runs `astro sync` for packages/www only when its generated types are absent or stale; a warm tree pays three stat calls. Returns an error text on failure. */
function syncWwwIfNeeded(root: string): string | undefined {
  const www = path.join(root, 'packages', 'www');
  const reason = wwwSyncReason(
    {
      types: mtime(path.join(www, '.astro', 'types.d.ts')),
      content: mtime(path.join(www, '.astro', 'content.d.ts')),
    },
    mtime(path.join(www, 'src', 'content.config.ts'))
  );
  if (reason === undefined) return undefined;
  process.stdout.write(`  astro sync for packages/www (${reason})\n`);
  const bin = path.join(root, 'node_modules', 'astro', 'bin', 'astro.mjs');
  const r = spawnSync(process.execPath, [bin, 'sync'], {
    cwd: www,
    encoding: 'utf-8',
    env: process.env,
  });
  if (r.status !== 0) return `astro sync failed (exit ${r.status}): ${r.stderr}${r.stdout}`;
  return undefined;
}

async function main(argv: readonly string[]): Promise<number> {
  if (argv.includes('--selftest')) return selftest();
  const tsc = tscPath(REPO_ROOT);
  if (tsc === undefined) {
    process.stderr.write(
      'typecheck-incremental: typescript is not installed (node_modules/typescript/bin/tsc missing), so nothing was checked.\n  fix: npm install && npm run install:natives\n'
    );
    return 1;
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf-8')) as {
    scripts?: Record<string, string>;
  };
  const script = pkg.scripts?.['check:types'];
  if (script === undefined) {
    process.stderr.write(
      'typecheck-incremental: package.json has no check:types script to mirror, so nothing was checked.\n'
    );
    return 1;
  }
  const wwwPkg = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, 'packages', 'www', 'package.json'), 'utf-8')
  ) as { scripts?: Record<string, string> };
  let plan: Plan;
  try {
    plan = planFrom(script, wwwPkg.scripts?.typecheck, workerConfigs(REPO_ROOT));
    refuseBelowFloor(plan);
  } catch (err) {
    if (err instanceof PlanRefusal) {
      process.stderr.write(`typecheck-incremental: ${err.message}\n`);
      return 1;
    }
    throw err;
  }
  const missingDeps = plan.steps
    .map((s) => s.label)
    .filter((l) => l.startsWith('workers/'))
    .filter((l) => !fs.existsSync(path.join(REPO_ROOT, path.dirname(l), 'node_modules')));
  const mobileMissing =
    plan.steps.some((s) => s.label === 'packages/mobile/tsconfig.json') &&
    !fs.existsSync(path.join(REPO_ROOT, 'packages', 'mobile', 'node_modules'));
  if (mobileMissing) {
    process.stderr.write(
      `typecheck-incremental: packages/mobile has no node_modules, so its types cannot resolve and it would be UNCHECKED. The step this mirror skips is '${MOBILE_INSTALL_CLAUSE}'.\n  fix: ${MOBILE_INSTALL_CLAUSE} (a lease or ci:quick clone gets it from the seeder, REQUIRED_INSTALL_DIRS in scripts/ci-runner/quick-clone.ts)\n`
    );
    return 1;
  }
  if (missingDeps.length > 0) {
    process.stderr.write(
      `typecheck-incremental: ${missingDeps.length} worker project(s) have no node_modules, so their types cannot resolve and they would be UNCHECKED: ${missingDeps.join(', ')}\n  fix: ${WORKERS_INSTALL}\n`
    );
    return 1;
  }

  const syncError = syncWwwIfNeeded(REPO_ROOT);
  if (syncError !== undefined) {
    process.stderr.write(`typecheck-incremental: ${syncError}\n`);
    return 1;
  }
  const started = Date.now();
  // The grant the ci-runner sized at launch (CI_RUNNER_CORES), else every core this process may run on; no cap of its own (agent/plans/PLAN-prepush-full-cpu.md PF3, operator ruling 2026-10-05).
  const width = grantedCores();
  const results = await execute(tsc, plan, REPO_ROOT, width);
  const wall = Date.now() - started;
  const failed = results.filter((r) => r.code !== 0);
  const notRun = plan.steps.length - results.length;
  for (const r of results) {
    process.stdout.write(
      `  ${r.code === 0 ? 'ok  ' : 'FAIL'} ${secs(r.ms).padStart(6)}  ${r.step.label}${describeRun(r)}\n`
    );
  }
  for (const s of plan.skipped) process.stdout.write(`  skipped: ${s}\n`);
  if (failed.length > 0 || notRun > 0) {
    for (const r of failed) {
      process.stderr.write(
        `\ntypecheck-incremental: ${r.step.label} FAILED (exit ${r.code})\n${r.output}` +
          `  rerun: npx tsc ${r.step.args.join(' ')}\n`
      );
    }
    if (notRun > 0) {
      process.stderr.write(
        `typecheck-incremental: ${notRun} project(s) NOT RUN because a build-mode step failed first; fix it and rerun.\n`
      );
    }
    return 1;
  }
  const builds = plan.steps.filter((s) => s.phase === 'build').length;
  const skippedUnchanged = results.filter((r) => r.unchanged === true).length;
  process.stdout.write(
    `typecheck-incremental: ${results.length} project step(s) clean in ${secs(wall)} (${builds} build-mode, ${results.length - builds - skippedUnchanged} incremental --noEmit checked, ${skippedUnchanged} unchanged since a clean run; floor ${MIN_PROJECTS}, cache ${CACHE_DIR}), mirroring package.json check:types\n`
  );
  return 0;
}

if (isEntryPoint(import.meta.filename)) {
  main(process.argv.slice(2))
    .then((code) => {
      process.exitCode = code;
    })
    .catch((err: unknown) => {
      process.stderr.write(
        `typecheck-incremental: ${err instanceof Error ? err.stack : String(err)}\n`
      );
      process.exitCode = 1;
    });
}
