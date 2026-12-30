#!/usr/bin/env tsx
/**
 * trace-honest: fail a gate that reads a tracked path its `paths` do not declare (agent/plans/PLAN-ciquick-cpu.md A3).
 *
 * WHY. Carry is sound only while a gate's `paths` name everything it reads. A gate whose glob misses one input keeps a green across a change to that input, and nothing downstream notices: the receipt says carried, the push guard re-hashes the declared inputs and agrees. path-trace.ts writes paths from one trace; this gate keeps them true afterwards, for traced and hand-declared sets alike.
 *
 * TWO INDEPENDENT MODES.
 *   - `trace` re-runs the gate under strace (path-trace.ts `traceCommand`) and fails on any tracked read outside `paths ∪ GLOBAL_INPUTS ∪ leaf closure`, any listed directory (a missed lookup's nearest tracked directory included) that is neither in `lists` nor reached by a declared `paths` or `names` glob, a name-only `git ls-files` scan without the `names` it folds to (`**`, or its pathspec globs), content read through git (a narrowed `ls-files -s`, a `git diff <file>`) outside `paths`, a history read pinned to a ref that `refs` does not declare, a read inside a submodule whose gitlink is undeclared, any other git history or index read (a gate with paths may locate the repository, and read history only at the refs it declares), and any connection to the network. Each finding names the path and the fix.
 *   - `sparse` builds a directory holding ONLY the declared inputs (copied; a `lists` child or a `names` match that is not declared content enters as an EMPTY placeholder, so its name is there and its bytes are not), the dependency trees (hard-link copies, as quick-clone.ts does, so workspace links resolve inside it), the ignored build output (hard-link copies) and the read-only toolchain caches (symlinks), and runs the gate there. A verdict that differs from the same gate's run in the real tree means it needed something undeclared. It shares no code path with the tracer's attribution, so a blind spot in one (a daemon read, io_uring) is not a blind spot in both.
 *
 * WHICH GATES. Every lock entry with `paths`, `lists` or `names` and `gate: true` that is not carry-exempt or ciOnly is a candidate. `--quick` judges the candidates whose lock entry changed, or one of whose leaf-closure files changed, since the last push (quick-select.ts `resolvePushBase`), and every gate whose declared TS modules gained, in that same change, an import its inputs do not name (import-drift.ts), whose declared Python modules gained one, or where the tree gained a folder or file it walks (quick-drift.ts), read from the push base or its receipt (static, no strace, so a drifted trace is re-traced without a rotation; `--full` reads the drift since each gate's own ledger tree instead, quickSelection); an unresolvable base is a failure, never an empty pass. The trace pass has a wall budget (`--budget-s`, QUICK_BUDGET_S by default in `--quick`, none otherwise): no trace starts after it, a running one is cut at it, and every gate it left is a named failure. `--rotation <i>/<n>` judges bucket i of n, balanced by measured cost; `--rotation auto` takes i from the UTC day of the year over n = 3. Sparse mode takes the `--sparse-top` (default 10) costliest gates of the selection.
 *
 * ALREADY JUDGED. A push base can sit thousands of commits back (2026-12-07: 3,298 unpushed commits on the development branch, 288 of 290 candidates touched, past 300 s), so the touched half alone re-judges the same gates on every run of an unchanged tree. The record of a judged gate is its trace receipt (trace-receipt.ts: the lock entry, the leaf closure and the judge key it traced clean at). `--quick` drops from its touched half every gate whose receipt still matches, so the wall budget goes to work nobody has judged; the import-drift half is never dropped, since a receipt does not cover the declared modules. `--quick --full`, `--mode sparse` or `both` (a receipt vouches for no sparse verdict), a rotation and a named `--gate` drop nothing. A trace that judged a gate clean (exit 0, no finding, not capped, its fingerprint unchanged across its own trace, cleanTrace) writes its receipt when the judge key read after the last trace still equals the one read before the first; a named run writes none, since `trace-receipt.ts --gate` is the seed that names gates and writes its own. A FAIL writes nothing and is judged again on every run.
 *
 * NEVER GREEN ON NOTHING. Zero candidates in the lock is a failure (the gate is not seeing the estate). A selection of zero is green only in `--quick`, and says how many candidates it saw and against which base. A red gate is a finding: its trace may be partial and its sparse verdict is meaningless.
 *
 * Usage:
 *   tsx scripts/ci-runner/trace-honest.ts [--mode trace|sparse|both] [--quick [--base <ref>] [--full]] [--budget-s N] [--rotation <i>/<n>|auto] [--gate <id> ...] [--origin declared|traced] [--sparse-top N] [--jobs N] [--max-log-mb N] [--list]
 *   tsx scripts/ci-runner/trace-honest.ts --selftest
 *
 * AS A GATE (check:ci-gate-paths-honest, PLAN-ciquick-cpu.md W3.3). Locally `--quick --mode trace` judges the gates a push changed against the push base, after `--selftest`, whose planted-defect controls no other gate runs. In CI the quality-i18n step installs strace, builds the CLI and passes `--base origin/${GITHUB_BASE_REF:-main}`, since a workflow checkout is detached and no push base resolves from a branch; that lane checks out full history, which the merge-base needs. The full rotation is `--rotation auto --mode both --sparse-top 10`; it runs weekly as the `trace-rotation` job of .github/workflows/ci.yml (the scheduled run, and a dispatch on main), since the drift workflow the plan named was retired (24c9f6ba16) and one 15-minute lane cannot hold the union of setups a third of the estate needs.
 *
 * ---- gate ----
 * id: check:ci-gate-paths-honest
 * step: Gate paths are honest
 * run: npx tsx scripts/ci-runner/trace-honest.ts --selftest && npx tsx scripts/ci-runner/trace-honest.ts --quick --mode trace
 * lane: quality-i18n
 * needs: node
 * emit: false
 * blocker: BLOCKER: the step installs strace, builds the CLI and passes a --base derived from GITHUB_BASE_REF before the gate runs; an emitted step carries one command line, so it would run with no strace and no base and refuse every push.
 * why: carry is sound only while a gate's declared inputs name everything it reads; a glob that misses one input keeps a green across a change to that input.
 * ---- end gate ----
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { isEntryPoint } from '../lib/entry-point.js';
import { policyPath } from '../lib/policy-paths.js';
import { shared as runRoot } from '../lib/runtmp.js';
import { GateCores, gateCoresSelftest } from './gate-cores.js';
import { catBlobs, gainedImports, makeNewImports } from './import-drift.js';
import {
  CARRY_EXEMPT_REL,
  exemptIdsOf,
  matchGlob,
  RUNNER_DATA,
  runnerDataReaders,
  scriptsMapOf,
} from './input-hash.js';
import { openLease, type RunnerLease } from './lease-client.js';
import {
  attribute,
  DEFAULT_MAX_LOG_MB,
  foldListings,
  installEntrySignals,
  LOCK_REL,
  liveGroupCount,
  logCapCases,
  moduleCacheRefusal,
  needsClosure,
  pidRunning,
  REPO_ROOT,
  type RepoView,
  repoView,
  type TraceRun,
  tempDisposalCases,
  traceCommand,
  traceRefusal,
  trackLiveGroup,
  waitPidGone,
  writeStraceStub,
} from './path-trace.js';
import { gainedShape, LONG_TRACE_S, makeDrift, treeGain } from './quick-drift.js';
import { leafClosure, resolvePushBase } from './quick-select.js';
import {
  BUILD_PRODUCERS,
  declaredGlobs,
  type Finding,
  fixFor,
  globDeclared,
  isDeclared,
  type LockEntry,
  traceFindings,
} from './trace-judge.js';
import { TRACE_LEDGER } from './trace-ledger.js';
import {
  type Fingerprint,
  fingerprint,
  foldReceipts,
  judgeKey,
  RECEIPT_VERSION,
  type Receipt,
  readCommit,
  receiptsPath,
  straceVersion,
  validity,
} from './trace-receipt.js';
import { LEASE_HELD_ENV, spawnWatched } from './watched-spawn.js';

/** Read-only toolchain caches the sparse directory links rather than copies (quick-clone.ts LINKED_CACHES). */
const LINKED_CACHES = ['.ci/cache/toolchain', '.ci/cache/bin', '.venv'];
const DURATIONS_REL = '.ci/cache/gate-durations.json';
const UNPRICED_MS = 60_000;
/**
 * The default wall budget of a `--quick` trace pass, seconds. The gate is `slow` with a 900 s budgetS, which is also its kill timer while it is unmeasured (gate-timeout.ts), so the pass stops starting traces and cuts the running ones at 600 s, leaving the build, the selection and the report room inside that timer. A gate the pass did not finish is a named failure, never a pass. `--budget-s 0` lifts it.
 */
export const QUICK_BUDGET_S = 600;

/** The timeout one trace may run under: its own limit, cut to what is left of the pass's budget. Undefined when the budget is spent and the trace must not start; `deadline` Infinity is no budget. */
export function budgetedTimeoutS(
  timeoutS: number,
  deadline: number,
  now: number
): number | undefined {
  if (deadline === Number.POSITIVE_INFINITY) return timeoutS;
  const left = (deadline - now) / 1000;
  return left <= 0 ? undefined : Math.min(timeoutS, left);
}

/** Bucket `index` (1-based) of `of`: the ids dealt longest first onto the lightest bucket, so every bucket costs about the same. */
export function rotation(
  ids: readonly string[],
  costMs: (id: string) => number,
  index: number,
  of: number
): string[] {
  const buckets = Array.from({ length: of }, () => ({ ms: 0, ids: [] as string[] }));
  const sorted = [...ids].sort((a, b) => costMs(b) - costMs(a) || (a < b ? -1 : a > b ? 1 : 0));
  for (const id of sorted) {
    let best = 0;
    for (let b = 1; b < of; b++) if (buckets[b].ms < buckets[best].ms) best = b;
    buckets[best].ms += costMs(id);
    buckets[best].ids.push(id);
  }
  return buckets[index - 1].ids;
}

/** `auto` is today's bucket: the UTC day of the year modulo `of`, plus one. */
export function rotationIndex(spec: string, now: Date): { index: number; of: number } {
  if (spec === 'auto') {
    const start = Date.UTC(now.getUTCFullYear(), 0, 1);
    const day = Math.floor((now.getTime() - start) / 86_400_000);
    return { index: (day % 3) + 1, of: 3 };
  }
  const m = /^(\d+)\/(\d+)$/.exec(spec);
  if (m === null) throw new Error(`--rotation takes <i>/<n> or auto, got ${spec}`);
  const index = Number(m[1]);
  const of = Number(m[2]);
  if (of < 1 || index < 1 || index > of) throw new Error(`--rotation ${spec}: need 1 <= i <= n`);
  return { index, of };
}

/** Candidates whose lock entry or leaf closure changed between `baseLock` and `lock`, given the changed files. */
export function touchedCandidates(
  candidates: readonly LockEntry[],
  baseLock: ReadonlyMap<string, LockEntry>,
  changed: ReadonlySet<string>,
  leafFilesOf: (e: LockEntry) => ReadonlySet<string>
): Array<{ id: string; why: string }> {
  const out: Array<{ id: string; why: string }> = [];
  for (const e of candidates) {
    const before = baseLock.get(e.id);
    if (before === undefined) {
      out.push({ id: e.id, why: 'new lock entry' });
      continue;
    }
    if (JSON.stringify(before) !== JSON.stringify(e)) {
      out.push({ id: e.id, why: 'lock entry changed' });
      continue;
    }
    const hit = [...leafFilesOf(e)].find((f) => changed.has(f));
    if (hit !== undefined) out.push({ id: e.id, why: `leaf closure file ${hit} changed` });
  }
  return out;
}

/** What `--quick` judges, and how many traced gates' drift since their own trace it left for `--full`. */
export interface QuickSelection {
  selected: Array<{ id: string; why: string }>;
  /** Traced gates whose drift was read against the run's base, not since their own trace tree (0 under `full`). */
  sinceBase: number;
  /** Gates holding a valid receipt whose drift was read since the commit their receipt was traced at (0 under `full`). */
  sinceReceipt: number;
  /** Touched gates dropped because their trace receipt still matches (always empty under `full`). */
  judged: string[];
}

/** Splits the touched half into the gates still to judge and the ones whose trace receipt (trace-receipt.ts `validity`) still matches their lock entry, leaf closure and the judge `judge`. quickSelection asks about every candidate: `judged` counts the touched ones, `readAt` holds each valid receipt's commit. */
export function dropReceipted<T extends { id: string }>(
  touched: readonly T[],
  receipts: ReadonlyMap<string, Receipt>,
  byId: ReadonlyMap<string, LockEntry>,
  fingerprintOf: (e: LockEntry) => Fingerprint,
  judge: string
): { kept: T[]; judged: string[]; readAt: Map<string, string> } {
  const ids = new Set(touched.map((t) => t.id));
  const mine = new Map([...receipts].filter(([id]) => ids.has(id)));
  const valid = new Set(validity(mine, byId, fingerprintOf, judge).valid);
  return {
    kept: touched.filter((t) => !valid.has(t.id)),
    judged: touched.filter((t) => valid.has(t.id)).map((t) => t.id),
    readAt: new Map(
      [...mine].flatMap(([id, r]): [string, string][] =>
        valid.has(id) && r.readAt !== undefined ? [[id, r.readAt]] : []
      )
    ),
  };
}

/** May a trace issue a receipt: no finding, exit 0, a whole log (not capped), a closure inside the walk cap, and the lock entry and leaf closure unchanged across the trace (trace-receipt.ts seed's rules). */
export function cleanTrace(
  findings: number,
  run: { exit: number; capped: boolean },
  before: Fingerprint,
  after: Fingerprint
): boolean {
  return (
    findings === 0 &&
    run.exit === 0 &&
    !run.capped &&
    !before.capped &&
    !after.capped &&
    before.entry === after.entry &&
    before.closure === after.closure
  );
}

/** Appends a trace receipt for every gate this run traced clean, unless the judge moved while the traces ran (a changed judge vouches for none of them). A write that fails is a warning: the next run judges those gates again. */
export function writeCleanReceipts(
  file: string,
  root: string,
  clean: ReadonlyArray<{ id: string; fp: Fingerprint; wallS: number }>,
  judge: string,
  judgeNow: () => string,
  /** `readCommit` taken before the first trace; recorded only when it still answers the same now. */
  readBefore?: string
): number {
  try {
    if (judgeNow() !== judge) {
      console.error(
        'trace-honest: WARNING the trace judge changed while the traces ran, so no trace receipt is written'
      );
      return 0;
    }
    const head = git(root, ['rev-parse', 'HEAD'])?.trim() ?? '';
    const at = new Date().toISOString();
    const readAt =
      readBefore !== undefined && readCommit(root) === readBefore ? readBefore : undefined;
    const rows = clean.map((c) => {
      const r: Receipt = {
        v: RECEIPT_VERSION,
        gate: c.id,
        judge,
        entry: c.fp.entry,
        closure: c.fp.closure,
        files: c.fp.files,
        head,
        at,
        cpuS: null,
        wallS: c.wallS,
        ...(readAt === undefined ? {} : { readAt }),
      };
      return `${JSON.stringify(r)}\n`;
    });
    // tree-write: safe appends receipt rows to the receipts file under the git common dir (trace-receipt.ts receiptsPath), not the work tree
    fs.appendFileSync(file, rows.join(''));
    return rows.length;
  } catch (err) {
    console.error(
      `trace-honest: WARNING no trace receipt was written (${(err as Error).message}); the next run judges these gates again`
    );
    return 0;
  }
}

/**
 * The `--quick` selection. The touched half is touchedCandidates. The drift half (import-drift.ts) reads, by default, only the imports THIS change added to a gate's declared modules: it diffs from `base`, the run's merge base, not from each gate's ledger tree. An import gained in an EARLIER change was that change's run to catch, and `full` (`--quick --full`) reads it again since each trace. Read since the ledger trees, one runner file changed on 2026-12-08 re-traced 79 gates whose declared globs it did not even need to touch, check:ci-account-server among them, and the gate was still running at 29 minutes (#4580b320).
 *
 * A gate dropped on its receipt is read since the commit that receipt was traced at (`readAt`): an import its modules held then was under the trace that found it clean. Read since the push base instead, 18,086 changed files back, 121 gates holding a valid receipt were traced again on every run, one of them for 720 s of a 600 s budget (2026-12-23). An import gained after the receipt still selects the gate. A receipt with no `readAt`, or one whose commit this clone does not hold, is read since the base.
 */
export function quickSelection(
  candidates: readonly LockEntry[],
  baseLock: ReadonlyMap<string, LockEntry>,
  changed: ReadonlySet<string>,
  leafFilesOf: (e: LockEntry) => ReadonlySet<string>,
  ledger: Readonly<Record<string, { tree: string; verdict: string } | undefined>>,
  gainedOf: (
    rows: ReadonlyArray<{ e: LockEntry; tree: string }>
  ) => ReadonlyMap<string, readonly string[] | null>,
  base: string,
  full: boolean,
  /** The already-judged split of the touched half (dropReceipted); never applied under `full`. */
  drop?: (touched: Array<{ id: string; why: string }>) => {
    kept: Array<{ id: string; why: string }>;
    judged: string[];
    readAt: ReadonlyMap<string, string>;
  }
): QuickSelection {
  const touched = touchedCandidates(candidates, baseLock, changed, leafFilesOf);
  // The untouched gates are asked about too: one that holds a valid receipt is read since that receipt, as a dropped one is.
  const hit = new Set(touched.map((x) => x.id));
  const still = candidates.filter((e) => !hit.has(e.id)).map(({ id }) => ({ id, why: '' }));
  const split = !full && drop !== undefined ? drop([...touched, ...still]) : undefined;
  const selected = split === undefined ? touched : split.kept.filter((x) => hit.has(x.id));
  // A dropped gate stays open to the drift half: its receipt does not cover its declared modules.
  const have = new Set(selected.map((x) => x.id));
  const rows = candidates.flatMap((e) => {
    if (have.has(e.id)) return [];
    if (!full) return [{ e, tree: split?.readAt.get(e.id) ?? base }];
    // Only a traced gate has a trace of its own to read since.
    const row = ledger[e.id];
    return e.pathsOrigin === 'traced' && row?.verdict === 'paths' ? [{ e, tree: row.tree }] : [];
  });
  const gained = new Map(gainedOf(rows));
  // Null is a commit this clone does not hold: unknown, never "no import gained". The base is one it does hold.
  const lost = rows.filter(
    (r) => !full && r.tree !== base && (gained.get(r.e.id) ?? null) === null
  );
  if (lost.length > 0) {
    for (const r of lost) r.tree = base;
    for (const [id, g] of gainedOf(lost)) gained.set(id, g);
  }
  for (const { e, tree } of rows) {
    const g = gained.get(e.id);
    if (g !== null && g !== undefined && g.length > 0)
      selected.push({
        id: e.id,
        why: `the tree gained ${g.length} import(s), folder(s) or file(s) in its reach and outside its paths since ${full ? 'its trace' : tree === base ? 'the base' : 'its receipt'} (${g.slice(0, 2).join(', ')})`,
      });
  }
  // A dropped gate the drift half took back is judged in this run, so it is not counted as already judged.
  const chosen = new Set(selected.map((x) => x.id));
  return {
    selected,
    sinceBase: full ? 0 : rows.filter((r) => r.tree === base).length,
    sinceReceipt: full ? 0 : rows.filter((r) => r.tree !== base).length,
    judged: (split?.judged ?? []).filter((id) => hit.has(id) && !chosen.has(id)),
  };
}

// ---------------------------------------------------------------------------
// running
// ---------------------------------------------------------------------------

function git(root: string, args: readonly string[]): string | undefined {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
  return r.status === 0 ? r.stdout.trim() : undefined;
}

function runPlain(
  cmd: string,
  cwd: string,
  timeoutS: number,
  env: NodeJS.ProcessEnv = process.env
): Promise<{ exit: number; tail: string }> {
  return new Promise((resolve) => {
    const chunks: string[] = [];
    // Its own group (the timeout and the signal handler kill it whole), with the runner-death watch: a SIGKILLed trace-honest runs no handler, and the gate would otherwise outlive it.
    const child = spawnWatched('bash', ['-c', cmd], {
      cwd,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout?.on('data', (d) => chunks.push(String(d)));
    child.stderr?.on('data', (d) => chunks.push(String(d)));
    const untrack = trackLiveGroup(child.pid);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (child.pid !== undefined) process.kill(-child.pid, 'SIGKILL');
      } catch {
        // already gone
      }
    }, timeoutS * 1000);
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      untrack();
      resolve({
        exit: timedOut ? 124 : (code ?? (signal ? 128 : 1)),
        tail: chunks.join('').split('\n').slice(-12).join('\n'),
      });
    });
    child.on('error', () => {
      // A pid assigned before the error must not stay registered: a later signal would kill -pid, a group that may have been reused.
      clearTimeout(timer);
      untrack();
      resolve({ exit: 127, tail: 'spawn failed' });
    });
  });
}

/** Runs a gate under its core grant: the grant's environment (the width every gate is told) is the one the child sees. */
function runGate(
  cmd: string,
  cwd: string,
  timeoutS: number,
  grant: { env: NodeJS.ProcessEnv }
): Promise<{ exit: number; tail: string }> {
  return runPlain(cmd, cwd, timeoutS, grant.env);
}

/** The options one traced gate runs under: the grant's environment, never the launcher's own. */
export function traceOptionsFor(
  id: string,
  args: { timeoutS: number; maxLogMb: number },
  grant: { env: NodeJS.ProcessEnv }
): { timeoutS: number; label: string; env: NodeJS.ProcessEnv; maxLogMb: number } {
  return { timeoutS: args.timeoutS, label: id, env: grant.env, maxLogMb: args.maxLogMb };
}

/** Removes a sparse tree and then hands the grant back: a removal that throws must not keep the tokens held, since the next take would wait on them with no deadline. */
export async function finishSparse(
  dir: string | undefined,
  remove: (dir: string) => void,
  give: () => Promise<void>
): Promise<void> {
  try {
    if (dir !== undefined) remove(dir);
  } finally {
    await give();
  }
}

/** The finding for a trace the log limit killed: its read set is partial, so it is never a pass and says how to proceed. */
export function capFindings(
  id: string,
  run: Pick<TraceRun, 'capped' | 'logBytes'>,
  maxLogMb: number
): Finding[] {
  if (!run.capped) return [];
  return [
    {
      id,
      mode: 'trace',
      what: `trace-log-cap: strace logs passed ${maxLogMb} MB (${Math.round(run.logBytes / 1048576)} MB written) and the trace was killed, so its read set is partial`,
      fix: `split the gate or raise --max-log-mb (now ${maxLogMb})`,
    },
  ];
}

/** Free bytes on the filesystem holding `dir` (fs.statfsSync). `TRACE_HONEST_FREE_BYTES` replaces the reading, a seam for the selftest so its controls never depend on the host's real free space. */
function freeBytes(dir: string): number {
  const fake = process.env.TRACE_HONEST_FREE_BYTES;
  if (fake !== undefined && /^\d+$/.test(fake)) return Number(fake);
  const st = fs.statfsSync(dir);
  return Number(st.bavail) * Number(st.bsize);
}

const GIB = 1024 ** 3;

/** What one trace needs free before it starts: its log limit per parallel job, and 20 GiB beside them (D4). */
export function requiredFreeBytes(jobs: number, maxLogMb: number): number {
  return jobs * maxLogMb * 1024 * 1024 + 20 * GIB;
}

/**
 * Fits the parallel width to the disk: the most jobs (down to 1) whose logs plus the 20 GiB headroom fit `free`. `fits` is false when even one job does not, and `need` is then the one-job requirement, so the caller refuses at once instead of polling.
 */
export function fitJobs(
  free: number,
  jobs: number,
  maxLogMb: number
): { jobs: number; fits: boolean; need: number } {
  for (let j = Math.max(1, jobs); j >= 1; j--) {
    const need = requiredFreeBytes(j, maxLogMb);
    if (free >= need) return { jobs: j, fits: true, need };
  }
  return { jobs: 1, fits: false, need: requiredFreeBytes(1, maxLogMb) };
}

/**
 * Waits until `need` bytes are free on the log filesystem, polling, and gives up after `maxWaitMs` (10 minutes). `statfs` and `pollMs` are seams for the selftest.
 */
export async function waitForFreeSpace(
  dir: string,
  need: number,
  opts: { statfs?: (dir: string) => number; pollMs?: number; maxWaitMs?: number } = {}
): Promise<{ ok: boolean; free: number; waitedMs: number }> {
  const statfs = opts.statfs ?? freeBytes;
  const started = Date.now();
  for (;;) {
    const free = statfs(dir);
    const waitedMs = Date.now() - started;
    if (free >= need) return { ok: true, free, waitedMs };
    if (waitedMs >= (opts.maxWaitMs ?? 600_000)) return { ok: false, free, waitedMs };
    await new Promise((r) => setTimeout(r, opts.pollMs ?? 15_000));
  }
}

/** Every `node_modules` directory of the tree, outside other `node_modules`, to depth 4. */
function nodeModulesDirs(root: string): string[] {
  const out: string[] = [];
  const walk = (rel: string, depth: number): void => {
    let ents: fs.Dirent[];
    try {
      ents = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      if (!e.isDirectory() || e.name === '.git') continue;
      const child = rel === '' ? e.name : `${rel}/${e.name}`;
      if (e.name === 'node_modules') out.push(child);
      else if (depth < 4 && !e.name.startsWith('.')) walk(child, depth + 1);
    }
  };
  walk('', 0);
  return out;
}

/** Ignored, untracked entries outside node_modules and the caches: the build output a gate's `needs` produced. */
function ignoredBuildOutput(root: string): string[] {
  const out =
    git(root, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory']) ??
    '';
  return out
    .split('\0')
    .map((p) => p.replace(/\/$/, ''))
    .filter(
      (p) =>
        p !== '' &&
        !p.split('/').includes('node_modules') &&
        !p.startsWith('.ci/cache') &&
        !p.startsWith('.venv') &&
        !holdsCheckout(root, p)
    );
}

/** A nested checkout (an ignored directory holding a `.git`, or whose children do) is another tree, never build output. */
function holdsCheckout(root: string, rel: string): boolean {
  const abs = path.join(root, rel);
  if (fs.existsSync(path.join(abs, '.git'))) return true;
  try {
    return fs.readdirSync(abs).some((c) => fs.existsSync(path.join(abs, c, '.git')));
  } catch {
    return false;
  }
}

/** A directory holding only `entry`'s declared inputs, plus dependencies, build output and toolchain. Returns its path. */
export function buildSparse(
  view: RepoView,
  entry: LockEntry,
  leafFiles: ReadonlySet<string>
): string {
  const dir = fs.mkdtempSync(path.join(runRoot('trace-honest-'), 'sparse-'));
  try {
    return fillSparse(dir, view, entry, leafFiles);
  } catch (err) {
    // A build that throws after mkdtemp would otherwise leave the directory and its links behind: the caller never receives the path.
    guards.delete(dir);
    removeSparse(dir);
    throw err;
  }
}

function fillSparse(
  dir: string,
  view: RepoView,
  entry: LockEntry,
  leafFiles: ReadonlySet<string>
): string {
  const globs = declaredGlobs(entry);
  const hardLinked: string[] = [];
  const copyReal = (rel: string): void => {
    const dst = path.join(dir, rel);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    // tree-write: safe copies a real file into dst under `dir`, the throwaway sparse tree this function builds, never the work tree
    const r = spawnSync('cp', ['-a', '--reflink=auto', path.join(view.root, rel), dst]);
    if (r.status !== 0) throw new Error(`cp ${rel} failed: ${r.stderr}`);
  };
  const linkCopy = (rel: string): void => {
    const dst = path.join(dir, rel);
    if (fs.existsSync(dst)) return;
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const src = path.join(view.root, rel);
    // A reflink copy is its own inode: a gate rewriting a file in place cannot reach the real one. Tried first, and only where the filesystem has reflinks.
    if (reflinkWorks !== false) {
      // tree-write: safe reflink copy into dst under `dir`, the throwaway sparse tree
      const r = spawnSync('cp', ['-a', '--reflink=always', src, dst]);
      if (r.status === 0) {
        reflinkWorks = true;
        return;
      }
      fs.rmSync(dst, { recursive: true, force: true });
      if (reflinkWorks === true) throw new Error(`cp --reflink ${rel} failed: ${r.stderr}`);
      reflinkWorks = false;
      console.error(
        `trace-honest: WARNING reflink copy of ${rel} failed (${String(r.stderr).trim()}); every sparse build in this process falls back to hard links, guarded by verifyLinked`
      );
    }
    // No reflinks (ext4): a hard link keeps the sparse tree fast, but shares the inode, so the run is guarded (see verifyLinked).
    // tree-write: safe hard-link copy into dst under `dir`, the throwaway sparse tree; verifyLinked guards the shared inode
    const r = spawnSync('cp', ['-al', src, dst]);
    if (r.status !== 0) throw new Error(`cp -al ${rel} failed: ${r.stderr}`);
    hardLinked.push(rel);
  };
  let copied = 0;
  for (const f of view.files) {
    if (isDeclared(f, globs, leafFiles)) {
      copyReal(f);
      copied++;
    }
  }
  for (const g of view.gitlinks) {
    if (globs.some((x) => x === g || x === `${g}/**`) && fs.existsSync(path.join(view.root, g)))
      copyReal(g);
  }
  copied += placeNames(dir, view, entry, (f) => isDeclared(f, globs, leafFiles));
  for (const nm of nodeModulesDirs(view.root)) linkCopy(nm);
  for (const b of ignoredBuildOutput(view.root))
    if (fs.existsSync(path.join(view.root, b))) linkCopy(b);
  for (const c of LINKED_CACHES) {
    const src = path.join(view.root, c);
    if (!fs.existsSync(src)) continue;
    const dst = path.join(dir, c);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.rmSync(dst, { recursive: true, force: true });
    fs.symlinkSync(fs.realpathSync(src), dst);
  }
  // A repository, so a gate may locate its root; it holds only the declared inputs, so it hides nothing undeclared either.
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 'trace-honest',
    GIT_AUTHOR_EMAIL: 'trace-honest@localhost',
    GIT_COMMITTER_NAME: 'trace-honest',
    GIT_COMMITTER_EMAIL: 'trace-honest@localhost',
  };
  for (const args of [
    ['init', '-q'],
    ['add', '-A', '--', '.'],
    ['commit', '-q', '--no-verify', '-m', 'sparse inputs'],
  ]) {
    // No background gc or maintenance: git may detach one after a commit, and it would still be writing here when the directory is removed.
    const r = spawnSync('git', ['-c', 'gc.auto=0', '-c', 'maintenance.auto=false', ...args], {
      cwd: dir,
      env,
      encoding: 'utf8',
    });
    if (r.status !== 0)
      throw new Error(`git ${args[0]} in the sparse directory failed: ${r.stderr}`);
  }
  if (copied === 0)
    throw new Error(
      `${entry.id}: the sparse directory holds ZERO declared files; its paths match nothing tracked`
    );
  const bounded = new Set<string>();
  guards.set(dir, {
    root: view.root,
    rels: hardLinked,
    before: statLinked(view.root, hardLinked, bounded),
    bounded,
  });
  return dir;
}

/**
 * The names a gate declares without their content: each tracked child of a `lists` directory and each tracked file a `names` glob matches, when not already copied as content, enters the sparse directory EMPTY (a subdirectory child as an empty directory). The gate sees every name it declared and none of the bytes it did not, so a verdict that needed those bytes differs. Returns the count placed.
 */
export function placeNames(
  dir: string,
  view: RepoView,
  entry: LockEntry,
  isContent: (f: string) => boolean
): number {
  const lists = entry.lists ?? [];
  const names = entry.names ?? [];
  if (lists.length === 0 && names.length === 0) return 0;
  let n = 0;
  const place = (rel: string, asDir: boolean): void => {
    const dst = path.join(dir, rel);
    if (fs.existsSync(dst)) return;
    if (asDir) fs.mkdirSync(dst, { recursive: true });
    else {
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, '');
    }
    n++;
  };
  for (const f of view.files) {
    if (isContent(f)) continue;
    if (names.some((g) => matchGlob(g, f))) place(f, false);
  }
  for (const d of lists) {
    const prefix = d === '' ? '' : `${d}/`;
    const seen = new Set<string>();
    for (const f of [...view.files, ...view.gitlinks]) {
      if (!f.startsWith(prefix)) continue;
      const rest = f.slice(prefix.length);
      const child = rest.split('/')[0];
      if (seen.has(child)) continue;
      seen.add(child);
      const rel = `${prefix}${child}`;
      const isDir = rest.includes('/') || view.gitlinks.includes(f);
      if (!isDir && isContent(rel)) continue;
      place(rel, isDir);
    }
  }
  return n;
}

/** Whether `cp --reflink=always` has worked on this filesystem: unknown until the first link, then settled for the process. */
let reflinkWorks: boolean | undefined;

/** The real files a sparse directory shares by hard link, as they stood when it was built. */
const guards = new Map<
  string,
  { root: string; rels: string[]; before: Map<string, string>; bounded: Set<string> }
>();

/** The most entries one `snapshotTree` call records and the deepest directory it descends: a symlink in the sparse tree pointing at a cache, a home directory or `/` must cost a bounded walk, twice per guarded run. */
export const SNAPSHOT_MAX_ENTRIES = 100_000;
export const SNAPSHOT_MAX_DEPTH = 32;

/** `inode:size:mtime:mode` of every regular file under an absolute directory, keyed by its path below it. A symlink inside is followed once per real directory (a visited set of real paths, so a cycle cannot loop and a write through a nested link still moves the snapshot); the walk stops at `SNAPSHOT_MAX_ENTRIES` entries or `SNAPSHOT_MAX_DEPTH` levels, says so on stderr and names the directory to `onBound`, which is how a guarded run reports that part of its tree went unwatched. */
export function snapshotTree(
  absDir: string,
  maxEntries: number = SNAPSHOT_MAX_ENTRIES,
  maxDepth: number = SNAPSHOT_MAX_DEPTH,
  onBound?: (dir: string) => void
): Map<string, string> {
  const out = new Map<string, string>();
  const seen = new Set<string>();
  let bounded = false;
  const walk = (dir: string, rel: string, depth: number): void => {
    if (out.size >= maxEntries || depth > maxDepth) {
      // Only a directory that holds something skips an entry: an empty one at the bound is not a gap.
      try {
        if (fs.readdirSync(dir).length > 0) bounded = true;
      } catch {
        // an unreadable directory records nothing either way
      }
      return;
    }
    let real: string;
    try {
      real = fs.realpathSync(dir);
    } catch {
      return;
    }
    if (seen.has(real)) return;
    seen.add(real);
    let ents: fs.Dirent[];
    try {
      ents = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      const abs = path.join(dir, e.name);
      const childRel = rel === '' ? e.name : `${rel}/${e.name}`;
      let isDir = e.isDirectory();
      let isFile = e.isFile();
      if (e.isSymbolicLink()) {
        try {
          const t = fs.statSync(abs);
          isDir = t.isDirectory();
          isFile = t.isFile();
        } catch {
          continue;
        }
      }
      if (isDir) walk(abs, childRel, depth + 1);
      else if (isFile) {
        if (out.size >= maxEntries) {
          bounded = true;
          break;
        }
        const st = fs.statSync(abs, { bigint: true });
        out.set(childRel, `${st.ino}:${st.size}:${st.mtimeNs}:${st.mode}`);
      }
    }
  };
  walk(absDir, '', 0);
  if (bounded) {
    onBound?.(absDir);
    console.error(
      `trace-honest: WARNING snapshot of ${absDir} stopped at ${maxEntries} entries or depth ${maxDepth}; a write beyond the bound is not guarded`
    );
  }
  return out;
}

/** `inode:size:mtime:mode` of every file under the given real directories. A rewrite in place keeps the inode but moves size or mtime; an unlink-and-recreate in the sparse tree leaves the real file untouched. */
function statLinked(
  root: string,
  rels: readonly string[],
  bounded?: Set<string>
): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (rel: string): void => {
    let ents: fs.Dirent[];
    try {
      ents = fs.readdirSync(path.join(root, rel), { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of ents) {
      const child = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(child);
      else if (e.isFile()) {
        const st = fs.lstatSync(path.join(root, child), { bigint: true });
        out.set(child, `${st.ino}:${st.size}:${st.mtimeNs}:${st.mode}`);
      } else if (e.isSymbolicLink()) {
        // `cp -a` copies a symlink as a symlink, so a gate writing through an absolute one reaches the real target: snapshot the target too.
        const abs = path.join(root, child);
        const target = fs.readlinkSync(abs);
        let tgt = 'dangling';
        try {
          const t = fs.statSync(abs, { bigint: true });
          // A directory's own ino/size/mtime does not move when a file inside it is written, so a link to a directory snapshots every file under the target instead.
          tgt = t.isDirectory()
            ? `dir:${[...snapshotTree(fs.realpathSync(abs), SNAPSHOT_MAX_ENTRIES, SNAPSHOT_MAX_DEPTH, (d) => bounded?.add(d)).entries()].join(',')}`
            : `${t.ino}:${t.size}:${t.mtimeNs}:${t.mode}`;
        } catch {
          // a dangling link has no target to guard
        }
        out.set(child, `link:${target}:${tgt}`);
      }
    }
  };
  for (const rel of rels) {
    const st = fs.lstatSync(path.join(root, rel));
    if (st.isDirectory()) walk(rel);
    else if (st.isFile()) {
      const b = fs.lstatSync(path.join(root, rel), { bigint: true });
      out.set(rel, `${b.ino}:${b.size}:${b.mtimeNs}:${b.mode}`);
    }
  }
  return out;
}

/** The directories under a sparse tree's links whose snapshot hit a bound, so a write beyond it went unwatched; empty when the guard saw every file. Read after `verifyLinked`. */
export function unguardedLinked(dir: string): string[] {
  return [...(guards.get(dir)?.bounded ?? [])];
}

/** The real files a gate changed through the hard links of its sparse directory; empty when none did (or none were linked). The tree cannot be restored, so a hit fails the trace loudly with the file named. */
export function verifyLinked(dir: string): string[] {
  const g = guards.get(dir);
  if (g === undefined) return [];
  const now = statLinked(g.root, g.rels, g.bounded);
  const changed: string[] = [];
  for (const [rel, was] of g.before) if (now.get(rel) !== was) changed.push(rel);
  return changed;
}

/** Removes a sparse directory, retrying while a straggling child of the gate finishes writing; a directory that survives is named, never leaked silently. */
function removeSparse(dir: string): void {
  guards.delete(dir);
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch (err) {
    console.error(`trace-honest: WARNING could not remove ${dir}: ${(err as Error).message}`);
  }
  if (fs.existsSync(dir))
    console.error(
      `trace-honest: WARNING ${dir} survived its removal (a process of the gate still writing there?); remove it by hand`
    );
}

/** Which runs touch the trace receipts: a run that traces and names no gate writes them (a named run is the seed's), and only `--quick --mode trace` without `--full` drops a receipted gate (a receipt vouches for no sparse verdict). */
export function receiptUse(a: Pick<Args, 'quick' | 'full' | 'mode' | 'gates'>): {
  write: boolean;
  drop: boolean;
} {
  const write = a.mode !== 'sparse' && a.gates.length === 0;
  return { write, drop: write && a.quick && !a.full && a.mode === 'trace' };
}

interface Args {
  mode: 'trace' | 'sparse' | 'both';
  quick: boolean;
  /** `--full`: in `--quick`, read each traced gate's import drift since its own ledger tree, not only the imports this change added. */
  full: boolean;
  /** `--budget-s`: the wall budget of the whole trace pass, seconds; 0 is none. A gate not traced inside it is a named failure. */
  budgetS: number;
  base?: string;
  rotation?: string;
  gates: string[];
  sparseTop: number;
  jobs: number;
  root: string;
  timeoutS: number;
  /** `--max-log-mb`: the size limit on one trace's strace logs, MB (D4). */
  maxLogMb: number;
  selftest: boolean;
  /** Print the selection, one `<id>\t<why>` per line, and exit without running anything. */
  list: boolean;
  /** Judge only candidates whose pathsOrigin is this (`declared` or `traced`). */
  origin?: string;
}

/** A whole number of at least `min`: a NaN would make slice or the worker pool run nothing and print OK on nothing. */
function count(flag: string, text: string, min: number): number {
  const n = Number(text);
  if (!Number.isInteger(n) || n < min)
    throw new Error(`${flag} takes a whole number >= ${min}, got ${text}`);
  return n;
}

/** A finite number of at least `min`, fractions allowed: a NaN or an infinity would arm no timer or one that never fires. */
function seconds(flag: string, text: string, min: number, unit = 'seconds'): number {
  const n = Number(text);
  if (text.trim() === '' || !Number.isFinite(n) || n < min)
    throw new Error(`${flag} takes a number of ${unit} >= ${min}, got ${text}`);
  return n;
}

function parseArgs(argv: string[]): Args {
  const a: Args = {
    mode: 'trace',
    quick: false,
    full: false,
    budgetS: -1,
    gates: [],
    sparseTop: 10,
    jobs: Math.max(1, Math.floor(os.cpus().length / 4)),
    root: REPO_ROOT,
    timeoutS: 1800,
    maxLogMb: DEFAULT_MAX_LOG_MB,
    selftest: false,
    list: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    const val = (): string => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`${t} needs a value`);
      return v;
    };
    if (t === '--mode') {
      const m = val();
      if (m !== 'trace' && m !== 'sparse' && m !== 'both')
        throw new Error(`--mode takes trace, sparse or both, got ${m}`);
      a.mode = m;
    } else if (t === '--quick') a.quick = true;
    else if (t === '--full') a.full = true;
    else if (t === '--budget-s') a.budgetS = seconds(t, val(), 0);
    else if (t === '--base') a.base = val();
    else if (t === '--rotation') a.rotation = val();
    else if (t === '--gate') a.gates.push(val());
    else if (t === '--sparse-top') a.sparseTop = count(t, val(), 0);
    else if (t === '--jobs') a.jobs = count(t, val(), 1);
    else if (t === '--root') a.root = path.resolve(val());
    else if (t === '--timeout-s') a.timeoutS = seconds(t, val(), 1);
    else if (t === '--max-log-mb') a.maxLogMb = seconds(t, val(), 1, 'MB');
    else if (t === '--selftest') a.selftest = true;
    else if (t === '--list') a.list = true;
    else if (t === '--origin') a.origin = val();
    else throw new Error(`unknown argument ${t}`);
  }
  if (a.full && !a.quick) throw new Error('--full widens --quick and means nothing without it');
  if (a.budgetS < 0) a.budgetS = a.quick ? QUICK_BUDGET_S : 0;
  return a;
}

function costOf(root: string): (id: string) => number {
  let d: Record<string, { ewma?: number }> = {};
  try {
    d = JSON.parse(fs.readFileSync(path.join(root, DURATIONS_REL), 'utf8')) as typeof d;
  } catch {
    d = {};
  }
  return (id) => d[id]?.ewma ?? UNPRICED_MS;
}

/**
 * The cost a rotation deals by: each gate's traced seconds in the TRACKED trace ledger. NOT the gate-durations cache: that file is rewritten by every ci:quick run on the machine, so `--rotation 1/3` and `--rotation 3/3` taken an hour apart dealt from different costs and overlapped, while gates fell between them (2026-11-29: check:ci-guard-mutations sat in bucket 1 and bucket 3 of one tree). From the ledger, one tree always gives the same three buckets.
 */
export function ledgerCost(
  ledger: Readonly<Record<string, { seconds?: number }>>
): (id: string) => number {
  return (id) => {
    const s = ledger[id]?.seconds;
    return typeof s === 'number' && Number.isFinite(s) && s > 0 ? s * 1000 : UNPRICED_MS;
  };
}

/**
 * The claims one trace takes on the shared checkout. Every trace runs in the real tree, so two gates the runner keeps apart must be kept apart here too: `mutex` is an exclusive claim and `reads` a shared one (the pool.ts isolation contract). A gate that declares a tree write (`writesTree`, or an exclusive `tree:` claim) traces ALONE, since what it writes mid-run lands in every concurrent trace: as build output in its attribution, or as files another gate's runner collects. Measured 2026-11-29 (PR-TASK 79b7e92e): check:test-cli was red under the trace beside check:ci-guard-mutations, whose sandbox sits inside packages/cli, and green run alone; check:ci-account-raw-keys read 95 undeclared files beside check:ci-test-account-web (both `mutex: ['account-vitest']`) and 35 declared ones alone.
 */
export interface TraceClaims {
  alone: boolean;
  exclusive: readonly string[];
  shared: readonly string[];
}

export function traceClaims(e: LockEntry): TraceClaims {
  const exclusive = Array.isArray(e.mutex) ? e.mutex : [];
  const shared = Array.isArray(e.reads) ? (e.reads as unknown[]).map(String) : [];
  const alone =
    (typeof e.writesTree === 'string' && e.writesTree !== '') ||
    exclusive.some((m) => m.startsWith('tree:'));
  return { alone, exclusive, shared };
}

/** Whether `c` may start beside the traces in `running`: nothing starts beside an alone trace, an alone trace starts only on an idle tree, and otherwise an exclusive claim conflicts with any claim on the same resource. */
export function mayStart(c: TraceClaims, running: readonly TraceClaims[]): boolean {
  if (running.length === 0) return true;
  if (c.alone || running.some((r) => r.alone)) return false;
  const conflicts = (a: TraceClaims, b: TraceClaims): boolean =>
    a.exclusive.some((x) => b.exclusive.includes(x) || b.shared.includes(x));
  return running.every((r) => !conflicts(c, r) && !conflicts(r, c));
}

/**
 * The indices of `pending` to start now, in order, given the traces running and the free slots. A pending item that conflicts is skipped and a later one may start, except an ALONE item: once one is next in line, nothing after it is admitted, so the tree drains for it and it cannot starve behind a stream of small traces.
 */
export function startable(
  pending: readonly TraceClaims[],
  running: readonly TraceClaims[],
  slots: number
): number[] {
  const out: number[] = [];
  const now = [...running];
  for (let i = 0; i < pending.length && out.length < slots; i++) {
    const c = pending[i];
    if (mayStart(c, now)) {
      out.push(i);
      now.push(c);
      if (c.alone) break;
    } else if (c.alone) break;
  }
  return out;
}

/** A pool of `jobs` workers that starts an item only when its claims allow it (startable), so the traces of conflicting gates never overlap. */
export async function claimPool<T>(
  items: readonly T[],
  jobs: number,
  claimsOf: (t: T) => TraceClaims,
  fn: (t: T) => Promise<void>
): Promise<void> {
  const pending = [...items];
  const running = new Map<T, TraceClaims>();
  await new Promise<void>((resolve, reject) => {
    let failed = false;
    const pump = (): void => {
      if (failed) return;
      if (pending.length === 0 && running.size === 0) {
        resolve();
        return;
      }
      const picks = startable(
        pending.map(claimsOf),
        [...running.values()],
        Math.max(1, jobs) - running.size
      );
      // Spliced from the highest index down, so the earlier indices stay valid.
      const started = picks.map((i) => pending[i]);
      for (const i of [...picks].reverse()) pending.splice(i, 1);
      for (const t of started) {
        running.set(t, claimsOf(t));
        fn(t).then(
          () => {
            running.delete(t);
            pump();
          },
          (err: unknown) => {
            failed = true;
            reject(err);
          }
        );
      }
      if (running.size === 0 && pending.length > 0) {
        failed = true;
        reject(new Error('claimPool: nothing running and nothing startable; the claims deadlock'));
      }
    };
    pump();
  });
}

/** This gate's own lock id: its needs closure is what the run that invokes it has built. */
export const SELF_ID = 'check:ci-gate-paths-honest';

/** One producer a selected gate needs and this run cannot vouch was built for it. */
export interface MissingProducer {
  node: string;
  what: string;
  fix: string;
}

/**
 * The producers in a gate's needs closure that this trace cannot stand on: one outside `ownClosure` (the run that invokes this gate builds only its own needs, so nothing built it), or one whose output is absent from the tree. A trace without its build output is red, or reads elsewhere (a missed lookup of the output climbs to a listing of its parent), for want of setup rather than for anything the gate declares, so it is reported as untraced, never judged and never passed. Measured 2026-11-29 (PR-TASK 79b7e92e): nine gates needing build:www were red under the trace in a tree with no packages/www/dist, each also reporting a listing of packages/www/ that was only the missed lookup.
 */
export function missingProducers(
  gateClosure: ReadonlySet<string>,
  ownClosure: ReadonlySet<string>,
  outputPresent: (node: string) => boolean
): MissingProducer[] {
  const out: MissingProducer[] = [];
  for (const node of [...gateClosure].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (!ownClosure.has(node))
      out.push({
        node,
        what: `not traced: it needs ${node}, which ${SELF_ID} does not need, so no run of this gate builds it`,
        fix: `add ${node} to the needs of ${SELF_ID} in scripts/ci-runner/manifest.ts (then npm run gen:gates-lock), and build it in the CI step that runs this gate`,
      });
    else if (!outputPresent(node))
      out.push({
        node,
        what: `not traced: it needs ${node}, and that output is absent from the tree`,
        fix: `run npm run ${node}, then re-run this gate`,
      });
  }
  return out;
}

/** Whether a producer's output exists under `root`: every `dist` BUILD_PRODUCERS names for it, with something in it besides hidden entries. `astro sync` of a type check leaves packages/www/.astro and a packages/www/dist that holds an empty .prerender alone; check:test-workers was traced on that and called red for the missing route manifest (2026-12-25). A producer with no row writes nothing this judgement reads, so it counts as present. */
export function producerOutputPresent(root: string, node: string): boolean {
  const rows = BUILD_PRODUCERS.filter((x) => x.node === node && x.prefix.endsWith('/dist/'));
  return rows.every((x) => {
    const dir = path.join(root, x.prefix);
    return fs.existsSync(dir) && fs.readdirSync(dir).some((name) => !name.startsWith('.'));
  });
}

/** The broker main opened, closed by the entry point so a live broker never holds the event loop (or its tokens) past the run. */
let openedLease: RunnerLease | undefined;

async function main(argv: string[]): Promise<number> {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    // A usage error is one line naming the argument, not a stack trace that reads as a crash.
    console.error(
      `trace-honest: ${(e as Error).message} (usage: the header of scripts/ci-runner/trace-honest.ts)`
    );
    return 1;
  }
  if (args.selftest) return selftest();
  const refusal = traceRefusal();
  if (refusal !== undefined && args.mode !== 'sparse') {
    console.error(`trace-honest: REFUSED. ${refusal}`);
    return 1;
  }
  const lock = JSON.parse(fs.readFileSync(path.join(args.root, LOCK_REL), 'utf8')) as LockEntry[];
  const exemptPath = path.join(args.root, CARRY_EXEMPT_REL);
  const exempt = exemptIdsOf(
    fs.existsSync(exemptPath) ? fs.readFileSync(exemptPath, 'utf8') : null
  );
  const candidates = lock.filter(
    (e) =>
      e.gate &&
      ((e.paths ?? []).length > 0 || (e.lists ?? []).length > 0 || (e.names ?? []).length > 0) &&
      !exempt.has(e.id) &&
      e.ciOnly === undefined &&
      (args.origin === undefined || e.pathsOrigin === args.origin)
  );
  if (candidates.length === 0) {
    console.error(
      `trace-honest: ${LOCK_REL} holds ZERO paths-bearing gates; this gate is not seeing the estate, and its green would mean nothing.`
    );
    return 1;
  }
  const byId = new Map(candidates.map((e) => [e.id, e]));
  const lockById = new Map(lock.map((e) => [e.id, e]));
  const leafCache = new Map<string, Set<string>>();
  const leafFilesOf = (e: LockEntry): Set<string> => {
    let s = leafCache.get(e.id);
    if (s === undefined) {
      s = leafClosure(args.root, e.leaves ?? []).files;
      leafCache.set(e.id, s);
    }
    return s;
  };
  // Which gates hash the runner's data files, worked out once and only when a trace read one of them.
  let dataReaders: Set<string> | undefined;
  const hashesRunnerData = (id: string, reads: ReadonlySet<string>): boolean => {
    if (!RUNNER_DATA.some((p) => reads.has(p))) return true;
    if (dataReaders === undefined) {
      const scripts =
        (
          JSON.parse(fs.readFileSync(path.join(args.root, 'package.json'), 'utf8')) as {
            scripts?: Record<string, string>;
          }
        ).scripts ?? {};
      dataReaders = runnerDataReaders(args.root, 'HEAD', Object.fromEntries(lockById), {
        scriptsOf: (x) => scriptsMapOf(lockById.get(x)?.run ?? '', scripts),
        leafFilesOf: (x) => {
          const closure = leafClosure(args.root, lockById.get(x)?.leaves ?? []);
          return { files: [...closure.files], capped: closure.capped };
        },
      });
    }
    return dataReaders.has(id);
  };
  // ALREADY JUDGED: the trace receipts (trace-receipt.ts) are read by --quick and written after a clean trace; a named run is the seed's and touches neither.
  let receiptsFile: string | undefined;
  let judge: string | undefined;
  const judgeNow = (): string =>
    judgeKey({ codeRoot: REPO_ROOT, policyRoot: args.root, strace: straceVersion() }).key;
  if (receiptUse(args).write) {
    try {
      receiptsFile = receiptsPath(args.root);
      judge = judgeNow();
    } catch (err) {
      receiptsFile = undefined;
      console.error(
        `trace-honest: WARNING no trace receipt is read or written (${(err as Error).message}); every touched gate is judged`
      );
    }
  }
  let selected: Array<{ id: string; why: string }> = [];
  let scope = '';
  if (args.gates.length > 0) {
    for (const id of args.gates) {
      if (!byId.has(id)) {
        console.error(`trace-honest: ${id} is not a paths-bearing, carryable gate in ${LOCK_REL}`);
        return 2;
      }
      selected.push({ id, why: 'named by --gate' });
    }
    scope = `${selected.length} named`;
  } else if (args.quick) {
    let mergeBase =
      args.base === undefined ? undefined : git(args.root, ['merge-base', 'HEAD', args.base]);
    let via = args.base ?? '';
    if (args.base === undefined) {
      const branch = git(args.root, ['symbolic-ref', '--short', '-q', 'HEAD']);
      const res = resolvePushBase((a) => git(args.root, a), branch);
      for (const w of res.warnings) console.error(`trace-honest: WARNING ${w}`);
      mergeBase = res.mergeBase;
      via = res.ref ?? '';
      if (mergeBase === undefined) {
        console.error(
          `trace-honest: no push base resolves (tried ${res.tried.join(', ')}), so the change set is UNKNOWN; refusing rather than judging nothing. Name one with --base <ref>.`
        );
        return 1;
      }
    }
    if (mergeBase === undefined) {
      console.error(`trace-honest: --base ${args.base} has no merge-base with HEAD`);
      return 1;
    }
    const changed = new Set(
      (git(args.root, ['diff', '--name-only', mergeBase]) ?? '').split('\n').filter(Boolean)
    );
    const baseLockText = git(args.root, ['show', `${mergeBase}:${LOCK_REL}`]);
    const baseLock = new Map<string, LockEntry>(
      (baseLockText === undefined ? [] : (JSON.parse(baseLockText) as LockEntry[])).map((e) => [
        e.id,
        e,
      ])
    );
    // A declared module that gained an import in this change (since its own trace under --full): the gate's recorded paths are stale although neither its entry nor its leaf closure changed (quickSelection).
    const q = quickSelection(
      candidates,
      baseLock,
      changed,
      leafFilesOf,
      TRACE_LEDGER,
      makeDrift(args.root, (id) => TRACE_LEDGER[id]?.seconds),
      mergeBase,
      args.full,
      receiptsFile === undefined || judge === undefined || !receiptUse(args).drop
        ? undefined
        : (touched) => {
            const file = receiptsFile as string;
            const receipts = fs.existsSync(file)
              ? foldReceipts(fs.readFileSync(file, 'utf8'))
              : new Map<string, Receipt>();
            return dropReceipted(
              touched,
              receipts,
              byId,
              (e) => fingerprint(args.root, e),
              judge as string
            );
          }
    );
    selected = q.selected;
    if (q.judged.length > 0)
      console.error(
        `trace-honest: ${q.judged.length} touched gate(s) already judged clean at their current lock entry and leaf closure (trace receipts); \`--quick --full\` judges them again`
      );
    if (q.sinceReceipt > 0)
      console.error(
        `trace-honest: import drift of ${q.sinceReceipt} receipted gate(s) read since the commit each receipt was traced at`
      );
    if (q.sinceBase > 0)
      console.error(
        `trace-honest: import drift of ${q.sinceBase} traced gate(s) read since the base (${mergeBase.slice(0, 10)}), NOT since each gate's own trace; \`--quick --full\` reads it since each trace`
      );
    scope = `quick${args.full ? ' --full' : ''}: ${changed.size} changed file(s) since ${via} (${mergeBase.slice(0, 10)}); ${q.judged.length} already judged`;
  } else if (args.rotation !== undefined) {
    const { index, of } = rotationIndex(args.rotation, new Date());
    selected = rotation([...byId.keys()], ledgerCost(TRACE_LEDGER), index, of).map((id) => ({
      id,
      why: `rotation ${index}/${of}`,
    }));
    scope = `rotation ${index}/${of}`;
  } else {
    selected = [...byId.keys()].map((id) => ({ id, why: 'every candidate' }));
    scope = 'every candidate';
  }
  console.error(
    `trace-honest: ${candidates.length} paths-bearing gate(s) in the lock; ${selected.length} selected (${scope}); mode ${args.mode}`
  );
  if (args.list) {
    for (const { id, why } of selected) console.log(`${id}\t${why}`);
    return 0;
  }
  if (selected.length === 0 && !args.quick) {
    console.error(
      `trace-honest: FAIL, 0 of ${candidates.length} candidates selected (${scope}); a zero selection is green only in --quick (a rotation bucket larger than the candidate count, or a filter that matches nothing, judged nothing)`
    );
    return 1;
  }
  if (selected.length === 0) {
    console.log(
      `trace-honest: OK, 0 of ${candidates.length} candidates touched (${scope}); nothing to re-trace`
    );
    return 0;
  }
  // repoView throws VACUOUS on a root with no tracked file, so a view here always has a subject (review a33009c0.2).
  const view = repoView(args.root);
  const cacheRefusal =
    args.mode !== 'sparse' ? moduleCacheRefusal(view.root, view.files, view.gitlinks) : undefined;
  if (cacheRefusal !== undefined) {
    console.error(`trace-honest: REFUSED. ${cacheRefusal}`);
    return 1;
  }
  const findings: Finding[] = [];
  let traced = 0;
  let sparsed = 0;
  // Every gate draws its width from the machine-wide core lease (gate-cores.ts): without it six traced vitest gates each took all 24 cores at load 134 (PR-TASK 79b7e92e).
  const warn = (text: string): void => {
    process.stderr.write(text);
  };
  openedLease = await openLease({ root: REPO_ROOT, warn });
  console.error(`trace-honest: ${openedLease.note}`);
  const cores = new GateCores(openedLease, args.jobs, { warn });
  // THE WALL BUDGET (--budget-s, QUICK_BUDGET_S in --quick): no trace starts after it and a running one is cut at it; each gate it left is named below and fails the pass.
  const deadline = args.budgetS > 0 ? Date.now() + args.budgetS * 1000 : Number.POSITIVE_INFINITY;
  const unreached: Array<{ id: string; state: string }> = [];
  const clean: Array<{ id: string; fp: Fingerprint; wallS: number }> = [];
  const readBefore = receiptsFile === undefined ? undefined : readCommit(args.root);
  if (args.mode !== 'sparse') {
    const ownClosure = needsClosure(SELF_ID, lockById);
    // Size the pool to the disk before any trace starts: fewer jobs when the full width would not fit, an at-once refusal when not even one does.
    const fit = fitJobs(freeBytes(runRoot('path-trace-')), args.jobs, args.maxLogMb);
    if (fit.fits && fit.jobs < args.jobs) {
      console.error(
        `trace-honest: free space fits ${fit.jobs} of ${args.jobs} jobs (${Math.round(fit.need / GIB)} GiB needed); running ${fit.jobs}`
      );
    }
    await claimPool(
      selected,
      fit.jobs,
      ({ id }) => traceClaims(byId.get(id) as LockEntry),
      async ({ id, why }) => {
        const e = byId.get(id) as LockEntry;
        const setup = missingProducers(needsClosure(e.id, lockById), ownClosure, (node) =>
          producerOutputPresent(view.root, node)
        );
        if (setup.length > 0) {
          traced++;
          for (const what of setup) findings.push({ id, mode: 'trace', ...what });
          console.error(
            `  trace  FAIL  ${id} (not traced: ${setup.map((x) => x.node).join(', ')} not built for it)`
          );
          return;
        }
        if (budgetedTimeoutS(args.timeoutS, deadline, Date.now()) === undefined) {
          unreached.push({ id, state: 'not started' });
          return;
        }
        // Wait for room for every parallel trace's logs before each one starts; refuse rather than fill the disk.
        const space = await waitForFreeSpace(runRoot('path-trace-'), fit.need, {
          maxWaitMs: fit.fits ? undefined : 0,
        });
        if (!space.ok) {
          traced++;
          findings.push({
            id,
            mode: 'trace',
            what: `not traced: free space on the log filesystem was ${(space.free / GIB).toFixed(1)} GiB after ${Math.round(space.waitedMs / 60_000)} min, below the ${(fit.need / GIB).toFixed(1)} GiB (${fit.jobs} job x --max-log-mb + 20 GiB) a trace needs`,
            fix: 'free disk space (the host-temp sweep, or remove old path-trace-* run dirs) or lower --jobs or --max-log-mb, then re-run',
          });
          console.error(`  trace  FAIL  ${id} (refused: free space)`);
          return;
        }
        const grant = await cores.take(id);
        const timeoutS = budgetedTimeoutS(args.timeoutS, deadline, Date.now());
        if (timeoutS === undefined) {
          cores.give(grant);
          unreached.push({ id, state: 'not started' });
          return;
        }
        const before = receiptsFile === undefined ? undefined : fingerprint(args.root, e);
        const run = await traceCommand(
          e.run,
          view.root,
          traceOptionsFor(id, { ...args, timeoutS }, grant)
        ).finally(() => cores.give(grant));
        if (run.exit === 124 && timeoutS < args.timeoutS) {
          traced++;
          unreached.push({ id, state: `cut after ${run.seconds}s` });
          console.error(`  trace  CUT   ${id} (${why}; the ${args.budgetS}s budget ran out)`);
          return;
        }
        const attr = attribute(run.access, view);
        const f = run.capped
          ? capFindings(id, run, args.maxLogMb)
          : traceFindings(
              e,
              attr,
              run.exit,
              leafFilesOf(e),
              needsClosure(e.id, lockById),
              hashesRunnerData(id, attr.reads)
            );
        traced++;
        findings.push(...f);
        if (before !== undefined) {
          const after = fingerprint(args.root, e);
          if (cleanTrace(f.length, run, before, after))
            clean.push({ id, fp: after, wallS: run.seconds });
        }
        console.error(
          `  trace  ${f.length === 0 ? 'PASS' : 'FAIL'}  ${id} (${why}; ${run.seconds}s, ${e.paths?.length ?? 0} glob(s), ${e.lists?.length ?? 0} list(s), ${e.names?.length ?? 0} names glob(s))`
        );
        if (run.exit !== 0) console.error(run.outputTail.replace(/^/gm, '      | '));
      }
    );
    if (receiptsFile !== undefined && clean.length > 0)
      writeCleanReceipts(receiptsFile, args.root, clean, judge as string, judgeNow, readBefore);
  }
  if (args.mode !== 'trace') {
    const cost = costOf(args.root);
    const top = [...selected].sort((a, b) => cost(b.id) - cost(a.id)).slice(0, args.sparseTop);
    const serialCores = new GateCores(openedLease, 1, { warn });
    for (const { id } of top) {
      const e = byId.get(id) as LockEntry;
      const grant = await serialCores.take(id);
      const real = await runGate(e.run, view.root, args.timeoutS, grant);
      let dir: string | undefined;
      try {
        dir = buildSparse(view, e, leafFilesOf(e));
        const sparse = await runGate(e.run, dir, args.timeoutS, grant);
        sparsed++;
        const mutated = verifyLinked(dir);
        if (mutated.length > 0) {
          findings.push({
            id,
            mode: 'sparse',
            what: `rewrote ${mutated.length} REAL file(s) in place through its hard-linked sparse tree (first: ${mutated.slice(0, 5).join(', ')}); the real checkout is now changed`,
            fix: 'make the gate write build output to a fresh file (write then rename), not over an installed or built one; restore the named files (npm ci, or rebuild)',
          });
        }
        const unguarded = unguardedLinked(dir);
        if (unguarded.length > 0) {
          findings.push({
            id,
            mode: 'sparse',
            what: `links to ${unguarded.length} tree(s) too large for the write guard (first: ${unguarded.slice(0, 3).join(', ')}); a write beyond the bound would pass unseen`,
            fix: 'declare fewer inputs for the gate, or stop linking the large tree into its sparse directory',
          });
        }
        const same = (real.exit === 0) === (sparse.exit === 0);
        if (real.exit !== 0) {
          findings.push({
            id,
            mode: 'sparse',
            what: `is red in the real tree (exit ${real.exit}), so the sparse comparison means nothing`,
            fix: `make it green first: ${e.run}`,
          });
        } else if (!same) {
          findings.push({
            id,
            mode: 'sparse',
            what: `passes in the tree but exits ${sparse.exit} holding only its declared inputs; it needs something undeclared. Its sparse output:\n${sparse.tail.replace(/^/gm, '        | ')}`,
            fix: fixFor(e),
          });
        }
        console.error(
          `  sparse ${real.exit === 0 && same ? 'PASS' : 'FAIL'}  ${id} (tree exit ${real.exit}, sparse exit ${sparse.exit})`
        );
      } catch (err) {
        findings.push({
          id,
          mode: 'sparse',
          what: `the sparse directory could not be built: ${(err as Error).message}`,
          fix: 'fix the declared paths or the build output the gate needs',
        });
      } finally {
        await finishSparse(dir, removeSparse, () => serialCores.give(grant));
      }
    }
  }
  if (unreached.length > 0) {
    const ids = unreached.map((u) => u.id);
    console.error(
      `trace-honest: the ${args.budgetS}s wall budget ran out before ${unreached.length} of ${selected.length} selected gate(s) were traced; their declared inputs were NOT judged`
    );
    for (const u of unreached)
      findings.push({
        id: u.id,
        mode: 'trace',
        what: `not judged: the ${args.budgetS}s wall budget ran out (${u.state})`,
        fix: `trace by name, which has no budget: npx tsx scripts/ci-runner/trace-honest.ts --mode trace ${ids.map((id) => `--gate ${id}`).join(' ')}; or raise --budget-s`,
      });
  }
  if (findings.length > 0) {
    console.error(
      `trace-honest: ${findings.length} finding(s) across ${new Set(findings.map((f) => f.id)).size} gate(s):`
    );
    for (const f of findings) console.error(`  ${f.id} [${f.mode}] ${f.what}\n      fix: ${f.fix}`);
    return 1;
  }
  console.log(
    `trace-honest: OK, ${traced} traced and ${sparsed} sparse-run of ${selected.length} selected (${candidates.length} candidates, ${scope}); ${args.mode === 'sparse' ? 'sparse runs agreed with the tree (reads not traced in this mode)' : 'every read is declared'}`
  );
  return 0;
}

// ---------------------------------------------------------------------------
// selftest: the pure helpers in both directions, then both modes against a fixture repository
// ---------------------------------------------------------------------------

async function selftest(): Promise<number> {
  let bad = 0;
  let n = 0;
  const check = (ok: boolean, label: string): void => {
    n++;
    console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}`);
    if (!ok) bad++;
  };
  const entry: LockEntry = {
    id: 'g',
    run: 'x',
    gate: true,
    paths: ['a/**', 'b.txt'],
    pathsOrigin: 'traced',
    leaves: [],
  };
  const attr = (
    reads: string[],
    listed: string[] = [],
    extra: Partial<ReturnType<typeof attribute>> = {}
  ): ReturnType<typeof attribute> => ({
    reads: new Set(reads),
    gitlinkReads: new Set(),
    listed: new Set(listed),
    gitHistory: [],
    gitIndex: [],
    ignored: new Map(),
    buildOutput: [],
    cacheState: [],
    ...extra,
  });
  check(
    traceFindings(entry, attr(['a/x.ts', 'b.txt', 'a/p/package-lock.json']), 0, new Set())
      .length === 0,
    'CONTROL: declared reads, a global input and nothing else pass'
  );
  // K8 (review 6f1df5d5.3): a nested lockfile is declared only when the globs or the leaf closure reach its directory.
  check(
    traceFindings(entry, attr(['z/p/package-lock.json']), 0, new Set()).length === 1,
    'CONTROL: a nested lockfile no declared glob and no leaf reaches is a finding'
  );
  check(
    traceFindings(entry, attr(['z/p/package-lock.json', 'z/p/run.js']), 0, new Set(['z/p/run.js']))
      .length === 0,
    'a nested lockfile under a leaf file of the closure is declared'
  );
  // input-hash.ts lists the root `package-lock.json` beside `**/package-lock.json`, so the root lockfile is a global input too.
  check(
    traceFindings(entry, attr(['package-lock.json']), 0, new Set()).length === 0,
    'the root lockfile is a global input, so reading it needs no declaration'
  );
  // A runner data file is a global input only of the gates whose hash holds it.
  for (const p of RUNNER_DATA) {
    const freed = traceFindings(entry, attr([p, 'scripts/ci-runner/run.ts']), 0, new Set());
    check(
      freed.length === 1 && freed[0].what.includes(p),
      `a read of ${p} by a gate whose hash leaves it out is a finding`
    );
    check(
      traceFindings(entry, attr([p]), 0, new Set(), new Set(), true).length === 0 &&
        traceFindings({ ...entry, paths: [p] }, attr([p]), 0, new Set()).length === 0 &&
        traceFindings(entry, attr([p]), 0, new Set([p])).length === 0,
      `CONTROL: ${p} is declared by the hash of a possible reader, by a path and by a leaf`
    );
  }
  const f1 = traceFindings(entry, attr(['a/x.ts', 'c.txt']), 0, new Set());
  check(
    f1.length === 1 &&
      f1[0].what.includes('c.txt') &&
      f1[0].fix.includes('path-trace.ts --gate g --write'),
    'an undeclared read fails, naming the path and the re-trace'
  );
  check(
    traceFindings(entry, attr(['tool.ts']), 0, new Set(['tool.ts'])).length === 0,
    'CONTROL: a leaf-closure file is declared by construction'
  );
  check(
    traceFindings(entry, attr([], ['a/sub']), 0, new Set()).length === 0,
    'CONTROL: a listing under a declared dir/** passes'
  );
  check(
    traceFindings(entry, attr([], ['c']), 0, new Set()).length === 1,
    'a listing no glob reaches fails'
  );
  check(
    traceFindings(entry, attr([], ['']), 0, new Set()).some((f) => f.what.includes('root')),
    'a root listing fails'
  );
  check(
    traceFindings(entry, attr([], [], { gitHistory: ['git log'] }), 0, new Set()).some((f) =>
      f.what.includes('history')
    ),
    'a git history read fails'
  );
  check(
    traceFindings(entry, attr([], [], { gitIndex: ['git ls-files'] }), 0, new Set()).some((f) =>
      f.what.includes('index')
    ),
    'a git index read fails'
  );
  check(
    traceFindings(entry, attr([], [], { buildOutput: ['packages/www/dist/x.html'] }), 0, new Set())
      .length === 1,
    'build output read with no needs edge fails'
  );
  check(
    traceFindings(
      { ...entry, needs: ['build:www'] },
      attr([], [], { buildOutput: ['packages/www/dist/x.html'] }),
      0,
      new Set()
    ).length === 0,
    'CONTROL: the same read with its producer among the needs passes'
  );
  check(
    traceFindings(
      { ...entry, needs: ['build:other'] },
      attr([], [], { buildOutput: ['packages/www/dist/x.html'] }),
      0,
      new Set()
    ).length === 1,
    'an unrelated needs entry does not cover build output another node produces'
  );
  {
    const unproducedFix = traceFindings(
      entry,
      attr([], [], { buildOutput: ['.ci/state/x.json'] }),
      0,
      new Set()
    )[0]?.fix;
    const producedFix = traceFindings(
      entry,
      attr([], [], { buildOutput: ['packages/www/dist/x.html'] }),
      0,
      new Set()
    )[0]?.fix;
    check(
      unproducedFix?.includes('carry-exempt.json') === true &&
        !unproducedFix.includes('add the producer') &&
        producedFix?.includes('add the producer') === true,
      'output no node builds is fixed by deleting it or a carry exemption, never by a needs edge; CONTROL: output a node builds still names the needs edge'
    );
  }
  check(
    traceFindings(entry, attr([], [], { cacheState: ['.ci/cache/x.json'] }), 0, new Set())
      .length === 1,
    'cache state read fails'
  );
  check(
    traceFindings(entry, attr(['a/x.ts']), 3, new Set()).some((f) => f.what.includes('exited 3')),
    'a red run is a finding, not a pass'
  );
  check(
    traceFindings(
      { ...entry, pathsOrigin: 'declared' },
      attr(['c.txt']),
      0,
      new Set()
    )[0]?.fix.includes('widen the declared paths') === true,
    'a declared set gets the widen fix, not a re-trace'
  );
  check(
    traceFindings(entry, attr([], [], { gitlinkReads: new Set(['private/x']) }), 0, new Set())
      .length === 1,
    'a read inside an undeclared submodule fails'
  );
  // W2.5: lists and names declare listings and name scans; an undeclared one, and the network, fail.
  check(
    traceFindings({ ...entry, lists: [''] }, attr([], ['']), 0, new Set()).length === 0,
    "CONTROL: a root listing passes once lists declares ''"
  );
  check(
    traceFindings({ ...entry, lists: ['c'] }, attr([], ['c']), 0, new Set()).length === 0 &&
      traceFindings({ ...entry, names: ['c/**'] }, attr([], ['c']), 0, new Set()).length === 0 &&
      traceFindings({ ...entry, names: ['**'] }, attr([], ['']), 0, new Set()).length === 0,
    'CONTROL: a listing passes when lists names it, or when a names glob reaches a new child (the root included)'
  );
  check(
    traceFindings({ ...entry, names: ['c/*'] }, attr([], ['c']), 0, new Set()).length === 1 &&
      traceFindings({ ...entry, names: ['*'] }, attr([], ['']), 0, new Set()).length === 1,
    'a one-level glob (c/*, or * at the root) misses a new subdirectory, so it does not declare the listing'
  );
  check(
    traceFindings({ ...entry, lists: ['c'] }, attr([], ['c/sub']), 0, new Set()).length === 1,
    'lists covers the directory it names, not one beneath it'
  );
  check(
    traceFindings(entry, attr([], [], { gitNames: ['git ls-files -z'] }), 0, new Set()).some((f) =>
      f.what.includes("names: ['**'] is not declared")
    ),
    "a name-only ls-files scan without names: ['**'] fails"
  );
  check(
    traceFindings(
      { ...entry, names: ['**'] },
      attr([], [], { gitNames: ['git ls-files -z'] }),
      0,
      new Set()
    ).length === 0,
    "CONTROL: the same scan with names: ['**'] passes"
  );
  // F2 (PLAN-push-decoupling): refs, pathspec-folded names and content read through git are accepted when declared, and fail when not.
  const pinned = attr(['a/x.ts'], [], { gitRefs: ['HEAD', 'origin/main'] });
  check(
    traceFindings({ ...entry, refs: ['HEAD', 'origin/main'] }, pinned, 0, new Set()).length === 0,
    'F2 B5: a history read pinned to HEAD and origin/main passes once refs declares both'
  );
  const missingRef = traceFindings({ ...entry, refs: ['HEAD'] }, pinned, 0, new Set());
  check(
    missingRef.length === 1 && missingRef[0].what.includes('ref origin/main'),
    'F2 B5 CONTROL: the same read with origin/main undeclared fails, naming the ref'
  );
  const many = attr([], [], {
    gitHistory: Array.from({ length: 8 }, (_, i) => `git describe ${i}`),
  });
  const manyF = traceFindings(entry, many, 0, new Set());
  check(
    manyF.length === 6 && manyF[5].what.includes('and 3 more'),
    `F2 B5: eight unpinned history reads print five and count the rest (got ${manyF.length})`
  );
  const tsNames = attr([], [''], { gitNames: ['git ls-files -- *.ts'], gitNameGlobs: ['**/*.ts'] });
  check(
    traceFindings({ ...entry, names: ['**/*.ts'], lists: [''] }, tsNames, 0, new Set()).length ===
      0 &&
      traceFindings({ ...entry, names: ['**'], lists: [''] }, tsNames, 0, new Set()).length === 0,
    "F2 B3: a pathspec scan folded to names ['**/*.ts'] passes when names declares it or the whole set"
  );
  check(
    traceFindings({ ...entry, names: ['src/**'], lists: [''] }, tsNames, 0, new Set()).some((f) =>
      f.what.includes("names: ['**/*.ts'] is not declared")
    ),
    "F2 B3 CONTROL: names ['src/**'] does not declare a scan of **/*.ts"
  );
  const gitContent = attr([], [], { gitContentGlobs: ['a/y.ts', 'c/*.sh'] });
  check(
    traceFindings({ ...entry, paths: ['a/**', 'c/*.sh'] }, gitContent, 0, new Set()).length === 0,
    'F2 B3/B4: content read through git (a/y.ts, c/*.sh) passes when paths reach it'
  );
  const contentMiss = traceFindings(entry, gitContent, 0, new Set());
  check(
    contentMiss.length === 1 && contentMiss[0].what.includes('c/*.sh'),
    'F2 B3/B4 CONTROL: c/*.sh read through git and outside paths fails'
  );
  check(
    globDeclared('a/**/*.ts', ['a/**']) &&
      globDeclared('a/x*.ts', ['a/*.ts']) &&
      !globDeclared('a/**', ['a/*']) &&
      !globDeclared('**/*.ts', ['*.ts']),
    'globDeclared: D/** covers anything under D and a wider one-level glob covers a narrower one; CONTROL: a one-level * never covers a ** glob'
  );
  check(
    traceFindings(entry, attr([], [], { network: ['1.1.1.1:443'] }), 0, new Set()).some((f) =>
      f.what.includes('connects to 1.1.1.1:443')
    ),
    'a network connection is a finding'
  );
  {
    const pdir = fs.mkdtempSync(path.join(runRoot('trace-honest-'), 'place-'));
    try {
      const pview: RepoView = {
        root: '/nowhere',
        files: ['src/a.ts', 'src/deep/b.ts', 'src/real.ts', 'n/x.md', 'other.txt'],
        gitlinks: ['src/mod'],
        gitDirs: [],
      };
      fs.mkdirSync(path.join(pdir, 'src'), { recursive: true });
      fs.writeFileSync(path.join(pdir, 'src/real.ts'), 'REAL');
      const placed = placeNames(
        pdir,
        pview,
        { ...entry, lists: ['src'], names: ['n/**'] },
        (f) => f === 'src/real.ts'
      );
      const size = (rel: string): number => fs.statSync(path.join(pdir, rel)).size;
      check(
        placed === 4 &&
          size('src/a.ts') === 0 &&
          size('n/x.md') === 0 &&
          fs.statSync(path.join(pdir, 'src/deep')).isDirectory() &&
          fs.statSync(path.join(pdir, 'src/mod')).isDirectory() &&
          fs.readFileSync(path.join(pdir, 'src/real.ts'), 'utf8') === 'REAL' &&
          !fs.existsSync(path.join(pdir, 'src/deep/b.ts')) &&
          !fs.existsSync(path.join(pdir, 'other.txt')),
        `sparse placeholders: a listed child or names match enters empty, a subdirectory or gitlink as an empty dir, declared content stays real (placed ${placed})`
      );
    } finally {
      fs.rmSync(pdir, { recursive: true, force: true });
    }
  }
  const cost = (id: string): number => ({ a: 10, b: 9, c: 2, d: 1 })[id] ?? 0;
  const r1 = rotation(['a', 'b', 'c', 'd'], cost, 1, 2);
  const r2 = rotation(['a', 'b', 'c', 'd'], cost, 2, 2);
  check(
    r1.join() === 'a,d' && r2.join() === 'b,c',
    'rotation deals longest first onto the lightest bucket, and the buckets partition the set'
  );
  const ledger = { a: { seconds: 10 }, b: { seconds: 9 }, c: { seconds: 2 }, d: { seconds: 1 } };
  const ids = ['a', 'b', 'c', 'd'];
  const lc = ledgerCost(ledger);
  const dealt = [1, 2].map((i) => rotation(ids, lc, i, 2).join());
  check(
    dealt.join('|') === 'a,d|b,c' && lc('zzz') === UNPRICED_MS && lc('a') === 10_000,
    'a rotation dealt from the tracked trace ledger gives the same buckets as its seconds say, and an unledgered gate is priced at the default'
  );
  // CONTROL: the volatile cost the rotation used to read. A cache that re-priced d between two bucket runs moved d into the other bucket, so 1/2 then 2/2 judged d twice or never.
  const before = rotation(ids, cost, 1, 2).join();
  const after = rotation(ids, (id) => (id === 'd' ? 50 : cost(id)), 1, 2).join();
  check(
    before !== after && rotation(ids, ledgerCost(ledger), 1, 2).join() === dealt[0],
    'CONTROL: re-pricing one gate in a mutable cost source moves the buckets, which is why the rotation reads the tracked ledger'
  );
  check(
    rotationIndex('auto', new Date(Date.UTC(2026, 0, 1))).index === 1 &&
      rotationIndex('auto', new Date(Date.UTC(2026, 0, 2))).index === 2,
    'auto rotation advances one bucket per UTC day'
  );
  const base = new Map<string, LockEntry>([
    ['g', entry],
    ['h', { ...entry, id: 'h' }],
  ]);
  const t = touchedCandidates(
    [
      { ...entry, paths: ['a/**'] },
      { ...entry, id: 'h' },
      { ...entry, id: 'k' },
    ],
    base,
    new Set(['tool.ts']),
    (e) => new Set(e.id === 'h' ? ['tool.ts'] : [])
  );
  check(
    t.map((x) => `${x.id}:${x.why}`).join('|') ===
      'g:lock entry changed|h:leaf closure file tool.ts changed|k:new lock entry',
    'quick selects a changed entry, a changed leaf closure and a new entry'
  );
  {
    // The class of 2026-12-29: a walk is one glob, and a listing of a few folders stays a list.
    const inDirs = (top: string, n: number): string[] =>
      Array.from({ length: n }, (_, i) => `${top}/d${i}/f.txt`);
    const files = [...inDirs('w', 11), ...inDirs('few', 6), ...inDirs('some', 11), 'root.txt'];
    const wv = { files, gitlinks: ['sub/m'] };
    const all = (top: string, n: number): string[] => [
      top,
      ...Array.from({ length: n }, (_, i) => `${top}/d${i}`),
    ];
    const names = (listed: string[], git: string[] = []): string =>
      foldListings(new Set(listed), git, wv).join();
    check(
      names(all('w', 11)) === 'w/**' && names(all('w', 8)) === 'w/**',
      `a gate that lists 12 of 12, or 9 of 12, folders of a tree reads names w/** (got ${names(all('w', 11))} | ${names(all('w', 8))})`
    );
    check(
      names(all('w', 7)) === '' && names(all('few', 6)) === '' && names(['some', 'w']) === '',
      'CONTROL: 8 of 12 folders, a tree of 7 folders, and two folders beside each other stay lists'
    );
    check(
      names(['', ...all('w', 11), ...all('few', 6), ...all('some', 9)]) === '**',
      'a gate that lists the root and most of the tree reads the whole name set'
    );
    check(
      names(['', ...all('w', 11)], ['*.sh', 'w/*.sh']) === '*.sh,w/**',
      `the globs of its git scans stay, less those the walk holds (got ${names(['', ...all('w', 11)], ['*.sh', 'w/*.sh'])})`
    );
    check(
      foldListings(new Set(all('w', 11)), [], {
        ...wv,
        records: [{ glob: 'w/d1/**', prefix: 'w/d1/', probes: ['w/d1/f.txt'], except: [] }],
      }).length === 0,
      'a tree that holds a record keeps its list'
    );
    // What the fold writes is what the judge accepts, on the miss itself: one folder more under the walk.
    const walked = {
      reads: new Set<string>(),
      gitlinkReads: new Set<string>(),
      gitHistory: [],
      gitIndex: [],
      ignored: new Map<string, number>(),
      buildOutput: [],
      cacheState: [],
    };
    const grown = { ...walked, listed: new Set([...all('w', 11), 'w/new']) };
    const judge = (scope: Partial<LockEntry>): string =>
      traceFindings({ ...entry, id: 'walk', paths: ['root.txt'], ...scope }, grown, 0, new Set())
        .map((f) => f.what.split(' (')[0])
        .join();
    check(
      judge({ names: foldListings(new Set(all('w', 11)), [], wv) }) === '' &&
        judge({ lists: all('w', 11) }) === 'lists w/new/',
      `a new folder under a folded walk is no finding; CONTROL: under the same walk as lists it is (got ${judge({ names: ['w/**'] }) || 'none'} | ${judge({ lists: all('w', 11) })})`
    );
  }
  const gi = (before: string[], now: string[], covered: string[] = []): string[] =>
    gainedImports(
      ['a.ts'],
      () => before,
      () => now,
      (i) => covered.includes(i)
    );
  check(
    gi(['x.ts'], ['x.ts', 'y.ts']).join() === 'y.ts',
    'drift: an import absent at the trace and uncovered now is named'
  );
  check(
    gi(['x.ts'], ['x.ts']).length === 0 &&
      gi([], ['y.ts'], ['y.ts']).length === 0 &&
      gi(['x.ts'], []).length === 0,
    'CONTROL: drift ignores an import the trace already saw, a covered one and a dropped one'
  );
  {
    // The quick bound (#4580b320): a lock change touching one gate re-traces that gate, not every gate whose trace drifted in some earlier change.
    const lockChanged = { ...entry, id: 'q:lock', paths: ['q/**'] };
    const drifted = { ...entry, id: 'q:drift', paths: ['d/**'] };
    const declaredHit = { ...entry, id: 'q:declared', paths: ['e/**'] };
    const qBase = new Map<string, LockEntry>([
      ['q:lock', { ...lockChanged, paths: ['q/old/**'] }],
      ['q:drift', drifted],
      ['q:declared', declaredHit],
    ]);
    const ledger = {
      'q:drift': { tree: 't0', verdict: 'paths' },
      'q:declared': { tree: 't0', verdict: 'paths' },
    };
    // The import-drift oracle as git would answer it: since each trace tree (t0) every traced gate gained an import in some earlier change; since the run's base only the gates in `added` did, in this change.
    const trees: string[] = [];
    const oracle =
      (added: readonly string[]) =>
      (rows: ReadonlyArray<{ e: LockEntry; tree: string }>): Map<string, string[]> => {
        for (const r of rows) trees.push(`${r.e.id}@${r.tree}`);
        return new Map(
          rows.map((r) => [r.e.id, r.tree === 't0' || added.includes(r.e.id) ? ['z.ts'] : []])
        );
      };
    const pick = (changed: string[], added: string[], full: boolean): QuickSelection =>
      quickSelection(
        [lockChanged, drifted, declaredHit],
        qBase,
        new Set(changed),
        () => new Set(),
        ledger,
        oracle(added),
        'BASE',
        full
      );
    const ids = (q: QuickSelection): string => q.selected.map((x) => x.id).join() || 'none';
    const one = pick([LOCK_REL], [], false);
    check(
      ids(one) === 'q:lock' &&
        one.sinceBase === 2 &&
        trees.join() === 'q:drift@BASE,q:declared@BASE',
      `quick: a lock change touching one gate re-traces only that gate, its drift read since the base (got ${ids(one)}; asked ${trees.join()})`
    );
    const declared = pick([LOCK_REL, 'e/mod.ts'], ['q:declared'], false);
    check(
      ids(declared) === 'q:lock,q:declared',
      `CONTROL: quick still re-traces a gate whose declared module the change gave a new import (got ${ids(declared)})`
    );
    trees.length = 0;
    const full = pick([LOCK_REL], [], true);
    check(
      ids(full) === 'q:lock,q:drift,q:declared' &&
        full.sinceBase === 0 &&
        trees.join() === 'q:drift@t0,q:declared@t0',
      `CONTROL: --quick --full still reads every traced gate's drift since its own trace (got ${ids(full)})`
    );
    // ALREADY JUDGED: a touched gate whose receipt still matches is dropped by --quick and never by --full; a moved closure, another judge and no receipt are judged.
    const fpOf = (e: LockEntry): Fingerprint => ({
      entry: `E:${e.id}`,
      closure: e.id === 'r:moved' ? 'C:new' : `C:${e.id}`,
      files: 1,
      capped: false,
    });
    const rc = (gate: string, judgeId = 'J'): Receipt => ({
      v: RECEIPT_VERSION,
      gate,
      judge: judgeId,
      entry: `E:${gate}`,
      closure: `C:${gate}`,
      files: 1,
      head: 'h',
      at: 'now',
      cpuS: null,
      wallS: 1,
    });
    const rIds = ['r:ok', 'r:moved', 'r:judge', 'r:none'];
    const rById = new Map(rIds.map((id) => [id, { ...entry, id, paths: [`${id}/**`] }]));
    const receipts = new Map([
      ['r:ok', rc('r:ok')],
      ['r:moved', rc('r:moved')],
      ['r:judge', rc('r:judge', 'OTHER')],
    ]);
    const touched = rIds.map((id) => ({ id, why: 'lock entry changed' }));
    const split = dropReceipted(touched, receipts, rById, fpOf, 'J');
    check(
      split.judged.join() === 'r:ok' &&
        split.kept.map((x) => x.id).join() === 'r:moved,r:judge,r:none',
      `judged: only a receipt matching the entry, the closure and the judge drops a touched gate (dropped ${split.judged.join() || 'none'})`
    );
    const rBase = new Map<string, LockEntry>(); // every gate is a new lock entry, so all four are touched
    const rPick = (full: boolean, drift: readonly string[] = []): QuickSelection =>
      quickSelection(
        [...rById.values()],
        rBase,
        new Set(),
        () => new Set(),
        Object.fromEntries(rIds.map((id) => [id, { tree: 't0', verdict: 'paths' }])),
        (rows) => new Map(rows.map((r) => [r.e.id, drift.includes(r.e.id) ? ['z.ts'] : []])),
        'BASE',
        full,
        (t) => dropReceipted(t, receipts, rById, fpOf, 'J')
      );
    const rQuick = rPick(false);
    check(
      ids(rQuick) === 'r:moved,r:judge,r:none' && rQuick.judged.join() === 'r:ok',
      `judged: --quick drops the touched gate its receipt vouches for (got ${ids(rQuick)})`
    );
    const rFull = rPick(true);
    check(
      ids(rFull) === 'r:ok,r:moved,r:judge,r:none' && rFull.judged.length === 0,
      `CONTROL: --quick --full drops nothing on a receipt (got ${ids(rFull)})`
    );
    const rDrift = rPick(false, ['r:ok']);
    check(
      ids(rDrift).split(',').includes('r:ok') && rDrift.judged.length === 0,
      `CONTROL: a receipted gate whose declared modules drifted is still judged, and not counted as already judged (got ${ids(rDrift)}; judged ${rDrift.judged.join() || 'none'})`
    );
    {
      // THE RECEIPT'S COMMIT. The oracle answers as git would: every gate gained an import since BASE, `late` ones gained another since their receipt's commit, and commit GONE is not in this clone.
      const ridsAt = ['a:early', 'a:late', 'a:gone', 'a:none', 'a:still'];
      const at: Record<string, string> = {
        'a:early': 'R1',
        'a:late': 'R1',
        'a:gone': 'GONE',
        'a:still': 'R1',
      };
      const rcAt = new Map(
        ridsAt.map((id) => [id, { ...rc(id), ...(at[id] === undefined ? {} : { readAt: at[id] }) }])
      );
      const byIdAt = new Map(ridsAt.map((id) => [id, { ...entry, id, paths: [`${id}/**`] }]));
      const asked: string[] = [];
      const atPick = (full: boolean): QuickSelection =>
        quickSelection(
          [...byIdAt.values()],
          // a:still is untouched: its entry is the base's.
          new Map([['a:still', byIdAt.get('a:still') as LockEntry]]),
          new Set(),
          () => new Set(),
          Object.fromEntries(ridsAt.map((id) => [id, { tree: 't0', verdict: 'paths' }])),
          (rows) =>
            new Map(
              rows.map((r) => {
                asked.push(`${r.e.id}@${r.tree}`);
                if (r.tree === 'GONE') return [r.e.id, null];
                return [r.e.id, r.tree !== 'R1' || r.e.id === 'a:late' ? ['z.ts'] : []];
              })
            ),
          'BASE',
          full,
          (t) => dropReceipted(t, rcAt, byIdAt, fpOf, 'J')
        );
      const q = atPick(false);
      check(
        !ids(q).includes('a:early') &&
          !ids(q).includes('a:still') &&
          q.judged.join() === 'a:early' &&
          asked[0] === 'a:early@R1',
        `receipt drift: an import gained before the receipt's commit does not select the gate again, touched or not (got ${ids(q)}; judged ${q.judged.join() || 'none'})`
      );
      check(
        q.selected.some((x) => x.id === 'a:late' && x.why.includes('its receipt')),
        `CONTROL: an import gained after the receipt still selects the gate (got ${ids(q)})`
      );
      check(
        ids(q).includes('a:gone') &&
          asked.join().endsWith('a:gone@GONE,a:none@BASE,a:still@R1,a:gone@BASE') &&
          q.sinceReceipt === 3 &&
          q.sinceBase === 2,
        `CONTROL: a receipt whose commit this clone lacks, or that names none, is read since the base (asked ${asked.join()})`
      );
      asked.length = 0;
      const f = atPick(true);
      check(
        ids(f) === ridsAt.join() && f.sinceReceipt === 0 && asked.join() === 'a:still@t0',
        `CONTROL: --quick --full reads no drift from a receipt (got ${ids(f)}; asked ${asked.join() || 'none'})`
      );
    }
    {
      // THE MISSES OF 2026-12-29 (run 52601453815), each on a gate that holds a valid receipt: a new folder under a tree the gate lists, a new file of the kind it reads there, and a Python module that gained an import.
      const ddir = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-honest-drift-'));
      try {
        const g = (...a: string[]): string =>
          git(ddir, ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a]) ?? '';
        const put = (rel: string, text: string): void => {
          fs.mkdirSync(path.dirname(path.join(ddir, rel)), { recursive: true });
          fs.writeFileSync(path.join(ddir, rel), text);
        };
        const commit = (): string => {
          g('add', '-A');
          g('commit', '-qm', 'c');
          return g('rev-parse', 'HEAD');
        };
        const pkg = '.ci/rediacc_ci';
        put('m.ts', 'export {};\n');
        put('src/a/one.ts', 'export {};\n');
        put(`${pkg}/key.py`, 'import os\n');
        put(`${pkg}/gpg_home.py`, '');
        put(`${pkg}/late.py`, '');
        g('init', '-q');
        const at = commit();
        const walker: LockEntry = {
          ...entry,
          id: 'walker',
          paths: ['src/a/one.ts'],
          lists: ['src', 'src/a'],
          leaves: [],
        };
        const py: LockEntry = { ...entry, id: 'py', paths: [`${pkg}/key.py`], leaves: [] };
        const told: string[] = [];
        const pickDrift = (long = false): string => {
          const q = quickSelection(
            [walker, py],
            new Map([walker, py].map((e) => [e.id, e])),
            new Set(),
            () => new Set(),
            {},
            makeDrift(
              ddir,
              (id) => (long && id === 'walker' ? LONG_TRACE_S + 1 : 1),
              (l) => told.push(l)
            ),
            'no-such-base',
            false,
            (t) => ({
              kept: [],
              judged: t.map((x) => x.id),
              readAt: new Map([
                ['walker', at],
                ['py', at],
              ]),
            })
          );
          return (
            q.selected.map((x) => `${x.id} ${/ \(([^()]*)\)$/.exec(x.why)?.[1]}`).join('; ') ||
            'none'
          );
        };
        const still = pickDrift();
        put('src/a/one.ts', 'export const x = 1;\n');
        put('docs/new/a.md', 'x\n');
        put(`${pkg}/key.py`, 'import os\nimport re\n');
        commit();
        const apart = pickDrift();
        check(
          still === 'none' && apart === 'none',
          `CONTROL drift: an edit, a new folder no gate lists and an import of the standard library select nothing (${still} | ${apart})`
        );
        put('src/new/deep/x.md', 'x\n');
        put('src/a/two.ts', 'export {};\n');
        put(`${pkg}/key.py`, 'from rediacc_ci import (\n    gpg_home,  # the key\n)\n');
        commit();
        const seen = pickDrift();
        check(
          seen === `walker src/a/two.ts, src/new/; py ${pkg}/gpg_home.py`,
          `drift: a new folder, a new file and a new Python import each select a gate whose receipt still holds (${seen})`
        );
        const long = pickDrift(true);
        check(
          long === `py ${pkg}/gpg_home.py` &&
            told.length === 1 &&
            told[0].includes('NOT JUDGED walker'),
          `drift: a new folder does not start a trace of over ${LONG_TRACE_S} s, and the gate is named (${long}; ${told.join(' / ')})`
        );
        put(`${pkg}/key.py`, 'from .late import x\n');
        const dirtyPy = pickDrift();
        check(
          dirtyPy.endsWith(`py ${pkg}/late.py`) && readCommit(ddir) === undefined,
          `drift: an uncommitted Python import counts, and a receipt written now names no commit (${dirtyPy})`
        );
        const names = { ...walker, lists: undefined, names: ['src/**'] };
        check(
          gainedShape(names, treeGain(['src/new/x.md'], ['src/a/one.ts'])).length === 0 &&
            gainedShape(names, treeGain(['src/a/two.ts'], ['src/a/one.ts'])).join() ===
              'src/a/two.ts' &&
            gainedShape(
              names,
              treeGain(['src/a/z.ts'], ['src/a/one.ts', 'src/a/b.ts', 'src/a/c.ts'])
            ).length === 0,
          'drift: names src/** holds a new folder; a new file counts where the gate read most files of its kind, and not where it read one of three'
        );
      } finally {
        fs.rmSync(ddir, { recursive: true, force: true });
      }
      // The same through git and import-drift.ts, on a repository with a base, a receipt commit and a later one.
      const rdir = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-honest-at-'));
      try {
        const g = (...a: string[]): string =>
          git(rdir, ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a]) ?? '';
        const commit = (text: string): string => {
          fs.writeFileSync(path.join(rdir, 'd/mod.ts'), text);
          g('add', '-A');
          g('commit', '-qm', 'c');
          return g('rev-parse', 'HEAD');
        };
        fs.mkdirSync(path.join(rdir, 'd'));
        for (const n of ['x', 'y', 'z'])
          fs.writeFileSync(path.join(rdir, `${n}.ts`), 'export {};\n');
        g('init', '-q');
        const baseAt = commit("import '../x.js';\n");
        const receiptAt = commit("import '../x.js';\nimport '../y.js';\n");
        const e: LockEntry = { ...entry, id: 'at', paths: ['d/**', 'x.ts'], leaves: [] };
        const file = path.join(rdir, '.git', 'receipts.jsonl');
        const write = (before: string | undefined): Receipt | undefined => {
          writeCleanReceipts(
            file,
            rdir,
            [{ id: 'at', fp: fpOf(e), wallS: 1 }],
            'J',
            () => 'J',
            before
          );
          return foldReceipts(fs.readFileSync(file, 'utf8')).get('at');
        };
        const first = write(readCommit(rdir));
        const sel = (): string => {
          const q = quickSelection(
            [e],
            new Map(),
            new Set(),
            () => new Set(),
            { at: { tree: baseAt, verdict: 'paths' } },
            makeNewImports(rdir),
            baseAt,
            false,
            (t) =>
              dropReceipted(
                t,
                foldReceipts(fs.readFileSync(file, 'utf8')),
                new Map([['at', e]]),
                fpOf,
                'J'
              )
          );
          return q.selected.map((x) => x.why).join() || 'none';
        };
        const quiet = sel();
        const later = "import '../x.js';\nimport '../y.js';\nimport '../z.js';\n";
        fs.writeFileSync(path.join(rdir, 'd/mod.ts'), later);
        const dirtyWhy = sel();
        const dirtyAt = readCommit(rdir);
        commit(later);
        const committedWhy = sel();
        check(
          first?.readAt === receiptAt &&
            quiet === 'none' &&
            [dirtyWhy, committedWhy].every((w) => w.includes('since its receipt (z.ts)')),
          `receipt drift through git: y.ts, gained before the receipt, is quiet, and z.ts, gained after it, selects the gate dirty and committed (${quiet} | ${dirtyWhy} | ${committedWhy})`
        );
        const moved = write(receiptAt);
        check(
          dirtyAt === undefined &&
            moved !== undefined &&
            moved.readAt === undefined &&
            sel().includes('since the base (y.ts, z.ts)'),
          `CONTROL: a dirty module names no commit, a HEAD moved under the traces records none, and such a receipt is read since the base (${sel()})`
        );
      } finally {
        fs.rmSync(rdir, { recursive: true, force: true });
      }
    }
    {
      const use = (argv: string[]): string => {
        const u = receiptUse(parseArgs(argv));
        return `${u.write ? 'w' : '-'}${u.drop ? 'd' : '-'}`;
      };
      const rows = [
        use(['--quick', '--mode', 'trace']),
        use(['--quick', '--mode', 'both']),
        use(['--quick', '--mode', 'sparse']),
        use(['--quick', '--full', '--mode', 'trace']),
        use(['--gate', 'x', '--mode', 'trace']),
        use(['--rotation', '1/3', '--mode', 'trace']),
      ];
      check(
        rows.join() === 'wd,w-,--,w-,--,w-',
        `judged: only --quick --mode trace drops on a receipt; both, sparse, --full and a rotation drop nothing, and a named or sparse run writes none (${rows.join()})`
      );
    }
    {
      // Only a clean, whole, exit-0 trace over an unchanged entry and closure issues a receipt.
      const fp0: Fingerprint = { entry: 'E', closure: 'C', files: 1, capped: false };
      const ok = { exit: 0, capped: false };
      const refused = [
        cleanTrace(1, ok, fp0, fp0),
        cleanTrace(0, { exit: 1, capped: false }, fp0, fp0),
        cleanTrace(0, { exit: 0, capped: true }, fp0, fp0),
        cleanTrace(0, ok, { ...fp0, capped: true }, fp0),
        cleanTrace(0, ok, fp0, { ...fp0, entry: 'E2' }),
        cleanTrace(0, ok, fp0, { ...fp0, closure: 'C2' }),
      ];
      check(
        cleanTrace(0, ok, fp0, fp0) && refused.every((x) => !x),
        `judged: a receipt only for a clean trace; a finding, a non-zero exit, a capped log, a capped closure and a moved entry or closure each issue none (${refused.join()})`
      );
    }
    {
      const rdir = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-honest-rc-'));
      try {
        const file = path.join(rdir, 'receipts.jsonl');
        const fp = fpOf(rById.get('r:ok') as LockEntry);
        const wrote = writeCleanReceipts(
          file,
          rdir,
          [{ id: 'r:ok', fp, wallS: 2 }],
          'J',
          () => 'J'
        );
        const back = foldReceipts(fs.readFileSync(file, 'utf8'));
        const moved = writeCleanReceipts(
          file,
          rdir,
          [{ id: 'r:none', fp, wallS: 2 }],
          'J',
          () => 'K'
        );
        check(
          wrote === 1 &&
            validity(back, rById, fpOf, 'J').valid.join() === 'r:ok' &&
            moved === 0 &&
            !foldReceipts(fs.readFileSync(file, 'utf8')).has('r:none'),
          `judged: a clean trace writes a receipt the next --quick reads as valid, and none when the judge moved during the run (wrote ${wrote}, then ${moved})`
        );
      } finally {
        fs.rmSync(rdir, { recursive: true, force: true });
      }
    }
    check(
      budgetedTimeoutS(1800, Number.POSITIVE_INFINITY, 5) === 1800 &&
        budgetedTimeoutS(1800, 10_000, 4_000) === 6 &&
        budgetedTimeoutS(5, 10_000, 4_000) === 5 &&
        budgetedTimeoutS(1800, 10_000, 10_000) === undefined,
      'budget: no budget keeps the trace timeout, a budget cuts it to what is left, and a spent budget starts nothing'
    );
    const quickArgs = parseArgs(['--quick']);
    const plainArgs = parseArgs(['--gate', 'x']);
    let fullAlone = '';
    try {
      parseArgs(['--full']);
    } catch (e) {
      fullAlone = (e as Error).message;
    }
    check(
      quickArgs.budgetS === QUICK_BUDGET_S &&
        plainArgs.budgetS === 0 &&
        parseArgs(['--quick', '--budget-s', '0']).budgetS === 0 &&
        fullAlone.includes('without it'),
      `budget: --quick defaults to ${QUICK_BUDGET_S}s, a named run and --budget-s 0 to none, and --full alone is refused (${quickArgs.budgetS}, ${plainArgs.budgetS}, "${fullAlone}")`
    );
  }
  let vacuous = '';
  try {
    makeNewImports(os.tmpdir() + '/no-such-repo-for-import-drift')([
      { e: { ...entry, id: 'v' }, tree: 'x' },
    ]);
  } catch (err) {
    vacuous = String(err);
  }
  check(
    vacuous.includes('VACUOUS') && makeNewImports(REPO_ROOT)([]).size === 0,
    'drift: an empty tracked listing is refused as VACUOUS, and no rows is not a refusal'
  );
  const blobs = catBlobs(REPO_ROOT, ['HEAD:package.json', 'HEAD:no/such/path.ts']);
  check(
    blobs.get('HEAD:package.json')?.includes('"name"') === true &&
      !blobs.has('HEAD:no/such/path.ts'),
    'drift: catBlobs reads a blob through one git cat-file and omits a missing one'
  );
  check(
    touchedCandidates([entry], new Map([['g', entry]]), new Set(['zzz']), () => new Set())
      .length === 0,
    'CONTROL: an untouched entry is not selected'
  );

  // Claims: the traces of gates the runner keeps apart never overlap (PR-TASK 79b7e92e).
  const plainC = traceClaims(entry);
  const writer = traceClaims({ ...entry, id: 'w', mutex: ['tree:repo'], writesTree: 'x' });
  const vit = traceClaims({ ...entry, id: 'v', mutex: ['account-vitest'] });
  check(
    !plainC.alone && writer.alone && traceClaims({ ...entry, writesTree: 'y' }).alone,
    'a tree writer (writesTree, or a tree: mutex) traces alone; CONTROL: a plain gate does not'
  );
  check(
    !mayStart(plainC, [writer]) && !mayStart(writer, [plainC]) && mayStart(writer, []),
    'nothing starts beside an alone trace, and an alone trace starts only on an idle tree'
  );
  check(
    !mayStart(vit, [vit]) &&
      !mayStart(traceClaims({ ...entry, reads: ['account-vitest'] }), [vit]) &&
      mayStart(plainC, [vit]) &&
      mayStart(plainC, [plainC]),
    'an exclusive mutex conflicts with the same claim, exclusive or shared; CONTROL: plain gates overlap'
  );
  check(
    startable([plainC, writer, plainC], [plainC], 4).join(',') === '0' &&
      startable([vit, plainC], [vit], 4).join(',') === '1',
    'an alone trace next in line admits nothing after it; a mutex conflict is skipped for a later item'
  );
  {
    // The pool itself, with timers: a tree writer and two account-vitest gates among plain ones, four slots.
    const items: Array<{ id: string; c: TraceClaims }> = [
      { id: 'p1', c: plainC },
      { id: 'v1', c: vit },
      { id: 'v2', c: vit },
      { id: 'w', c: writer },
      { id: 'p2', c: plainC },
      { id: 'p3', c: plainC },
    ];
    const live = new Set<string>();
    const overlaps: string[] = [];
    let peak = 0;
    await claimPool(
      items,
      4,
      (t) => t.c,
      async (t) => {
        for (const o of live)
          if ((t.id === 'w' || o === 'w') && o !== t.id) overlaps.push(`${t.id}+${o}`);
          else if (t.id.startsWith('v') && o.startsWith('v')) overlaps.push(`${t.id}+${o}`);
        live.add(t.id);
        peak = Math.max(peak, live.size);
        await new Promise((r) => setTimeout(r, 15));
        live.delete(t.id);
      }
    );
    check(
      overlaps.length === 0 && peak >= 2 && peak <= 4,
      `claimPool never overlaps a tree writer or two account-vitest gates, and still runs plain ones together (overlaps ${overlaps.join(' ') || 'none'}, peak ${peak})`
    );
  }
  check(
    traceFindings(
      { ...entry, needs: ['build:www'] },
      attr([], [], { buildOutput: ['packages/www/.astro/types.d.ts', 'packages/www/.astro'] }),
      0,
      new Set()
    ).length === 0 &&
      traceFindings(
        entry,
        attr([], [], { buildOutput: ['packages/www/.astro/types.d.ts'] }),
        0,
        new Set()
      ).length === 1,
    'astro build writes packages/www/.astro, so build:www covers a read or listing of it; CONTROL: without that needs edge it fails'
  );
  // Setup: a gate whose producer this run did not build, or whose output is absent, is untraced, never judged.
  const own = new Set(['build:packages', 'build:cli']);
  const unbuilt = missingProducers(new Set(['build:packages', 'build:www']), own, () => true);
  check(
    unbuilt.length === 1 && unbuilt[0].node === 'build:www' && unbuilt[0].fix.includes(SELF_ID),
    'a needs producer outside the own needs closure of this run is reported, naming the fix'
  );
  check(
    missingProducers(new Set(['build:cli']), own, (n) => n !== 'build:cli')[0]?.node ===
      'build:cli',
    'a producer in the closure whose output is absent is reported'
  );
  check(
    missingProducers(new Set(['build:packages', 'build:cli']), own, () => true).length === 0,
    'CONTROL: a gate whose producers are all built and present is traced'
  );
  {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-honest-prod-'));
    try {
      const before = producerOutputPresent(tmp, 'build:www');
      fs.mkdirSync(path.join(tmp, 'packages/www/.astro'), { recursive: true });
      fs.mkdirSync(path.join(tmp, 'packages/www/dist/.prerender'), { recursive: true });
      const synced = producerOutputPresent(tmp, 'build:www');
      fs.writeFileSync(path.join(tmp, 'packages/www/dist/index.html'), '');
      check(
        !before && producerOutputPresent(tmp, 'build:www') && producerOutputPresent(tmp, 'zz'),
        'producer output is absent before packages/www/dist holds a page and present after; a producer with no output row counts as present'
      );
      check(
        !synced,
        'packages/www/.astro and an empty dist/.prerender, as a type check leaves them, are no website build'
      );
      fs.mkdirSync(path.join(tmp, 'packages/shared/dist/ai'), { recursive: true });
      check(
        !producerOutputPresent(tmp, 'build:packages'),
        'one of the two outputs of build:packages is not both'
      );
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }

  // Both modes against a fixture repository with one honest and one lying gate.
  const refusal = traceRefusal();
  if (refusal !== undefined) {
    console.log(`  FAIL  this host cannot trace, so the fixture half cannot run: ${refusal}`);
    return 1;
  }
  const dir = fs.mkdtempSync(path.join(runRoot('trace-honest-'), 'self-'));
  try {
    const files: Record<string, string> = {
      'a.txt': 'a',
      'b.txt': 'b',
      'tool.sh': '#!/bin/sh\n',
      '.ci/tool.py': "open('conf/x.txt').read()\n",
      '.ci/other.py': 'pass\n',
      'conf/x.txt': 'x',
      'src/keep.txt': 'keep',
    };
    for (let i = 0; i < 20; i++) files[`filler/f${i}.txt`] = 'x';
    const lockRows: LockEntry[] = [
      {
        id: 'g:honest',
        // Red when its env turns the vitest module cache on: the cold-cache control below runs it under VITEST_FS_MODULE_CACHE=1.
        run: 'test "${VITEST_FS_MODULE_CACHE:-0}" = 0 && cat a.txt >/dev/null',
        gate: true,
        paths: ['a.txt'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
      {
        id: 'g:liar',
        run: 'cat a.txt b.txt >/dev/null',
        gate: true,
        paths: ['a.txt'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
      // Outlives any short --budget-s: the wall-budget control below cuts it.
      {
        id: 'g:slow',
        run: 'cat a.txt >/dev/null && sleep 15',
        gate: true,
        paths: ['a.txt'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
      // The W2.5 accept fixture: `python3 -m` from the root reading two files, declared with and without its listings.
      {
        id: 'g:py',
        run: 'PYTHONPATH=.ci python3 -m tool',
        gate: true,
        paths: ['.ci/tool.py', 'conf/x.txt'],
        lists: ['', '.ci'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
      {
        id: 'g:py-nolists',
        run: 'PYTHONPATH=.ci python3 -m tool',
        gate: true,
        paths: ['.ci/tool.py', 'conf/x.txt'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
      // Need only the names they declare: sparse mode must place them, or the gate cannot find them.
      {
        id: 'g:names-only',
        run: 'test -e src/keep.txt',
        gate: true,
        names: ['src/**'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
      {
        id: 'g:lists-only',
        run: 'ls src | grep -qx keep.txt',
        gate: true,
        lists: ['src'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
      // Declares only the NAMES under src, yet needs a file's bytes: the sparse placeholder is empty, so sparse mode catches it.
      {
        id: 'g:names-bytes',
        run: 'grep -q keep src/keep.txt',
        gate: true,
        names: ['src/**'],
        pathsOrigin: 'traced',
        leaves: ['tool.sh'],
      },
    ];
    files[LOCK_REL] = `${JSON.stringify(lockRows, null, 2)}\n`;
    // repoView refuses a root with no record set (path-trace.ts readRecordGlobs, review 502ce0ee.2); without one every CLI control below died on that refusal instead of judging its fixture.
    files[policyPath('record-paths.json', '.')] = `${JSON.stringify({ records: [] })}\n`;
    for (const [rel, text] of Object.entries(files)) {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), text);
    }
    const env = {
      ...process.env,
      GIT_AUTHOR_NAME: 't',
      GIT_AUTHOR_EMAIL: 't@t',
      GIT_COMMITTER_NAME: 't',
      GIT_COMMITTER_EMAIL: 't@t',
    };
    for (const a of [
      ['init', '-q'],
      ['add', '-A'],
      ['commit', '-qm', 'fixture'],
    ])
      spawnSync('git', a, { cwd: dir, env });
    const self = import.meta.filename;
    const tsx = path.join(REPO_ROOT, 'node_modules', '.bin', 'tsx');
    const run = (...a: string[]): { status: number | null; err: string } => {
      const r = spawnSync(tsx, [self, '--root', dir, ...a], { encoding: 'utf8' });
      return { status: r.status, err: r.stderr };
    };
    // A run inside a held lease (watched-spawn.ts LEASE_HELD_ENV) takes no machine-wide core token, so a timing control measures the wall budget and not the queue for a token: at load 47 (16 tokens held by 12 runs) g:slow waited past the 3 s budget and was "not started", never "cut".
    const runHeld = (...a: string[]): { status: number | null; err: string } => {
      const r = spawnSync(tsx, [self, '--root', dir, ...a], {
        encoding: 'utf8',
        env: { ...process.env, [LEASE_HELD_ENV]: '1' },
      });
      return { status: r.status, err: r.stderr };
    };
    for (const mode of ['trace', 'sparse']) {
      const honest = run('--mode', mode, '--gate', 'g:honest');
      check(
        honest.status === 0,
        `CONTROL: ${mode} mode passes the declared fixture (rc=${honest.status})`
      );
      const liar = run('--mode', mode, '--gate', 'g:liar');
      check(
        liar.status === 1 &&
          (mode === 'sparse' || liar.err.includes('reads b.txt, outside its paths')),
        `${mode} mode fails the undeclared-read fixture (rc=${liar.status})`
      );
    }
    // THE WALL BUDGET: a trace still running at the budget is cut and the gate queued behind it never starts; both are named failures, never a pass.
    const t0 = Date.now();
    const cut = runHeld(
      '--mode',
      'trace',
      '--jobs',
      '1',
      '--budget-s',
      '3',
      '--gate',
      'g:slow',
      '--gate',
      'g:honest'
    );
    const cutS = (Date.now() - t0) / 1000;
    const cutOk =
      cut.status === 1 &&
      cut.err.includes('g:slow [trace] not judged: the 3s wall budget ran out (cut after') &&
      cut.err.includes('g:honest [trace] not judged: the 3s wall budget ran out (not started)') &&
      cutS < 12;
    check(
      cutOk,
      `a 3 s budget cuts a 15 s trace and names the gate it never started, rc 1 in ${cutS.toFixed(1)}s (rc=${cut.status}) ${cutOk ? '' : cut.err.slice(-800)}`
    );
    const roomy = run('--mode', 'trace', '--budget-s', '120', '--gate', 'g:honest');
    check(
      roomy.status === 0,
      `CONTROL: a budget the trace fits inside passes (rc=${roomy.status})`
    );
    // The trace forces the vitest module cache off whatever the caller exports, so a warm cache never decides a verdict (PR-TASK 79b7e92e).
    const warmEnv = spawnSync(tsx, [self, '--root', dir, '--mode', 'trace', '--gate', 'g:honest'], {
      encoding: 'utf8',
      env: { ...process.env, VITEST_FS_MODULE_CACHE: '1' },
    });
    check(
      warmEnv.status === 0,
      `a caller exporting VITEST_FS_MODULE_CACHE=1 still traces the gate with the cache off (rc=${warmEnv.status}) ${warmEnv.status === 0 ? '' : warmEnv.stderr.slice(-400)}`
    );
    // A tracked config setting fsModuleCache would beat that env: the trace refuses, and passes again once it is gone.
    const cachePlant = path.join(dir, 'vitest.config.ts');
    fs.writeFileSync(cachePlant, 'export default { test: { fsModuleCache: true } };\n');
    spawnSync('git', ['add', '--', 'vitest.config.ts'], { cwd: dir, env });
    const planted = run('--mode', 'trace', '--gate', 'g:honest');
    spawnSync('git', ['rm', '-q', '-f', '--', 'vitest.config.ts'], { cwd: dir, env });
    const unplanted = run('--mode', 'trace', '--gate', 'g:honest');
    check(
      planted.status === 1 &&
        planted.err.includes('vitest.config.ts sets fsModuleCache') &&
        unplanted.status === 0,
      `a tracked config setting fsModuleCache is refused, and the plant removed passes (rc=${planted.status}, then ${unplanted.status})`
    );
    const py = run('--mode', 'trace', '--gate', 'g:py');
    check(
      py.status === 0,
      `python3 -m reading 2 files passes with paths of those 2 plus lists ['', '.ci'] (rc=${py.status}) ${py.status === 0 ? '' : py.err.slice(-600)}`
    );
    const pyNo = run('--mode', 'trace', '--gate', 'g:py-nolists');
    check(
      pyNo.status === 1 &&
        pyNo.err.includes('lists the repository root') &&
        pyNo.err.includes('lists .ci/'),
      `the same fixture without lists fails, naming the root and .ci listings (rc=${pyNo.status})`
    );
    const pySparse = run('--mode', 'sparse', '--gate', 'g:py');
    check(
      pySparse.status === 0,
      `CONTROL: sparse mode passes g:py, its listed names placed empty (rc=${pySparse.status}) ${pySparse.status === 0 ? '' : pySparse.err.slice(-600)}`
    );
    for (const g of ['g:names-only', 'g:lists-only']) {
      const r = run('--mode', 'sparse', '--gate', g);
      check(
        r.status === 0,
        `CONTROL: sparse mode places the names ${g} declares, so it passes there too (rc=${r.status}) ${r.status === 0 ? '' : r.err.slice(-400)}`
      );
    }
    const nb = run('--mode', 'sparse', '--gate', 'g:names-bytes');
    check(
      nb.status === 1 && nb.err.includes('holding only its declared inputs'),
      `sparse mode fails a gate that declares names but needs their bytes (rc=${nb.status})`
    );
    for (const flag of ['--sparse-top', '--jobs']) {
      const bad = run(flag, 'abc', '--mode', 'sparse', '--gate', 'g:honest');
      check(
        bad.status === 1 && bad.err.includes('takes a whole number') && !bad.err.includes(' at '),
        `a non-numeric ${flag} is refused in one line with no stack, not read as NaN and a green on nothing (rc=${bad.status})`
      );
    }
    const empty = run('--mode', 'trace', '--rotation', '9/9');
    check(
      empty.status === 1 && empty.err.includes('a zero selection is green only in --quick'),
      `an empty rotation bucket (9/9 of 8 candidates) fails outside --quick (rc=${empty.status})`
    );
    const full = run('--rotation', '1/8', '--list');
    check(
      full.status === 0 && full.err.includes('selected (rotation 1/8)'),
      `CONTROL: a non-empty rotation bucket still lists and exits 0 (rc=${full.status})`
    );
    // WIRING: main deals the rotation from the tracked ledger, so re-pricing every candidate in the root's gate-durations cache moves no gate between buckets. Against the old cost source this fails: the cache below inverts the order.
    const listed = (): string =>
      spawnSync(tsx, [self, '--root', dir, '--rotation', '1/2', '--list'], { encoding: 'utf8' })
        .stdout;
    const durRel = path.join(dir, DURATIONS_REL);
    fs.mkdirSync(path.dirname(durRel), { recursive: true });
    const lockIds = (
      JSON.parse(fs.readFileSync(path.join(dir, LOCK_REL), 'utf8')) as LockEntry[]
    ).map((e) => e.id);
    fs.writeFileSync(
      durRel,
      JSON.stringify(Object.fromEntries(lockIds.map((id, i) => [id, { ewma: (i + 1) * 1000 }])))
    );
    const cheapFirst = listed();
    fs.writeFileSync(
      durRel,
      JSON.stringify(
        Object.fromEntries(lockIds.map((id, i) => [id, { ewma: (lockIds.length - i) * 7919 }]))
      )
    );
    const dearFirst = listed();
    fs.rmSync(durRel, { force: true });
    check(
      cheapFirst !== '' && cheapFirst === dearFirst,
      'a rotation bucket is the same set whatever the gate-durations cache says, since it deals from the tracked trace ledger'
    );
    const tmpSparse = (): number => fs.readdirSync(runRoot('trace-honest-')).length;
    const sparseBefore = tmpSparse();
    let threw = false;
    try {
      buildSparse(
        // A listed file that is absent on disk: its copy fails after the directory exists.
        { ...repoView(dir), files: ['ghost.txt'] },
        {
          id: 'g:ghost',
          run: 'true',
          gate: true,
          paths: ['ghost.txt'],
          pathsOrigin: 'traced',
          leaves: [],
        },
        new Set<string>()
      );
    } catch {
      threw = true;
    }
    check(
      threw && tmpSparse() === sparseBefore,
      `a sparse build that throws after mkdtemp removes its directory (threw ${threw}, leaked ${tmpSparse() - sparseBefore})`
    );
    const sdir = fs.mkdtempSync(path.join(runRoot('trace-honest-'), 'sym-'));
    try {
      const real = path.join(sdir, 'real.txt');
      fs.writeFileSync(real, 'one');
      fs.mkdirSync(path.join(sdir, 'd'));
      fs.symlinkSync(real, path.join(sdir, 'd', 'link'));
      const before = statLinked(sdir, ['d']);
      check(
        [...statLinked(sdir, ['d']).entries()].join() === [...before.entries()].join() &&
          before.has('d/link'),
        'CONTROL: an untouched directory with a symlink snapshots the same twice, the link included'
      );
      fs.writeFileSync(real, 'two-longer');
      check(
        statLinked(sdir, ['d']).get('d/link') !== before.get('d/link'),
        "a write through a symlink in a linked directory moves that link's snapshot"
      );
      // A link to a DIRECTORY: a write to a file inside it moves the link's snapshot (a8593634.1).
      fs.mkdirSync(path.join(sdir, 'target'));
      fs.writeFileSync(path.join(sdir, 'target', 'inner.txt'), 'one');
      fs.symlinkSync(path.join(sdir, 'target'), path.join(sdir, 'd', 'dirlink'));
      const dirBefore = statLinked(sdir, ['d']);
      check(
        [...statLinked(sdir, ['d']).entries()].join() === [...dirBefore.entries()].join(),
        'CONTROL: an untouched link to a directory snapshots the same twice'
      );
      fs.writeFileSync(path.join(sdir, 'target', 'inner.txt'), 'two-longer');
      check(
        statLinked(sdir, ['d']).get('d/dirlink') !== dirBefore.get('d/dirlink'),
        "a write to a file inside a symlinked directory moves that link's snapshot"
      );
      // A symlink NESTED inside the linked directory: the write lands outside it, through the inner link (25e08a96.1).
      fs.mkdirSync(path.join(sdir, 'outer'));
      fs.mkdirSync(path.join(sdir, 'outer', 'sub'));
      fs.writeFileSync(path.join(sdir, 'outer', 'sub', 'file.txt'), 'one');
      fs.symlinkSync(path.join(sdir, 'outer', 'sub'), path.join(sdir, 'outer', 'sub', 'cycle'));
      fs.symlinkSync(path.join(sdir, 'outside.txt'), path.join(sdir, 'outer', 'nested'));
      fs.writeFileSync(path.join(sdir, 'outside.txt'), 'one');
      const treeBefore = [...snapshotTree(path.join(sdir, 'outer')).entries()].join();
      check(
        treeBefore === [...snapshotTree(path.join(sdir, 'outer')).entries()].join() &&
          snapshotTree(path.join(sdir, 'outer')).has('nested'),
        'CONTROL: a tree with a nested file link and a directory cycle snapshots the same twice, the nested link included'
      );
      fs.writeFileSync(path.join(sdir, 'outside.txt'), 'two-longer');
      check(
        [...snapshotTree(path.join(sdir, 'outer')).entries()].join() !== treeBefore,
        'a write through a symlink nested inside a snapshotted tree moves the snapshot'
      );
      // The walk is bounded by entries and by depth (25e08a96.2).
      for (let i = 0; i < 5; i += 1) fs.writeFileSync(path.join(sdir, 'target', `f${i}.txt`), 'x');
      check(
        snapshotTree(path.join(sdir, 'target'), 3).size === 3,
        'a snapshot stops at the entry bound'
      );
      check(
        snapshotTree(path.join(sdir, 'target')).size === 6,
        'CONTROL: the same directory under the default bound is recorded whole'
      );
      let deep = path.join(sdir, 'deep');
      fs.mkdirSync(deep);
      for (let i = 0; i < 4; i += 1) {
        deep = path.join(deep, `l${i}`);
        fs.mkdirSync(deep);
        fs.writeFileSync(path.join(deep, 'x.txt'), 'x');
      }
      check(
        snapshotTree(path.join(sdir, 'deep'), SNAPSHOT_MAX_ENTRIES, 2).size === 2,
        'a snapshot stops at the depth bound'
      );
      // A bound that skips something is reported to the caller (b229b8fc.1); one that skips nothing is not (b229b8fc.2).
      const hit: string[] = [];
      snapshotTree(path.join(sdir, 'target'), 3, SNAPSHOT_MAX_DEPTH, (d) => hit.push(d));
      check(hit.length === 1, 'a bound that skips files names its directory to the caller');
      fs.mkdirSync(path.join(sdir, 'exact'));
      for (let i = 0; i < 2; i += 1) fs.writeFileSync(path.join(sdir, 'exact', `f${i}`), 'x');
      fs.mkdirSync(path.join(sdir, 'exact', 'zempty'));
      const quiet: string[] = [];
      snapshotTree(path.join(sdir, 'exact'), 2, SNAPSHOT_MAX_DEPTH, (d) => quiet.push(d));
      check(
        quiet.length === 0,
        'CONTROL: exactly the bound in files plus an empty subdirectory skips nothing'
      );
    } finally {
      fs.rmSync(sdir, { recursive: true, force: true });
    }
    const frac = run('--timeout-s', '2.5', '--mode', 'trace', '--list');
    check(
      frac.status === 0,
      `a fractional --timeout-s is accepted (a8593634.2; rc=${frac.status}) ${frac.err.slice(-200)}`
    );
    for (const text of ['abc', '0.5', '']) {
      const bad = run('--timeout-s', text, '--mode', 'trace', '--list');
      check(
        bad.status === 1 && bad.err.includes('takes a number of seconds'),
        `CONTROL: --timeout-s ${JSON.stringify(text)} is refused (rc=${bad.status})`
      );
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // Temp disposal: real children, a signal mid-build and a SIGKILL.
  await tempDisposalCases(import.meta.filename, 'trace-honest-', check, false);
  await plainGroupCases(check);
  await grantCases(check);
  await capCases(check);
  const coreFailures = await gateCoresSelftest();
  check(
    coreFailures.length === 0,
    `gate-cores: per-gate grants out of the machine-wide lease (4 tokens, third take waits until a give; an unleased run still names each width)${coreFailures.length === 0 ? '' : `: ${coreFailures.join('; ')}`}`
  );
  console.log(`trace-honest selftest: ${n - bad}/${n} passed`);
  return bad === 0 ? 0 : 1;
}

/**
 * D5 and review a7298eaa.1: `runPlain` registers its group with the signal handler, and carries the runner-death watch. A child runs a fixture gate that forks a sleeper (inside the gate's own detached group, not the child's), reports how many groups are registered, and is SIGKILLed; the sleeper must be gone 3 s later.
 */
async function plainGroupCases(check: (ok: boolean, label: string) => void): Promise<void> {
  const aux = fs.mkdtempSync(path.join(fs.existsSync('/tmp') ? '/tmp' : os.tmpdir(), 'th-plain-'));
  try {
    const pidFile = path.join(aux, 'sleeper.pid');
    const script = path.join(aux, 'child.mts');
    fs.writeFileSync(
      script,
      `import { tempProbeChild } from ${JSON.stringify(pathToFileURL(import.meta.filename).href)};\ntempProbeChild('plain');\n`
    );
    const child: ChildProcess = spawn(process.execPath, [...process.execArgv, script], {
      env: { ...process.env, TH_SLEEPER_PIDFILE: pidFile },
      stdio: ['ignore', 'pipe', 'inherit'],
    });
    let seen = '';
    await new Promise<void>((resolve, reject) => {
      child.stdout?.on('data', (d: Buffer) => {
        seen += String(d);
        if (seen.includes('ready')) resolve();
      });
      child.on('exit', () => reject(new Error('plain probe child exited before it was ready')));
    });
    const live = /live=(\d+)/.exec(seen);
    let sleeper = 0;
    for (let i = 0; i < 60 && sleeper === 0; i++) {
      if (fs.existsSync(pidFile)) sleeper = Number(fs.readFileSync(pidFile, 'utf8').trim()) || 0;
      else await new Promise((r) => setTimeout(r, 50));
    }
    check(
      live !== null && Number(live[1]) === 1,
      `runPlain registers its group with the signal handler (registered groups ${live?.[1] ?? 'unread'}, expected 1)`
    );
    const aliveBefore = sleeper !== 0 && pidRunning(sleeper);
    child.kill('SIGKILL');
    await new Promise<void>((resolve) => child.on('exit', () => resolve()));
    const gone = sleeper !== 0 && (await waitPidGone(sleeper, 3000));
    check(
      aliveBefore && gone,
      `death watch: a SIGKILLed trace-honest leaves no process of its fixture gate (sleeper pid ${sleeper} alive before ${aliveBefore}, gone within 3 s ${gone})`
    );
  } finally {
    fs.rmSync(aux, { recursive: true, force: true });
  }
}

/** 2cefaa4d.1/.2, a7298eaa.3, b1bcc098.2: the grant reaches each gate, a failing removal still gives the tokens back, a spawn error unregisters its group, and a bad `--max-log-mb` names MB. */
async function grantCases(check: (ok: boolean, label: string) => void): Promise<void> {
  const grant = { cores: 3, env: { ...process.env, TH_GRANT_PROBE: 'width-3' } };
  const plain = await runGate('printf %s "$TH_GRANT_PROBE"', process.cwd(), 30, grant);
  const bare = await runPlain('printf %s "${TH_GRANT_PROBE:-none}"', process.cwd(), 30);
  check(
    plain.exit === 0 && plain.tail === 'width-3' && bare.tail === 'none',
    `runGate passes the grant's environment to the gate (saw ${JSON.stringify(plain.tail)}); CONTROL: a run with no grant sees ${JSON.stringify(bare.tail)}`
  );
  const opts = traceOptionsFor('g:x', { timeoutS: 5, maxLogMb: 7 }, grant);
  check(
    opts.env.TH_GRANT_PROBE === 'width-3' && opts.label === 'g:x' && opts.maxLogMb === 7,
    `the traced run's options carry the grant's environment, label and log limit (env ${opts.env.TH_GRANT_PROBE})`
  );
  let given = 0;
  let threw = false;
  try {
    await finishSparse(
      '/x',
      () => {
        throw new Error('rm failed');
      },
      async () => {
        given++;
      }
    );
  } catch {
    threw = true;
  }
  check(
    threw && given === 1,
    `a sparse removal that throws still gives the grant back (threw ${threw}, given ${given})`
  );
  let removed = 0;
  let given2 = 0;
  await finishSparse(
    '/x',
    () => {
      removed++;
    },
    async () => {
      given2++;
    }
  );
  check(removed === 1 && given2 === 1, 'CONTROL: a clean removal removes once and gives once');
  const failed = await runPlain('true', '/nonexistent-cwd-for-th-selftest', 30);
  check(
    failed.exit === 127 && liveGroupCount() === 0,
    `a spawn error resolves 127 and leaves no registered group (exit ${failed.exit}, registered ${liveGroupCount()})`
  );
  let msg = '';
  try {
    parseArgs(['--max-log-mb', '0']);
  } catch (err) {
    msg = (err as Error).message;
  }
  let msgS = '';
  try {
    parseArgs(['--timeout-s', '0']);
  } catch (err) {
    msgS = (err as Error).message;
  }
  check(
    msg.includes('MB') && !msg.includes('seconds') && msgS.includes('seconds'),
    `a bad --max-log-mb names MB, not seconds (${msg}); CONTROL: --timeout-s still says seconds`
  );
}

/** D4: a trace the stub pushed past the limit is a `trace-log-cap` finding and never a pass; the free-space wait waits, then refuses. */
async function capCases(check: (ok: boolean, label: string) => void): Promise<void> {
  await logCapCases(check);
  const aux = fs.mkdtempSync(path.join(fs.existsSync('/tmp') ? '/tmp' : os.tmpdir(), 'th-cap-'));
  try {
    const stub = writeStraceStub(path.join(aux, 'strace-stub.sh'));
    const run = await traceCommand('true', process.cwd(), {
      straceBin: stub,
      env: { ...process.env, STUB_BYTES: '2000000', STUB_SLEEP: '15' },
      maxLogMb: 1,
      capPollMs: 100,
    });
    const f = capFindings('g:cap', run, 1);
    check(
      f.length === 1 && f[0].what.startsWith('trace-log-cap:') && f[0].fix.includes('--max-log-mb'),
      `a capped trace is the trace-log-cap finding naming the gate and the way out (${f.map((x) => x.what.slice(0, 40)).join('|')})`
    );
    check(
      capFindings('g:ok', { capped: false, logBytes: 10 }, 1).length === 0,
      'CONTROL: an uncapped trace gives no trace-log-cap finding'
    );
  } finally {
    fs.rmSync(aux, { recursive: true, force: true });
  }
  const need = requiredFreeBytes(2, 100);
  check(
    need === 2 * 100 * 1048576 + 20 * 1024 ** 3,
    `the free-space need is jobs x max-log-mb + 20 GiB (${need})`
  );
  const refused = await waitForFreeSpace('/x', need, {
    statfs: () => 1024,
    pollMs: 10,
    maxWaitMs: 60,
  });
  check(
    !refused.ok && refused.waitedMs >= 60,
    `free space below the need refuses after the wait (ok ${refused.ok}, waited ${refused.waitedMs} ms)`
  );
  const reads = [1024, 1024, need];
  let at = 0;
  const waited = await waitForFreeSpace('/x', need, {
    statfs: () => reads[Math.min(at++, reads.length - 1)],
    pollMs: 10,
    maxWaitMs: 5000,
  });
  check(
    waited.ok && at === 3,
    `CONTROL: free space that appears after two polls ends the wait ok (ok ${waited.ok}, polls ${at})`
  );
  const enough = await waitForFreeSpace('/x', need, { statfs: () => need, pollMs: 10 });
  check(enough.ok && enough.waitedMs < 50, 'CONTROL: enough free space starts at once');
  const full = requiredFreeBytes(6, 8192);
  const plenty = fitJobs(full + 1, 6, 8192);
  check(
    plenty.fits && plenty.jobs === 6,
    `CONTROL: plenty of space keeps all 6 jobs (${plenty.jobs})`
  );
  const fewer = fitJobs(requiredFreeBytes(3, 8192) + 5, 6, 8192);
  check(
    fewer.fits && fewer.jobs === 3,
    `space below the full need but enough for 3 runs 3 jobs (${fewer.jobs})`
  );
  const none = fitJobs(requiredFreeBytes(1, 8192) - 1, 6, 8192);
  check(
    !none.fits && none.need === requiredFreeBytes(1, 8192),
    `too little for one job refuses with the one-job need (${none.need})`
  );
  const instant = await waitForFreeSpace('/x', none.need, {
    statfs: () => 1024,
    pollMs: 10,
    maxWaitMs: 0,
  });
  check(
    !instant.ok && instant.waitedMs < 50 && instant.free === 1024,
    'an unfit disk refuses at once, naming free bytes'
  );
}

/** The child side of `tempDisposalCases`: builds one real sparse tree in the run dir, installs the entry hook, then idles (mode `noop` only touches the run dir and exits; mode `plain` runs a fixture gate through `runPlain`). */
export function tempProbeChild(mode: string): void {
  installEntrySignals();
  if (mode === 'noop') {
    runRoot('trace-honest-');
    return;
  }
  if (mode === 'plain') {
    // The fixture gate backgrounds a sleeper inside the gate's own group and records its pid.
    void runPlain(
      'sleep 15 & echo $! > "$TH_SLEEPER_PIDFILE"; wait',
      process.cwd(),
      600,
      process.env
    );
    console.log(`live=${liveGroupCount()}`);
    console.log('ready');
    setInterval(() => undefined, 1000);
    return;
  }
  const empty = fs.mkdtempSync(path.join(runRoot('trace-honest-'), 'probe-root-'));
  fs.writeFileSync(path.join(empty, 'a.txt'), 'x');
  buildSparse(
    { ...repoView(REPO_ROOT), root: empty, files: ['a.txt'] },
    { id: 'g:probe', run: 'true', gate: true, paths: ['a.txt'], pathsOrigin: 'traced', leaves: [] },
    new Set<string>()
  );
  console.log('ready');
  setInterval(() => undefined, 1000);
}

if (isEntryPoint(import.meta.filename)) {
  // A SIGTERM or SIGINT kills the traced groups and exits 130, which removes the run dir with every sparse tree and trace log under it.
  installEntrySignals();
  main(process.argv.slice(2))
    .then(
      (code) => {
        process.exitCode = code;
      },
      (err: unknown) => {
        console.error(`trace-honest: ${(err as Error).stack ?? String(err)}`);
        process.exitCode = 1;
      }
    )
    .finally(() => openedLease?.close());
}
