#!/usr/bin/env tsx
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
/**
 * `npm run ci`, as a parallel worker pool over the gate manifest.
 *
 * WHAT THIS REPLACED AND WHY. package.json `scripts.ci` was a 93-step `&&`
 * string, measured at 1041.6 s serial on a 20-core box. Two properties of that
 * shape were costing real time and real signal:
 *
 *   - `&&` is fail-fast, so one red hid every other red. The i18n aggregate
 *     alone chained 19 leaf gates that way (retired by CR4d). CI fixed the same defect at lane level by
 *     putting `!cancelled()` on every quality step; the runner defaults to
 *     keep-going for the same reason, and --fail-fast is the opt-in.
 *   - the bash gate-test battery's aggregate was 443 s of that total, 43%, as
 *     one opaque unit. Scheduling it whole capped the speedup at 2.4x no matter
 *     how many cores existed, which is why its tests became individually
 *     scheduled entries (and later pytest modules; the battery was retired
 *     2026-10-09).
 *
 * Usage:
 *   tsx scripts/ci-runner/run.ts [--jobs N] [--heavy-limit N] [--sched slots|cores] [--fail-fast]
 *                                [--only <glob,...>] [--skip <glob,...>]
 *                                [--changed] [--json] [--list]
 *                                [--merge-output] [--verbose] [--selftest]
 *                                [--lane <lane> --shard i/N]
 *                                [--narrow [--touched] [--print] [--paths <p...> | --whole-tree]]
 *                                [--report-file <abs>]
 *
 * `--narrow` selects from the last receipt's non-carried fails, their learned clusters, and the gates the CHANGE SET touches. The change set is the staged paths plus the commits since the receipt's head; other dirty or untracked files in a shared tree are ignored (in a lease they count, being the writer's own). `--paths <p...>` names the set instead, and `--whole-tree` judges every path that differs from the receipt's head in the working tree.
 *
 * `--narrow --touched` keeps only what the change set selects (T, the touched gates, and A, the gates associated with the changed classes) and leaves out the receipt's fails and their clusters, which belong to other work; with `--paths` it needs no receipt. `--narrow --print --json` prints the set as one JSON document on stdout (`ids`, `F`, `C`, `T`, `A`, `why`, `changed`, `command`), and with `--touched` an empty set is exit 0 with `ids: []`.
 *
 * `--report-file <abs>` writes the run as JSON lines while it happens (report.ts `openReportFile`): a `run` row naming every planned id, a `gate` row as each one settles, an `end` row with the exit code. A runner killed mid-run leaves the finished gates in the file and no `end` row, so a reader can tell a gate that was never judged from a red one (report.ts `readReport`).
 *
 * `--lane <lane> --shard i/N` (PLAN-ci-time-budget T2.10) replays one committed CI leg of
 * a sharded lane locally, from `.ci/config/shards/<lane>.json`. Today this only resolves
 * for a gate-backed lane (`quality-code`); a test lane's manifest names test-runner units,
 * which this pool does not execute (see `resolveLaneShard`'s own refusal).
 *
 * `--quick` is ONE PASS (agent/plans/PLAN-prepush-full-cpu.md part 2): the fast gates plus every slow gate the change set since the last push touches, scheduled together, so the long ones start at t=0. When HEAD has moved since the receipt only through record paths (`.ci/policy/record-paths.json`), it runs only their readers and appends an `advances` step to the receipt instead (`planAdvance`).
 *
 * Every gate is told its width at launch: `CI_RUNNER_CORES` (exec.ts `gateEnv`), sized by the area rule for a gate declaring `cores: {min, max}` (pool.ts `elasticGrant`), and the run draws its cores from the machine-wide lease when core_lease.py offers a broker (lease-client.ts).
 *
 * THE FIRST PHASE: every selected check with a recorded time of 30 s or less and no prerequisite ends before any other gate starts, and the reds among them are printed in one block then. `--stop-on-cheap-red` ends the run there (exit 5, no receipt) when carried-reds.json does not cover one of them; without it the run goes on.
 *
 * `--sched cores` (env CI_SCHED), the DEFAULT since 2026-09-30, packs gates against a core budget from their measured CPU instead of one slot each; `slots` is the pool's original rule, kept for A/B and rollback. Five alternating pairs on 24 cores: wall/floor 1.04-1.09 against 1.14-1.16, idle core-seconds median 69 against 89, check:test-shared starting at 13 s against 40 s. See agent/plans/PLAN-ci-quick-cpu-scheduling.md 2.2 and pool.ts admit().
 *
 * See agent/plans/PLAN-npm-ci-parallel-parity.md section 4.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { memoryBudgetMb } from '../lib/host-memory.mjs';
import { accountUnitCarryCounted } from './account-unit-carry';
import { CARRIED_REL, carryRangeProblem, treeChainBetween } from './advance-carry';
import {
  type ExecOutcome,
  execGate,
  type Grant,
  gateEnv,
  gateSpawnArgv,
  heavyHolder,
  heavyLeaseDir,
  killLiveGates,
  liveGates,
  NONCRITICAL_NICE,
  processAlive,
  psFailureState,
  refuseNewGates,
  refusingNewGates,
} from './exec';
import { findingsSelftest, receiptFindings } from './findings';
import { gateCoresSelftest } from './gate-cores';
import { retiredFieldFindings } from './gate-spec';
import {
  GATE_TIMEOUT_FLOOR_MS,
  gateTimeoutMs,
  gateTimeoutSelftest,
  HEAVY_WAIT_ENV,
  KILL_GRACE_MS,
  slowestMeasurement,
} from './gate-timeout';
import {
  CARRY_EXEMPT_REL,
  computeGateHashes,
  exemptIdsOf,
  exemptRowsOf,
  type GateHash,
  inputHashSelftest,
  type LockEntry,
  type LsEntry,
  listLines,
  lsTree,
  matchGlob,
  nameLines,
  type PriorGate,
  type PriorReceipt,
  planCarry,
  SCHEMA,
  saltHash,
  scriptsMapOf,
  WHOLE_TREE_GLOB,
} from './input-hash';
import {
  type BaselineCost,
  baselineCostsOf,
  HEAVY_RSS_MB,
  heavyOf,
  type LaneCapabilities,
  lanePricesFrom,
  liveStepDurations,
  measuredHeavyFindings,
  readBaselineCosts,
  type ShardInput,
  shardPlan,
  stepDurationsMs,
} from './lanes';
import { learnedSelftest } from './learned-selftest';
import {
  grantFromEnv,
  type LeaseRecord,
  leaseClientSelftest,
  leaseRecord,
  openLease,
  type RunnerLease,
} from './lease-client';
import { publicKeyLines, seedPublicKeys, seedReceipt, seedTypecheckCache } from './lease-seed';
import type { PoolLease } from './lease-view';
import {
  cappedChanged,
  type GateLedger,
  inputKey,
  ledgerDir,
  ledgerSelftest,
  ledgerWanted,
  openLedger,
  outcomeOf,
} from './ledger';
import { startLoadSampler } from './load-sample';
import { localWarnSelftest, softenLocalWarn, warnedExitCodeFor, warnedFor } from './local-warn';
import { GATES, type GateSpec } from './manifest';
import { startPssSampler } from './mem-sample';
import { narrowRecordSelftest, recordLeaseNarrow } from './narrow-record';
import {
  buildGraph,
  type CoreBudget,
  DEFAULT_SCHED,
  type FirstPhase,
  type GateCost,
  type GateResult,
  LOAD_POLL_MS,
  LOAD_WAIT_MAX_MS,
  type LoadGate,
  type LoadWaitState,
  loadVerdict,
  type MemMethod,
  type PoolClock,
  planAdmission,
  realClock,
  releasedGrant,
  runPool,
  type Sched,
} from './pool';
import { ADVANCE_REFUSED_EXIT, leaseMainOf, NO_CARRY_ENV, quickCloneSelftest } from './quick-clone';
import {
  admitTouched,
  type DropKind,
  LOCK_FILE,
  leafClosure,
  lockRowsChanged,
  quickSelectSelftest,
  RUNNER_MECHANISM_GATES,
  RUNNER_OWN_GLOBS,
  resolvePushBase,
  type SlowCandidate,
  touchedSlow,
} from './quick-select';
import {
  type Anchor,
  ASSOC_MIN_P,
  anchorsFrom,
  classesOf,
  coldStart,
  type ModelV1,
  parseModel,
  RANKING_DEADLINE_MS,
  type RankingDecision,
  rankSelftest,
  resumeOf,
  reuseFloor,
  wallDeadline,
} from './rank';
import {
  type CarriedEntry,
  type CpuTick,
  coveredByCarried,
  createReporter,
  createStream,
  criticalPath,
  type EventSink,
  firstError,
  type GateTiming,
  idleCoreMsBetween,
  openEventSink,
  openReportFile,
  parseCarried,
  type StageStop,
  streamSelftest,
  timelineOf,
  type Utilisation,
  utilisation,
} from './report';
import {
  type ChangeSet,
  ChangeSetRefusal,
  type NameEntry,
  selectChanged,
  selectSelftest,
} from './select';
import { legIds, parseShardManifest, shardManifestPath } from './shard-manifest';
import {
  decideRankingFrom,
  type RankingInputs,
  reclaimLoopSelftest,
  schedulerSelftest,
  virtualClock,
} from './sim';
import { LOAD_GATE_ENV, loadReading, STALL_LIMIT_PCT } from './stall-gate';
import { cacheDirFor } from './typecheck-cache-dir';
import { unitsFrom } from './unit-enumerators';
import { leaseBase as recordedLeaseBase } from './verify-changed';
import { CORES_ENV, LEASE_HELD_ENV } from './watched-spawn';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
/** The days a capture folder is kept; the durations it fed are in the duration cache by then. */
const SAMPLES_KEEP_DAYS = 14;

/** Delete the day folders under every checkout's folder of `top` that are older than SAMPLES_KEEP_DAYS, then a checkout folder left empty (each lease and clone has one of its own). Nothing else is touched; a folder that cannot be read or removed is left for the next run. */
function pruneSamples(top: string, now: number = Date.now()): void {
  const cutoff = new Date(now - SAMPLES_KEEP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const dirsOf = (dir: string): string[] =>
    fs
      .readdirSync(dir, { withFileTypes: true })
      .filter((e) => e.isDirectory())
      .map((e) => path.join(dir, e.name));
  let slugs: string[];
  try {
    slugs = dirsOf(top);
  } catch {
    return; // not there yet, or not readable: sampling goes on without the pruning
  }
  for (const slug of slugs) {
    try {
      const old = dirsOf(slug).filter((d) => {
        const day = path.basename(d);
        return /^\d{4}-\d{2}-\d{2}$/.test(day) && day < cutoff;
      });
      // tree-write: safe the folders of the samples in the home directory, outside the repository
      for (const d of old) fs.rmSync(d, { recursive: true, force: true });
      // tree-write: safe the same folder, once it is empty
      if (old.length > 0 && fs.readdirSync(slug).length === 0) fs.rmdirSync(slug);
    } catch {
      // another run may be pruning the same folder; the next one finishes it
    }
  }
}

// Per-gate process sampling: ON by default, so each gate's peak RSS and CPU reach the duration cache the scheduler plans memory by (applyCaptures). CI_PROFILE=off disables it; CI_PROFILE_DIR redirects the capture folder. One run id per process, so a nested runner's lines are told apart.
const PROFILE_OPTS = ((): { profileDir?: string; profileRunId?: string } => {
  if (process.env.CI_PROFILE === 'off') return {};
  try {
    // A NESTED RUNNER INHERITS THE OUTER RUN'S FOLDER AND ID and writes beside it: test_gate_ci_runner.py runs this very file as a gate.
    const inherited = process.env.CI_PROFILE_RUN;
    if (inherited !== undefined && inherited !== '') {
      const [id, ...rest] = inherited.split('\u0000');
      return { profileDir: rest.join('\u0000'), profileRunId: id };
    }
    const runId = `ci-${process.pid}-${Date.now()}`;
    let dir = process.env.CI_PROFILE_DIR;
    if (!dir) {
      // Time-based, durable, outside the tree: one folder per day, one per run.
      const slug = REPO_ROOT.replace(/^\/+/, '').replace(/\//g, '-');
      const day = new Date().toISOString().slice(0, 10);
      const top = path.join(os.homedir(), '.claude', 'gate-samples');
      pruneSamples(top);
      dir = path.join(top, slug, day, runId);
    }
    fs.mkdirSync(dir, { recursive: true });
    process.env.CI_PROFILE_RUN = `${runId}\u0000${dir}`;
    return { profileDir: dir, profileRunId: runId };
  } catch {
    return {}; // profiling is best-effort by contract
  }
})();
const DEFAULT_CACHE = path.join(REPO_ROOT, '.ci', 'cache', 'gate-durations.json');
const EWMA_ALPHA = 0.3;

interface Options {
  jobs?: number;
  heavyLimit?: number;
  /** `--sched` / CI_SCHED; undefined means the default, `cores` (pool.ts DEFAULT_SCHED, shared with the pool's own fallback). */
  sched?: Sched;
  failFast: boolean;
  json: boolean;
  list: boolean;
  changed: boolean;
  quick: boolean;
  mergeOutput: boolean;
  selftest: boolean;
  verbose: boolean;
  only?: string[];
  skip?: string[];
  manifest?: string;
  /** T2.10 `--lane <lane> --shard i/N`: replay exactly one committed shard's ids, in place of `--only`. Both or neither. */
  lane?: string;
  shard?: { index: number; of: number };
  /** `--receipt-out`: where to write the push receipt instead of this checkout's own `.ci/cache/`. */
  receiptOut?: string;
  /** `--advance-from <abs path>`: the receipt a `--quick` advance plans from, in place of the one at the destination. quick-clone.ts passes a pinned run's receipt on its follow pass, so the step starts at the tree the pinned run judged (agent/plans/PLAN-push-decoupling.md D1.2). */
  advanceFrom?: string;
  /** `--advance-only`: take the record-only advance or nothing. When the receipt cannot be advanced the run prints why and exits ADVANCE_REFUSED_EXIT without running the lane (`worklist.py --review-commit` starts it, agent/plans/PLAN-push-decoupling.md R3). */
  advanceOnly?: boolean;
  /** `--gate-timeout <s>`: one kill timer for every gate, in place of each gate's derived one (gate-timeout.ts). */
  gateTimeoutMs?: number;
  /** `--slow-rotation i/N`: run only bucket i of the slow set split N ways by cost (`rotationBucket`), for housekeeping's gate-cost capture. */
  slowRotation?: { index: number; of: number };
  /** `--no-diff-slow` (with `--quick`): the fast lane alone, no slow gate selected by the diff. Housekeeping's gate-cost capture, whose rotation measures the slow set. */
  noDiffSlow?: boolean;
  /** `--stop-on-stage-red[=preflight|1]`: stop, with no receipt and exit 3, once that stage settles with a red carried-reds.json does not cover. Bare means stage 1. */
  stopOnStageRed?: 'preflight' | '1';
  /** `--stop-on-cheap-red`: stop, with no receipt and exit CHEAP_RED_EXIT, once the first phase (firstPhaseOf) has ended with a red carried-reds.json does not cover. Without it the run prints the same reds then and goes on. */
  stopOnCheapRed?: boolean;
  /** `--narrow`: run the last receipt's non-carried fails, their learned clusters, the gates the fix touched and the gates associated with the changed classes; never a receipt. */
  narrow: boolean;
  /** `--narrow --print`: print the narrow set and its command, run nothing. */
  narrowPrint: boolean;
  /** `--narrow --touched`: only T and A, the gates the change set selects; the receipt's fails and their clusters stay out. */
  narrowTouched: boolean;
  /** `--report-file <abs>`: the run as JSON lines, appended as each gate settles (report.ts openReportFile). */
  reportFile?: string;
  /** `--narrow --paths <p...>`: the paths the commit in hand will take; the touched-gate rules judge these and no other path. */
  narrowPaths?: string[];
  /** `--narrow --whole-tree`: judge every path that differs from the receipt's head in the working tree, other sessions' dirty files included (the behaviour before `--paths` and the staged default). */
  narrowWholeTree?: boolean;
  /** `--events <abs>`: the machine stream (run-start, gate-start, gate-end, gate-red, hold, load-sample, stage-done, run-end). Default for a --quick run: <receipt dir>/ci-quick-events/<runId>.jsonl. */
  events?: string;
}

/** Every flag off. Selftest-only, so a control states the flag it exercises
 *  and nothing else; spelling one out per case invites a typo that silently
 *  changes what is under test. */
const EMPTY_OPTS: Options = {
  failFast: false,
  json: false,
  list: false,
  changed: false,
  quick: false,
  mergeOutput: false,
  selftest: false,
  verbose: false,
  narrow: false,
  narrowPrint: false,
  narrowTouched: false,
};

/** A scheduler name, refused loudly when misspelt: a typo that silently fell back to the default would make an A/B compare slots with slots. */
function schedFrom(raw: string, flag: string): Sched {
  if (raw === 'slots' || raw === 'cores') return raw;
  throw new Error(`ci-runner: ${flag} needs 'slots' or 'cores', got '${raw}'`);
}

function parseArgs(argv: readonly string[]): Options {
  const opts: Options = {
    failFast: false,
    json: false,
    list: false,
    changed: false,
    quick: false,
    mergeOutput: false,
    selftest: false,
    verbose: false,
    narrow: false,
    narrowPrint: false,
    narrowTouched: false,
    manifest: process.env.CI_RUNNER_MANIFEST,
  };
  const value = (i: number, flag: string): string => {
    const v = argv[i + 1];
    if (v === undefined) throw new Error(`ci-runner: ${flag} needs a value`);
    return v;
  };
  const number = (raw: string, flag: string): number => {
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 1)
      throw new Error(`ci-runner: ${flag} needs a positive integer, got '${raw}'`);
    return n;
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    switch (arg) {
      case '--jobs':
        opts.jobs = number(value(i, arg), arg);
        i += 1;
        break;
      case '--heavy-limit':
        opts.heavyLimit = number(value(i, arg), arg);
        i += 1;
        break;
      case '--sched':
        opts.sched = schedFrom(value(i, arg), arg);
        i += 1;
        break;
      case '--only':
        // APPENDS, and used to ASSIGN. A repeated flag silently discarded every earlier one, so `--only a --only b` ran ONLY b, printed `ci-runner: 1 gate` and exited green. The operator believes two gates passed; one did, and the other was never scheduled. That is a vacuous green produced by the selector rather than by a gate, which is the worse of the two because nothing in the
        // output names a missing gate. The `1 gate` header line was the only tell and it reads as a count, not as a warning. Found 2026-09-06 by an agent that passed eleven separate --only flags and was told it had run one gate, ok. Comma-separated remains the documented spelling and still works.
        opts.only = [...(opts.only ?? []), ...value(i, arg).split(',').filter(Boolean)];
        i += 1;
        break;
      case '--skip':
        // Appends for the same reason as --only above: a dropped --skip is a gate that RUNS when the operator asked for it not to, which on a machine-mutex gate is worse than a dropped --only.
        opts.skip = [...(opts.skip ?? []), ...value(i, arg).split(',').filter(Boolean)];
        i += 1;
        break;
      case '--manifest':
        opts.manifest = value(i, arg);
        i += 1;
        break;
      case '--lane':
        opts.lane = value(i, arg);
        i += 1;
        break;
      case '--slow-rotation': {
        const raw = value(i, arg);
        const m = /^(\d+)\/(\d+)$/.exec(raw);
        if (m === null || Number(m[1]) < 1 || Number(m[1]) > Number(m[2]))
          throw new Error(`ci-runner: --slow-rotation needs "i/N" with 1 <= i <= N, got '${raw}'`);
        opts.slowRotation = { index: Number(m[1]), of: Number(m[2]) };
        i += 1;
        break;
      }
      case '--shard': {
        const raw = value(i, arg);
        const m = /^(\d+)\/(\d+)$/.exec(raw);
        if (m === null) {
          throw new Error(`ci-runner: --shard needs "i/N" (1-based), got '${raw}'`);
        }
        const index = Number(m[1]);
        const of = Number(m[2]);
        if (index < 1 || index > of) {
          throw new Error(`ci-runner: --shard ${raw}: index must be between 1 and ${of}`);
        }
        opts.shard = { index, of };
        i += 1;
        break;
      }
      case '--fail-fast':
        opts.failFast = true;
        break;
      case '--json':
        opts.json = true;
        break;
      case '--list':
        opts.list = true;
        break;
      case '--quick':
        opts.quick = true;
        break;
      case '--no-diff-slow':
        opts.noDiffSlow = true;
        break;
      case '--changed':
        opts.changed = true;
        break;
      case '--merge-output':
        opts.mergeOutput = true;
        break;
      case '--selftest':
        opts.selftest = true;
        break;
      case '--verbose':
        opts.verbose = true;
        break;
      case '--gate-timeout':
        opts.gateTimeoutMs = number(value(i, arg), arg) * 1000;
        i += 1;
        break;
      case '--stop-on-stage-red':
        opts.stopOnStageRed = '1';
        break;
      case '--stop-on-stage-red=1':
        opts.stopOnStageRed = '1';
        break;
      case '--stop-on-stage-red=preflight':
        opts.stopOnStageRed = 'preflight';
        break;
      case '--stop-on-cheap-red':
        opts.stopOnCheapRed = true;
        break;
      case '--narrow':
        opts.narrow = true;
        break;
      case '--print':
        opts.narrowPrint = true;
        break;
      case '--touched':
        opts.narrowTouched = true;
        break;
      case '--report-file': {
        // ABSOLUTE ONLY, as --receipt-out: npm runs scripts from whichever directory it chose.
        const out = value(i, arg);
        if (!path.isAbsolute(out))
          throw new Error(`ci-runner: ${arg} needs an absolute path, got '${out}'`);
        opts.reportFile = out;
        i += 1;
        break;
      }
      case '--whole-tree':
        opts.narrowWholeTree = true;
        break;
      case '--paths': {
        // Variadic: every following argument up to the next flag; a comma also separates, so `--paths a,b` and `--paths a b` read alike.
        const given: string[] = [];
        while (argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) {
          given.push(...argv[i + 1].split(',').filter(Boolean));
          i += 1;
        }
        if (given.length === 0) throw new Error('ci-runner: --paths needs at least one path');
        opts.narrowPaths = [...(opts.narrowPaths ?? []), ...given];
        break;
      }
      case '--events': {
        // ABSOLUTE ONLY, as --receipt-out: npm runs scripts from whichever directory it chose.
        const out = value(i, arg);
        if (!path.isAbsolute(out))
          throw new Error(`ci-runner: ${arg} needs an absolute path, got '${out}'`);
        opts.events = out;
        i += 1;
        break;
      }
      case '--advance-only':
        opts.advanceOnly = true;
        break;
      case '--advance-from': {
        const from = value(i, arg);
        if (!path.isAbsolute(from))
          throw new Error(`ci-runner: ${arg} needs an absolute path, got '${from}'`);
        opts.advanceFrom = from;
        i += 1;
        break;
      }
      case '--receipt-out': {
        // A CLEAN-SNAPSHOT RECEIPT. The gates judge the working tree they run in, and the push carries HEAD^{tree}. In a tree shared with live writers, their uncommitted edits turn a receipt red for a tree that does not contain them (2026-09-24: 14 writers, python-lint red on two files in nobody's HEAD). Running ci:quick in a clean clone checked out at HEAD
        // and writing the receipt into the pushing checkout's cache judges exactly the pushed tree. Nothing is trusted: the receipt still records the clone's own HEAD^{tree}, and block_unverified_push refuses unless that equals the pushing HEAD^{tree}. ABSOLUTE ONLY, because a relative path would resolve against whichever cwd npm happened to use.
        const out = value(i, arg);
        if (!path.isAbsolute(out))
          throw new Error(`ci-runner: ${arg} needs an absolute path, got '${out}'`);
        opts.receiptOut = out;
        i += 1;
        break;
      }
      default:
        if (arg.startsWith('--stop-on-stage-red='))
          throw new Error(
            `ci-runner: --stop-on-stage-red takes =preflight or =1, got '${arg.slice('--stop-on-stage-red='.length)}'`
          );
        throw new Error(`ci-runner: unknown flag '${arg}'`);
    }
  }
  if (opts.jobs === undefined && process.env.CI_JOBS !== undefined) {
    opts.jobs = number(process.env.CI_JOBS, 'CI_JOBS');
  }
  if (
    opts.sched === undefined &&
    process.env.CI_SCHED !== undefined &&
    process.env.CI_SCHED !== ''
  ) {
    opts.sched = schedFrom(process.env.CI_SCHED, 'CI_SCHED');
  }
  if (
    opts.slowRotation !== undefined &&
    (opts.quick || opts.changed || opts.only !== undefined || opts.lane !== undefined)
  ) {
    throw new Error(
      'ci-runner: --slow-rotation is its own selection; it does not combine with --quick, --changed, --only or --lane.'
    );
  }
  if (opts.noDiffSlow && !opts.quick)
    throw new Error('ci-runner: --no-diff-slow narrows --quick; it needs --quick.');
  if ((opts.lane === undefined) !== (opts.shard === undefined)) {
    throw new Error('ci-runner: --lane and --shard are both required together, or neither.');
  }
  if (opts.narrowPrint && !opts.narrow)
    throw new Error('ci-runner: --print goes with --narrow, which it prints instead of running.');
  if (opts.narrowTouched && !opts.narrow)
    throw new Error('ci-runner: --touched goes with --narrow, whose set it cuts to T and A.');
  if (opts.reportFile !== undefined && (opts.narrowPrint || opts.list || opts.selftest))
    throw new Error(
      'ci-runner: --report-file records a run; --print, --list and --selftest run no gate, so it would never be written.'
    );
  if ((opts.narrowPaths !== undefined || opts.narrowWholeTree === true) && !opts.narrow)
    throw new Error(
      'ci-runner: --paths and --whole-tree go with --narrow, whose change set they pick.'
    );
  if (opts.narrowPaths !== undefined && opts.narrowWholeTree === true)
    throw new Error('ci-runner: --paths and --whole-tree are two change sets; name one.');
  if (
    opts.narrow &&
    (opts.only !== undefined ||
      opts.skip !== undefined ||
      opts.changed ||
      opts.lane !== undefined ||
      opts.slowRotation !== undefined)
  )
    throw new Error(
      'ci-runner: --narrow is its own selection; it does not combine with --only, --skip, --changed, --lane or --slow-rotation.'
    );
  return opts;
}

async function loadManifest(source: string | undefined): Promise<readonly GateSpec[]> {
  if (source === undefined) return GATES;
  const abs = path.resolve(REPO_ROOT, source);
  if (abs.endsWith('.json')) {
    const parsed: unknown = JSON.parse(fs.readFileSync(abs, 'utf-8'));
    if (!Array.isArray(parsed))
      throw new Error(`ci-runner: ${source} must contain an array of gate specs`);
    return parsed as GateSpec[];
  }
  const mod: unknown = await import(abs);
  const gates = (mod as { GATES?: unknown }).GATES;
  if (!Array.isArray(gates)) throw new Error(`ci-runner: ${source} does not export GATES`);
  return gates as GateSpec[];
}

/**
 * `*`, `**` and `?`; enough for gate ids and repo-relative path globs.
 * One pass, because a two-pass version needs a placeholder byte that cannot
 * occur in the input, and any such byte is invisible in the source.
 *
 * `**\/` MEANS ZERO OR MORE DIRECTORIES, and it used to mean "at least one".
 * `**` alone expanded to `.*`, so `**\/*.sh` compiled to `^.*\/[^/]*\.sh$` --
 * a pattern REQUIRING a literal slash. Measured 2026-08-27: `run.sh` and
 * `rdc.sh` are both tracked, both matched by `git ls-files '*.sh'` (which is
 * how check-shell-size.sh actually enumerates), and neither matched this
 * regex. So a diff touching only `run.sh` silently dropped the gate that
 * would have judged it.
 *
 * That is the narrowing direction, which is the dangerous one: the glob did
 * not fail loudly, it quietly covered less than its author wrote. The
 * `**\/` -> `(?:.*\/)?` form is handled before the bare `**` so the optional
 * separator is part of the token rather than left behind.
 */
export function globToRegExp(glob: string): RegExp {
  const body = glob.replace(/\*\*\/|\*\*|[*?.+^${}()|[\]\\]/g, (token) => {
    if (token === '**/') return '(?:.*/)?';
    if (token === '**') return '.*';
    if (token === '*') return '[^/]*';
    if (token === '?') return '.';
    return `\\${token}`;
  });
  return new RegExp(`^${body}$`);
}

function matchesAny(text: string, globs: readonly string[]): boolean {
  return globs.some((g) => globToRegExp(g).test(text));
}

/**
 * A CHANGED SUBMODULE IS ONE DIFF ENTRY, NOT A LIST OF FILES.
 *
 * `git diff --name-only` reports a gitlink as the submodule PATH -- measured
 * on this branch, `private/account` and nothing beneath it, mode 160000. So a
 * glob like `private/account/**` can never match a real submodule change, and
 * any gate scoped that way is dead by construction rather than by mistake.
 *
 * Widen instead of narrowing: keep the gitlink entry (so a glob naming the
 * submodule path itself still matches) and add a bare wildcard beneath it. A
 * caller that can read the submodule gets the real file list; one that cannot
 * still gets the wildcard, so the failure direction is INCLUSION. That matters
 * more here than precision -- a missed file silently drops a gate, an extra
 * one costs a few seconds.
 */
/** The first submodule path recorded in HEAD, for the selftest's precondition. */
function firstGitlink(): string | undefined {
  try {
    for (const line of execFileSync(
      'git',
      ['ls-tree', '-r', '--format=%(objectmode) %(path)', 'HEAD'],
      {
        cwd: REPO_ROOT,
        encoding: 'utf-8',
        maxBuffer: 64 * 1024 * 1024,
      }
    ).split('\n')) {
      if (line.startsWith('160000 ')) return line.slice('160000 '.length);
    }
  } catch {
    /* reported by the caller as a failed precondition */
  }
  return undefined;
}

/**
 * Every gitlink (submodule) path in HEAD, from ONE `git ls-tree`. Asking per changed file spawned one git process per path: a
 * 60-commit branch paid about 12 s in process start-up alone, and check:ci-changed-selection's all-files change set about 50 s
 * (2026-09-26, profiled: 11.6 s of 12.6 s inside spawnSync). An unreadable tree answers "no gitlinks", the same answer the
 * per-file probe gave on failure.
 */
function headGitlinks(): Set<string> {
  try {
    const out = execFileSync('git', ['ls-tree', '-r', '--format=%(objectmode) %(path)', 'HEAD'], {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
      maxBuffer: 64 * 1024 * 1024,
    });
    const links = new Set<string>();
    for (const line of out.split('\n')) {
      if (line.startsWith('160000 ')) links.add(line.slice('160000 '.length));
    }
    return links;
  } catch {
    return new Set();
  }
}

function expandGitlinks(named: readonly string[], warn: (text: string) => void): string[] {
  const out = new Set<string>(named);
  const gitlinks = headGitlinks();
  for (const entry of named) {
    if (!gitlinks.has(entry)) continue;
    // The wildcard goes in FIRST, so a submodule we cannot read still selects every gate scoped beneath it rather than none.
    out.add(`${entry}/**`);
    try {
      const inner = execFileSync('git', ['-C', entry, 'diff', '--name-only', 'HEAD'], {
        cwd: REPO_ROOT,
        encoding: 'utf-8',
        maxBuffer: 256 * 1024 * 1024,
      })
        .split('\n')
        .filter(Boolean);
      for (const f of inner) out.add(`${entry}/${f}`);
    } catch {
      warn(`ci-runner: could not read inside ${entry}; kept ${entry}/** as a wildcard\n`);
    }
  }
  return [...out];
}

/**
 * The two listings a `lists`/`names` gate is scoped by under `--changed` (select.ts): the tracked entries at the merge base, and the judged state, which is the diff's own other side, the working tree: the index entries minus the tracked files deleted on disk (`git diff <base>` lists those as changed too). Untracked files are on neither side, as in the diff. Lazy, so a run with no such gate never lists anything; undefined when git cannot answer.
 */
function changeSetListings(mergeBase: string): NonNullable<ChangeSet['listings']> {
  const before = (): NameEntry[] | undefined => {
    try {
      return lsTree(REPO_ROOT, mergeBase).map((e) => ({ mode: e.mode, path: e.path }));
    } catch {
      return undefined;
    }
  };
  const after = (): NameEntry[] | undefined => {
    const staged = gitTry(['ls-files', '-s', '-z']);
    const deleted = gitTry(['ls-files', '-d', '-z']);
    if (staged === undefined || deleted === undefined) return undefined;
    const gone = new Set(deleted.split('\0').filter(Boolean));
    const out: NameEntry[] = [];
    for (const rec of staged.split('\0')) {
      const tab = rec.indexOf('\t');
      if (tab < 0) continue;
      const p = rec.slice(tab + 1);
      if (!gone.has(p)) out.push({ mode: rec.slice(0, rec.indexOf(' ')), path: p });
    }
    return out;
  };
  return { before, after };
}

/**
 * The change set, WITH its provenance. It used to return a bare `string[]` and
 * swallow a git failure into `[]` under a warning that said "selecting every gate"
 * -- which was false, because `select()` then dropped every path-declaring gate for
 * want of a match. See scripts/ci-runner/select.ts for the measurement.
 */
function changedFiles(): ChangeSet {
  const base = process.env.CI_RUNNER_BASE ?? 'origin/main';
  try {
    const mergeBase = execFileSync('git', ['merge-base', 'HEAD', base], {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
    const named = execFileSync('git', ['diff', '--name-only', mergeBase], {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 256 * 1024 * 1024,
    })
      .split('\n')
      .filter(Boolean);
    // expandGitlinks warns through stderr directly; a submodule it cannot read widens to a wildcard rather than narrowing, so the set stays inclusive.
    return {
      files: expandGitlinks(named, (t) => process.stderr.write(t)),
      origin: 'resolved',
      base,
      listings: changeSetListings(mergeBase),
    };
  } catch (err) {
    return {
      files: [],
      origin: 'unresolved',
      base,
      reason: err instanceof Error ? err.message.split('\n')[0] : String(err),
    };
  }
}

interface Selection {
  ids: Set<string>;
  /** Human description when the run is partial; undefined for a full run. */
  description?: string;
  /** Slow gates the `--quick` diff admitted into this pass, for the receipt's `slowAdmitted`; empty when none or not quick. */
  slowAdmitted?: string[];
  /** Slow gates the diff touched and the lane still dropped, for the receipt; undefined when not quick. */
  droppedTouched?: DroppedTouched[];
  /** The base the `--quick` diff was taken against, for the receipt; undefined when not quick. */
  pushBase?: PushBaseRecord;
  /** Tree-writing slow gates admitted because this is a clean, disposable clone; named by the stable-tree warning. */
  treeWritersAdmitted?: string[];
  /** The `--quick` change set since the last push, for the ledger's run row and the diff's path classes; undefined when not quick or unresolved. */
  changedFiles?: string[];
}

/**
 * A slow gate the change set touched that the quick lane did not run. It is recorded in the receipt so the push guard can refuse until a `--only` run of it passes (`droppedVerified`): on 2026-10-03 a dropped `check:ci-plan-record` was printed, then lost, and CI run 37129843955 went red on exactly that gate.
 */
interface DroppedTouched {
  id: string;
  /** How the change set reached the gate (quick-select.ts `touchedSlow`). */
  why: string;
  /** Why the lane dropped it. */
  reason: string;
  kind: DropKind;
  /** The exact command that runs it and records the result in this receipt. */
  run: string;
}

/** One passing or failing `--only` run of a dropped gate, merged into the whole receipt of the same tree. */
interface DroppedVerification {
  exitCode: number;
  headTree: string;
  finishedAt: string;
  judgedRoot: string;
  stable: boolean;
}

interface PushBaseRecord {
  ref: string | null;
  via: string | null;
  mergeBase: string | null;
  warnings: string[];
}

const LANE_DURATIONS = path.join(REPO_ROOT, '.ci', 'config', 'lane-durations.json');

function gitTry(args: readonly string[]): string | undefined {
  try {
    return execFileSync('git', [...args], {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
      maxBuffer: 64 * 1024 * 1024,
    }).trim();
  } catch {
    return undefined;
  }
}

interface PushDiff {
  /** Undefined when no base resolved; `tried` then names every ref attempted. */
  files?: string[];
  label: string;
  scriptsBase?: Record<string, string>;
  /** Tracking refs skipped because they name another branch (quick-select.ts `resolvePushBase`). */
  warnings?: string[];
  pushBase?: PushBaseRecord;
}

/**
 * Files changed since the last push: the merge-base with the first resolvable ref of quick-select.ts `resolvePushBase`, against the WORKING TREE, plus untracked files and widened gitlinks. The quick lane judges the working tree, so committed, staged, unstaged and new files all count.
 */
function changedSinceLastPush(): PushDiff {
  const branch = gitTry(['branch', '--show-current']);
  const base = resolvePushBase(gitTry, branch);
  const warned = base.warnings.length > 0 ? `; ${base.warnings.join('; ')}` : '';
  const pushBase: PushBaseRecord = {
    ref: base.ref ?? null,
    via: base.via ?? null,
    mergeBase: base.mergeBase ?? null,
    warnings: [...base.warnings],
  };
  if (base.mergeBase === undefined) {
    return {
      label: `UNRESOLVED (tried ${base.tried.join(', ')}${warned})`,
      warnings: [...base.warnings],
      pushBase,
    };
  }
  const named = (gitTry(['diff', '--name-only', base.mergeBase]) ?? '').split('\n').filter(Boolean);
  const untracked = (gitTry(['ls-files', '--others', '--exclude-standard']) ?? '')
    .split('\n')
    .filter(Boolean);
  const files = expandGitlinks([...new Set([...named, ...untracked])], (t) =>
    process.stderr.write(t)
  );
  let scriptsBase: Record<string, string> | undefined;
  try {
    const raw = gitTry(['show', `${base.mergeBase}:package.json`]);
    if (raw !== undefined)
      scriptsBase = (JSON.parse(raw) as { scripts?: Record<string, string> }).scripts;
  } catch {
    scriptsBase = undefined;
  }
  return {
    files,
    label: `${base.ref} via ${base.via}, merge-base ${base.mergeBase.slice(0, 9)}${warned}`,
    scriptsBase,
    warnings: [...base.warnings],
    pushBase,
  };
}

/** `{gate id: CI step p90 ms}` from lane-durations.json, the committed CI timing; empty when unreadable. The scheduler's wall estimate for a gate this machine has never timed, so a long gate seen only in CI still starts in the first wave. */
function ciStepP90(): Map<string, number> {
  try {
    return new Map(
      Object.entries(stepDurationsMs(JSON.parse(fs.readFileSync(LANE_DURATIONS, 'utf-8'))))
    );
  } catch {
    /* priced from the local cache alone */
    return new Map();
  }
}

/**
 * THE START-ORDER ESTIMATES (worklist #514f8f11): the wall each gate is scheduled by, so the order the pool starts the selected gates in (longest first under either rule, pool.ts planAdmission, every `needs` edge kept) and the wall the learned ranking simulates. This machine's ewma first, else the CI step p90 (lane-durations.json), else the baseline wall of the nightly serial capture (gate-costs.json). A selected gate with none of the three takes its declared `budgetS`, and one with no budget either the median of the measured gates in `graph`, so it starts in the middle; before this, all of them fell to the pool's flat 5 s and started after every measured gate however long they ran. Pure. `guessed` names the gates priced by a budget or the median, in graph order.
 */
export function scheduleEstimates(
  graph: readonly Pick<GateSpec, 'id' | 'budgetS'>[],
  sources: {
    local: ReadonlyMap<string, number>;
    ciP90: ReadonlyMap<string, number>;
    baseline: Readonly<Record<string, BaselineCost>>;
  }
): { estimates: Map<string, number>; guessed: string[] } {
  const estimates = new Map<string, number>(
    Object.entries(sources.baseline).map(([id, cost]) => [id, cost.wallMs])
  );
  for (const [id, ms] of sources.ciP90) estimates.set(id, ms);
  for (const [id, ms] of sources.local) estimates.set(id, ms);
  const measured = graph
    .map((spec) => estimates.get(spec.id))
    .filter((ms): ms is number => ms !== undefined)
    .sort((a, b) => a - b);
  const mid = measured.length;
  const median =
    mid === 0
      ? undefined
      : mid % 2 === 1
        ? measured[(mid - 1) / 2]
        : (measured[mid / 2 - 1] + measured[mid / 2]) / 2;
  const guessed: string[] = [];
  for (const spec of graph) {
    if (estimates.has(spec.id)) continue;
    const figure = spec.budgetS !== undefined ? spec.budgetS * 1000 : median;
    if (figure === undefined) continue;
    estimates.set(spec.id, figure);
    guessed.push(spec.id);
  }
  return { estimates, guessed };
}

/** gate-costs.json's baseline for the start order; {} with one line naming why when the file cannot be read, so a broken baseline costs the order its third source and never the run. */
function startOrderBaseline(out: (text: string) => void): Record<string, BaselineCost> {
  try {
    return readBaselineCosts(REPO_ROOT);
  } catch (err) {
    out(`ci-runner: start order without the gate-costs.json baseline: ${(err as Error).message}\n`);
    return {};
  }
}

/** The tree write a gate declares (`writesTree`, else its `tree:` mutex claim), or undefined. */
function treeWriteOf(spec: GateSpec | undefined): string | undefined {
  if (spec === undefined) return undefined;
  return spec.writesTree ?? (spec.mutex ?? []).find((m) => m.startsWith('tree:'));
}

/** Why the quick lane will not admit a gate at any price, or undefined. Only tree writers today, and only outside a clean, disposable clone; see quick-select.ts THE TREE. */
function treeWriteRefusal(spec: GateSpec | undefined, disposable = false): string | undefined {
  const write = treeWriteOf(spec);
  if (write === undefined || disposable) return undefined;
  return `it writes the shared tree (${write}), which the quick lane does not do`;
}

/**
 * A clean, disposable clone: the receipt goes OUTSIDE this checkout (`--receipt-out`, the push clone's shape) and `git status --porcelain` is empty, so no other session reads this tree and a tree writer may run in it.
 */
function isDisposableClone(opts: Options): boolean {
  if (opts.receiptOut === undefined) return false;
  const rel = path.relative(REPO_ROOT, path.resolve(opts.receiptOut));
  if (!(rel.startsWith('..') || path.isAbsolute(rel))) return false;
  const porcelain = gitTry(['status', '--porcelain']);
  return porcelain === '';
}

/**
 * The quick lane's slow set: `slow: true`, closed over `needs`. THE LANE IS A FIXPOINT, not a filter. A cheap gate whose `needs` closure reaches a slow prerequisite costs that prerequisite's time, so it is not cheap -- buildGraph pulls prereqs in transitively and would have made the "10 second" lane silently cost minutes. Demote until nothing moves. gate_costs.py `sampled_gate_ids` computes the same set.
 */
function slowClosure(specs: readonly GateSpec[]): Set<string> {
  const slow = new Set(specs.filter((spec) => spec.slow === true).map((spec) => spec.id));
  for (;;) {
    const before = slow.size;
    for (const spec of specs) {
      if (slow.has(spec.id)) continue;
      if ((spec.needs ?? []).some((n) => slow.has(n))) slow.add(spec.id);
    }
    if (slow.size === before) return slow;
  }
}

/** A slow gate never priced in lane-durations.json costs this much for the rotation's split. */
const ROTATION_UNPRICED_MS = 60_000;

/**
 * THE SLOW ROTATION (ops-housekeeping.yml's gate-cost capture). `--quick` runs a slow gate only when the day's diff touches it, so a nightly capture of the quick lane measured 3 of 69 slow gates (capture 37294996911) and most went unmeasured for weeks. Bucket i of N is that night's share: the slow gates sorted by cost (CI step p90, else ROTATION_UNPRICED_MS) and dealt longest first onto the lightest bucket (LPT), so N consecutive nights measure every one and no night carries two of the longest. Deterministic for a given lane-durations.json, which is what lets a rotation index taken from the date mean anything.
 */
export function rotationBucket(
  ids: readonly string[],
  costMs: (id: string) => number,
  index: number,
  of: number
): string[] {
  const buckets: { ms: number; ids: string[] }[] = Array.from({ length: of }, () => ({
    ms: 0,
    ids: [],
  }));
  const sorted = [...ids].sort((a, b) => costMs(b) - costMs(a) || a.localeCompare(b));
  for (const id of sorted) {
    let best = 0;
    for (let b = 1; b < of; b += 1) if (buckets[b].ms < buckets[best].ms) best = b;
    buckets[best].ms += costMs(id);
    buckets[best].ids.push(id);
  }
  return buckets[index - 1].ids;
}

function select(
  specs: readonly GateSpec[],
  opts: Options,
  warn: (text: string) => void,
  quickDeps?: QuickDiffDeps
): Selection {
  const notes: string[] = [];
  let selectedSlow: string[] = [];
  let droppedTouched: DroppedTouched[] | undefined;
  let pushBase: PushBaseRecord | undefined;
  let treeWritersAdmitted: string[] | undefined;
  let changedFilesQuick: string[] | undefined;
  // gate:false nodes are prerequisites, never selected on their own. They enter the run only through the needs-closure in buildGraph.
  let chosen = specs.filter((spec) => spec.gate);

  if (opts.changed) {
    // BOTH HALVES LIVE IN select.ts. Fail OPEN on scope -- an entry with no declared `paths` is selected for every non-empty change set, because the overwhelming majority of gates declare none and a half-populated path table would drop them silently. REFUSE an unusable change set -- an empty file list is the one input
    // for which fail-open inverts into fail-closed, and "nothing changed" and "the
    // differ broke" arrive in exactly that shape.
    //
    // THE RATIO IS NOT WRITTEN DOWN HERE ON PURPOSE. It moved twice in one session (474/46 to 475/46) while this box was being written, and a number quoted in a comment is a number nobody recomputes. `check:ci-changed-selection` derives it
    // from the lock and PRINTS it on every run, and asserts both halves against the
    // real invocation.
    const result = selectChanged(chosen, changedFiles(), matchesAny);
    chosen = [...result.chosen];
    notes.push(result.note);
  }
  if (opts.slowRotation !== undefined) {
    const { index, of } = opts.slowRotation;
    const slow = slowClosure(specs);
    const byId = new Map(specs.map((spec) => [spec.id, spec]));
    const p90 = opts.manifest === undefined ? ciStepP90() : new Map<string, number>();
    const cost = (id: string): number => p90.get(id) ?? ROTATION_UNPRICED_MS;
    // A tree writer runs only on a CI runner, whose checkout is thrown away after the job; anywhere else it is left out and named, the quick lane's own rule (treeWriteRefusal).
    const throwaway = process.env.GITHUB_ACTIONS === 'true';
    const bucket = rotationBucket(
      chosen.filter((spec) => slow.has(spec.id)).map((spec) => spec.id),
      cost,
      index,
      of
    );
    const refused = bucket.filter((id) => treeWriteRefusal(byId.get(id), throwaway) !== undefined);
    chosen = chosen.filter((spec) => bucket.includes(spec.id) && !refused.includes(spec.id));
    // The estimate counts the prerequisites the graph pulls in (build:www, build:packages): measured 2026-10-07, bucket 4/5 printed 505 s from its gates alone and ran 762 s serial, 178 s of it build:www.
    const graph = buildGraph(specs, new Set(chosen.map((spec) => spec.id)));
    const estS = Math.round(graph.reduce((sum, spec) => sum + cost(spec.id), 0) / 1000);
    notes.push(`--slow-rotation ${index}/${of} (${chosen.length} of ${slow.size} slow gate(s))`);
    warn(
      `ci-runner: --slow-rotation ${index}/${of}: ${chosen.length} slow gate(s) and ${graph.length - chosen.length} prerequisite(s), about ${estS}s by CI step p90: ${chosen.map((spec) => spec.id).join(', ')}\n` +
        (refused.length > 0
          ? `  left out, tree writers outside a CI runner: ${refused.join(', ')}\n`
          : '')
    );
  }
  if (opts.quick) {
    const byId = new Map(specs.map((spec) => [spec.id, spec]));
    const slow = slowClosure(specs);
    // NAME THE DEMOTIONS. A gate that silently left the lane is coverage lost without a record, which is the vacuity this whole design is against.
    const demoted = specs
      .filter((spec) => spec.gate && spec.slow !== true && slow.has(spec.id))
      .map((spec) => {
        const via = (spec.needs ?? []).filter((n) => slow.has(n));
        return `${spec.id} (needs ${via.join(', ')})`;
      });
    // DIFF-SELECTED SLOW GATES (quick-select.ts). Every slow gate the change set since the last push touches joins this one pass; every other slow gate stays deferred and is named as such.
    const slowCandidates = chosen.filter((spec) => slow.has(spec.id));
    // --no-diff-slow: the diff is not even read, since a scheduled checkout's stray file (a fail-open slow gate declares no paths) otherwise pulls 48 slow gates into the capture's 12-minute bound (run 37762219016).
    const verdict = opts.noDiffSlow
      ? { admitted: [], droppedTouched: [], treeWritersAdmitted: [] }
      : quickDiffAdmit(slowCandidates, specs, opts, warn, quickDeps);
    const admitted = verdict.admitted;
    selectedSlow = admitted;
    droppedTouched = verdict.droppedTouched;
    pushBase = verdict.pushBase;
    treeWritersAdmitted = verdict.treeWritersAdmitted;
    changedFilesQuick = verdict.changedFiles;
    const admittedSet = new Set(admitted);
    chosen = chosen.filter((spec) => !slow.has(spec.id) || admittedSet.has(spec.id));
    notes.push(
      `--quick (${chosen.length - admitted.length} fast gate(s) + ${admitted.length} diff-selected slow; ${slow.size - admitted.length} deferred)`
    );
    if (demoted.length > 0) {
      warn(
        `ci-runner: --quick DEFERRED ${demoted.length} otherwise-fast gate(s) whose prerequisites are slow:\n` +
          demoted.map((d) => `  - ${d}\n`).join('')
      );
    }
    if (byId.size === 0) warn('ci-runner: --quick saw an empty manifest\n');
  }
  if (opts.only !== undefined) {
    chosen = chosen.filter((spec) => matchesAny(spec.id, opts.only ?? []));
    notes.push(`--only ${opts.only.join(',')}`);
  }
  if (opts.skip !== undefined) {
    chosen = chosen.filter((spec) => !matchesAny(spec.id, opts.skip ?? []));
    notes.push(`--skip ${opts.skip.join(',')}`);
  }

  const ids = new Set(chosen.map((spec) => spec.id));
  return {
    ids,
    description: notes.length > 0 ? notes.join(' ') : undefined,
    slowAdmitted: selectedSlow.filter((id) => ids.has(id)),
    droppedTouched,
    pushBase,
    treeWritersAdmitted: treeWritersAdmitted?.filter((id) => ids.has(id)),
    changedFiles: changedFilesQuick,
  };
}

/** Injected seams for the selftest; the real run reads git and package.json. */
interface QuickDiffDeps {
  diff: () => PushDiff;
  scriptsNow: () => Record<string, string>;
  /** A clean, disposable clone, where tree writers are admitted (`isDisposableClone`). */
  disposable: () => boolean;
}

function realQuickDiffDeps(opts: Options): QuickDiffDeps {
  return {
    diff: changedSinceLastPush,
    scriptsNow: () =>
      (
        JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf-8')) as {
          scripts?: Record<string, string>;
        }
      ).scripts ?? {},
    disposable: () => isDisposableClone(opts),
  };
}

/**
 * The slow candidates the change set since the last push touches, every one admitted into this pass except a tree writer outside a disposable clone. Prints the whole shape: the base, the file count, every admitted gate with why, every dropped gate with why and how to run it, and the untouched deferred set by name.
 */
function quickDiffAdmit(
  candidates: readonly GateSpec[],
  specs: readonly GateSpec[],
  opts: Options,
  warn: (text: string) => void,
  injected?: QuickDiffDeps
): {
  admitted: string[];
  droppedTouched: DroppedTouched[];
  pushBase?: PushBaseRecord;
  treeWritersAdmitted: string[];
  changedFiles?: string[];
} {
  const deps = injected ?? realQuickDiffDeps(opts);
  const diff = deps.diff();
  const deferredLine = (ids: readonly string[]): string =>
    ids.length === 0 ? '' : `  deferred, untouched (${ids.length}): ${ids.join(', ')}\n`;
  const warningLines = (diff.warnings ?? [])
    .map((w) => `  WARNING: the push base skipped a tracking ref: ${w}\n`)
    .join('');
  if (diff.files === undefined) {
    warn(
      `ci-runner: --quick could not find the last push: ${diff.label}. NO slow gate was diff-selected, so all ${candidates.length} stay deferred; push the branch, or fetch origin/main so the fallback resolves.\n` +
        warningLines +
        deferredLine(candidates.map((c) => c.id))
    );
    return { admitted: [], droppedTouched: [], pushBase: diff.pushBase, treeWritersAdmitted: [] };
  }
  const disposable = deps.disposable();
  const touches = touchedSlow(candidates as readonly SlowCandidate[], {
    root: REPO_ROOT,
    changed: diff.files,
    matches: matchesAny,
    scriptsNow: deps.scriptsNow(),
    scriptsBase: diff.scriptsBase,
  });
  const byId = new Map(specs.map((s) => [s.id, s]));
  const verdict = admitTouched(
    touches.map((t) => t.id),
    (id) => treeWriteRefusal(byId.get(id), disposable)
  );
  const why = new Map(touches.map((t) => [t.id, t.why]));
  const touchedSet = new Set(touches.map((t) => t.id));
  const receiptDest = receiptPathFor(opts);
  const droppedTouched: DroppedTouched[] = verdict.dropped.map((d) => ({
    id: d.id,
    why: why.get(d.id) ?? '',
    reason: d.reason,
    kind: d.kind,
    run: dropRerunCommand(d.id, opts.receiptOut),
  }));
  const treeWritersAdmitted = verdict.admitted.filter(
    (id) => treeWriteOf(byId.get(id)) !== undefined
  );
  const lines = [
    `ci-runner: --quick diff since the last push (${diff.label}): ${diff.files.length} file(s); slow gates ${candidates.length}: ${touches.length} touched, ${verdict.admitted.length} selected into this pass, ${verdict.dropped.length} dropped, ${candidates.length - touches.length} untouched\n`,
    warningLines,
    ...verdict.admitted.map((id) =>
      treeWriteOf(byId.get(id)) !== undefined
        ? `  + SELECTED ${id} (tree writer; disposable clone, receipt -> ${receiptDest}): ${why.get(id)}\n`
        : `  + SELECTED ${id}: ${why.get(id)}\n`
    ),
    ...droppedTouched.map(
      (d) =>
        `  - DROPPED ${d.id} (touched: ${d.why}): ${d.reason}. CI runs it, and the push guard refuses until it passes here: \`${d.run}\`\n`
    ),
    deferredLine(candidates.filter((c) => !touchedSet.has(c.id)).map((c) => c.id)),
  ];
  warn(lines.join(''));
  return {
    admitted: [...verdict.admitted],
    droppedTouched,
    pushBase: diff.pushBase,
    treeWritersAdmitted,
    changedFiles: diff.files,
  };
}

/** The command that runs one dropped gate and merges its result into the receipt this run writes: the same `--receipt-out` when this run had one. */
function dropRerunCommand(id: string, receiptOut: string | undefined): string {
  return `npx tsx scripts/ci-runner/run.ts --only ${id}${receiptOut === undefined ? '' : ` --receipt-out ${receiptOut}`}`;
}

/**
 * One cache entry per gate. `ewma` is the scheduling estimate. `recent` is
 * the last RECENT_KEEP raw measurements, oldest first, and exists for
 * check-gate-manifest's tier oracle: it judges the FLOOR of those, because
 * load only ever adds time. One full run overlapping two other sessions on
 * 2026-09-02 pushed a 4.5s gate's ewma to 21s and the oracle then demanded it
 * be marked slow; five measurements cannot all be poisoned by one bad run.
 * A bare number is the pre-2026-09-02 shape and is still read.
 */
export interface DurationRecord {
  ewma: number;
  recent: number[];
  /** CPU ms of the last RECENT_KEEP passing runs that reported one (PLAN-ci-quick-cpu-scheduling 2.1), oldest first. Absent until a wrapped run measures the gate. */
  cpu?: number[];
  /** Peak RSS MB of the last RECENT_KEEP passing runs with a sampler capture, oldest first. */
  rssMb?: number[];
  /** Peak PSS MB of the last RECENT_KEEP passing runs the sampler read (mem-sample.ts), oldest first. Apart from `rssMb`, since a figure of one method says nothing beside one of the other. */
  pssMb?: number[];
  /** The method the scheduler's memory figure comes from: `pss` as soon as one passing run was read that way, whatever `rssMb` still holds. Derived on every load and save, so a reader of the file sees which list counts. */
  memMethod?: MemMethod;
  /** An elastic gate's cpu / wall / grant of the last RECENT_KEEP passing runs, oldest first: the share of each granted core it kept busy. Stored per core so a run at 20 workers does not teach the scheduler the gate is 20 wide (agent/plans/PLAN-prepush-full-cpu.md part 1). */
  perCore?: number[];
}
const RECENT_KEEP = 5;

/** A finite, non-negative number list from an untrusted cache field; undefined when nothing usable is there. */
function numberList(raw: unknown): number[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const kept = raw.filter(
    (n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0
  );
  return kept.length > 0 ? kept.slice(-RECENT_KEEP) : undefined;
}

/** Which of a record's two memory lists the scheduler reads; undefined with neither. */
function memMethodOf(
  pss: readonly number[] | undefined,
  rss: readonly number[] | undefined
): MemMethod | undefined {
  if (pss !== undefined && pss.length > 0) return 'pss';
  return rss !== undefined && rss.length > 0 ? 'rss' : undefined;
}

function loadDurationRecords(cachePath: string | undefined): Map<string, DurationRecord> {
  const records = new Map<string, DurationRecord>();
  if (cachePath === undefined) return records;
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(cachePath, 'utf-8'));
    if (parsed === null || typeof parsed !== 'object') return records;
    for (const [id, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        records.set(id, { ewma: v, recent: [v] });
      } else if (v !== null && typeof v === 'object') {
        const { ewma, recent, cpu, rssMb, pssMb, perCore } = v as {
          ewma?: unknown;
          recent?: unknown;
          cpu?: unknown;
          rssMb?: unknown;
          pssMb?: unknown;
          perCore?: unknown;
        };
        if (typeof ewma !== 'number' || !Number.isFinite(ewma) || ewma <= 0) continue;
        const kept = Array.isArray(recent)
          ? recent.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0)
          : [];
        // cpu and rssMb MUST be carried here: saveDurations rebuilds the whole file from this map, so a field this loader drops is erased from every gate on the next run, including gates that run did not touch.
        const rec: DurationRecord = { ewma, recent: kept.length > 0 ? kept : [ewma] };
        const cpuKept = numberList(cpu);
        const rssKept = numberList(rssMb);
        const pssKept = numberList(pssMb);
        const perCoreKept = numberList(perCore);
        if (pssKept !== undefined) rec.pssMb = pssKept;
        const method = memMethodOf(pssKept, rssKept);
        if (method !== undefined) rec.memMethod = method;
        if (cpuKept !== undefined) rec.cpu = cpuKept;
        if (rssKept !== undefined) rec.rssMb = rssKept;
        if (perCoreKept !== undefined) rec.perCore = perCoreKept;
        records.set(id, rec);
      }
    }
  } catch {
    // A missing or corrupt cache is a scheduling hint at worst. It must never fail the run.
  }
  return records;
}

function loadDurations(cachePath: string | undefined): Map<string, number> {
  const durations = new Map<string, number>();
  for (const [id, rec] of loadDurationRecords(cachePath)) durations.set(id, rec.ewma);
  return durations;
}

function median(xs: readonly number[]): number {
  const sorted = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * The cores rule's per-gate costs (PLAN-ci-quick-cpu-scheduling 2.2): the median of the recent cpu samples, the FLOOR of recent wall (the least-contended run, the same rule the tier oracle uses, since load only adds wall and would shrink d), the largest recent peak RSS, and an elastic gate's median per-core share. A gate the wrapper never measured has no cpu and is budgeted at one core.
 */
function costsFrom(
  records: ReadonlyMap<string, DurationRecord>,
  failed: ReadonlyMap<string, FailCost> = new Map()
): Map<string, GateCost> {
  const costs = new Map<string, GateCost>();
  for (const [id, rec] of records) {
    const cost: GateCost = { wallMs: Math.min(...rec.recent) };
    if (rec.cpu !== undefined && rec.cpu.length > 0) cost.cpuMs = median(rec.cpu);
    // One method's list or the other's, never the larger of both: 22,152 MB of summed RSS would outvote every PSS reading after it.
    const method = memMethodOf(rec.pssMb, rec.rssMb);
    if (method !== undefined) {
      cost.rssMb = Math.max(...((method === 'pss' ? rec.pssMb : rec.rssMb) ?? []));
      cost.memMethod = method;
    }
    if (rec.perCore !== undefined && rec.perCore.length > 0) cost.perCore = median(rec.perCore);
    costs.set(id, cost);
  }
  // A FAILED RUN'S COST FILLS ONLY WHAT NO PASSING RUN MEASURED. The largest failed cpu is a floor on the gate's real cost: a run that failed early did less work, never more. Without it a gate that has only ever failed in this checkout is planned as an unmeasured 5 s gate at its `min` width, which is how check:ci-pytest, the critical path, was granted 10 of 23 cores in the push clone on 2026-10-05 (pre-push wall 1096 s against a cpu floor of 675 s).
  for (const [id, f] of failed) {
    const cost: GateCost = costs.get(id) ?? {};
    if (cost.cpuMs === undefined && f.cpu.length > 0) cost.cpuMs = Math.max(...f.cpu);
    if (cost.wallMs === undefined && f.wallMs.length > 0) cost.wallMs = Math.max(...f.wallMs);
    if (cost.perCore === undefined && f.perCore !== undefined && f.perCore.length > 0)
      cost.perCore = median(f.perCore);
    // The same rule per method: a failed run's PSS stands in for a summed RSS, which is another quantity, and gives way to the first passing run's PSS. check:ci-pytest failed on its own tests in every full run of 2026-12-23, so its 22,152 MB of RSS would otherwise have stood.
    if (cost.memMethod !== 'pss' && f.pssMb !== undefined && f.pssMb.length > 0) {
      cost.rssMb = Math.max(...f.pssMb);
      cost.memMethod = 'pss';
    }
    costs.set(id, cost);
  }
  return costs;
}

/**
 * The measured cost of FAILED runs, kept in a sibling of gate-durations.json and never in it: that file's `ewma` and `recent` are the tier oracle's wall, and saveDurations keeps failures out of them on purpose (a fail-fast run is cheap in wall and teaches the oracle nothing). The cores rule needs the other half: what a gate costs when nothing has passed yet. `costsFrom` uses these samples only where no passing sample exists.
 */
export interface FailCost {
  /** CPU ms of the last RECENT_KEEP failed runs that reported one, oldest first. */
  cpu: number[];
  /** Their wall ms, same order. */
  wallMs: number[];
  /** An elastic gate's cpu / wall / grant over the same runs. */
  perCore?: number[];
  /** Peak PSS MB of the failed runs that lasted as long as a passing one has (saveFailCosts), oldest first. */
  pssMb?: number[];
}

function failCostPath(cachePath: string): string {
  return path.join(path.dirname(cachePath), 'gate-fail-costs.json');
}

function loadFailCosts(cachePath: string | undefined): Map<string, FailCost> {
  const out = new Map<string, FailCost>();
  if (cachePath === undefined) return out;
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(failCostPath(cachePath), 'utf-8'));
    if (parsed === null || typeof parsed !== 'object') return out;
    for (const [id, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v === null || typeof v !== 'object') continue;
      const { cpu, wallMs, perCore, pssMb } = v as {
        cpu?: unknown;
        wallMs?: unknown;
        perCore?: unknown;
        pssMb?: unknown;
      };
      const cpuKept = numberList(cpu);
      const wallKept = numberList(wallMs);
      if (cpuKept === undefined || wallKept === undefined) continue;
      const rec: FailCost = { cpu: cpuKept, wallMs: wallKept };
      const perCoreKept = numberList(perCore);
      if (perCoreKept !== undefined) rec.perCore = perCoreKept;
      const pssKept = numberList(pssMb);
      if (pssKept !== undefined) rec.pssMb = pssKept;
      out.set(id, rec);
    }
  } catch {
    // Same reasoning as loadDurationRecords: a cost hint is never load-bearing.
  }
  return out;
}

function saveFailCosts(cachePath: string | undefined, results: readonly GateResult[]): void {
  if (cachePath === undefined) return;
  try {
    const next: Record<string, FailCost> = Object.fromEntries(loadFailCosts(cachePath));
    const passed = loadDurationRecords(cachePath);
    for (const r of results) {
      if (r.status !== 'fail' || r.cpuMs === undefined || r.ms <= 0) continue;
      const had = next[r.id];
      const rec: FailCost = {
        cpu: [...(had?.cpu ?? []), r.cpuMs].slice(-RECENT_KEEP),
        wallMs: [...(had?.wallMs ?? []), r.ms].slice(-RECENT_KEEP),
      };
      const share =
        r.elastic === true && r.grantedCores !== undefined
          ? r.cpuMs / (r.ms * r.grantedCores)
          : undefined;
      const perCore = share !== undefined ? [...(had?.perCore ?? []), share] : had?.perCore;
      if (perCore !== undefined) rec.perCore = perCore.slice(-RECENT_KEEP);
      // A run that failed sooner than any run has passed may have stopped short of its peak, and this figure can replace a passing run's larger one.
      const whole = r.ms >= Math.min(...(passed.get(r.id)?.recent ?? [0]));
      const pssMb = r.pssMb !== undefined && whole ? [...(had?.pssMb ?? []), r.pssMb] : had?.pssMb;
      if (pssMb !== undefined) rec.pssMb = pssMb.slice(-RECENT_KEEP);
      next[r.id] = rec;
    }
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(failCostPath(cachePath), `${JSON.stringify(next, null, 2)}\n`);
  } catch {
    // A cache write is never load-bearing.
  }
}

/**
 * C = --jobs when given, else the grant this run was itself launched with (CI_RUNNER_CORES, a runner nested inside a gate), else the broker lease's token total, else availableParallelism() - 1; epsilon 10%, K = 2C, M = 0.75 x the memory budget now: MemAvailable, or the headroom under the memory-capped scope `npm run ci` runs in (scripts/lib/host-memory.mjs) when that is smaller, so the pool never plans past the scope's MemoryMax; an elastic gate is granted only the workers the memory left pays for (pool.ts ELASTIC_WORKER_MB). The lease total wins over the core count less one because the lease, not a reserved core, is what keeps the machine responsive now: B11 measured a lone run using 23 of 24 tokens.
 */
function coreBudget(jobs: number | undefined, leaseTotal: number | undefined): CoreBudget {
  const cores = jobs ?? grantFromEnv() ?? leaseTotal ?? Math.max(1, os.availableParallelism() - 1);
  return {
    cores,
    epsilon: 0.1,
    maxProcs: 2 * cores,
    memMb: Math.floor(0.75 * memoryBudgetMb()),
  };
}

function saveDurations(
  cachePath: string | undefined,
  prior: Map<string, number>,
  results: readonly GateResult[]
): void {
  // An elastic gate's samples carry their grant's share (`perCore`); a fixed-width gate's never do.
  if (cachePath === undefined) return;
  try {
    const next: Record<string, DurationRecord> = Object.fromEntries(loadDurationRecords(cachePath));
    for (const r of results) {
      // ONLY a passing run. A gate that fails fast is cheap in wall-clock and expensive in nothing -- but the tier oracle judges the FLOOR of `recent`, so one 1.1s failure of a 21s gate makes it look like a pre-push-lane candidate forever. That is how check:ci-shape-duplication (21.4s), check:ci-renet-types (10.7s) and test_gate_trap_registry.py (46.4s) were all demanded into the
      // fast lane on 2026-09-02, during a session that had just triaged ten red gates. A failure's duration is not the gate's cost; it is the cost of the part that ran.
      if (r.status !== 'ok' || r.ms <= 0) continue;
      const old = prior.get(r.id);
      const ewma =
        old === undefined ? r.ms : Math.round(old * (1 - EWMA_ALPHA) + r.ms * EWMA_ALPHA);
      const had = next[r.id];
      const recent = [...(had?.recent ?? []), r.ms].slice(-RECENT_KEEP);
      const rec: DurationRecord = { ewma, recent };
      const cpu = r.cpuMs !== undefined ? [...(had?.cpu ?? []), r.cpuMs] : had?.cpu;
      const rssMb = r.rssMb !== undefined ? [...(had?.rssMb ?? []), r.rssMb] : had?.rssMb;
      const share =
        r.elastic === true && r.cpuMs !== undefined && r.grantedCores !== undefined
          ? r.cpuMs / (r.ms * r.grantedCores)
          : undefined;
      const perCore = share !== undefined ? [...(had?.perCore ?? []), share] : had?.perCore;
      if (cpu !== undefined) rec.cpu = cpu.slice(-RECENT_KEEP);
      const pssMb = r.pssMb !== undefined ? [...(had?.pssMb ?? []), r.pssMb] : had?.pssMb;
      if (rssMb !== undefined) rec.rssMb = rssMb.slice(-RECENT_KEEP);
      if (pssMb !== undefined) rec.pssMb = pssMb.slice(-RECENT_KEEP);
      const method = memMethodOf(rec.pssMb, rec.rssMb);
      if (method !== undefined) rec.memMethod = method;
      if (perCore !== undefined) rec.perCore = perCore.slice(-RECENT_KEEP);
      next[r.id] = rec;
    }
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, `${JSON.stringify(next, null, 2)}\n`);
  } catch {
    // Same reasoning as loadDurations: a cache write is never load-bearing.
  }
}

/**
 * One reading of the machine's aggregate CPU counters: /proc/stat on Linux (the only source with iowait), os.cpus() elsewhere. Undefined when neither answers.
 */
function readCpuTick(): { tick: CpuTick; cores: number } | undefined {
  const t = Date.now();
  try {
    const stat = fs.readFileSync('/proc/stat', 'utf-8');
    const lines = stat.split('\n');
    const agg = lines.find((l) => l.startsWith('cpu '));
    if (agg !== undefined) {
      // user nice system idle iowait irq softirq steal; guest time is already inside user.
      const [user, nice, system, idle, iowait, irq, softirq, steal] = agg
        .trim()
        .split(/\s+/)
        .slice(1, 9)
        .map((n) => Number(n) || 0);
      const busy = user + nice + system + irq + softirq + steal;
      return {
        tick: { t, busy, idle, iowait, total: busy + idle + iowait },
        cores: lines.filter((l) => /^cpu\d+ /.test(l)).length,
      };
    }
  } catch {
    /* not Linux: fall through to os.cpus() */
  }
  const cpus = os.cpus();
  if (cpus.length === 0) return undefined;
  let busy = 0;
  let idle = 0;
  for (const c of cpus) {
    busy += c.times.user + c.times.nice + c.times.sys + c.times.irq;
    idle += c.times.idle;
  }
  return { tick: { t, busy, idle, iowait: 0, total: busy + idle }, cores: cpus.length };
}

/** Machine CPU every 500 ms for the life of the pool (PLAN-ci-quick-cpu-scheduling 2.3). Unreferenced, so it can never keep the runner alive. */
function startCpuSampler(): {
  stop: () => { ticks: CpuTick[]; cores: number };
  idleCoreMs: (fromMs: number, toMs: number) => number | undefined;
} {
  const ticks: CpuTick[] = [];
  let cores = 0;
  const take = (): void => {
    const r = readCpuTick();
    if (r === undefined) return;
    ticks.push(r.tick);
    cores = r.cores;
  };
  take();
  const timer = setInterval(take, 500);
  timer.unref();
  return {
    stop: () => {
      clearInterval(timer);
      take();
      return { ticks, cores };
    },
    idleCoreMs: (fromMs, toMs) => idleCoreMsBetween(ticks, cores, fromMs, toMs),
  };
}

/** The /proc fields one busy-sampler tick reads per process: its process group, its parent and its CPU ticks, own and reaped children. */
function readProcGroups():
  | { ticks: Map<number, number>; group: Map<number, number>; parent: Map<number, number> }
  | undefined {
  let pids: string[];
  try {
    pids = fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d));
  } catch {
    return undefined;
  }
  const ticksOf = new Map<number, number>();
  const group = new Map<number, number>();
  const parent = new Map<number, number>();
  for (const pid of pids) {
    let stat: string;
    try {
      stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    } catch {
      continue; // exited between the listing and the read
    }
    // The comm field may hold spaces and parentheses, so the fields after it are split from the LAST ')'.
    const rest = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    // rest[0] is field 3 (state): ppid is field 4, pgrp is field 5, utime..cstime are fields 14-17.
    const pgrp = Number(rest[2]);
    const ticks = Number(rest[11]) + Number(rest[12]) + Number(rest[13]) + Number(rest[14]);
    if (!Number.isFinite(pgrp) || !Number.isFinite(ticks)) continue;
    ticksOf.set(Number(pid), ticks);
    group.set(Number(pid), pgrp);
    parent.set(Number(pid), Number(rest[1]));
  }
  return { ticks: ticksOf, group, parent };
}

/**
 * Each live elastic gate's own busy cores (W12, pool.ts releasedGrant), once a second, from /proc. Every gate leads its own process group (exec.ts LIVE), so its tree is every process in that group, plus every descendant of the leader that left the group while its parent chain is still alive (a tool that calls setsid or setpgid keeps that chain, review c428c052.1). A worker whose intermediate parent has exited is reparented to init or a subreaper, the chain walk stops at pid 1, and that worker is not counted: its gate's cores can be released while it still runs, a limit of this reader (review 2b62b14e.1). The counter per gate only ever grows: each tick adds, per process, the rise in its utime+stime+cutime+cstime since the last tick (a new process adds all of it), so a worker that exits takes nothing back. A child reaped inside the group is counted again in its reaper's cutime, which over-reads the gate as busy: the safe direction, since an over-read only keeps cores. Linux only; elsewhere the reader covers no window and nothing is released. Unreferenced, and it reads /proc only while an elastic gate is live.
 */
function startBusySampler(elasticIds: ReadonlySet<string>): {
  stop: () => void;
  busyCores: (id: string, fromMs: number, toMs: number) => number | undefined;
  /** The span of the sampler's own readings that `busyCores` answers a window from (its newest tick at or before each end), so a judge can measure the truth over the span the sampler actually saw. */
  coveredSpan: (
    id: string,
    fromMs: number,
    toMs: number
  ) => { from: number; to: number } | undefined;
} {
  let clkTck = 100;
  try {
    clkTck = Number(execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8' }).trim()) || 100;
  } catch {
    /* 100 is the Linux default */
  }
  const prev = new Map<number, number>();
  const series = new Map<string, { t: number; ms: number }[]>();
  const take = (): void => {
    const live = liveGates().filter((g) => elasticIds.has(g.id));
    if (live.length === 0) {
      prev.clear();
      return;
    }
    const snap = readProcGroups();
    if (snap === undefined) return;
    const t = Date.now();
    const rise = new Map<number, number>();
    const leaders = new Set(live.map((g) => g.pgid));
    // The gate a process belongs to: its own group when a gate leads it, else the first gate leader on its parent chain. The 64-hop bound only ends a walk over a racy read, it does not make the owner right: a cycle that runs out the bound reports no owner (review 2b62b14e.3).
    const ownerOf = (pid: number): number | undefined => {
      const grp = snap.group.get(pid);
      if (grp !== undefined && leaders.has(grp)) return grp;
      let at = snap.parent.get(pid);
      for (let hop = 0; at !== undefined && at > 1 && hop < 64; hop++) {
        if (leaders.has(at)) return at;
        at = snap.parent.get(at);
      }
      return undefined;
    };
    for (const [pid, ticks] of snap.ticks) {
      const owner = ownerOf(pid);
      if (owner === undefined) continue;
      rise.set(owner, (rise.get(owner) ?? 0) + Math.max(0, ticks - (prev.get(pid) ?? 0)));
    }
    prev.clear();
    for (const [pid, ticks] of snap.ticks) prev.set(pid, ticks);
    for (const g of live) {
      const s = series.get(g.id) ?? [];
      const last = s.at(-1)?.ms ?? 0;
      // The first tick of a gate has no previous reading of its processes, so it only anchors the series.
      s.push({ t, ms: s.length === 0 ? 0 : last + ((rise.get(g.pgid) ?? 0) * 1000) / clkTck });
      series.set(g.id, s);
    }
  };
  // The span of samples a window is read from, and the busy-ms per ms rate over that span. The newest reading at or before each end; a window whose start predates the series, or whose end is more than one tick and a half stale, is not covered. A window inside one tick reads the rate of the tick span that holds it.
  const cover = (
    id: string,
    fromMs: number,
    toMs: number
  ): { from: number; to: number; rate: number } | undefined => {
    const s = series.get(id);
    if (s === undefined) return undefined;
    const before = (at: number): { t: number; ms: number } | undefined => {
      let hit: { t: number; ms: number } | undefined;
      for (const p of s) if (p.t <= at) hit = p;
      return hit;
    };
    const a = before(fromMs);
    const b = before(toMs);
    if (a === undefined || b === undefined || toMs - b.t > 1500) return undefined;
    if (b.t <= a.t) {
      const next = s.find((p) => p.t > a.t);
      if (next === undefined) return undefined;
      return { from: a.t, to: next.t, rate: (next.ms - a.ms) / (next.t - a.t) };
    }
    return { from: a.t, to: b.t, rate: (b.ms - a.ms) / (b.t - a.t) };
  };
  const timer = setInterval(take, 1000);
  timer.unref();
  return {
    stop: () => clearInterval(timer),
    busyCores: (id, fromMs, toMs) => {
      const c = cover(id, fromMs, toMs);
      return c === undefined ? undefined : c.rate * (toMs - fromMs);
    },
    coveredSpan: (id, fromMs, toMs) => {
      const c = cover(id, fromMs, toMs);
      return c === undefined ? undefined : { from: c.from, to: c.to };
    },
  };
}

/** What a gate's /proc sampler capture says: peak summed RSS and the largest summed CPU any one tick saw. */
function readCapture(file: string, runId: string | undefined): { rssMb?: number; cpuMs?: number } {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf-8');
  } catch {
    return {};
  }
  let peakKb = 0;
  let peakTicks = 0;
  let clkTck = 100;
  let sampled = false;
  for (const line of text.split('\n')) {
    if (line === '') continue;
    let rec: {
      k?: string;
      run?: string;
      clk_tck?: number;
      p?: { rss_kb?: number; utime?: number; stime?: number; cutime?: number; cstime?: number }[];
    };
    try {
      rec = JSON.parse(line) as typeof rec;
    } catch {
      continue; // a torn last line from a sampler still writing
    }
    // A nested runner writes beside the outer one in the same directory, so only this run's lines count.
    if (runId !== undefined && rec.run !== runId) continue;
    if (rec.k === 'RUN' && typeof rec.clk_tck === 'number' && rec.clk_tck > 0) clkTck = rec.clk_tck;
    if (rec.k !== 'S' || !Array.isArray(rec.p)) continue;
    sampled = true;
    let kb = 0;
    let ticks = 0;
    // Summing cutime over the LIVE processes of one tick counts each reaped descendant once: it sits in its reaper's cutime and is no longer live itself. RSS double-counts shared pages, which errs conservative.
    for (const p of rec.p) {
      kb += p.rss_kb ?? 0;
      ticks += (p.utime ?? 0) + (p.stime ?? 0) + (p.cutime ?? 0) + (p.cstime ?? 0);
    }
    peakKb = Math.max(peakKb, kb);
    peakTicks = Math.max(peakTicks, ticks);
  }
  if (!sampled) return {};
  return {
    rssMb: peakKb > 0 ? Math.round(peakKb / 1024) : undefined,
    cpuMs: Math.round((peakTicks * 1000) / clkTck),
  };
}

/** The sampler's file name for a gate id; mirrors exec.ts. */
function captureFile(profileDir: string, id: string): string {
  return path.join(profileDir, `${id.replace(/[^A-Za-z0-9_.-]/g, '_')}.jsonl`);
}

/**
 * Fold each gate's sampler capture into its result: peak RSS, and the undercount cross-check of PLAN-ci-quick-cpu-scheduling 2.1. `times` sees only descendants the gate's shell reaped; the sampler sees whatever was alive under the gate at each tick, so a sampler total more than 20% above `times` means something escaped the reap, and the larger value stands.
 */
function applyCaptures(
  results: readonly GateResult[],
  profileDir: string | undefined,
  runId: string | undefined
): GateResult[] {
  if (profileDir === undefined) return [...results];
  return results.map((r) => {
    if (r.status === 'skipped') return r;
    const cap = readCapture(captureFile(profileDir, r.id), runId);
    const next: GateResult = { ...r };
    if (cap.rssMb !== undefined) next.rssMb = cap.rssMb;
    if (cap.cpuMs !== undefined) {
      if (r.cpuMs === undefined) next.cpuMs = cap.cpuMs;
      else if (cap.cpuMs > r.cpuMs * 1.2) {
        next.cpuMs = cap.cpuMs;
        next.undercount = true;
      }
    }
    return next;
  });
}

/** Poll for a non-empty file, up to `ms`; true when it appeared. */
async function fileAppears(file: string, ms: number): Promise<boolean> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      if (fs.readFileSync(file, 'utf8').trim() !== '') return true;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  return false;
}

/** A gate normally dies within well under a second of its runner being SIGKILLed; a host at load 15 has been seen to miss a fixed 3 s. The bound is generous on purpose: the control still fails when the gate truly survives, only later. It is a base: `loadScaledMs` stretches it with the host's load. */
const RUNNER_DEATH_BOUND_MS = 20_000;

/** The base of the watchdog on a spawned runner, and of the waits for its gate to come up. */
const RUNNER_WATCHDOG_MS = 30_000;

/** Ceiling on the load stretch, so a runaway load average cannot turn a hung runner into an hour-long wait. */
const LOAD_SCALE_MAX = 10;

/**
 * A wall-clock bound stretched by how oversubscribed the host is: `baseMs` on an idle machine, `baseMs * load1 / cores` when the one-minute load average exceeds the core count, capped at `LOAD_SCALE_MAX` times. A child runner is `node --import tsx` and its startup alone queues behind every runnable process, so at load 47 on 8 cores a fixed 30 s watchdog killed a healthy runner (2026-12-10: "still running after 30 s and was SIGKILLed", then "must exit 143, got null"). The controls keep their meaning: a runner that truly hangs still hits the stretched bound, only later. Pure so the selftest can drive it.
 */
export function loadScaledMs(baseMs: number, load1: number, cores: number): number {
  const ratio = cores > 0 && Number.isFinite(load1) ? load1 / cores : 1;
  return Math.round(baseMs * Math.min(LOAD_SCALE_MAX, Math.max(1, ratio)));
}

/** Poll until `pid` is gone; the elapsed ms when it went, or null when it was still alive at `boundMs`. */
export async function waitGone(
  pid: number,
  boundMs: number,
  alive: (pid: number) => boolean
): Promise<number | null> {
  const start = Date.now();
  while (Date.now() - start < boundMs) {
    if (!alive(pid)) return Date.now() - start;
    await new Promise((r) => setTimeout(r, 50));
  }
  return alive(pid) ? null : Date.now() - start;
}

/** SIGKILL the pid a planted gate wrote, so a broken check never leaves its plant running. */
function killPidFile(file: string): void {
  try {
    process.kill(Number(fs.readFileSync(file, 'utf8').trim()), 'SIGKILL');
  } catch {
    /* gone, or never written */
  }
}

const pidAlive = processAlive;

/** One row of a `--report-file`, as the selftest reads it back raw (no reader of the runner's own between the bytes and the assertion). */
interface ReportRow {
  t?: string;
  id?: string;
  status?: string;
  exitCode?: number | null;
  timedOutMs?: number;
  planned?: string[];
}

/** The rows of a `--report-file`; none when the file is absent or a line does not parse. */
function reportRows(file: string): ReportRow[] {
  try {
    return fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => JSON.parse(l) as ReportRow);
  } catch {
    return [];
  }
}

/**
 * THE KILL TIMER AND THE SIGNAL HANDLER, END TO END THROUGH A REAL RUNNER PROCESS (gate-timeout.ts, exec.ts LIVE, installSignalHandlers). Two runners are spawned on synthetic manifests, concurrently and started at the top of the selftest so their few seconds overlap the rest of it:
 *   - `--json --gate-timeout 1` over a passing gate and a gate that never exits: stdout must parse as ONE JSON document naming the hung gate in `timedOut`, the hung gate's process must be dead, and stderr (never stdout) must carry the start lines and the TIMED OUT line. Red before 2026-10-07: that runner waited on the hung gate forever and printed nothing about it.
 *   - a hung gate and SIGTERM to the runner alone: exit 143, stderr naming the gate still running, the gate's process dead, stdout empty. Red before 2026-10-07: exit 143 with the gate still alive and no line naming it.
 * Each case carries its control: the passing gate must be ok (a timer that kills everything also "names the hung gate"), and the gate must be ALIVE before the signal (or "dead after" proves nothing).
 */
async function runnerProcessSelftest(): Promise<{ assertions: number; failures: string[] }> {
  const failures: string[] = [];
  let assertions = 0;
  const require_ = (cond: boolean, message: string): void => {
    assertions += 1;
    if (!cond) failures.push(message);
  };
  if (process.platform === 'win32') return { assertions, failures };
  // Sampled on each use, and the larger of the one- and five-minute averages: the one-minute reading lags a load that is climbing.
  const scaled = (baseMs: number): number =>
    loadScaledMs(
      baseMs,
      Math.max(os.loadavg()[0] ?? 0, os.loadavg()[1] ?? 0),
      os.availableParallelism()
    );
  const watchdogMs = scaled(RUNNER_WATCHDOG_MS);
  const deathBoundMs = scaled(RUNNER_DEATH_BOUND_MS);
  require_(
    loadScaledMs(30_000, 3, 8) === 30_000 &&
      loadScaledMs(30_000, 47, 8) === 176_250 &&
      loadScaledMs(30_000, 4_000, 8) === 30_000 * LOAD_SCALE_MAX &&
      loadScaledMs(30_000, Number.NaN, 8) === 30_000,
    'CONTROL loadScaledMs: an idle host keeps the base, load 47 on 8 cores stretches it 5.875x, a runaway load stops at the cap, and an unreadable load keeps the base'
  );
  // A DEAD GATE THAT STILL ANSWERS kill(pid, 0). An exited child stays a zombie until its parent waits, and an orphaned gate's parent is whatever subreaper sits above the runner (the pins transaction's agent harness waits about once a second). Here node is that parent: the child exits, the event loop is held until the child has exited (polled through /proc on Linux, a fixed 300 ms pause elsewhere) so nothing reaps it, and the control line proves the plain probe would have called it alive. Red before processAlive: the timed-out gate check failed with "must be dead" under a lazy reaper while passing under an init that reaps at once.
  const zombie = spawn('true', [], { stdio: 'ignore' });
  const zPid = zombie.pid ?? Number.NaN;
  // Hold the event loop until the child has exited (state Z, or gone on Linux), with a generous bound for a loaded machine; elsewhere a fixed pause.
  const sleep = (ms: number): void => {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  };
  if (process.platform === 'linux') {
    for (let waited = 0; waited < 10_000; waited += 20) {
      let st = '';
      try {
        const stat = fs.readFileSync(`/proc/${zPid}/stat`, 'utf8');
        st = stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3);
      } catch {
        break;
      }
      if (st === 'Z') break;
      sleep(20);
    }
  } else {
    sleep(300);
  }
  let plainProbeSeesIt = false;
  try {
    process.kill(zPid, 0);
    plainProbeSeesIt = true;
  } catch {
    plainProbeSeesIt = false;
  }
  require_(
    plainProbeSeesIt,
    'CONTROL: an exited, unreaped child must still answer kill(pid, 0), or the zombie case below proves nothing'
  );
  require_(!processAlive(zPid), 'processAlive must call an exited, unreaped child (a zombie) dead');
  require_(processAlive(process.pid), 'processAlive must call a running process alive');
  require_(!processAlive(Number.NaN), 'processAlive must refuse a pid that is not a number');
  // D3 (PLAN-two-track-merge-dev C1): a gate off the critical path launches niced, a pinned one at base priority.
  const offPath = gateSpawnArgv('true', true, false);
  const onPath = gateSpawnArgv('true', true, true);
  require_(
    offPath.cmd === 'nice' &&
      offPath.args.slice(0, 3).join(' ') === `-n ${NONCRITICAL_NICE} bash` &&
      offPath.niceness === NONCRITICAL_NICE,
    `a non-pinned gate's argv must carry the nice prefix, got ${offPath.cmd} ${offPath.args.slice(0, 3).join(' ')}`
  );
  require_(
    onPath.cmd === 'bash' &&
      onPath.niceness === 0 &&
      gateSpawnArgv('true', true, undefined).cmd === 'bash' &&
      gateSpawnArgv('true', false, false).cmd === 'bash',
    'CONTROL: a pinned gate, a run with ranking off and an unwrapped spawn keep base priority'
  );
  require_(
    criticalOf({ on: true, order: { pinned: new Set(['a']) } }, 'a') === true &&
      criticalOf({ on: true, order: { pinned: new Set(['a']) } }, 'b') === false &&
      criticalOf({ on: false }, 'a') === undefined &&
      criticalOf(undefined, 'a') === undefined,
    'criticalOf: pinned is critical, unpinned is not, ranking off decides nothing'
  );
  const niceSpec = {
    id: 'selftest:nice',
    run: 'nice',
    heavy: false,
    needs: [],
  } as unknown as GateSpec;
  const [base, niced] = await Promise.all([
    execGate(niceSpec, { cwd: REPO_ROOT, mergeOutput: false, critical: true }),
    execGate(niceSpec, { cwd: REPO_ROOT, mergeOutput: false, critical: false }),
  ]);
  // The kernel clamps nice at 19, so under an already-niced runner (ci:quick runs its gates, this selftest among them, below the critical path) the step is what is left above the runner's own level.
  const baseNice = Number(base.stdout.trim());
  require_(
    Number(niced.stdout.trim()) - baseNice === Math.min(NONCRITICAL_NICE, 19 - baseNice) &&
      niced.niceness === NONCRITICAL_NICE &&
      base.niceness === 0,
    `a non-critical gate must run min(${NONCRITICAL_NICE}, 19 - the critical gate's level) nice levels below a critical one, got ${base.stdout.trim()} and ${niced.stdout.trim()}`
  );
  require_(
    psFailureState({ status: 1, stdout: '', stderr: '' }) === 'Z',
    "psFailureState: ps's quiet exit 1 means no such process, so the pid is gone"
  );
  require_(
    psFailureState({ status: 1, stdout: '', stderr: 'ps: illegal option -- o' }) === '',
    'psFailureState: a ps that complains on stderr is broken and must leave the pid alive'
  );
  require_(
    psFailureState({ status: 2, stdout: '', stderr: '' }) === '',
    'psFailureState: exit 2 is a usage error, not a missing pid'
  );
  require_(
    psFailureState({
      status: 1,
      stdout: Buffer.from(''),
      stderr: Buffer.from('ps: bad option'),
    }) === '',
    'psFailureState: a message on stderr that arrives as a Buffer leaves the pid alive'
  );
  // Of the cases above, the exit-1-with-stderr, exit-2 and Buffer-stderr ones fail against a check that reads any numeric status as gone. The two that follow (no status at all) pass either way; they pin the contract against a rewrite that treats every error as a missing pid.
  require_(
    psFailureState({ code: 'ENOENT' }) === '',
    'psFailureState: a ps that cannot be spawned must leave the pid alive'
  );
  require_(
    psFailureState({ status: null, signal: 'SIGKILL' }) === '',
    'psFailureState: a ps killed by a signal must leave the pid alive'
  );
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-kill-'));
  const env = { ...process.env };
  delete env.CI_RUNNER_CACHE;
  delete env.CI_RUNNER_MANIFEST;
  delete env.REDIACC_GATE_LEDGER_DIR;
  const runner = (
    manifest: object[],
    name: string,
    extra: string[],
    pidFile: string
  ): {
    child: ReturnType<typeof spawn>;
    done: Promise<{ code: number | null; out: string; err: string }>;
  } => {
    const file = path.join(dir, `${name}.json`);
    fs.writeFileSync(file, JSON.stringify(manifest));
    const child = spawn(
      process.execPath,
      [
        '--import',
        'tsx',
        path.join(REPO_ROOT, 'scripts/ci-runner/run.ts'),
        '--manifest',
        file,
        '--jobs',
        '1',
        '--sched',
        'slots',
        ...extra,
      ],
      { cwd: REPO_ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const out: string[] = [];
    const err: string[] = [];
    child.stdout?.on('data', (c: Buffer) => out.push(c.toString()));
    child.stderr?.on('data', (c: Buffer) => err.push(c.toString()));
    // A WATCHDOG ON THE CHECK ITSELF: with the timer or the handler broken, this runner would wait on its hung gate forever and the selftest with it. 30 s, stretched by host load (`loadScaledMs`), is far past both cases' few seconds; on expiry the runner and the planted gate are SIGKILLed and the case fails by name.
    const done = new Promise<{ code: number | null; out: string; err: string }>((resolve) => {
      const startedAt = Date.now();
      let dog: ReturnType<typeof setTimeout>;
      // The load is sampled again at each expiry, never only at spawn: the three runners and the rest of the host's work raise it after the first reading (2026-12-16: a bound of 42 s sampled at spawn killed a healthy runner inside a full ci:quick). The bound only ever grows, so the stretch cannot shorten a wait already begun.
      let largest = watchdogMs;
      const bound = (): number => {
        largest = Math.max(largest, scaled(RUNNER_WATCHDOG_MS));
        return largest;
      };
      const arm = (): void => {
        dog = setTimeout(
          () => {
            if (Date.now() - startedAt < bound()) {
              arm();
              return;
            }
            failures.push(
              `${name}: the runner was still running after ${Math.round((Date.now() - startedAt) / 1000)} s and was SIGKILLed`
            );
            child.kill('SIGKILL');
            killPidFile(pidFile);
          },
          Math.max(1, bound() - (Date.now() - startedAt))
        );
      };
      arm();
      child.on('close', (code) => {
        clearTimeout(dog);
        resolve({ code, out: out.join(''), err: err.join('') });
      });
    });
    return { child, done };
  };
  const hang = (pidFile: string): string => `echo $BASHPID > ${pidFile}; exec tail -f /dev/null`;

  try {
    const tPid = path.join(dir, 'timeout.pid');
    const timed = runner(
      [
        { id: 'selftest:e2e-pass', run: 'echo e2e-pass', gate: true },
        // A gate reading stdin must still see EOF at once (stdin is /dev/null), so the runner-death watch never rides on stdin; on a pipe this gate would hang and join `timedOut`.
        { id: 'selftest:e2e-stdin', run: 'cat; echo e2e-stdin-eof', gate: true },
        { id: 'selftest:e2e-hang', run: hang(tPid), gate: true },
      ],
      'timeout',
      ['--json', '--gate-timeout', '1', '--report-file', path.join(dir, 'timeout.report.jsonl')],
      tPid
    );
    const sPid = path.join(dir, 'signal.pid');
    const signalled = runner(
      [{ id: 'selftest:e2e-sig', run: hang(sPid), gate: true }],
      'signal',
      ['--json'],
      sPid
    );
    // SIGKILL TO THE RUNNER: no handler can run, so only the gate's own wrapper can notice (exec.ts RUSAGE_WRAPPER's watch on fd 4). Red before 2026-10-07's fix: the gate, in its own process group, outlived the runner indefinitely.
    const kPid = path.join(dir, 'sigkill.pid');
    // THE INCREMENTAL REPORT UNDER THE SAME KILL (big-batch landing, G1): a passing and a failing gate settle before the hung one starts (--jobs 1 runs them in manifest order), so `--report-file` must already hold both when the runner dies with no chance to write anything.
    const kReport = path.join(dir, 'sigkill.report.jsonl');
    const killed9 = runner(
      [
        { id: 'selftest:e2e-kill9-done', run: 'echo done-before-the-kill', gate: true },
        {
          id: 'selftest:e2e-kill9-red',
          run: 'echo "check-x: FINDING selftest-kill9-key"; exit 1',
          gate: true,
        },
        { id: 'selftest:e2e-kill9', run: hang(kPid), gate: true },
      ],
      'sigkill',
      ['--json', '--report-file', kReport],
      kPid
    );
    const up = await fileAppears(sPid, scaled(RUNNER_WATCHDOG_MS));
    const sigGate = up ? Number(fs.readFileSync(sPid, 'utf8').trim()) : Number.NaN;
    require_(
      up && pidAlive(sigGate),
      'CONTROL: the signalled runner\'s gate must be running before the SIGTERM, or "dead after" proves nothing'
    );
    signalled.child.kill('SIGTERM');

    const kUp = await fileAppears(kPid, scaled(RUNNER_WATCHDOG_MS));
    const kGate = kUp ? Number(fs.readFileSync(kPid, 'utf8').trim()) : Number.NaN;
    require_(
      kUp && pidAlive(kGate),
      'CONTROL: the SIGKILLed runner\'s gate must be running before the kill, or "dead after" proves nothing'
    );
    killed9.child.kill('SIGKILL');
    await killed9.done;
    {
      const rows = reportRows(kReport);
      const gateRow = (id: string): ReportRow | undefined =>
        rows.find((r) => r.t === 'gate' && r.id === id);
      require_(
        rows[0]?.t === 'run' &&
          JSON.stringify(rows[0].planned) ===
            '["selftest:e2e-kill9-done","selftest:e2e-kill9-red","selftest:e2e-kill9"]',
        `--report-file must open with a run row naming every planned gate, got ${JSON.stringify(rows[0] ?? null)}`
      );
      require_(
        gateRow('selftest:e2e-kill9-done')?.status === 'ok' &&
          gateRow('selftest:e2e-kill9-red')?.status === 'fail' &&
          gateRow('selftest:e2e-kill9-red')?.exitCode === 1,
        `a SIGKILLed runner must leave its finished gates in --report-file, got ${JSON.stringify(rows)}`
      );
      require_(
        gateRow('selftest:e2e-kill9') === undefined && !rows.some((r) => r.t === 'end'),
        'the gate still running at the kill has no row and the run has no end row: unfinished reads UNJUDGED, never red'
      );
    }
    const goneAfter = await waitGone(kGate, deathBoundMs, pidAlive);
    require_(
      Number.isInteger(kGate) && goneAfter !== null,
      `a gate must die within ${deathBoundMs / 1000} s of its runner being SIGKILLed (it normally takes well under 1 s; the bound only absorbs host load), pid ${kGate} was still alive after ${deathBoundMs} ms`
    );
    // THE PLANT: a gate that survives its runner (here a process in its own session, outside the watcher's group) must make waitGone report null, or the control above could never go red. Short bound; the plant is killed at once.
    const survivor = spawn('tail', ['-f', '/dev/null'], { stdio: 'ignore', detached: true });
    // Node reports a failed spawn (ENOENT for a missing `tail`) asynchronously, as an 'error' event; wait for 'spawn' or 'error' before reading the outcome, or the message below would always say "nothing". The listener also keeps a missing binary from aborting the selftest as an unhandled event.
    const survivorSpawnError = await new Promise<Error | null>((resolve) => {
      survivor.once('error', (e) => resolve(e));
      survivor.once('spawn', () => resolve(null));
    });
    require_(
      survivorSpawnError === null && survivor.pid !== undefined,
      `CONTROL: the plant needs the tail binary, spawn said ${String(survivorSpawnError ?? 'nothing')}`
    );
    const survivorPid = survivor.pid ?? Number.NaN;
    const survivorGone = await waitGone(survivorPid, 600, pidAlive);
    require_(
      survivorGone === null,
      `CONTROL: waitGone must report null for a gate that survives (plant pid ${survivorPid}), got ${survivorGone}`
    );
    try {
      survivor.kill('SIGKILL');
    } catch {
      /* gone */
    }
    killPidFile(kPid);

    const [t, sig] = await Promise.all([timed.done, signalled.done]);
    let doc: { timedOut?: unknown; gates?: { id: string; status: string; timedOutMs?: number }[] } =
      {};
    try {
      doc = JSON.parse(t.out);
    } catch {
      doc = {};
    }
    require_(
      JSON.stringify(doc.timedOut) === '["selftest:e2e-hang"]',
      `--json stdout must be ONE JSON document naming the hung gate in timedOut, got ${JSON.stringify(t.out.slice(0, 200))}`
    );
    require_(
      doc.gates?.find((g) => g.id === 'selftest:e2e-hang')?.timedOutMs === 1000,
      'the hung gate must carry timedOutMs = its 1 s limit'
    );
    require_(
      doc.gates?.find((g) => g.id === 'selftest:e2e-pass')?.status === 'ok' &&
        doc.gates?.find((g) => g.id === 'selftest:e2e-stdin')?.status === 'ok',
      'CONTROL: the passing and the stdin-reading gates must stay ok under the same timer, or the timer (or the runner-death watch) kills everything'
    );
    const tGate = Number(fs.readFileSync(tPid, 'utf8').trim());
    require_(
      Number.isInteger(tGate) && !pidAlive(tGate),
      `the timed-out gate (pid ${tGate}) must be dead`
    );
    require_(
      /^ {2}\.\. {4}selftest:e2e-hang +started at /m.test(t.err) &&
        t.err.includes('selftest:e2e-hang TIMED OUT after'),
      `--json must put the start lines and the TIMED OUT line on stderr, never stdout; stderr was ${JSON.stringify(t.err.slice(0, 400))}`
    );
    require_(t.code === 1, `a run with a timed-out gate must exit 1, got ${t.code}`);
    {
      const rows = reportRows(path.join(dir, 'timeout.report.jsonl'));
      const end = rows.find((r) => r.t === 'end');
      require_(
        rows.filter((r) => r.t === 'gate').length === 3 &&
          rows.find((r) => r.id === 'selftest:e2e-hang')?.timedOutMs === 1000 &&
          end?.exitCode === 1 &&
          rows.indexOf(end) === rows.length - 1,
        `CONTROL: a run that finishes writes every gate row and closes with an end row carrying its exit code, got ${JSON.stringify(rows)}`
      );
    }

    require_(sig.code === 143, `SIGTERM to the runner must exit 143, got ${sig.code}`);
    require_(
      /received SIGTERM with 1 gate\(s\) still running: selftest:e2e-sig \(/.test(sig.err),
      `the SIGTERM line must name the gate still running, stderr was ${JSON.stringify(sig.err.slice(0, 400))}`
    );
    // The handler exits only after the group is gone or SIGKILLed, so a short wait is only for the kernel to reap.
    await new Promise((r) => setTimeout(r, 200));
    require_(
      Number.isInteger(sigGate) && !pidAlive(sigGate),
      `SIGTERM to the runner must kill its gate's process group, pid ${sigGate} is still alive`
    );
    require_(sig.out === '', 'a runner stopped by a signal must write no --json document');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { assertions, failures };
}

const SELFTEST_OUT = 'ci-runner-selftest-stdout-marker';
const SELFTEST_ERR = 'ci-runner-selftest-stderr-marker';

/**
 * THE HEAVY-LOCK WAIT IS NOT THE GATE'S RUN (gate-timeout.ts HEAVY_LOCK_WAIT_MS), driven through the real core_lease.py over a temp pool, with the lock held by a core_lease of another checkout (a temp directory). Three cases, each red without the handshake: a long wait before a short run passes inside its kill timer (red: the timer counted the wait and killed it); a run past the timer after the lock is taken still times out, counted from the lock; and a wait past its own bound is BLOCKED with the holder named (red: exit 75 read as a FAIL, or a TIMED OUT).
 */
async function heavyLockTimerSelftest(
  wrapOpts: { cwd: string; mergeOutput: boolean },
  require_: (cond: boolean, message: string) => void
): Promise<void> {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-heavy-'));
  const pool = path.join(base, 'pool');
  const other = path.join(base, 'other-checkout');
  fs.mkdirSync(other);
  const coreLease = path.join(REPO_ROOT, '.ci/rediacc_ci/core_lease.py');
  const poolEnv = `REDIACC_CORE_LEASE_DIR=${pool} REDIACC_CORE_LEASE_TOKENS=4`;
  const heavyGate = (id: string, body: string): GateSpec =>
    syntheticSpec(id, `${poolEnv} python3 ${coreLease} heavy-lock -- ${body}`);
  const hold = async (seconds: number): Promise<ReturnType<typeof spawn>> => {
    const env: NodeJS.ProcessEnv = { ...process.env, REDIACC_CORE_LEASE_DIR: pool };
    delete env[HEAVY_WAIT_ENV];
    fs.rmSync(path.join(pool, 'heavy.owner'), { force: true });
    const holder = spawn('python3', [coreLease, 'heavy-lock', '--', 'sleep', String(seconds)], {
      cwd: other,
      env,
      stdio: 'ignore',
    });
    // The handshake: the owner file names the holder's own pid once the lock is taken, so that file (not a timer) is the proof the holder holds it. The bound is only a generous backstop against a hung holder, and a holder that exits first fails at once.
    const deadline = Date.now() + 120_000;
    const owned = (): boolean => {
      try {
        return (
          JSON.parse(fs.readFileSync(path.join(pool, 'heavy.owner'), 'utf8')).pid === holder.pid
        );
      } catch {
        return false;
      }
    };
    while (!owned()) {
      if (holder.exitCode !== null)
        throw new Error('heavy-lock selftest: the holder exited before it took the lock');
      if (Date.now() >= deadline)
        throw new Error('heavy-lock selftest: the holder never took the lock');
      await new Promise((r) => setTimeout(r, 20));
    }
    return holder;
  };
  // The pure lookups, each case red without its branch: a quoted prefix, the env, the unknown-root and dead-pid holders.
  const none: NodeJS.ProcessEnv = { XDG_RUNTIME_DIR: path.join(base, 'no-runtime') };
  require_(
    heavyLeaseDir('REDIACC_CORE_LEASE_DIR=/p/a x', none) === '/p/a' &&
      heavyLeaseDir('REDIACC_CORE_LEASE_DIR="/p/b c" x', none) === '/p/b c' &&
      heavyLeaseDir("REDIACC_CORE_LEASE_DIR='/p/d' x", none) === '/p/d' &&
      heavyLeaseDir('x', { ...none, REDIACC_CORE_LEASE_DIR: '/p/env' }) === '/p/env' &&
      heavyLeaseDir('REDIACC_CORE_LEASE_DIR=/p/a x', { REDIACC_CORE_LEASE_DIR: '/p/env' }) ===
        '/p/a' &&
      heavyLeaseDir('x', none).includes('rediacc-cores'),
    'CONTROL: heavyLeaseDir must take the gate prefix (quotes stripped) before the env, and end in a rediacc-cores directory'
  );
  const rt = path.join(base, 'rt');
  fs.mkdirSync(path.join(rt, 'rediacc-cores'), { recursive: true });
  require_(
    heavyLeaseDir('x', { XDG_RUNTIME_DIR: rt }) === path.join(rt, 'rediacc-cores'),
    'CONTROL: heavyLeaseDir must use an existing $XDG_RUNTIME_DIR/rediacc-cores'
  );
  const ownerDir = path.join(base, 'owner');
  fs.mkdirSync(ownerDir);
  require_(heavyHolder(ownerDir) === undefined, 'CONTROL: no heavy.owner file is no holder');
  fs.writeFileSync(
    path.join(ownerDir, 'heavy.owner'),
    JSON.stringify({ root: '/r', pid: 2 ** 22 + 12345 })
  );
  require_(heavyHolder(ownerDir) === undefined, 'CONTROL: a dead pid is no holder');
  fs.writeFileSync(path.join(ownerDir, 'heavy.owner'), JSON.stringify({ pid: process.pid }));
  const noRoot = heavyHolder(ownerDir) ?? '';
  require_(
    noRoot.startsWith('an unknown checkout (pid ') && !noRoot.includes('undefined'),
    `CONTROL: an owner file without a root must read 'an unknown checkout', got ${noRoot}`
  );
  fs.writeFileSync(
    path.join(ownerDir, 'heavy.owner'),
    JSON.stringify({ root: '/r', pid: process.pid })
  );
  require_(
    (heavyHolder(ownerDir) ?? '').startsWith(`/r (pid ${process.pid}`),
    'CONTROL: a live owner names its checkout and pid'
  );
  try {
    // The holder stays until the contender has printed enough notices to have waited past its own timer; nothing here races a wall-clock lease against how fast the contender starts on a loaded host.
    const first = await hold(600);
    const notices: string[] = [];
    const waited = await execGate(heavyGate('selftest:heavy-wait-then-short', 'sleep 0.2'), {
      ...wrapOpts,
      timeoutMs: 1_000,
      heavyWaitMs: 120_000,
      heavyNoticeMs: 400,
      heavyNotice: (l) => {
        notices.push(l);
        if (notices.length === 5) first.kill('SIGKILL');
      },
    });
    // Only the five up to the kill: after it the gate's own core_lease takes the lock, and a notice that fires before its acquired line is read rightly names that new owner, which a loaded host showed (2026-12-24).
    require_(
      notices.length >= 5 &&
        notices
          .slice(0, 5)
          .every(
            (l) =>
              l.includes('selftest:heavy-wait-then-short') &&
              l.includes(`held by ${other} (pid ${first.pid}`) &&
              /\d+s so far/.test(l)
          ),
      `CONTROL: a gate queued for the heavy lock with a 0.4 s notice interval must print at least two lines naming the gate, the holder (checkout and pid) and the wait so far, got ${JSON.stringify(notices)}`
    );
    require_(
      waited.code === 0 && waited.timedOutMs === undefined && (waited.lockWaitMs ?? 0) > 1_000,
      `a heavy gate that waits past its 1 s timer for the lock and then runs 0.2 s must pass inside that timer, got code ${waited.code}, timedOutMs ${waited.timedOutMs}, lockWaitMs ${waited.lockWaitMs}: ${waited.stderr.trim()}`
    );
    const long = await execGate(heavyGate('selftest:heavy-run-too-long', 'sleep 15'), {
      ...wrapOpts,
      timeoutMs: 800,
      heavyWaitMs: 15_000,
    });
    require_(
      long.timedOutMs === 800 &&
        long.code === null &&
        long.lockWaitMs !== undefined &&
        long.stderr.includes('counted from the heavy lock'),
      `CONTROL: a heavy gate whose run passes its timer after the lock is taken must still time out, got timedOutMs ${long.timedOutMs}, code ${long.code}, lockWaitMs ${long.lockWaitMs}`
    );
    const second = await hold(600);
    const starved = await execGate(heavyGate('selftest:heavy-wait-over', 'true'), {
      ...wrapOpts,
      timeoutMs: 15_000,
      heavyWaitMs: 600,
    });
    second.kill('SIGKILL');
    require_(
      starved.code === 77 &&
        starved.timedOutMs === undefined &&
        starved.stderr.includes(`for the heavy lock held by ${other} (pid ${second.pid})`) &&
        starved.stderr.includes('not a verdict on the code'),
      `a heavy-lock wait past its own bound must be BLOCKED (77) naming the holder, never a FAIL or a TIMED OUT; got code ${starved.code}, timedOutMs ${starved.timedOutMs}: ${starved.stderr.trim()}`
    );
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

/** A gate's `pytest-red:` lines reach the runner's stderr while the gate still runs (exec.ts `liveLines`), through real gate processes. The fake check ends green only once it sees the flag file the sink writes, so a line held until the gate ends reds it without any clock deciding the order. */
async function liveLineSelftest(require_: (cond: boolean, message: string) => void): Promise<void> {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-live-'));
  const seen = path.join(base, 'seen');
  const run = async (id: string, body: string, mergeOutput = false) => {
    const passed: string[] = [];
    const out = await execGate(syntheticSpec(id, body), {
      cwd: REPO_ROOT,
      mergeOutput,
      passLine: (line) => {
        passed.push(line);
        if (line.includes('a::b')) fs.writeFileSync(seen, '');
      },
    });
    return { passed, out };
  };
  try {
    const early = await run(
      'selftest:live',
      `echo 'pytest-red: a::b'; echo 'held line'; echo ' pytest-red: indented'; for i in $(seq 200); do [ -e '${seen}' ] && exit 0; sleep 0.05; done; exit 1`
    );
    require_(
      early.out.code === 0 && early.passed.join('') === '  selftest:live pytest-red: a::b\n',
      `a pytest-red line must reach the runner's stderr before its check ends, and no other line may, got exit ${early.out.code} and ${JSON.stringify(early.passed)}`
    );
    require_(
      early.out.stdout === 'pytest-red: a::b\nheld line\n pytest-red: indented\n',
      `CONTROL: the held output must keep every line, the passed one too, got ${JSON.stringify(early.out.stdout)}`
    );
    const split = await run(
      'selftest:live-split',
      "printf 'pytest-red: sp' >&2; sleep 0.3; printf 'lit::x\\npytest-red: unended' >&2"
    );
    require_(
      split.passed.join('') === '  selftest:live-split pytest-red: split::x\n' &&
        split.out.stderr === 'pytest-red: split::x\npytest-red: unended',
      `a line split over two chunks must be passed once and whole, and an unended one held, got ${JSON.stringify(split.passed)}`
    );
    const many = await run(
      'selftest:live-many',
      'for i in $(seq 40); do echo "pytest-red: o$i"; echo "pytest-red: e$i" >&2; done',
      true
    );
    require_(
      many.passed.length === 60 && many.out.stdout.split('\n').length === 81,
      `at most 60 lines of one check are passed through, both streams together, and all are held, got ${many.passed.length}`
    );
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
}

/** The receipt's `pytestScope` (pytestScopeOf): read from the judged tree's scope record for a run of the suite, kept from the origin receipt for a carried verdict, and never 'full' for want of evidence. */
function pytestScopeSelftest(require_: (cond: boolean, message: string) => void): void {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-scope-'));
  const file = path.join(root, '.ci', 'cache', 'quality-pytest', 'scope.json');
  const id = 'check:ci-pytest';
  const gate = (status: string) => [{ id, status }];
  const of = (over: Partial<Parameters<typeof pytestScopeOf>[0]> = {}) =>
    pytestScopeOf({
      root,
      results: gate('ok'),
      carry: new Map(),
      priors: [],
      salt: 's',
      warned: new Map(),
      ...over,
    });
  const expect = (got: unknown, want: unknown, what: string): void => {
    require_(got === want, `pytestScope: ${what} must give ${String(want)}, got ${String(got)}`);
  };
  try {
    expect(of(), 'unknown', 'a missing scope record');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    for (const text of ['not json', 'null', '{"pytestScope": "partial"}', '{}']) {
      fs.writeFileSync(file, text);
      expect(of(), 'unknown', `the scope record ${text}`);
    }
    fs.writeFileSync(file, '{"pytestScope": "impact"}');
    expect(of(), 'impact', 'a green run over an impact record');
    fs.writeFileSync(file, '{"pytestScope": "full"}');
    expect(of(), 'full', 'a green run over a full record');
    // A record on disk says nothing about a suite that did not end green: it may be an earlier run's.
    for (const status of ['fail', 'blocked'])
      expect(of({ results: gate(status) }), 'unknown', `a ${status} run beside a full record`);
    expect(of({ warned: new Map([[id, 'x']]) }), 'unknown', 'a softened red');
    expect(of({ results: gate('skipped') }), undefined, 'a suite that was never launched');
    expect(of({ results: [] }), undefined, 'a run without the suite');
    const carry = new Map<string, PriorGate>([
      [id, { carriedFrom: { headTree: 'TA', head: 'c', finishedAt: '' } } as PriorGate],
    ]);
    const origin = (pytestScope?: string, headTree = 'TA', saltHash = 's') =>
      ({ schema: SCHEMA, whole: true, headTree, saltHash, pytestScope }) as unknown as PriorReceipt;
    const carriedOf = (priors: PriorReceipt[]) => of({ results: [], carry, priors });
    expect(carriedOf([origin('full', 'TB'), origin('impact')]), 'impact', 'a carried verdict');
    expect(carriedOf([origin()]), 'unknown', 'a carry from a receipt without the field');
    expect(carriedOf([origin('full', 'TB')]), 'unknown', 'a carry whose origin is not held');
    expect(carriedOf([origin('full', 'TA', 'other')]), 'unknown', 'an origin under another salt');
    // THE TWO OTHER WRITES of a receipt: a `--only` merge of a dropped suite and an advance that re-ran it record it anew; one that did not run it keeps the field.
    const held = {
      whole: true,
      headTree: 't',
      droppedTouched: [{ id }],
      exitCode: 0,
      gates: {},
      pytestScope: 'impact',
    } as unknown as Receipt;
    const onlyRun: OnlyRun = {
      tree: 't',
      ids: [id],
      results: gate('ok'),
      findings: {},
      finishedAt: 'now',
      judgedRoot: '/r',
      stable: true,
    };
    const merged = (pytestScope?: PytestScope) =>
      mergeDroppedVerified(held, { ...onlyRun, pytestScope }).merged?.pytestScope;
    expect(merged('full'), 'full', 'a merged run of the suite');
    expect(merged(), 'impact', 'a merge without the suite');
    const step = { from: 't', to: 'u', paths: [], gates: {}, findings: {}, finishedAt: 'now' };
    const advanced = (pytestScope?: PytestScope) =>
      advancedReceipt(held, [], {}, 'u', step, pytestScope).pytestScope;
    expect(advanced('full'), 'full', 'an advance that re-ran the suite');
    expect(advanced(), 'impact', 'an advance without the suite');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

function syntheticSpec(id: string, run: string, needs?: string[]): GateSpec {
  return {
    id,
    run,
    gate: true,
    needs,
    leaves: [],
    ci: {
      kind: 'local-only',
      blocker: 'BLOCKER: synthetic --selftest fixture, never part of the real gate set',
    },
  };
}

/** The most the hand-kept selftest sum ever printed before every require_ counted; the real count must stay above it. */
const SELFTEST_ASSERTION_FLOOR = 413;
/** Floor for selftest()'s own require_ calls alone, well under the 188 counted when it was set, so a legitimate removal does not trip it. */
const SELFTEST_REQUIRE_FLOOR = 150;

/**
 * THE SUB-SELFTESTS RUN IN CHILD RUNNERS beside the rest of `--selftest` (worklist #59130058), one child per group (`run.ts --selftest-part <result.json> <part,...>`). Two kinds left the parent. The git-fixture ones build throwaway repositories with synchronous git spawns: about 12 s of a 30 s selftest at load 25, during which this process could run nothing else. The real-clock ones (the heavy-lock timer, core release with the busy sampler, the reclaim loop) spend about 12 s waiting on timers and child processes, and they keep a process whose event loop nothing else blocks, so a synchronous spawn elsewhere cannot stretch one of their timers. Each part returns its failures and its assertion count; the names prefix their failures as they did in-process.
 */
const SELFTEST_PARTS = [
  'incremental',
  'quick-clone',
  'narrow-record',
  'account-unit-carry',
  'heavy-lock',
  'core-release',
  'reclaim-loop',
  'first-phase',
] as const;
type SelftestPartName = (typeof SELFTEST_PARTS)[number];

/** The child groups. The heavy-lock timer drives a POSIX shell and core_lease.py and never ran on Windows, so it is neither started nor expected there. */
export function selftestPartGroups(platform: NodeJS.Platform): SelftestPartName[][] {
  return [
    ['incremental', 'quick-clone', 'narrow-record', 'account-unit-carry'],
    ...(platform === 'win32' ? [] : [['heavy-lock'] as SelftestPartName[]]),
    ['core-release', 'reclaim-loop', 'first-phase'],
  ];
}

const SELFTEST_PART_RUNS: Record<
  SelftestPartName,
  () => Promise<{ failures: string[]; assertions: number }>
> = {
  incremental: async () => incrementalSelftest(os.tmpdir()),
  'quick-clone': () => quickCloneSelftest(os.tmpdir()),
  'narrow-record': async () => narrowRecordSelftest(os.tmpdir()),
  'account-unit-carry': async () => {
    const r = accountUnitCarryCounted();
    return {
      failures: r.failures === 0 ? [] : ['its selftest failed (FAIL lines above)'],
      assertions: r.assertions,
    };
  },
  'heavy-lock': async () => {
    const failures: string[] = [];
    let assertions = 0;
    await heavyLockTimerSelftest({ cwd: REPO_ROOT, mergeOutput: false }, (ok, message) => {
      assertions++;
      if (!ok) failures.push(message);
    });
    return { failures, assertions };
  },
  // CORE RELEASE (W12, pool.ts releasedGrant): an elastic gate granted 18 of 24 cores whose workers drop to 4 busy gives cores back, and a queued 15-core gate starts BEFORE it ends; a gate whose workers stay busy keeps its grant, and so does one the reader cannot see. One assertion, as in-process.
  'core-release': async () => {
    const failures = [...(await coreReleaseSelftest()), ...(await busySamplerSelftest())];
    return {
      failures: failures.length === 0 ? [] : [failures.join('\n')],
      assertions: 1,
    };
  },
  // The borrow through the real pool loop, and the reading (both in sim.ts, so they run with the scheduler's other cases). One assertion, plus one per failure, as in-process.
  'reclaim-loop': async () => {
    const failures = await reclaimLoopSelftest();
    return { failures, assertions: Math.max(1, failures.length) };
  },
  'first-phase': () => firstPhaseSelftest(),
};

/** The child half: runs the named parts in order and writes `{failures, assertions: {<part>: n}}` to `out`. A part that throws is a failure by name, and the rest still run. Exit 0 once the file is written, whatever the parts found: the verdict is the file's, read by readSelftestPart. */
async function selftestPart(out: string | undefined, list: string | undefined): Promise<number> {
  const names = (list ?? '').split(',').filter((n) => n !== '');
  const unknown = names.filter((n) => !(SELFTEST_PARTS as readonly string[]).includes(n));
  if (
    out === undefined ||
    out === '' ||
    out.startsWith('--') ||
    names.length === 0 ||
    unknown.length > 0
  ) {
    process.stderr.write(
      `ci-runner: --selftest-part needs the result file path and a comma list of parts out of ${SELFTEST_PARTS.join(',')}${unknown.length > 0 ? `; unknown: ${unknown.join(',')}` : ''}\n`
    );
    return 2;
  }
  const failures: string[] = [];
  const assertions: Record<string, number> = {};
  for (const name of names as SelftestPartName[]) {
    try {
      const r = await SELFTEST_PART_RUNS[name]();
      assertions[name] = r.assertions;
      for (const f of r.failures) failures.push(`${name}: ${f}`);
    } catch (err) {
      failures.push(`${name}: threw ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  // tree-write: safe the result file is the temp path the parent selftest passes, outside every tree
  fs.writeFileSync(out, JSON.stringify({ failures, assertions }));
  return 0;
}

/** The parent half's reading of the child: its exit code, its result file's text (undefined when absent) and the parts it was started with. Every one of them must be present with at least one assertion. Pure. */
export function readSelftestPart(
  code: number | null,
  text: string | undefined,
  expected: readonly SelftestPartName[]
): { failures: string[]; assertions: number } {
  const failures: string[] = [];
  if (code !== 0) failures.push(`selftest part: the child runner exited ${code}`);
  if (text === undefined) {
    failures.push('selftest part: the child runner wrote no result');
    return { failures, assertions: 0 };
  }
  let doc: { failures?: unknown; assertions?: Record<string, unknown> };
  try {
    doc = JSON.parse(text) as typeof doc;
  } catch (err) {
    failures.push(`selftest part: the result file is unreadable: ${(err as Error).message}`);
    return { failures, assertions: 0 };
  }
  if (doc === null || typeof doc !== 'object' || Array.isArray(doc)) {
    failures.push('selftest part: the result file is not a JSON object');
    return { failures, assertions: 0 };
  }
  if (Array.isArray(doc.failures)) for (const f of doc.failures) failures.push(String(f));
  else failures.push('selftest part: the result file carries no failures list');
  let assertions = 0;
  for (const name of expected) {
    const n = doc.assertions?.[name];
    if (typeof n !== 'number' || n <= 0)
      failures.push(`${name}: the child runner reported no assertions for it`);
    else assertions += n;
  }
  return { failures, assertions };
}

/** Spawns one child runner for `names` on a temp result file and resolves with its reading. A watchdog kills a child still running after 240 s (`opts.timeoutMs` shortens it, `opts.command` and `opts.args` replace the child, both for the selftest's controls), which reads as a failure by name. */
export function startSelftestPart(
  names: readonly SelftestPartName[],
  opts: { command?: string; args?: string[]; timeoutMs?: number } = {}
): Promise<{ failures: string[]; assertions: number }> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-part-'));
  const out = path.join(dir, 'result.json');
  const timeoutMs = opts.timeoutMs ?? 240_000;
  const child = spawn(
    opts.command ?? process.execPath,
    opts.args ?? [
      '--import',
      'tsx',
      path.join(REPO_ROOT, 'scripts/ci-runner/run.ts'),
      '--selftest-part',
      out,
      names.join(','),
    ],
    {
      cwd: REPO_ROOT,
      env: process.env,
      stdio: ['ignore', 'inherit', 'inherit'],
    }
  );
  return new Promise((resolve) => {
    let killed = false;
    const dog = setTimeout(() => {
      killed = true;
      child.kill('SIGKILL');
    }, timeoutMs);
    const finish = (code: number | null): void => {
      clearTimeout(dog);
      const text = fs.existsSync(out) ? fs.readFileSync(out, 'utf8') : undefined;
      fs.rmSync(dir, { recursive: true, force: true });
      const read = readSelftestPart(code, text, names);
      if (killed)
        read.failures.push(
          `selftest part ${names.join(',')}: the child runner was still running after ${Math.round(timeoutMs / 1000)} s and was SIGKILLed`
        );
      resolve(read);
    };
    child.on('error', (err) => {
      clearTimeout(dog);
      fs.rmSync(dir, { recursive: true, force: true });
      resolve({
        failures: [`selftest part: the child runner did not start: ${err.message}`],
        assertions: 0,
      });
    });
    child.on('close', (code) => finish(code));
  });
}

/**
 * THE FIRST PHASE through real runner processes: a synthetic manifest whose long check stands first, a duration cache that times it at 600 s, a planted red of 1 s, and no ranking model, so the learned order is off as in the 16 runs of 2026-12-24 that went on for 48 minutes past a red of seconds. A check that starts writes a marker file, so "no long check was started" is read off the disk and not off the runner's own word.
 */
async function firstPhaseSelftest(): Promise<{ failures: string[]; assertions: number }> {
  const failures: string[] = [];
  let assertions = 0;
  const check = (ok: boolean, message: string): void => {
    assertions += 1;
    if (!ok) failures.push(message);
  };
  // WHO IS IN IT: a recorded time of 30 s or less, a check, no prerequisite left in the graph.
  {
    const g = (id: string, needs?: string[], gate = true) => ({ id, gate, needs });
    const graph = [
      g('p:build', undefined, false),
      g('p:quick'),
      g('p:edge'),
      g('p:over'),
      g('p:behind', ['p:build']),
      g('p:unblocked', ['p:carried-away']),
      g('p:untimed'),
      g('p:budgeted'),
    ];
    const times = new Map([
      ['p:build', 2_000],
      ['p:quick', 1_000],
      ['p:edge', 30_000],
      ['p:over', 30_001],
      ['p:behind', 1_000],
      ['p:unblocked', 1_000],
      ['p:budgeted', 5_000],
    ]);
    const phase = firstPhaseOf(graph, times, ['p:budgeted']);
    check(
      [...(phase?.ids ?? [])].join() === 'p:quick,p:edge,p:unblocked' &&
        [...(phase?.held ?? [])].join() === 'p:over,p:behind,p:untimed,p:budgeted',
      `the first phase must hold the checks timed at 30 s or less without a prerequisite, and a check with no recorded time (a guessed one too) must count as long and wait, got ${[...(phase?.ids ?? [])].join()} / ${[...(phase?.held ?? [])].join()}`
    );
    check(
      firstPhaseOf([g('p:quick'), g('p:edge')], times, []) === undefined &&
        firstPhaseOf([g('p:over'), g('p:untimed')], times, []) === undefined,
      'CONTROL: with no long check, or no cheap one, there is no phase to wait for'
    );
  }

  // WHAT ENDS A RUN: only a red the carried list does not cover, and only once the last check of the phase has settled.
  {
    const res = (id: string, status: GateResult['status'], stdout = ''): GateResult => ({
      id,
      gate: true,
      status,
      ms: 1000,
      exitCode: status === 'ok' ? 0 : 1,
      stdout,
      stderr: '',
      rerun: `npm run ${id}`,
    });
    const list: CarriedEntry[] = [{ gate: 'p:known', findings: ['k1'] }];
    const end = (known: string, other: GateResult['status']): FirstPhaseEnd | undefined => {
      const w = firstPhaseWatch(new Set(['p:known', 'p:other']), list);
      const early = [
        w.finish(res('p:elsewhere', 'fail'), 1),
        w.finish(res('p:known', 'fail', `::finding::${known}\n`), 2),
      ];
      check(
        early.every((e) => e === undefined),
        'a red must not end the phase before its last check has settled, and a check outside it never counts'
      );
      return w.finish(res('p:other', other, 'Error: broken'), 92_000);
    };
    const covered = end('k1', 'ok');
    check(
      covered?.uncovered.length === 0 &&
        covered.carried.join() === 'p:known' &&
        !covered.text.includes('FIRST PHASE RED'),
      `CONTROL: a red the carried list covers must not end the run, got ${JSON.stringify(covered)}`
    );
    const fresh = end('k2', 'blocked');
    check(
      fresh?.uncovered.join() === 'p:known' &&
        fresh.blocked.join() === 'p:other' &&
        fresh.text.includes('could not run: p:other'),
      `a finding the carried entry does not name must count as a red, and a check that could not run must be named, got ${JSON.stringify(fresh)}`
    );
    const both = end('k1', 'fail');
    check(
      both?.uncovered.join() === 'p:other' &&
        both.text.includes('RED  p:other 1.0s Error: broken\n        rerun: npm run p:other\n') &&
        both.text.includes('carried: p:known'),
      `the block must hold every red of the phase, the carried one named apart, got ${JSON.stringify(both)}`
    );
  }

  // THE POOL, on a virtual clock and under a learned order that pins the long checks first: they start when the phase has ended, all at once, and a cheap prerequisite is built meanwhile.
  {
    const drive = async (firstPhase: FirstPhase | undefined, sched: Sched) => {
      const wall = new Map([
        ['p:long', 600_000],
        ['p:wide', 300_000],
        ['p:a', 10_000],
        ['p:b', 25_000],
        ['p:build', 2_000],
        ['p:behind', 5_000],
      ]);
      const clock = virtualClock();
      const results = await runPool(
        [
          syntheticSpec('p:long', 'true', ['p:build']),
          { ...syntheticSpec('p:wide', 'true'), cores: { min: 2, max: 'all' as const } },
          syntheticSpec('p:a', 'true'),
          syntheticSpec('p:b', 'true'),
          { ...syntheticSpec('p:build', 'true'), gate: false },
          syntheticSpec('p:behind', 'true', ['p:build']),
        ],
        {
          jobs: 4,
          heavyLimit: 1,
          failFast: false,
          sched,
          durations: wall,
          order: {
            pinned: new Set(['p:long', 'p:wide']),
            preflight: ['p:wide'],
            value: new Map(),
          },
          firstPhase,
          clock,
          exec: (spec) =>
            new Promise((resolve) => {
              const ms = wall.get(spec.id) ?? 0;
              clock.setTimer(ms, () => resolve({ code: 0, stdout: '', stderr: '', ms }));
            }),
        }
      );
      return new Map(results.map((x) => [x.id, x]));
    };
    const phase: FirstPhase = {
      ids: new Set(['p:a', 'p:b']),
      held: new Set(['p:long', 'p:wide', 'p:behind']),
    };
    for (const sched of ['cores', 'slots'] as const) {
      const at = await drive(phase, sched);
      const start = (id: string): number => at.get(id)?.startAt ?? Number.NaN;
      check(
        start('p:a') === 0 &&
          start('p:b') === 0 &&
          start('p:long') === 25_000 &&
          start('p:wide') === 25_000 &&
          at.get('p:wide')?.blockedBy === 'phase' &&
          start('p:build') < 25_000 &&
          start('p:behind') === 25_000,
        `${sched}: with the learned order on, every held gate must start the moment the last check of the phase ends, and a cheap prerequisite may run meanwhile, got ${JSON.stringify([...at].map(([id, x]) => [id, x.startAt, x.blockedBy]))}`
      );
      const free = await drive(undefined, sched);
      check(
        free.get('p:wide')?.startAt === 0,
        `CONTROL: ${sched}: without a first phase the pinned long check starts at once, got ${free.get('p:wide')?.startAt}`
      );
    }
    let refused = '';
    try {
      await drive({ ids: new Set(['p:behind']), held: new Set(['p:long']) }, 'cores');
    } catch (err) {
      refused = (err as Error).message;
    }
    check(
      /p:behind cannot be in the first phase/.test(refused),
      `a check with a prerequisite must be refused as a member of the phase, or the pool could wait for a gate it holds back, got ${JSON.stringify(refused)}`
    );
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-phase-'));
  const RED = 'selftest:phase-red';
  const OK = 'selftest:phase-ok';
  const LONG = 'selftest:phase-long';
  const UNTIMED = 'selftest:phase-untimed';
  const run = async (name: string, extra: string[], red = true) => {
    const at = path.join(dir, name);
    fs.mkdirSync(path.join(at, 'ledger'), { recursive: true });
    const started = (id: string): string => path.join(at, id.replace(':', '-'));
    const body = (id: string, rest: string): string => `: > ${started(id)}; ${rest}`;
    fs.writeFileSync(
      path.join(at, 'manifest.json'),
      JSON.stringify([
        syntheticSpec(LONG, body(LONG, 'sleep 0.2')),
        syntheticSpec(UNTIMED, body(UNTIMED, 'sleep 0.2')),
        syntheticSpec(RED, body(RED, red ? 'sleep 1; echo ::finding::fx/cheap >&2; exit 1' : ':')),
        syntheticSpec(OK, body(OK, 'sleep 1.5')),
      ])
    );
    const cache = path.join(at, 'durations.json');
    fs.writeFileSync(cache, JSON.stringify({ [LONG]: 600_000, [RED]: 1_000, [OK]: 1_500 }));
    const receipt = path.join(at, 'receipt.json');
    fs.writeFileSync(receipt, 'planted\n');
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      CI_RUNNER_CACHE: cache,
      REDIACC_GATE_LEDGER_DIR: path.join(at, 'ledger'),
    };
    delete env.CI_RUNNER_MANIFEST;
    const events = path.join(at, 'events.jsonl');
    const child = spawn(
      process.execPath,
      [
        '--import',
        'tsx',
        path.join(REPO_ROOT, 'scripts/ci-runner/run.ts'),
        '--manifest',
        path.join(at, 'manifest.json'),
        '--jobs',
        '4',
        '--sched',
        'slots',
        '--events',
        events,
        '--receipt-out',
        receipt,
        ...extra,
      ],
      { cwd: REPO_ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] }
    );
    const out: string[] = [];
    child.stdout.on('data', (c: Buffer) => out.push(c.toString()));
    child.stderr.on('data', (c: Buffer) => out.push(c.toString()));
    const code = await new Promise<number | null>((resolve) => {
      const dog = setTimeout(() => child.kill('SIGKILL'), 90_000);
      child.on('close', (c) => {
        clearTimeout(dog);
        resolve(c);
      });
    });
    const evs = fs.existsSync(events)
      ? fs
          .readFileSync(events, 'utf8')
          .trim()
          .split('\n')
          .map((l) => JSON.parse(l) as Record<string, unknown>)
      : [];
    return {
      code,
      out: out.join(''),
      began: [LONG, UNTIMED, RED, OK].filter((id) => fs.existsSync(started(id))),
      receipt: fs.readFileSync(receipt, 'utf8'),
      index: (ev: string, gate?: string): number =>
        evs.findIndex((e) => e.ev === ev && (gate === undefined || e.gate === gate)),
      end: evs.findLast((e) => e.ev === 'run-end'),
    };
  };
  try {
    const [stopped, goesOn, green] = await Promise.all([
      run('stop', ['--stop-on-cheap-red']),
      run('on', []),
      run('green', ['--stop-on-cheap-red'], false),
    ]);
    check(
      /^ranking: OFF /m.test(stopped.out),
      `the learned order must be off here, or the control proves nothing, output: ${stopped.out.slice(0, 600)}`
    );
    check(
      stopped.code === 5 && stopped.began.join() === [RED, OK].join(),
      `--stop-on-cheap-red must end the run with exit 5 once every cheap check has ended, with no long check started, got exit ${stopped.code} and started ${stopped.began.join()}; output: ${stopped.out.slice(-900)}`
    );
    check(
      stopped.receipt === 'planted\n' &&
        stopped.end?.exit === 5 &&
        stopped.end.receipt === 'none' &&
        /NO receipt is written; exit 5/.test(stopped.out),
      `a run ended after the first phase must write no receipt and say so, got ${JSON.stringify(stopped.end)}`
    );
    const block =
      /^FIRST PHASE RED .*: 2 check\(s\), 1 red that carried-reds\.json does not cover$/m;
    check(
      block.test(stopped.out) &&
        /^ {2}RED {2}selftest:phase-red .*::finding::fx\/cheap$/m.test(stopped.out),
      `the first phase must print its reds in one block, output: ${stopped.out.slice(-900)}`
    );
    check(
      goesOn.code === 1 && goesOn.began.length === 4 && !/STOPPED/.test(goesOn.out),
      `CONTROL: without the option the run must go on to the end (exit 1, all four started), got exit ${goesOn.code} and started ${goesOn.began.join()}`
    );
    const reported = goesOn.index('first-phase-done');
    check(
      block.test(goesOn.out) &&
        reported > goesOn.index('gate-end', OK) &&
        reported < goesOn.index('gate-start', LONG) &&
        reported < goesOn.index('gate-start', UNTIMED),
      `CONTROL: without the option the block must still come first, before the long check and the one with no recorded time start, got event ${reported} against ${goesOn.index('gate-start', LONG)} and ${goesOn.index('gate-start', UNTIMED)}`
    );
    check(
      green.code === 0 && green.began.length === 4 && !/FIRST PHASE RED/.test(green.out),
      `CONTROL: with the option and no red the run must go to its end green, got exit ${green.code} and started ${green.began.join()}; output: ${green.out.slice(-600)}`
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { failures, assertions };
}

/**
 * W12 (agent/plans/PLAN-ciquick-cpu.md): core release through the real pool loop. Budget C 24 with no epsilon; an elastic gate (min 2, max 18) that the area rule grants 18 beside a queued fixed 15-core gate, so 18 + 15 > 24 holds the second until cores come back. The busy reader is the seam run.ts fills from /proc (`startBusySampler`); here it reports a constant width. Returns the failures, empty when every case holds.
 */
async function coreReleaseSelftest(): Promise<string[]> {
  const failures: string[] = [];
  const WIDE = 'selftest:release-wide';
  const QUEUED = 'selftest:release-queued';
  const scenario = async (
    busyWidth: number | undefined
  ): Promise<{ queuedAt: number; wideEnd: number; results: GateResult[] }> => {
    const t0 = Date.now();
    const at = new Map<string, number>();
    let wideEnd = Number.NaN;
    const results = await runPool(
      [
        { ...syntheticSpec(WIDE, 'true'), cores: { min: 2, max: 18 } },
        syntheticSpec(QUEUED, 'true'),
      ],
      {
        jobs: 24,
        heavyLimit: 1,
        failFast: false,
        durations: new Map([
          [WIDE, 60_000],
          [QUEUED, 1_000],
        ]),
        sched: 'cores',
        budget: { cores: 24, epsilon: 0, maxProcs: 48, memMb: 64 * 1024 },
        costs: new Map<string, GateCost>([
          [WIDE, { cpuMs: 1_080_000, wallMs: 60_000, perCore: 1 }],
          [QUEUED, { cpuMs: 15_000, wallMs: 1_000 }],
        ]),
        busyCores:
          busyWidth === undefined
            ? () => undefined
            : (id, from, to) => (id === WIDE ? busyWidth * (to - from) : undefined),
        releaseWindowMs: 100,
        releasePollMs: 10,
        exec: async (spec) => {
          at.set(spec.id, Date.now() - t0);
          if (spec.id === WIDE) {
            await new Promise((r) => setTimeout(r, 700));
            wideEnd = Date.now() - t0;
          }
          return { code: 0, stdout: '', stderr: '', ms: 1 };
        },
      }
    );
    return { queuedAt: at.get(QUEUED) ?? Number.NaN, wideEnd, results };
  };

  const drop = await scenario(4);
  const dropWide = drop.results.find((r) => r.id === WIDE);
  if (
    !(drop.queuedAt < drop.wideEnd) ||
    dropWide?.grantedCores !== 18 ||
    dropWide.released?.from !== 18 ||
    dropWide.released.to !== 5 ||
    drop.results.find((r) => r.id === QUEUED)?.blockedBy !== 'cpu'
  )
    failures.push(
      `an elastic gate granted 18 of 24 that drops to 4 busy workers must release to 5 and let the queued 15-core gate start before it ends, got queued at ${drop.queuedAt} ms, wide ended ${drop.wideEnd} ms, granted ${dropWide?.grantedCores}, released ${JSON.stringify(dropWide?.released)}`
    );

  const busy = await scenario(18);
  if (!(busy.queuedAt >= busy.wideEnd) || busy.results.find((r) => r.id === WIDE)?.released)
    failures.push(
      `CONTROL: a gate whose 18 workers stay busy must keep its grant, so the 15-core gate waits for its end, got queued at ${busy.queuedAt} ms, wide ended ${busy.wideEnd} ms, released ${JSON.stringify(busy.results.find((r) => r.id === WIDE)?.released)}`
    );

  const blind = await scenario(undefined);
  if (!(blind.queuedAt >= blind.wideEnd) || blind.results.find((r) => r.id === WIDE)?.released)
    failures.push(
      `CONTROL: a reader that covers no window must never release a core, got queued at ${blind.queuedAt} ms, wide ended ${blind.wideEnd} ms`
    );

  // The pure rule's edges: too young releases nothing; a low bucket among busy ones is a pause, not a tail; a fixed-width gate is never released.
  const el = {
    id: 'g',
    slots: 18,
    cores: 18,
    memMb: 0,
    estMs: 1,
    heavy: false,
    mutex: [],
    reads: [],
    cpuMs: 1,
    elastic: { min: 2, max: 18, workMs: 1, perCore: 1, measured: true },
  };
  const low = (): number => 4 * 2_000;
  if (releasedGrant(el, 0, 10_000, low) !== 5)
    failures.push('releasedGrant: 4 busy cores over a full 10 s window must keep 5 of 18');
  if (releasedGrant(el, 1, 10_000, low) !== undefined)
    failures.push('CONTROL releasedGrant: a gate younger than the window must release nothing');
  if (releasedGrant(el, 0, 10_000, (f) => (f >= 8_000 ? 18 * 2_000 : 4 * 2_000)) !== undefined)
    failures.push('CONTROL releasedGrant: one busy bucket in the window must hold the whole grant');
  if (releasedGrant({ ...el, elastic: undefined }, 0, 10_000, low) !== undefined)
    failures.push('CONTROL releasedGrant: a fixed-width gate must never be released');
  if (releasedGrant({ ...el, cores: 5 }, 0, 10_000, low) !== undefined)
    failures.push('CONTROL releasedGrant: a gate already at its kept width must not release again');
  return failures;
}

/** How long the busy-sampler probe's workers run, and the window asked of the sampler inside that run (opens 2.5 s in, lasts 2 s). */
const PROBE_RUN_MS = 5_200;
const PROBE_WINDOW_FROM_MS = 2_500;
const PROBE_WINDOW_MS = 2_000;

/** One reading of the probe's workers: the epoch ms it was taken and their summed utime+stime ticks. */
export interface ProbeSample {
  ms: number;
  ticks: number;
}

/**
 * The cores the probe's workers averaged between two instants, by linear interpolation of their own sample series: the truth over the span the sampler actually read. Undefined when the span is under half a second (a rate over a sliver is noise), runs past the last sample (the probe did not see it), or the series is empty. A span that opens before the first sample reads that sample's ticks: the workers had only just started.
 */
export function probeAverage(
  samples: readonly ProbeSample[],
  fromMs: number,
  toMs: number,
  clkTck: number
): number | undefined {
  const first = samples[0];
  const last = samples.at(-1);
  if (first === undefined || last === undefined || toMs - fromMs < 500 || toMs > last.ms)
    return undefined;
  const at = (t: number): number => {
    if (t <= first.ms) return first.ticks;
    for (let i = 1; i < samples.length; i++) {
      const lo = samples[i - 1] as ProbeSample;
      const hi = samples[i] as ProbeSample;
      if (t <= hi.ms)
        return hi.ms === lo.ms
          ? hi.ticks
          : lo.ticks + ((hi.ticks - lo.ticks) * (t - lo.ms)) / (hi.ms - lo.ms);
    }
    return last.ticks;
  };
  return ((at(toMs) - at(fromMs)) * 1000) / clkTck / (toMs - fromMs);
}

/**
 * The comparison behind the busy sampler's selftest, pure so its negative controls can drive it. `avg` is the cores the probe's workers averaged in the window, measured in that window; `read` is what the sampler said for the same window. Returns the failure text, or undefined when the read fits. The read must sit within half to one and a half of the window's own average (plus 0.2), so contention that starves the workers shifts both sides; a window averaging under 0.05 cores cannot tell a reader from a dead one and fails loudly instead of passing.
 */
function busyReadVerdict(avg: number, read: number | undefined, what: string): string | undefined {
  if (avg < 0.05)
    return `busy sampler: the probe's ${what} averaged ${avg.toFixed(2)} cores in the window, too few to tell busy from idle (a machine this loaded cannot run the probe)`;
  if (read === undefined || read < avg * 0.5 || read > avg * 1.5 + 0.2)
    return `busy sampler: a gate running ${what} must read near its own in-window average of ${avg.toFixed(2)} cores, read ${read === undefined ? 'no window' : read.toFixed(2)}`;
  return undefined;
}

/** The clock-tick rate a reader answers, or undefined when it throws or answers no positive number. */
function readClkTck(read: () => string): number | undefined {
  try {
    const n = Number(read().trim());
    return Number.isFinite(n) && n > 0 ? n : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The real reader behind W12 (`startBusySampler`), on real processes: a gate running two `yes` workers reads near the average its own two workers report over the same one-second window (each worker's utime+stime read from /proc/<pid>/stat at both ends, so host contention moves the expectation and the reading together) and a gate running `sleep` reads about none, both live at once so one /proc scan serves both. The expectation is the gate's measured average, not 2: on a shared machine (load 67 on 24 cores, measured 2026-11-23) two `yes` workers got 0.93 cores, and the reader was right. A reader that never covered a window would leave core release dead with every pool fixture still green, so this is the case that proves the seam is fed. Linux only: elsewhere the reader is documented to cover nothing, and the case says so instead of passing. Returns the failures.
 */
async function busySamplerSelftest(): Promise<string[]> {
  if (process.platform !== 'linux') {
    // Without /proc the reader must cover no window, so nothing is ever released: assert that, rather than pass on a skipped probe (review c428c052.3).
    const only = 'selftest:busy-nolinux';
    const probe = startBusySampler(new Set([only]));
    const gate = execGate(syntheticSpec(only, 'sleep 1.6'), { cwd: REPO_ROOT, mergeOutput: false });
    await new Promise((r) => setTimeout(r, 1_400));
    const at = Date.now();
    const window = probe.busyCores(only, at - 1_000, at);
    await gate;
    probe.stop();
    return window === undefined
      ? []
      : [
          `busy sampler: on ${process.platform} (no /proc) the reader must cover no window, so no core is released, read ${window}`,
        ];
  }
  const BUSY = 'selftest:busy-two';
  const IDLE = 'selftest:busy-idle';
  const SETSID = 'selftest:busy-setsid';
  const sampler = startBusySampler(new Set([BUSY, IDLE, SETSID]));
  const opts = { cwd: REPO_ROOT, mergeOutput: false };
  // The window the sampler is asked about opens 2.5 s after the workers start and lasts 2 s, so the one-second sampler has a reading at or before each end even when its ticks slip under a loaded ci:quick (2026-11-27 ci:quick 20: a 1.3 s lead and a 1 s window read `no window` at load 30 and passed alone).
  // The expectation is measured over the span the SAMPLER actually read, not over the window it was asked about. The probe script samples its own two workers' utime+stime from /proc/<pid>/stat (a direct read, not the sampler's group walk, in shell builtins only so a loaded host cannot stall a fork per sample) every 0.1 s and prints `S <epoch ms> <ticks>` lines; the judge interpolates that series over `coveredSpan`, the ticks the sampler's answer was computed between. Under load the sampler's ticks slip by seconds and workers run in bursts, so an expectation over the asked window and a reading over the slipped span disagree about the same machine (2026-12-10, load 47 on 8 cores: read 0.46 against 1.07). Both sides now cover one span.
  const probe = (prefix: string): string =>
    `${prefix}yes >/dev/null & a=$!; ${prefix}yes >/dev/null & b=$!; ` +
    'rd() { st=$(<"/proc/$1/stat"); st=${st##*) }; set -- $st; r=$((${12}+${13})); }; ' +
    'ms() { n=${EPOCHREALTIME/./}; n=$((n/1000)); }; ' +
    `ms; t0=$n; echo "T0 $t0"; ` +
    `while :; do ms; rd $a; x=$r; rd $b; echo "S $n $((x+r))"; [ $n -ge $((t0+${PROBE_RUN_MS})) ] && break; sleep 0.1; done; ` +
    'kill $a $b; wait 2>/dev/null';
  const [busyRun, , detachedRun] = await Promise.all([
    execGate(syntheticSpec(BUSY, probe('')), opts),
    execGate(syntheticSpec(IDLE, `sleep ${(PROBE_RUN_MS + 800) / 1000}`), opts),
    // The same two workers, each moved into its own session: their CPU leaves the gate's process group but not its parent chain.
    execGate(syntheticSpec(SETSID, probe('setsid ')), opts),
  ]);
  sampler.stop();
  // The tick rate scales /proc ticks to seconds; a guessed rate would scale the expectation wrong without a word (review 58ffb4eb.2).
  // review 3ba9b867.1: the refusal is forced through the same helper with readers that throw or answer nothing usable.
  for (const [label, bad] of [
    [
      'throws',
      () => {
        throw new Error('no getconf');
      },
    ],
    ['empty', () => ''],
    ['zero', () => '0'],
    ['non-numeric', () => 'abc'],
  ] as const) {
    if (readClkTck(bad) !== undefined)
      return [`busy sampler: a tick-rate reader that ${label} must be refused`];
  }
  const clkTck =
    readClkTck(() => execFileSync('getconf', ['CLK_TCK'], { encoding: 'utf8' })) ?? Number.NaN;
  if (!(clkTck > 0)) {
    return [
      'busy sampler: getconf CLK_TCK gave no tick rate, so the in-window average cannot be computed',
    ];
  }
  // The probe's own series and the T0 it printed; undefined when the script did not report (it died, or /proc was unreadable).
  const parsed = (out: string): { t0: number; samples: ProbeSample[] } | undefined => {
    const t0 = /^T0 (\d+)$/m.exec(out);
    const samples: ProbeSample[] = [...out.matchAll(/^S (\d+) (\d+)$/gm)].map((m) => ({
      ms: Number(m[1]),
      ticks: Number(m[2]),
    }));
    return t0 === null || samples.length < 5 ? undefined : { t0: Number(t0[1]), samples };
  };
  // One verdict per probe: ask the sampler for the window, find the span it read from, and judge its answer against the workers' own average over that same span.
  const judge = (
    id: string,
    out: string,
    what: string
  ): { read: number | undefined; avg: number; window: { from: number; to: number } } | string => {
    const run = parsed(out);
    if (run === undefined)
      return `busy sampler: the ${what} probe printed no usable T0/S lines (stdout ${JSON.stringify(out.slice(0, 120))})`;
    const from = run.t0 + PROBE_WINDOW_FROM_MS;
    const to = from + PROBE_WINDOW_MS;
    const span = sampler.coveredSpan(id, from, to);
    if (span === undefined)
      return `busy sampler: a gate running ${what} read no window for ${from}..${to}`;
    const avg = probeAverage(run.samples, span.from, span.to, clkTck);
    if (avg === undefined)
      return `busy sampler: the ${what} probe cannot give an average over the sampler's span ${span.from}..${span.to} (${span.to - span.from} ms; probe ran ${run.samples[0]?.ms}..${run.samples.at(-1)?.ms})`;
    // Read over the span the sampler used, so both sides cover the same instants.
    const cores = sampler.busyCores(id, span.from, span.to);
    return {
      read: cores === undefined ? undefined : cores / (span.to - span.from),
      avg,
      window: span,
    };
  };
  const failures: string[] = [];
  const busyJudged = judge(BUSY, busyRun.stdout, 'two yes workers');
  if (typeof busyJudged === 'string') failures.push(busyJudged);
  else {
    const verdict = busyReadVerdict(busyJudged.avg, busyJudged.read, 'two yes workers');
    if (verdict !== undefined) failures.push(verdict);
    // Idle: read over the busy probe's span, and judged against that span's average as well, so a loaded host cannot make `sleep` look busy by a relative standard either.
    const idleCores = sampler.busyCores(IDLE, busyJudged.window.from, busyJudged.window.to);
    const idleRead =
      idleCores === undefined
        ? undefined
        : idleCores / (busyJudged.window.to - busyJudged.window.from);
    if (idleRead === undefined || idleRead > Math.min(0.3, busyJudged.avg / 3))
      failures.push(
        `CONTROL busy sampler: a gate running sleep must read about 0 busy cores, read ${idleRead === undefined ? 'no window' : idleRead.toFixed(2)}`
      );
  }
  // Review c428c052.1: workers that called setsid still count for their gate, or their cores would read idle and be released while they run.
  const detachedJudged = judge(SETSID, detachedRun.stdout, 'two setsid yes workers');
  if (typeof detachedJudged === 'string') failures.push(detachedJudged);
  else {
    const verdict = busyReadVerdict(
      detachedJudged.avg,
      detachedJudged.read,
      'two setsid yes workers'
    );
    if (verdict !== undefined) failures.push(verdict);
  }
  // The span judge itself, both directions: one core reads 1, a series that stops short of the span is refused, a span under half a second is refused, and a burst is read on its own span.
  const line = [0, 1000, 2000, 3000].map((ms) => ({ ms: 1_000 + ms, ticks: ms / 10 }));
  if (probeAverage(line, 1_500, 3_500, 100)?.toFixed(3) !== '1.000')
    failures.push(
      'CONTROL probeAverage: a series of one core must average 1.000 over an inner span'
    );
  if (probeAverage(line, 2_000, 5_000, 100) !== undefined)
    failures.push('CONTROL probeAverage: a span running past the last sample must be refused');
  if (probeAverage(line, 2_000, 2_300, 100) !== undefined)
    failures.push('CONTROL probeAverage: a span under half a second must be refused');
  const burst = [
    { ms: 0, ticks: 0 },
    { ms: 1_000, ticks: 0 },
    { ms: 2_000, ticks: 200 },
  ];
  if (probeAverage(burst, 0, 1_000, 100) !== 0 || probeAverage(burst, 1_000, 2_000, 100) !== 2)
    failures.push(
      'CONTROL probeAverage: a starved span must read 0 and a bursting span 2, each on its own span'
    );
  // THE LOAD CASE ITSELF (2026-12-10, read 0.46 against 1.07): workers starved until 3 s then running two cores, a sampler whose ticks slipped to 1.0 s and 4.0 s. It reads 0.667 cores, which is exactly what the workers did over THAT span. Judged against the asked window 2.5..4.5 s (1.5 cores) a faithful reader fails; judged against its own span it passes; and a dead reader still fails against the span.
  {
    const slipped = Array.from({ length: 11 }, (_, i) => ({
      ms: i * 500,
      ticks: Math.max(0, i - 6) * 100,
    }));
    const wide = probeAverage(slipped, 2_500, 4_500, 100);
    const own = probeAverage(slipped, 1_000, 4_000, 100);
    if (
      wide === undefined ||
      own === undefined ||
      busyReadVerdict(wide, own, 'control') === undefined
    )
      failures.push(
        'CONTROL busy sampler: the asked-window expectation must reject a faithful read over a slipped span, or this case no longer reproduces the load failure'
      );
    else if (
      busyReadVerdict(own, own, 'control') !== undefined ||
      busyReadVerdict(own, 0, 'control') === undefined
    )
      failures.push(
        'CONTROL busy sampler: against its own span a faithful read must pass and a dead read must fail'
      );
  }
  // Negative control: the verdict must still fire for a sampler that reads zero, none, or far too much, and must not fire for a faithful read at any load. Without this the load-relative comparison could pass a dead reader.
  if (busyReadVerdict(0.69, 0, 'control') === undefined)
    failures.push(
      'CONTROL busy sampler: a sampler reading zero beside a 0.69-core window must fail the comparison'
    );
  if (busyReadVerdict(0.69, undefined, 'control') === undefined)
    failures.push('CONTROL busy sampler: a sampler covering no window must fail the comparison');
  if (busyReadVerdict(0.4, 2.5, 'control') === undefined)
    failures.push(
      'CONTROL busy sampler: a sampler reading 2.5 cores beside a 0.4-core window must fail the comparison'
    );
  for (const load of [1.9, 0.69, 0.33, 0.12])
    if (busyReadVerdict(load, load, 'control') !== undefined)
      failures.push(
        `CONTROL busy sampler: a faithful read at ${load} cores must pass the comparison (load-insensitivity)`
      );
  if (busyReadVerdict(0.01, 0, 'control') === undefined)
    failures.push(
      'CONTROL busy sampler: a window too starved to measure must fail loudly, not pass'
    );
  if (sampler.busyCores('selftest:never-ran', Date.now() - 1_000, Date.now()) !== undefined)
    failures.push('CONTROL busy sampler: a gate it never saw must cover no window');
  return failures;
}

/** One `--list` row: every selected gate and every prerequisite, in manifest order, with the scheduling facts a reader checks (`slow`, `needs`, `heavy`, `cores`). The text table prints three of these columns; `--json` prints them all. */
interface ListRow {
  id: string;
  gate: boolean;
  run: string;
  slow: boolean;
  needs: string[];
  heavy?: true;
  cores?: GateSpec['cores'];
}

/** The load gate of a run: only a run sized to the machine (no `--jobs`, no grant it was launched under) waits on a load reading (stall-gate.ts: its own CPU stall, else the machine's load average); a width someone chose, or a nested runner under a grant, is a ceiling the caller owns (review c2c50947.3). */
function loadGateFor(
  jobs: number | undefined,
  granted: boolean,
  reading: () => ReturnType<typeof loadReading> = loadReading
): LoadGate | undefined {
  if (jobs !== undefined || granted) return undefined;
  return {
    ...reading(),
    say: (m) => process.stderr.write(`${m}\n`),
  };
}

function listRows(specs: readonly GateSpec[], selected: ReadonlySet<string>): ListRow[] {
  return specs
    .filter((spec) => !spec.gate || selected.has(spec.id))
    .map((spec) => ({
      id: spec.id,
      gate: spec.gate,
      run: spec.run,
      slow: spec.slow === true,
      needs: [...(spec.needs ?? [])],
      ...(spec.heavy === true ? { heavy: true as const } : {}),
      ...(spec.cores !== undefined ? { cores: spec.cores } : {}),
    }));
}

/**
 * W14: two fixture lanes priced only by a gate-costs-shaped baseline split into legs of equal cost, where pricing by count (no map) leaves one leg twice the other; a step p90 outranks the baseline for the same id; `heavy` follows the measurement where there is one and the declaration where there is not; and the real lock agrees with the real gate-costs.json. Returns the failures.
 */
function laneCostSelftest(): string[] {
  const failures: string[] = [];
  const cap = (job: string): LaneCapabilities => ({
    job,
    runsOn: 'ubuntu-latest',
    timeoutMinutes: 30,
    submodules: [],
    node: true,
    tools: [],
  });
  const caps = new Map([
    ['lane-a', cap('lane-a')],
    ['lane-b', cap('lane-b')],
  ]);
  const gate = (id: string, job: string, heavy?: boolean): ShardInput => ({
    id,
    ci: { kind: 'step', job, step: id },
    ...(heavy === true ? { heavy } : {}),
  });
  const lock: ShardInput[] = [
    gate('a1', 'lane-a'),
    gate('a2', 'lane-a'),
    gate('a3', 'lane-a'),
    gate('a4', 'lane-a'),
    gate('b1', 'lane-b'),
    gate('b2', 'lane-b'),
    gate('b3', 'lane-b'),
    gate('b4', 'lane-b'),
  ];
  // Walls in seconds, the gate-costs.json shape: a1 alone costs what a2..a4 cost together, and so do b4 + b3 against b1 + b2. b4's baseline says 5 s, its step p90 50 s: the step wins.
  const wall: Record<string, number> = {
    a1: 60,
    a2: 20,
    a3: 20,
    a4: 20,
    b1: 30,
    b2: 30,
    b3: 10,
    b4: 5,
  };
  const baseline = baselineCostsOf({
    gates: Object.fromEntries(
      Object.entries(wall).map(([id, w]) => [id, { cpu_s: w, wall_s: w, peak_rss_mb: 100 }])
    ),
  });
  const prices = lanePricesFrom({ b4: 50_000 }, baseline);
  if (prices.b4 !== 50_000 || prices.a1 !== 60_000)
    failures.push(
      `lanePricesFrom: the step p90 must outrank the baseline wall, got ${JSON.stringify(prices)}`
    );
  const legCosts = (
    plan: ReturnType<typeof shardPlan>,
    lane: string,
    price: Readonly<Record<string, number>>
  ): number[] => {
    if ('error' in plan) return [];
    const l = plan.lanes.find((x) => x.lane === lane);
    return (l?.shards ?? []).map((sh) => sh.ids.reduce((n, id) => n + (price[id] ?? 0), 0));
  };
  const measured = shardPlan(lock, caps, { 'lane-a': 2, 'lane-b': 2 }, prices);
  for (const lane of ['lane-a', 'lane-b']) {
    const c = legCosts(measured, lane, prices);
    if (c.length !== 2 || c[0] !== 60_000 || c[1] !== 60_000)
      failures.push(
        `${lane} priced by the baseline must split into two 60 s legs, got ${'error' in measured ? measured.error : JSON.stringify(c)}`
      );
  }
  const counted = shardPlan(lock, caps, { 'lane-a': 2, 'lane-b': 2 });
  const countedA = legCosts(counted, 'lane-a', prices);
  if (countedA.length !== 2 || Math.max(...countedA) <= 60_000)
    failures.push(
      `CONTROL: lane-a priced by count must NOT balance its cost (the baseline is what balances it), got ${JSON.stringify(countedA)}`
    );

  // HEAVY: measured light and declared heavy is a finding; measured over the line and undeclared is one; an unmeasured declared heavy keeps its flag, in heavyOf and in the plan.
  const hb = baselineCostsOf({
    gates: {
      light: { cpu_s: 1, wall_s: 1, peak_rss_mb: 700 },
      big: { cpu_s: 1, wall_s: 1, peak_rss_mb: 5000 },
      bigdecl: { cpu_s: 1, wall_s: 1, peak_rss_mb: 5000 },
      norss: { cpu_s: 1, wall_s: 1 },
    },
  });
  const hlock = [
    { id: 'light', heavy: true },
    { id: 'big' },
    { id: 'bigdecl', heavy: true },
    { id: 'norss', heavy: true },
    { id: 'unmeasured', heavy: true },
  ];
  const hf = measuredHeavyFindings(hlock, hb);
  if (
    hf.length !== 2 ||
    !hf.some((f) => f.startsWith('light: declared `heavy`') && f.includes('drop `heavy: true`')) ||
    !hf.some((f) => f.startsWith('big: measured at 5000 MB') && f.includes('Add `heavy: true`'))
  )
    failures.push(
      `measuredHeavyFindings: exactly light (drop) and big (add), got ${JSON.stringify(hf)}`
    );
  if (
    heavyOf({ id: 'light', heavy: true }, hb) ||
    !heavyOf({ id: 'big' }, hb) ||
    !heavyOf({ id: 'unmeasured', heavy: true }, hb) ||
    !heavyOf({ id: 'norss', heavy: true }, hb)
  )
    failures.push('heavyOf: the measurement decides where it exists, the declaration elsewhere');
  const twoHeavy = shardPlan(
    [
      gate('u1', 'lane-a', true),
      gate('u2', 'lane-a', true),
      gate('u3', 'lane-a'),
      gate('u4', 'lane-a'),
    ],
    caps,
    { 'lane-a': 2 },
    lanePricesFrom({}, baselineCostsOf({ gates: { u3: { cpu_s: 1, wall_s: 1, peak_rss_mb: 50 } } }))
  );
  const heavyLegs =
    'error' in twoHeavy ? [] : (twoHeavy.lanes[0]?.shards ?? []).map((sh) => sh.heavy);
  if (heavyLegs.join() !== '1,1')
    failures.push(
      `CONTROL: two unmeasured heavy gates keep their flag and land one per leg, got ${'error' in twoHeavy ? twoHeavy.error : JSON.stringify(heavyLegs)}`
    );

  // THE FILE WIRING, on a temp root rather than the real one (the selftest's declared paths hold gate-costs.json, not lane-durations.json): liveStepDurations prices a gate the step table lacks at its baseline wall, and keeps the step figure where both exist.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-lanes-'));
  try {
    fs.mkdirSync(path.join(root, '.ci', 'config'), { recursive: true });
    fs.writeFileSync(
      path.join(root, '.ci', 'config', 'lane-durations.json'),
      JSON.stringify({ gate_step_p90_seconds: { both: 9 } })
    );
    fs.writeFileSync(
      path.join(root, '.ci', 'config', 'gate-costs.json'),
      JSON.stringify({
        gates: { both: { cpu_s: 1, wall_s: 1 }, onlyBase: { cpu_s: 2, wall_s: 3 } },
      })
    );
    const wired = liveStepDurations(root);
    if (wired.both !== 9_000 || wired.onlyBase !== 3_000)
      failures.push(
        `liveStepDurations must take the step p90 first and the baseline wall for the rest, got ${JSON.stringify(wired)}`
      );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }

  // A malformed baseline throws and an absent one reads empty (review 36622f0d.2): a silent {} would drop every measured price.
  const costsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-costs-'));
  try {
    if (Object.keys(readBaselineCosts(costsDir)).length !== 0)
      failures.push('an absent gate-costs.json must read as an empty baseline');
    fs.mkdirSync(path.join(costsDir, '.ci', 'config'), { recursive: true });
    fs.writeFileSync(path.join(costsDir, '.ci', 'config', 'gate-costs.json'), '{ not json');
    let threw = false;
    try {
      readBaselineCosts(costsDir);
    } catch (err) {
      threw = /not valid JSON/.test((err as Error).message);
    }
    if (!threw)
      failures.push('a malformed gate-costs.json must throw, not read as an empty baseline');
  } finally {
    fs.rmSync(costsDir, { recursive: true, force: true });
  }

  // THE REAL TREE: gate-costs.json is read (an empty baseline would make the check below vacuous), and no declared `heavy` disagrees with a measurement.
  const realBaseline = readBaselineCosts(REPO_ROOT);
  const measuredCount = Object.keys(realBaseline).length;
  if (measuredCount < 100)
    failures.push(
      `the real .ci/config/gate-costs.json yields ${measuredCount} measured gate(s); under 100 means the baseline is not being read and every lane falls back to the median`
    );
  const withRss = Object.values(realBaseline).filter((b) => b.rssMb !== undefined).length;
  const heavyFindings = measuredHeavyFindings(GATES, realBaseline);
  for (const f of heavyFindings) failures.push(`real lock: ${f}`);
  process.stderr.write(
    `ci-runner: baseline: ${measuredCount} gate(s) in gate-costs.json, ${withRss} with a peak RSS; heavy: ${GATES.filter((g) => g.heavy === true).length} declared, ${heavyFindings.length === 0 ? `every measured one agrees with the ${HEAVY_RSS_MB} MB line` : `${heavyFindings.length} disagree with the ${HEAVY_RSS_MB} MB line`}\n`
  );
  return failures;
}

/**
 * THE START ORDER (worklist #514f8f11, scheduleEstimates): five 10 s gates and one 600 s gate listed last, measured only by the gate-costs.json baseline, on 2 slots with each gate really running its true wall (scaled 1:10000). Under today's estimates (local over CI p90, the formula before the baseline joined) the long gate is unpriced, sorts as a 5 s gate and starts after every 10 s gate; under scheduleEstimates it starts in the first wave. The order is asserted, not the wall: timer jitter on a loaded host would make a wall comparison flap. Controls: a `needs` edge still holds the long gate behind its prerequisite, a measured wall outranks a declared budget, and the precedence and the fallbacks of the pure function. Returns the failures.
 */
async function startOrderSelftest(): Promise<string[]> {
  const failures: string[] = [];
  const fast = ['fx:a', 'fx:b', 'fx:c', 'fx:d', 'fx:e'];
  const truthMs = new Map<string, number>([
    ...fast.map((id) => [id, 10_000] as const),
    ['fx:long', 600_000],
  ]);
  const local = new Map(fast.map((id) => [id, 10_000]));
  const baseline = baselineCostsOf({ gates: { 'fx:long': { cpu_s: 600, wall_s: 600 } } });
  const launchOrder = async (
    specs: GateSpec[],
    durations: Map<string, number>,
    sched: Sched
  ): Promise<string[]> => {
    const order: string[] = [];
    await runPool(specs, {
      jobs: 2,
      heavyLimit: 2,
      failFast: false,
      durations,
      sched,
      exec: async (spec) => {
        order.push(spec.id);
        await new Promise((r) => setTimeout(r, (truthMs.get(spec.id) ?? 1_000) / 10_000));
        return { code: 0, stdout: '', stderr: '', ms: 1 };
      },
    });
    return order;
  };
  const specs = [...fast, 'fx:long'].map((id) => syntheticSpec(id, 'true'));
  // Today's formula, `new Map([...ciP90, ...durations])`, with no CI p90 for a fixture id.
  const today = new Map(local);
  const { estimates, guessed } = scheduleEstimates(specs, { local, ciP90: new Map(), baseline });
  for (const sched of ['slots', 'cores'] as const) {
    const before = await launchOrder(specs, today, sched);
    const after = await launchOrder(specs, estimates, sched);
    if (before.indexOf('fx:long') !== specs.length - 1)
      failures.push(
        `start order (${sched}): RED CONTROL: unpriced, the 600 s gate listed last must start last under today's estimates, got ${before.join(' ')}`
      );
    if (after.indexOf('fx:long') > 1)
      failures.push(
        `start order (${sched}): priced by its baseline, the 600 s gate must start in the first wave of 2, got ${after.join(' ')}`
      );
  }
  if (guessed.length !== 0)
    failures.push(
      `start order: a baseline-priced gate is measured, not guessed, got ${guessed.join(', ')}`
    );
  // CONTROL: the dependency order the runner enforces is untouched: the long gate behind fx:prep starts only after it.
  const withNeeds = [
    ...fast.map((id) => syntheticSpec(id, 'true')),
    syntheticSpec('fx:prep', 'true'),
    syntheticSpec('fx:long', 'true', ['fx:prep']),
  ];
  const needs = scheduleEstimates(withNeeds, { local, ciP90: new Map(), baseline });
  // Under `cores`, the default rule, a gate's priority is its bottom level over `needs`.
  const chained = await launchOrder(withNeeds, needs.estimates, 'cores');
  if (!(chained.indexOf('fx:prep') < chained.indexOf('fx:long')))
    failures.push(
      `start order: CONTROL: a gate must still start after the gate it needs, got ${chained.join(' ')}`
    );
  if (chained.indexOf('fx:prep') > 1)
    failures.push(
      `start order: the prerequisite of the 600 s gate inherits its priority and starts in the first wave, got ${chained.join(' ')}`
    );
  // The pure precedence: local over CI p90 over the baseline; a declared budget, else the measured median, for a gate with none; a measured wall outranks a budget.
  const pure = scheduleEstimates(
    [
      { id: 'p:local' },
      { id: 'p:ci' },
      { id: 'p:base' },
      { id: 'p:budget', budgetS: 90 },
      { id: 'p:none' },
      { id: 'p:measured-budget', budgetS: 900 },
    ],
    {
      local: new Map([
        ['p:local', 1_000],
        ['p:measured-budget', 2_000],
      ]),
      ciP90: new Map([
        ['p:local', 9_000],
        ['p:ci', 3_000],
      ]),
      baseline: baselineCostsOf({
        gates: { 'p:ci': { cpu_s: 7, wall_s: 7 }, 'p:base': { cpu_s: 5, wall_s: 5 } },
      }),
    }
  );
  const want: Record<string, number> = {
    'p:local': 1_000,
    'p:ci': 3_000,
    'p:base': 5_000,
    'p:budget': 90_000,
    // The median of the four measured walls (1, 2, 3, 5 s).
    'p:none': 2_500,
    'p:measured-budget': 2_000,
  };
  for (const [id, ms] of Object.entries(want))
    if (pure.estimates.get(id) !== ms)
      failures.push(`start order: ${id} must be priced ${ms} ms, got ${pure.estimates.get(id)}`);
  if (pure.guessed.join(',') !== 'p:budget,p:none')
    failures.push(`start order: guessed must name p:budget,p:none, got ${pure.guessed.join(',')}`);
  const empty = scheduleEstimates([{ id: 'e:x' }], {
    local: new Map(),
    ciP90: new Map(),
    baseline: {},
  });
  if (empty.estimates.has('e:x') || empty.guessed.length !== 0)
    failures.push(
      'start order: with nothing measured the pool keeps its own fallback, so no price is invented'
    );
  return failures;
}

/**
 * W13: a runPool or planAdmission call that names no rule runs `cores`. Three gates each measured at half a core (1 cpu-s over 2 s wall) on `jobs` 2: the core budget fits all three at once (1.5 <= 2), the slots rule only two. Returns the failures.
 */
async function defaultSchedSelftest(): Promise<string[]> {
  const failures: string[] = [];
  const ids = ['selftest:half-1', 'selftest:half-2', 'selftest:half-3'];
  const specs = ids.map((id) => syntheticSpec(id, 'true'));
  const costs = new Map<string, GateCost>(ids.map((id) => [id, { cpuMs: 1_000, wallMs: 2_000 }]));
  const peakOf = async (sched: Sched | undefined): Promise<number> => {
    let live = 0;
    let peak = 0;
    await runPool(specs, {
      jobs: 2,
      heavyLimit: 1,
      failFast: false,
      durations: new Map(),
      costs,
      ...(sched === undefined ? {} : { sched }),
      exec: async () => {
        live += 1;
        peak = Math.max(peak, live);
        await new Promise((r) => setTimeout(r, 40));
        live -= 1;
        return { code: 0, stdout: '', stderr: '', ms: 1 };
      },
    });
    return peak;
  };
  const unnamed = await peakOf(undefined);
  if (unnamed !== 3)
    failures.push(
      `runPool with no sched must pack by the core budget (three half-core gates at once on jobs 2), ran ${unnamed} at once`
    );
  const slots = await peakOf('slots');
  if (slots !== 2)
    failures.push(
      `CONTROL: an explicit sched 'slots' must keep one slot per gate (2 at once), ran ${slots}`
    );
  if (DEFAULT_SCHED !== 'cores')
    failures.push(
      `the default rule the pool and the runner share must be 'cores', is '${DEFAULT_SCHED}'`
    );
  // `--list --json` carries the facts W13's Accept reads: an unselected gate is left out, a prerequisite is kept, and `slow` and `needs` ride each row.
  const rows = listRows(
    [
      { ...syntheticSpec('selftest:list-slow', 'true', ['selftest:list-pre']), slow: true },
      { ...syntheticSpec('selftest:list-pre', 'true'), gate: false },
      syntheticSpec('selftest:list-off', 'true'),
    ],
    new Set(['selftest:list-slow'])
  );
  if (
    rows.map((r) => r.id).join() !== 'selftest:list-slow,selftest:list-pre' ||
    rows[0]?.slow !== true ||
    rows[0].needs.join() !== 'selftest:list-pre' ||
    rows[1]?.slow !== false
  )
    failures.push(
      `listRows: selected gate plus prerequisite with slow and needs, got ${JSON.stringify(rows)}`
    );
  const planned = planAdmission(specs, { jobs: 2, durations: new Map(), costs }).byId.get(ids[0]);
  if (planned?.cores !== 0.5)
    failures.push(
      `planAdmission with no sched must budget a measured gate at its width (0.5 cores), got ${planned?.cores}`
    );
  return failures;
}

/**
 * The runner's anti-vacuity control, wired into the `ci` npm key itself so it
 * cannot sit behind a flag nothing invokes -- the exact failure
 * check-gate-reachability recorded for check-i18n-cross-locale, which shipped
 * broken behind a flag no caller passed.
 *
 * A planted failing gate must produce: exit 1, BOTH captured streams printed
 * verbatim, the gate named in the summary, and its dependent reported skipped
 * rather than passed. If any leg does not fire, the runner's green means
 * nothing, so this refuses to proceed.
 */
/**
 * Replace `stream.write` and return the function that puts the original slot back. Node's streams answer `write` from the prototype, so restoring by assigning a saved bound copy leaves an own `write` property shadowing it after the test (review f797ca53.3); the restore deletes an own property the stream did not have, or puts back the descriptor it did.
 */
export function swapWrite(
  stream: NodeJS.WriteStream,
  write: (chunk: unknown) => boolean
): () => void {
  const own = Object.getOwnPropertyDescriptor(stream, 'write');
  (stream as { write: unknown }).write = write;
  return () => {
    if (own === undefined) delete (stream as { write?: unknown }).write;
    else Object.defineProperty(stream, 'write', own);
  };
}

/**
 * The NOTE `narrowPlan` prints when gates.lock.json changed and its rows cannot be compared with the base, so every scoped gate is in T; '' when the rows were compared (`lockRows` defined) or the lock did not change.
 */
export function narrowLockNote(
  lockRows: string[] | undefined,
  lockChanged: boolean,
  head: string
): string {
  if (!lockChanged || lockRows !== undefined) return '';
  return `  NOTE: ${LOCK_FILE} changed and its rows could not be compared with ${head === '' ? 'a base (no receipt head)' : head.slice(0, 9)}, so every scoped gate is in T\n`;
}

async function selftest(): Promise<number> {
  // Started first and awaited last: two real runner processes whose seconds of startup and kill grace overlap everything below.
  const processCheck = runnerProcessSelftest();
  // Started beside it: the git-fixture and real-clock sub-selftests, about 24 s of the selftest's wall in this process, run in child runners of their own (SELFTEST_PARTS).
  const partChecks = selftestPartGroups(process.platform).map((names) => startSelftestPart(names));
  const specs = [
    syntheticSpec('selftest:pass', 'echo selftest-pass'),
    syntheticSpec('selftest:fail', `echo ${SELFTEST_OUT}; echo ${SELFTEST_ERR} >&2; exit 3`),
    syntheticSpec('selftest:dependent', 'echo selftest-dependent-ran', ['selftest:fail']),
  ];

  const captured: string[] = [];
  const reporter = createReporter({ idWidth: 20, out: (text) => captured.push(text) });
  const meta = { jobs: 2, failFast: false, wallMs: 0 };
  reporter.header(specs.length, meta);
  const results = await runPool(buildGraph(specs, new Set(specs.map((s) => s.id))), {
    jobs: 2,
    heavyLimit: 1,
    failFast: false,
    durations: new Map(),
    exec: (spec) => execGate(spec, { cwd: REPO_ROOT, mergeOutput: false, ...PROFILE_OPTS }),
    onFinish: (result) => {
      reporter.finish(result);
    },
  });
  const exitCode = reporter.footer(results, meta);
  const text = captured.join('');

  const failures: string[] = [];
  // EVERY require_ COUNTS. The printed total used to be a hand-kept sum of literals ("9 + 1 + ... + 4 + 11"), which nothing kept in step with the calls: it read 413 while the W2.4 advance and select controls ran uncounted, and it left out two sub-selftests (local-warn, quick-clone) entirely.
  let requireCount = 0;
  const require_ = (cond: boolean, message: string): void => {
    requireCount += 1;
    if (!cond) failures.push(message);
  };
  require_(exitCode === 1, `a failing gate must make the run exit 1, got ${exitCode}`);
  require_(text.includes(SELFTEST_OUT), "the failing gate's captured stdout was not printed");
  require_(text.includes(SELFTEST_ERR), "the failing gate's captured stderr was not printed");
  require_(/FAIL {2}selftest:fail/.test(text), 'the failing gate was not named as FAIL');
  require_(text.includes('exit 3'), "the failing gate's exit code was not reported");
  require_(
    results.find((r) => r.id === 'selftest:dependent')?.status === 'skipped',
    'a dependent of a failed gate must be skipped, not passed'
  );
  require_(
    !text.includes('selftest-dependent-ran'),
    'a dependent of a failed gate must not execute'
  );
  require_(
    results.find((r) => r.id === 'selftest:pass')?.status === 'ok',
    'the passing control gate did not pass'
  );
  require_(!text.includes('selftest-pass'), "a passing gate's output must stay quiet");
  // FINDING KEYS (PLAN-carried-red-finding-keys test 9). The planted failing gate above printed two markers and no `::finding::` line, so its receipt entry must be null -- "nothing parsable", never "no findings" -- and the passing gate must have no entry at all. The parser's own plants and controls follow in findingsSelftest().
  require_(
    JSON.stringify(receiptFindings(results, () => {})) === '{"selftest:fail":null}',
    `a failed gate with no ::finding:: line must record null, got ${JSON.stringify(receiptFindings(results, () => {}))}`
  );
  const keyed = findingsSelftest();
  for (const f of keyed.failures) require_(false, f);

  await liveLineSelftest(require_);
  pytestScopeSelftest(require_);

  // THE TIMELINE (report.ts timelineOf): every launched gate has a start and an end relative to the run's start, a skipped one has none, and the footer prints the tail with them. The footer above had no startedAt, which is the control: it must print no timeline.
  {
    const t0 = Math.min(...results.flatMap((r) => (r.readyAt === undefined ? [] : [r.readyAt])));
    const tl = sparse(timelineOf(results, t0));
    const pass = tl['selftest:pass'];
    require_(
      pass !== undefined &&
        pass.start >= 0 &&
        pass.end >= pass.start &&
        pass.ready !== undefined &&
        tl['selftest:fail'] !== undefined &&
        tl['selftest:dependent'] === undefined,
      `the timeline must time every launched gate from the run's start and omit a skipped one, got ${JSON.stringify(tl)}`
    );
    const timed: string[] = [];
    createReporter({ idWidth: 20, out: (t) => timed.push(t) }).footer(results, {
      ...meta,
      startedAt: t0,
    });
    const tail = timed.join('');
    require_(
      /last to finish/.test(tail) && /-> +\d+\.\d+s +1 {2}selftest:pass/.test(tail),
      `the footer must print the tail with start, end and cores, got:\n${tail}`
    );
    require_(
      !text.includes('last to finish'),
      'CONTROL: a footer with no startedAt must print no timeline'
    );
  }

  // A GATE'S DECLARED ENV REACHES ITS PROCESS, as its CI step's `env:` does. execGate spawned without it, so tutorial-player's PUBLIC_VIDEO_CDN_BASE_URL never applied locally and the gate failed in every clean clone while passing in CI (2026-09-26). The control spec fails unless the variable arrives.
  const envSpec = {
    ...syntheticSpec('selftest:env', '[ "$CI_RUNNER_SELFTEST_ENV" = arrived ]'),
    env: { CI_RUNNER_SELFTEST_ENV: 'arrived' },
  };
  const envRun = await execGate(envSpec, { cwd: REPO_ROOT, mergeOutput: false });
  require_(envRun.code === 0, "a gate's declared env did not reach its process");
  const bare = await execGate(
    syntheticSpec('selftest:env-control', '[ "$CI_RUNNER_SELFTEST_ENV" = arrived ]'),
    {
      cwd: REPO_ROOT,
      mergeOutput: false,
    }
  );
  require_(bare.code !== 0, 'CONTROL: without a declared env the variable must be absent');
  // A GitHub expression is the workflow's to evaluate, never a literal to inject.
  const exprRun = await execGate(
    {
      ...syntheticSpec('selftest:env-expr', '[ -z "$CI_RUNNER_SELFTEST_EXPR" ]'),
      env: { CI_RUNNER_SELFTEST_EXPR: '${{ github.ref_name }}' },
    },
    { cwd: REPO_ROOT, mergeOutput: false }
  );
  require_(exprRun.code === 0, 'a ${{ }} env value was injected locally as a literal');

  // GLOB SEMANTICS, both directions. These three were all FALSE before the `**\/` fix, and the first one is a live defect: manifest.ts declares `paths: ['**\/*.sh']` for check:ci-shell-size under a comment saying "deliberately not path-narrowed", while the gate itself enumerates with the git pathspec `*.sh`, which DOES match at the root.
  require_(globToRegExp('**/*.sh').test('run.sh'), '**/*.sh must match a root-level run.sh');
  require_(
    globToRegExp('**/*.sh').test('.ci/scripts/quality/check-npmrc.sh'),
    '**/*.sh must still match a nested .sh'
  );
  require_(
    !globToRegExp('**/*.sh').test('packages/cli/src/index.ts'),
    'CONTROL: **/*.sh must NOT match a .ts, or the pattern matches everything'
  );
  // The two paths below are ASSEMBLED rather than written out. They name files that do not exist -- that is the point of a glob fixture -- and test_gate_paths_exist.py scans this source for path literals and requires every one to exist. Writing them plainly made that gate red, correctly.
  const dirA = ['private', 'account'].join('/');
  const dirB = ['private', 'renet'].join('/');
  require_(
    globToRegExp(`${dirA}/**`).test(`${dirA}/src/nope.ts`),
    'a trailing ** must match beneath the directory'
  );
  require_(
    !globToRegExp(`${dirA}/**`).test(`${dirB}/src/nope.ts`),
    'CONTROL: a directory glob must not match a sibling directory'
  );

  // A GITLINK MUST WIDEN, NOT PASS THROUGH. `git diff --name-only` names a changed submodule as ONE entry (mode 160000), so a `private/x/**` glob can never match it. Both directions against the real repo, with a precondition so the case cannot pass because the fixture stopped being a submodule.
  const gitlink = firstGitlink();
  if (gitlink === undefined) {
    require_(false, 'CONTROL: no gitlink found in HEAD, so the expansion case proves nothing');
  } else {
    const expanded = expandGitlinks([gitlink, 'package.json'], () => {});
    require_(
      expanded.includes(`${gitlink}/**`),
      `a changed ${gitlink} must widen to ${gitlink}/**`
    );
    require_(expanded.includes(gitlink), 'the gitlink entry itself must survive');
    require_(
      expanded.includes('package.json') && !expanded.includes('package.json/**'),
      'CONTROL: an ordinary file must pass through unwidened'
    );
  }

  // ORDERING, END TO END, THROUGH main() ITSELF. The two select() controls below exercise the FUNCTION; neither would notice `--list` moving back above the `select()` call, which is exactly the regression that shipped: `--list` returned before selection ran, so `--list --changed` printed all 314 specs whatever the scoping did, and a measurement taken from it was reported to the
  // operator by an instrument that could not have shown otherwise.
  //
  // A unit test on select() cannot see that; only the real argv path can. The first draft of this spawned `process.execPath run.ts`, which fails because node cannot execute TypeScript -- so it drives main() in-process with argv set and stdout captured. Same path, no interpreter, no subprocess.
  // A throw from `entry` carries the stdout captured before it as `stdout` (review 70eb7f5b.2), so a caller can still show what was printed.
  const listOutput = async (
    argv: string[],
    entry: () => Promise<number> = main
  ): Promise<string> => {
    const realArgv = process.argv;
    let captured = '';
    process.argv = [realArgv[0], realArgv[1], ...argv];
    const restoreOut = swapWrite(process.stdout, (chunk: unknown): boolean => {
      captured += String(chunk);
      return true;
    });
    try {
      await entry();
    } catch (e) {
      throw Object.assign(e instanceof Error ? e : new Error(String(e)), { stdout: captured });
    } finally {
      process.argv = realArgv;
      restoreOut();
    }
    return captured;
  };
  const listGateLines = async (argv: string[]): Promise<number> =>
    (await listOutput(argv)).split('\n').filter((l) => l.startsWith('gate ')).length;
  // `--list --json` prints the rows as JSON and not the text table (review a8eb317e.1): one object per selected gate carrying `slow` and `needs`, and no `gate ` text line.
  const jsonList = await listOutput(['--list', '--json', '--only', 'check:ci-npmrc']);
  const jsonRows = ((): unknown => {
    try {
      return JSON.parse(jsonList);
    } catch {
      return null;
    }
  })();
  require_(
    Array.isArray(jsonRows) &&
      jsonRows.some((r) => (r as ListRow).id === 'check:ci-npmrc') &&
      jsonRows.every((r) => typeof (r as ListRow).slow === 'boolean') &&
      !jsonList.split('\n').some((l) => l.startsWith('gate ')),
    `--list --json must print the rows as JSON and not the text table, got ${jsonList.slice(0, 200)}`
  );
  // A gate that reads the built CLI output (packages/cli/dist/cli-bundle.cjs, dist/cli/rdc-*) declares the producer as a `needs` edge, so a rebuilt bundle moves its input hash; paths alone name no untracked output (review 4ad0ee69.1, 4ad0ee69.2).
  for (const id of ['check:ci-no-otlp-creds', 'check:ci-no-rclone-embedded']) {
    const spec = GATES.find((g) => g.id === id);
    require_(
      spec !== undefined && (spec.needs ?? []).includes('build:cli'),
      `${id} reads the built CLI bundle, so it must declare needs: ['build:cli']; got ${JSON.stringify(spec?.needs)}`
    );
  }
  // Control: a gate that reads no built output keeps no such edge, so the rule above is not a blanket one.
  require_(
    !(GATES.find((g) => g.id === 'check:ci-npmrc')?.needs ?? []).includes('build:cli'),
    'check:ci-npmrc reads no built CLI output and must not wait on build:cli'
  );
  // `--narrow --touched --print --json --paths X` THROUGH main(): one JSON document on stdout whose ids are T u A and nothing else, exit 0, nothing run. The path is the runner's own source, whose selftest gate declares `scripts/ci-runner/**`.
  {
    const realArgvT = process.argv;
    let touchedOut = '';
    let touchedErr = '';
    let touchedCode: number | undefined;
    process.argv = [
      realArgvT[0],
      realArgvT[1],
      '--narrow',
      '--touched',
      '--print',
      '--json',
      '--paths',
      'scripts/ci-runner/run.ts',
    ];
    const restoreOutT = swapWrite(process.stdout, (chunk: unknown): boolean => {
      touchedOut += String(chunk);
      return true;
    });
    const restoreErrT = swapWrite(process.stderr, (chunk: unknown): boolean => {
      touchedErr += String(chunk);
      return true;
    });
    try {
      touchedCode = await main();
    } catch (e) {
      touchedErr += String(e);
    } finally {
      process.argv = realArgvT;
      restoreOutT();
      restoreErrT();
    }
    const doc = ((): {
      mode?: string;
      ids?: string[];
      F?: string[];
      C?: string[];
      T?: string[];
      A?: string[];
      changed?: string[];
    } => {
      try {
        return JSON.parse(touchedOut);
      } catch {
        return {};
      }
    })();
    require_(
      touchedCode === 0 && doc.mode === 'touched' && Array.isArray(doc.ids),
      `--narrow --touched --print --json must exit 0 with ONE JSON document on stdout, got code ${touchedCode}, stdout ${JSON.stringify(touchedOut.slice(0, 200))}, stderr ${JSON.stringify(touchedErr.slice(0, 300))}`
    );
    require_(
      doc.ids?.includes('check:ci-runner-selftest') === true &&
        doc.T?.includes('check:ci-runner-selftest') === true,
      "the touched set for scripts/ci-runner/run.ts must hold the runner's own selftest gate"
    );
    const union = new Set([...(doc.T ?? []), ...(doc.A ?? [])]);
    require_(
      (doc.ids ?? []).length === union.size && (doc.ids ?? []).every((id) => union.has(id)),
      'the touched ids must be exactly T u A'
    );
    require_(
      JSON.stringify(doc.changed) === '["scripts/ci-runner/run.ts"]',
      'the document must name the change set it judged'
    );
    require_(
      /T {2}inputs the fix touched/.test(touchedErr) && !touchedOut.includes('ci-runner:'),
      'under --json the human lines go to stderr and stdout stays one document'
    );
  }
  // THE OWN SCOPE ON THE LIVE LOCK (finding #90ddbb41): a runner file selected every scoped gate (330 of them for scripts/ci-runner/trace-ledger.ts on 2026-12-08), so a lease's narrow acceptance outran its 900 s limit. It now runs the gates that declare the file and the mechanism gates.
  {
    // A failed narrow run, an unparsable document or one with no `ids` array is raised with its cause (reviews f797ca53.2, 70eb7f5b.1), never read as an empty id list.
    const narrowIds = async (
      argv: string[],
      entry: () => Promise<number> = main
    ): Promise<string[]> => {
      const ownBefore = Object.getOwnPropertyDescriptor(process.stderr, 'write');
      let err = '';
      const restoreErr = swapWrite(process.stderr, (chunk: unknown): boolean => {
        err += String(chunk);
        return true;
      });
      let out = '';
      try {
        out = await listOutput(argv, entry);
        const ids = (JSON.parse(out) as { ids?: unknown } | null)?.ids;
        if (!Array.isArray(ids)) throw new Error('the document carries no ids array');
        return ids as string[];
      } catch (e) {
        const printed = out || ((e as { stdout?: string }).stdout ?? '');
        throw new Error(
          `${argv.join(' ')} failed: ${String(e)}; stdout ${JSON.stringify(printed.slice(0, 200))}, stderr ${JSON.stringify(err.slice(0, 300))}`
        );
      } finally {
        restoreErr();
        require_(
          Object.getOwnPropertyDescriptor(process.stderr, 'write')?.value === ownBefore?.value,
          'the narrow selftest must put process.stderr.write back in its own slot, leaving no shadowing own property'
        );
      }
    };
    const touchedIds = (file: string): Promise<string[]> =>
      narrowIds(['--narrow', '--touched', '--print', '--json', '--paths', file]);
    // CONTROL (review 70eb7f5b.3): each failure path raises; a helper that returned undefined or [] again turns these red.
    const rejection = async (run: Promise<unknown>): Promise<string> => {
      try {
        await run;
      } catch (e) {
        return String(e);
      }
      return '';
    };
    const noIds = await rejection(narrowIds(['--list', '--json', '--only', 'check:ci-npmrc']));
    require_(
      noIds.includes('no ids array'),
      `a narrow document without an ids array must raise, got ${JSON.stringify(noIds)}`
    );
    const thrown = await rejection(
      narrowIds([], async () => {
        process.stdout.write('partial-before-throw');
        throw new Error('planted main failure');
      })
    );
    require_(
      thrown.includes('planted main failure') && thrown.includes('partial-before-throw'),
      `a throwing narrow run must raise its cause with the stdout printed before it, got ${JSON.stringify(thrown)}`
    );
    const scopedGates = GATES.filter((g) => g.gate && g.paths !== undefined).length;
    const ledgerIds = await touchedIds('scripts/ci-runner/trace-ledger.ts');
    require_(
      ledgerIds.length > 0 && ledgerIds.length * 4 < scopedGates,
      `a runner file must select far fewer than the ${scopedGates} scoped gates under --narrow, got ${ledgerIds.length}`
    );
    const selectorIds = await touchedIds('scripts/ci-runner/quick-select.ts');
    require_(
      RUNNER_MECHANISM_GATES.every((id) => ledgerIds.includes(id) && selectorIds.includes(id)),
      `CONTROL: a runner change (trace-ledger.ts, and the selector quick-select.ts) must still select ${RUNNER_MECHANISM_GATES.join(', ')}; got ${selectorIds.join(',')}`
    );
    const leafIds = await touchedIds('.ci/rediacc_ci/quality/npmrc.py');
    require_(
      leafIds.includes('check:ci-npmrc') && !leafIds.includes('check:ci-runner-selftest'),
      `CONTROL: a gate's own script must still select that gate under --narrow, and no runner gate; got ${leafIds.join(',')}`
    );
    const liveLock = fs.readFileSync(path.join(REPO_ROOT, LOCK_FILE), 'utf8');
    const rows = JSON.parse(liveLock) as { id: string; leaves?: string[] }[];
    const moved = rows.map((r) =>
      r.id === 'check:ci-npmrc' ? { ...r, leaves: [...(r.leaves ?? []), 'x'] } : r
    );
    require_(
      lockRowsChanged(liveLock, JSON.stringify(moved))?.join() === 'check:ci-npmrc' &&
        lockRowsChanged(liveLock, liveLock)?.length === 0,
      "a change to one gate's row in the live lock must name exactly that gate, and an unchanged lock none"
    );
    // The wide fallback is said out loud (review f797ca53.1): a lock change whose rows cannot be compared prints the NOTE naming the base it tried.
    const blindNote = narrowLockNote(
      lockRowsChanged(undefined, liveLock),
      true,
      '0123456789abcdef'
    );
    require_(
      blindNote.includes(`NOTE: ${LOCK_FILE} changed`) &&
        blindNote.includes('could not be compared with 012345678') &&
        blindNote.includes('every scoped gate is in T') &&
        narrowLockNote(undefined, true, '').includes('a base (no receipt head)'),
      `a lock change whose rows cannot be compared must print the wide-fallback NOTE, got ${JSON.stringify(blindNote)}`
    );
    require_(
      narrowLockNote(lockRowsChanged(liveLock, liveLock), true, '0123456789abcdef') === '' &&
        narrowLockNote(undefined, false, '0123456789abcdef') === '',
      'CONTROL: a lock whose rows were compared, or a change set without the lock, prints no NOTE'
    );
    // The seam restore (review f797ca53.3): a stream that answered `write` from its prototype has no own `write` after the restore, and one with an own `write` gets that same function back.
    {
      const proto = { write: (): boolean => false };
      const bare = Object.create(proto) as NodeJS.WriteStream;
      swapWrite(bare, () => true)();
      const ownWrite = (): boolean => false;
      const owned = { write: ownWrite } as unknown as NodeJS.WriteStream;
      swapWrite(owned, () => true)();
      require_(
        !Object.prototype.hasOwnProperty.call(bare, 'write') &&
          (owned as { write: unknown }).write === ownWrite,
        'swapWrite must delete an own write it added and put back an own write it replaced'
      );
    }
  }
  const onlyOne = await listGateLines(['--list', '--only', 'check:ci-npmrc']);
  require_(
    onlyOne === 1,
    `--list must print the SELECTION: --only one id printed ${onlyOne} gate lines`
  );
  // CONTROL: a bare --list must print many. Without this the assertion above also passes on a --list that prints nothing at all.
  const allGates = await listGateLines(['--list']);
  require_(
    allGates > 50,
    `CONTROL: a bare --list must print the whole set, got ${allGates} -- the --only case proves nothing without this`
  );

  // `--list` MUST REFLECT THE SELECTION. Before this it returned before select() ran, so a scoped list was indistinguishable from a full one -- and no oracle could assert on a selection it could not read.
  const listSpecs = [
    syntheticSpec('selftest:list-a', 'true'),
    syntheticSpec('selftest:list-b', 'true'),
  ];
  const listSel = select(listSpecs, { ...EMPTY_OPTS, only: ['selftest:list-a'] }, () => {});
  require_(
    listSel.ids.has('selftest:list-a') && !listSel.ids.has('selftest:list-b'),
    'select() must honour --only'
  );
  require_(
    select(listSpecs, EMPTY_OPTS, () => {}).ids.size === 2,
    'CONTROL: with no flags select() must keep every gate, or --only proves nothing'
  );

  // THE CAPTURE FOLDERS ARE PRUNED. Every run writes one under ~/.claude/gate-samples/<checkout>/<day>/, and each lease and clone has a checkout folder of its own, so without this they only ever grow.
  const samplesTop = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-samples-'));
  try {
    const at = Date.parse('2026-12-26T12:00:00Z');
    for (const rel of ['a/2026-12-11/r', 'a/2026-12-12/r', 'a/notes', 'gone/2026-11-01/r'])
      fs.mkdirSync(path.join(samplesTop, rel), { recursive: true });
    pruneSamples(samplesTop, at);
    require_(
      !fs.existsSync(path.join(samplesTop, 'a/2026-12-11')) &&
        !fs.existsSync(path.join(samplesTop, 'gone')),
      'a capture day older than 14 days, and a checkout folder it leaves empty, are deleted'
    );
    require_(
      fs.existsSync(path.join(samplesTop, 'a/2026-12-12/r')) &&
        fs.existsSync(path.join(samplesTop, 'a/notes')),
      'CONTROL: a capture day inside 14 days and a folder that is no day stay'
    );
  } finally {
    fs.rmSync(samplesTop, { recursive: true, force: true });
  }

  // THE DURATION CACHE MUST NOT LEARN FROM FAILURES. It feeds the tier oracle in check-gate-manifest, which judges the FLOOR of `recent` -- so a single fast failure of a slow gate is indistinguishable from the gate becoming cheap, and demands it be moved into the pre-push lane forever. Both directions, because "records nothing" would pass the first assertion alone.
  const durDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-dur-'));
  const durCache = path.join(durDir, 'gate-durations.json');
  const durResult = (id: string, status: GateResult['status'], ms: number): GateResult => ({
    id,
    gate: true,
    status,
    ms,
    exitCode: status === 'ok' ? 0 : 1,
    stdout: '',
    stderr: '',
    rerun: 'true',
  });
  saveDurations(durCache, new Map(), [
    durResult('selftest:dur-ok', 'ok', 4321),
    durResult('selftest:dur-fail', 'fail', 11),
    durResult('selftest:dur-blocked', 'blocked', 12),
  ]);
  const durWritten = JSON.parse(fs.readFileSync(durCache, 'utf-8')) as Record<string, unknown>;
  fs.rmSync(durDir, { recursive: true, force: true });
  require_(
    durWritten['selftest:dur-fail'] === undefined,
    'a FAILED run must not enter the duration cache -- it poisons the tier oracle floor'
  );
  require_(
    durWritten['selftest:dur-blocked'] === undefined,
    'a BLOCKED run must not enter the duration cache either'
  );
  require_(
    (durWritten['selftest:dur-ok'] as { recent?: number[] } | undefined)?.recent?.[0] === 4321,
    'CONTROL: a PASSING run must still be recorded, or the two assertions above prove nothing'
  );

  // THE RECEIPT MUST NOT CLAIM A WHOLE LANE IT DID NOT RUN. `--changed` was missing from this condition until 2026-09-06: `select()` drops every gate whose declared `paths` the diff does not touch, and the run still wrote `whole: true` -- the field the pre-push guard reads to authorise a push. Measured on this tree the same day: a `--changed` receipt claimed `whole`
  // while its own selection prose said "30 gate(s) path-scoped".
  require_(
    narrowingFlags({ ...EMPTY_OPTS, changed: true }).includes('--changed'),
    '--changed must narrow the receipt: it drops every path-declaring gate'
  );
  require_(
    narrowingFlags({ ...EMPTY_OPTS, only: ['x'] }).includes('--only'),
    '--only must narrow the receipt'
  );
  require_(
    narrowingFlags({ ...EMPTY_OPTS, skip: ['x'] }).includes('--skip'),
    '--skip must narrow the receipt'
  );
  require_(
    narrowingFlags(EMPTY_OPTS).length === 0,
    'CONTROL: an unnarrowed quick run must still report the whole lane, or the three above prove nothing'
  );
  // THE FAIL-FAST HOLE (agent/plans/PLAN-gate-scheduling-learned.md T1): gates --fail-fast never launched are written `blocked`, which the push guard reads as a verdict, so a --fail-fast receipt must not claim the whole lane. A stage stop and --narrow run less than the lane by design.
  require_(
    narrowingFlags(parseArgs(['--quick', '--fail-fast'])).includes('--fail-fast'),
    '--fail-fast must narrow the receipt: the gates it skips are written blocked'
  );
  // K2: a stage stop writes no receipt, and a run it did not stop judged the whole lane, so the flag must not narrow; quick-clone.ts passes =preflight on every whole-lane run.
  require_(
    narrowingFlags(parseArgs(['--quick', '--stop-on-stage-red'])).length === 0 &&
      narrowingFlags(parseArgs(['--quick', '--stop-on-stage-red=preflight'])).length === 0,
    '--stop-on-stage-red (bare and =preflight) must not narrow the receipt: a stopped run writes none, an unstopped one ran the whole lane'
  );
  require_(
    narrowingFlags(parseArgs(['--quick', '--stop-on-cheap-red'])).length === 0 &&
      parseArgs(['--stop-on-cheap-red']).stopOnCheapRed === true &&
      parseArgs(['--quick']).stopOnCheapRed === undefined,
    '--stop-on-cheap-red must be off unless asked for, and must not narrow the receipt: a stopped run writes none, an unstopped one ran the whole lane'
  );
  require_(
    narrowingFlags(parseArgs(['--quick', '--narrow'])).includes('--narrow'),
    '--narrow must narrow the receipt'
  );
  require_(
    narrowingFlags(parseArgs(['--quick', '--verbose', '--json'])).length === 0,
    'CONTROL: flags that only change output must not narrow, or the three above prove nothing'
  );
  require_(
    parseArgs(['--stop-on-stage-red']).stopOnStageRed === '1' &&
      parseArgs(['--stop-on-stage-red=preflight']).stopOnStageRed === 'preflight' &&
      parseArgs(['--stop-on-stage-red=1']).stopOnStageRed === '1',
    'bare --stop-on-stage-red means stage 1; =preflight and =1 parse'
  );
  const refusedArgs = (argv: string[]): boolean => {
    try {
      parseArgs(argv);
      return false;
    } catch {
      return true;
    }
  };
  require_(
    refusedArgs(['--stop-on-stage-red=2']),
    'an unknown stage must be refused, not read as stage 1'
  );
  require_(refusedArgs(['--print']), '--print without --narrow must be refused');
  require_(refusedArgs(['--events', 'rel/ev.jsonl']), '--events must refuse a relative path');
  // THE TOUCHED READING AND THE INCREMENTAL REPORT (big-batch landing, G1): `--narrow --touched` and `--report-file <abs>`.
  {
    const parsed = (argv: string[]): Options | undefined => {
      try {
        return parseArgs(argv);
      } catch {
        return undefined;
      }
    };
    require_(
      parsed(['--narrow', '--touched', '--print', '--json', '--paths', 'a'])?.narrowTouched ===
        true,
      '--narrow --touched must parse and select the touched reading'
    );
    require_(
      parsed(['--narrow', '--print'])?.narrowTouched === false,
      'CONTROL: a plain --narrow is not the touched reading'
    );
    require_(refusedArgs(['--touched']), '--touched without --narrow must be refused');
    require_(
      parsed(['--only', 'x', '--report-file', '/abs/r.jsonl'])?.reportFile === '/abs/r.jsonl',
      '--report-file must parse an absolute path'
    );
    require_(
      refusedArgs(['--report-file', 'rel/r.jsonl']) && refusedArgs(['--report-file']),
      '--report-file must refuse a relative path and a missing value'
    );
    require_(
      refusedArgs(['--narrow', '--print', '--report-file', '/abs/r.jsonl']) &&
        refusedArgs(['--list', '--report-file', '/abs/r.jsonl']),
      '--report-file with --print or --list must be refused: neither runs a gate, so the file would never be written'
    );
  }
  require_(
    refusedArgs(['--narrow', '--only', 'x']),
    '--narrow must refuse --only, being its own selection'
  );
  require_(!refusedArgs(['--quick', '--narrow', '--print']), 'CONTROL: --narrow --print parses');
  require_(
    refusedArgs(['--paths', 'a']) && refusedArgs(['--whole-tree']),
    '--paths and --whole-tree without --narrow must be refused'
  );
  require_(
    refusedArgs(['--narrow', '--paths', 'a', '--whole-tree']) &&
      refusedArgs(['--narrow', '--paths']),
    '--paths with --whole-tree, or with no path, must be refused'
  );
  require_(
    JSON.stringify(parseArgs(['--narrow', '--paths', 'a', 'b,c', '--print']).narrowPaths) ===
      '["a","b","c"]',
    '--paths must read every argument up to the next flag, commas included'
  );
  {
    const pathless = [{ id: 'g', run: 'npm run g', paths: [], leaves: [], ciOnly: undefined }];
    const base = {
      root: REPO_ROOT,
      changed: ['Dockerfile'],
      matches: matchesAny,
      scriptsNow: {},
      scriptsBase: {},
    };
    require_(
      touchedSlow(pathless, base).length === 1,
      'CONTROL: the quick lane still selects a path-less gate on any change (rule 4)'
    );
    require_(
      touchedSlow(pathless, { ...base, failOpen: NARROW_FAIL_OPEN }).length === 0,
      '--narrow must not select a path-less gate just because something changed (rule 4 off)'
    );
  }
  {
    // THE REAL check:ci-python-types ROW (worklist #2bd450e3). Path-less, `--narrow` never selected it for a .py edit outside its leaf closure (rule 4 is off there), and 304 mypy findings piled up unseen 2026-12-03..08. Judged on the live manifest spec through narrowCandidate, the projection narrowPlan itself uses, and on the live lock row whose `paths` the input hash matches.
    const id = 'check:ci-python-types';
    const spec = GATES.find((s) => s.id === id);
    const row = readLock().find((e) => e.id === id);
    require_(spec !== undefined && row !== undefined, `${id} must be in the manifest and the lock`);
    const narrowPicks = (file: string): boolean =>
      spec !== undefined &&
      touchedSlow([narrowCandidate(spec)], {
        root: REPO_ROOT,
        changed: [file],
        matches: matchesAny,
        scriptsNow: {},
        scriptsBase: {},
        failOpen: NARROW_FAIL_OPEN,
        ownGlobal: { globs: RUNNER_OWN_GLOBS, mechanism: RUNNER_MECHANISM_GATES, lockRows: [] },
      }).length === 1;
    for (const file of [
      '.claude/hooks/stop/worklist.py',
      'conftest.py',
      '.devcontainer/toolchain.env',
    ])
      require_(
        narrowPicks(file),
        `CONTROL: --narrow must select ${id} when ${file} changes (mypy follows imports from any .py; the pin picks the mypy)`
      );
    require_(
      !narrowPicks('packages/cli/src/index.ts'),
      `--narrow must not select ${id} for a .ts change: its paths are the Python corpus, not the tree`
    );
    // input-hash.ts's own matcher, not the selector's: this half is a claim about what the hash reads.
    const hashed = (file: string): boolean => (row?.paths ?? []).some((g) => matchGlob(g, file));
    require_(
      hashed('.claude/hooks/stop/worklist.py') && hashed('conftest.py'),
      `CONTROL: the lock row of ${id} must hash every .py, root included, so a .py edit moves its input hash and the receipt cannot carry it`
    );
    require_(
      !hashed('packages/cli/src/index.ts'),
      `the lock row of ${id} must not hash a .ts file's content: a content-only .ts edit carries it`
    );
  }
  {
    // `--touched` IS T u A: a planted fail and its cluster stay out, and without the flag the same parts give all four.
    const parts = { F: ['g:f'], C: ['g:f', 'g:c'], T: ['g:t'], A: ['g:a', 'g:t'] };
    require_(
      [...narrowSetOf(parts, true)].join() === 'g:t,g:a',
      '--narrow --touched must hold T and A only: no F id, no C id'
    );
    require_(
      [...narrowSetOf(parts, false)].join() === 'g:f,g:c,g:t,g:a',
      'CONTROL: a plain --narrow still holds F, C, T and A, so the case above is the flag at work'
    );
  }
  // THE NARROW CHANGE SET IS THE COMMIT'S, NOT THE TREE'S (hostinger bug report 2026-11-20, defect 7).
  {
    const fakeGit =
      (calls: string[][]) =>
      (args: readonly string[]): string | undefined => {
        calls.push([...args]);
        const a = args.join(' ');
        if (a === 'diff --cached --name-only')
          return 'Dockerfile\npackages/cli/templates/single-service/docker-compose.yml\npackages/cli/src/templates/embedded.generated.ts';
        if (a === 'diff --name-only HEAD0 HEAD') return '';
        if (a === 'diff --name-only HEAD0')
          return 'Dockerfile\npackages/cli/templates/single-service/docker-compose.yml\npackages/cli/src/templates/embedded.generated.ts\n.claude/other-session.py';
        if (a === 'ls-files --others --exclude-standard') return '.claude/untracked-peer.py';
        return undefined;
      };
    const calls: string[][] = [];
    const staged = narrowChangeSet({}, 'HEAD0', fakeGit(calls));
    require_(
      staged?.paths.length === 3 && !staged.paths.some((p) => p.startsWith('.claude/')),
      "the default narrow change set is the staged three; a peer session's dirty files must not be in it"
    );
    require_(
      !calls.some((c) => c[0] === 'ls-files') &&
        !calls.some((c) => c.join(' ') === 'diff --name-only HEAD0'),
      'the default narrow change set must not read the working tree (no untracked listing, no diff against the receipt head)'
    );
    const whole = narrowChangeSet({ narrowWholeTree: true }, 'HEAD0', fakeGit([]));
    require_(
      whole?.paths.includes('.claude/other-session.py') === true &&
        whole.paths.includes('.claude/untracked-peer.py'),
      '--whole-tree must still see every dirty and untracked path'
    );
    // N-24: in a lease the dirty and untracked paths are the writer's own, so they are selected; without the flag the same dirty edit selects nothing.
    const lease = narrowChangeSet({}, 'HEAD0', fakeGit([]), true);
    require_(
      lease?.paths.includes('.claude/other-session.py') === true &&
        lease.paths.includes('.claude/untracked-peer.py'),
      'N-24: a dirty lease must select its uncommitted and untracked paths'
    );
    require_(
      narrowChangeSet({}, 'HEAD0', (a) =>
        a.join(' ') === 'diff --cached --name-only' || a.join(' ') === 'diff --name-only HEAD0 HEAD'
          ? ''
          : a.join(' ') === 'diff --name-only HEAD0'
            ? 'scripts/x.ts'
            : undefined
      )?.paths.length === 0,
      'CONTROL: outside a lease the same dirty edit is not selected (staged only), so the lease case above is the flag at work'
    );
    const explicit = narrowChangeSet({ narrowPaths: ['x/y.ts'] }, 'HEAD0', fakeGit([]));
    require_(
      explicit?.paths.length === 1 && explicit.paths[0] === 'x/y.ts',
      '--paths must be the whole change set, whatever is staged or dirty'
    );
    require_(
      narrowChangeSet({}, 'HEAD0', () => undefined) === undefined,
      'CONTROL: git that cannot answer yields no change set, not an empty one read as clean'
    );
  }
  {
    // DT7: in a lease the anchor is the merge-base with the main checkout's branch tip; the receipt is not consulted.
    const fake = (a: readonly string[]): string | undefined => {
      if (a.join(' ') === '-C /m symbolic-ref --short HEAD') return '1125-1';
      if (a.join(' ') === '-C /m rev-parse 1125-1') return 'TIP';
      if (a.join(' ') === 'merge-base HEAD TIP') return 'BASE';
      return undefined;
    };
    require_(
      leaseAnchor('/m', fake) === 'BASE',
      'a lease with no record anchors on merge-base(HEAD, live branch tip)'
    );
    require_(
      leaseAnchor('/m', fake, () => 'CUT') === 'CUT',
      'a lease with a record anchors on the base it was cut at, not on the merge-base with a main checkout that may have moved to another line'
    );
    {
      // The production wiring: a record under <main>/.git/rediacc-worktrees/<basename of the lease>.json is found through leaseRecordBase (review 8bca594a.1).
      const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lease-anchor-'));
      try {
        const records = path.join(tmp, 'main', '.git', 'rediacc-worktrees');
        fs.mkdirSync(records, { recursive: true });
        const cut = 'c'.repeat(40);
        fs.writeFileSync(
          path.join(records, 'agent-x.json'),
          JSON.stringify({ id: 'agent-x', base: { '.': cut } })
        );
        const leaseDir = path.join(tmp, 'leases', 'agent-x');
        require_(
          leaseAnchor('/m', fake, () => leaseRecordBase(path.join(tmp, 'main'), leaseDir)) === cut,
          'the production recorded-base wiring reads <main>/.git/rediacc-worktrees/<lease>.json'
        );
        require_(
          leaseRecordBase(path.join(tmp, 'main'), path.join(tmp, 'leases', 'other')) === '',
          'a lease with no record under the main checkout reads no base'
        );
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
    }
    {
      let threw = false;
      try {
        leaseAnchor('/m', fake, () => {
          throw new Error('corrupt record');
        });
      } catch {
        threw = true;
      }
      require_(
        threw,
        'CONTROL: a corrupt lease record stops the anchor instead of falling back to the merge-base'
      );
    }
    {
      // The lease branch of narrowPlan's receipt choice never reads the copied main receipt (review be935e63.2).
      let reads = 0;
      const viaLease = narrowReceipt('BASE', () => {
        reads++;
        return '{"head":"MAIN","failed":["x"]}';
      });
      require_(
        reads === 0 && viaLease?.head === 'BASE' && viaLease.failed?.length === 0,
        'in a lease narrowPlan must take the anchor receipt and never read the main receipt'
      );
      const viaMain = narrowReceipt(undefined, () => '{"head":"MAIN","failed":["x"]}');
      require_(
        viaMain?.head === 'MAIN' && viaMain.failed?.[0] === 'x',
        'CONTROL: outside a lease the receipt is read'
      );
      require_(
        narrowReceipt(undefined, () => '{ nope') === undefined,
        'CONTROL: an unreadable receipt outside a lease gives undefined, so --narrow names the missing receipt'
      );
      for (const text of ['null', '[]', '3', '"x"'])
        require_(
          narrowReceipt(undefined, () => text) === undefined,
          `CONTROL: a receipt whose JSON is ${text} gives undefined, not a value narrowPlan would dereference`
        );
    }
    {
      const r = leaseReceipt('BASE');
      require_(
        r.head === 'BASE' && r.failed?.length === 0 && Object.keys(r.findings ?? {}).length === 0,
        'a lease narrows on its anchor with no carried fails, never on the copied main receipt'
      );
    }
    {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'selftest-key-'));
      const put = (rel: string, body: string): void => {
        fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
        fs.writeFileSync(path.join(dir, rel), body);
      };
      put('package.json', '{}');
      put('scripts/ci-runner/a.ts', 'one');
      put('.ci/config/gate-costs.json', '{}');
      put('.ci/rediacc_ci/core/m.py', 'x = 1');
      put('.ci/rediacc_ci/tests/test_m.py', 'x = 1');
      const k1 = selftestKey(dir);
      put('scripts/ci-runner/a.ts', 'two');
      require_(selftestKey(dir) !== k1, 'a runner source edit must change the selftest key');
      put('scripts/ci-runner/a.ts', 'one');
      require_(selftestKey(dir) === k1, 'CONTROL: restoring the source restores the key');
      // #5b659137: the selftest reads config and python outside the runner tree; a key blind to them let an old marker skip a run that would now fail.
      put('.ci/config/gate-costs.json', '{"x":1}');
      require_(
        selftestKey(dir) !== k1,
        'an edit to a CI config the selftest reads must change the key'
      );
      put('.ci/config/gate-costs.json', '{}');
      put('.ci/rediacc_ci/core/m.py', 'x = 2');
      require_(
        selftestKey(dir) !== k1,
        'an edit to rediacc_ci python the selftest imports must change the key'
      );
      put('.ci/rediacc_ci/core/m.py', 'x = 1');
      put('.ci/rediacc_ci/tests/test_m.py', 'x = 2');
      require_(selftestKey(dir) === k1, 'CONTROL: a rediacc_ci test file is not a selftest input');
      put('.ci/rediacc_ci/core/__pycache__/m.cpython-314.pyc', 'junk');
      require_(selftestKey(dir) === k1, 'CONTROL: a python cache is not a selftest input');
      fs.rmSync(dir, { recursive: true, force: true });
    }
    {
      // selftestCached (review be935e63.3, worklist #5b659137): skip only in a lease, record only an unforced top-level pass over unchanged inputs, and let a red erase the pass.
      const passDir = fs.mkdtempSync(path.join(os.tmpdir(), 'selftest-pass-'));
      try {
        let ran = 0;
        const logged: string[] = [];
        const drive = (
          inLease: boolean,
          force: boolean,
          rc: number,
          keys: readonly string[] = ['K']
        ): Promise<number> => {
          let n = 0;
          return selftestCached({
            inLease,
            force,
            passDir,
            key: () => keys[Math.min(n++, keys.length - 1)] ?? 'K',
            run: async () => {
              ran++;
              return rc;
            },
            log: (t) => logged.push(t),
          });
        };
        const has = (k: string): boolean => fs.existsSync(path.join(passDir, k));
        await drive(false, false, 0);
        require_(
          ran === 1 && !has('K'),
          'outside a lease the selftest always runs and records no pass'
        );
        await drive(true, false, 1);
        require_(ran === 2 && !has('K'), 'a failing selftest in a lease records no pass marker');
        await drive(true, false, 0);
        require_(ran === 3 && has('K'), 'a passing selftest in a lease records the marker');
        // Review 89e3db64.1: a red outside a lease erases the marker a lease left for the same content.
        const mainRed = await drive(false, false, 1);
        require_(
          ran === 4 && mainRed === 1 && !has('K'),
          'a failing selftest outside a lease deletes the marker for its key'
        );
        await drive(true, false, 0);
        require_(ran === 5 && has('K'), 'CONTROL: the marker is back before the next assertions');
        ran = 3;
        const skipped = await drive(true, false, 1);
        require_(
          ran === 3 && skipped === 0 && logged.some((t) => t.includes('skipped')),
          'a lease with a marker for this key skips the run, says so, and reports 0'
        );
        // The #5b659137 shape: a forced run goes red on content that holds a marker. The red must erase it, or the next unforced run skips on a pass the forced run just disproved.
        const red = await drive(true, true, 1);
        require_(
          ran === 4 && red === 1 && !has('K'),
          'a forced red deletes the marker for its key'
        );
        await drive(true, false, 1);
        require_(ran === 5, 'after a red erased the marker, the unforced run really runs');
        await drive(true, true, 0);
        require_(ran === 6 && !has('K'), 'a forced pass runs and writes no marker');
        await drive(true, false, 0, ['K1', 'K2']);
        require_(
          ran === 7 &&
            !has('K1') &&
            !has('K2') &&
            logged.some((t) => t.includes('changed while it ran')),
          'a pass whose inputs changed mid-run records no marker for either content'
        );
        await drive(true, false, 0, ['K1', 'K1']);
        require_(
          ran === 8 && has('K1'),
          'CONTROL: the same pass over unchanged inputs records the marker'
        );
        const seen: (string | undefined)[] = [];
        const prior = process.env.CI_RUNNER_SELFTEST_FORCE;
        await forcingDescendants(async () => {
          seen.push(process.env.CI_RUNNER_SELFTEST_FORCE);
        });
        require_(
          seen[0] === '1' && process.env.CI_RUNNER_SELFTEST_FORCE === prior,
          'a top-level selftest forces every runner it starts (so none writes a marker) and restores the variable after'
        );
      } finally {
        fs.rmSync(passDir, { recursive: true, force: true });
      }
    }
    require_(
      leaseAnchor('/m', () => undefined) === undefined,
      'CONTROL: git that cannot answer gives no lease anchor, so the receipt reading applies'
    );
    const oneFile = narrowChangeSet({}, 'BASE', (a) =>
      a.join(' ') === 'diff --cached --name-only'
        ? ''
        : a.join(' ') === 'diff --name-only BASE HEAD'
          ? 'scripts/ci-runner/lease-seed.ts'
          : undefined
    );
    require_(
      oneFile?.paths.length === 1 && oneFile.paths[0] === 'scripts/ci-runner/lease-seed.ts',
      'in a lease a one-file change is the whole change set, anchored on the base'
    );
  }
  require_(
    receiptDue(parseArgs(['--quick']), false) &&
      !receiptDue(parseArgs(['--quick', '--narrow']), false) &&
      !receiptDue(parseArgs(['--quick']), true),
    'a --quick run writes the receipt; --narrow and a dropped-gate merge do not'
  );

  // THE RECEIPT NAMES THE TREE JUDGED FROM THE START, OR NONE.
  require_(receiptTree('aaa', 'aaa') === 'aaa', 'an unmoved HEAD must be vouched for');
  require_(
    receiptTree('aaa', 'bbb') === '',
    'a HEAD that moved mid-run must vouch for NO tree -- the end tree was never judged'
  );
  require_(receiptTree('', '') === '', 'CONTROL: an unreadable HEAD vouches for nothing either');
  require_(
    parseStaleSubmodules(' 1844b07 s (heads/main)\n+a1f430b private/account (a1f430b)').join() ===
      'private/account',
    'a submodule checked out off its gitlink (a + line) must void the receipt (#a423d9ab)'
  );
  require_(
    parseStaleSubmodules(' 1844b07 s (heads/main)\n-5c82fec private/elite').length === 0,
    'CONTROL: an in-step or uninitialised submodule is not reported as off its gitlink'
  );

  // --receipt-out: a snapshot clone's run lands where the pushing checkout's guard reads, and nowhere else.
  require_(
    receiptPathFor(parseArgs(['--quick', '--receipt-out', '/snap/receipt.json'])) ===
      '/snap/receipt.json',
    '--receipt-out must redirect the receipt to the given path'
  );
  require_(
    receiptPathFor(parseArgs(['--quick'])) === RECEIPT_PATH,
    "CONTROL: without --receipt-out the receipt stays in this checkout's own cache"
  );
  // A lease's --narrow reads the main checkout's receipt, which the seed copies; no receipt is no copy and no failure.
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-lease-receipt-'));
    const rel = path.relative(REPO_ROOT, RECEIPT_PATH);
    const live = path.join(dir, 'live');
    const lease = path.join(dir, 'lease');
    try {
      fs.mkdirSync(lease);
      seedReceipt(lease, live);
      require_(
        !fs.existsSync(path.join(lease, rel)),
        'CONTROL: a main checkout with no receipt seeds none into the lease'
      );
      fs.mkdirSync(path.dirname(path.join(live, rel)), { recursive: true });
      fs.writeFileSync(path.join(live, rel), '{"failed":[]}');
      seedReceipt(lease, live);
      require_(
        fs.readFileSync(path.join(lease, rel), 'utf8') === '{"failed":[]}',
        "the seed must copy the main checkout's receipt to the path --narrow reads in the lease"
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  // DT8: a lease's typecheck cache is seeded from the main checkout's, prefixes rewritten in tsbuildinfo files and stamps alike, the main side untouched.
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-lease-tscache-'));
    const live = path.join(dir, 'live');
    const lease = path.join(dir, 'trees', 'lease');
    try {
      fs.mkdirSync(live, { recursive: true });
      fs.mkdirSync(lease, { recursive: true });
      require_(
        seedTypecheckCache(lease, live, dir).includes('none') &&
          !fs.existsSync(cacheDirFor(lease, dir)),
        'CONTROL: a main checkout with no typecheck cache seeds no lease directory'
      );
      const src = cacheDirFor(live, dir);
      // tree-write: safe under the mkdtemp dir passed to cacheDirFor as the cache root, never the tree
      fs.mkdirSync(src, { recursive: true });
      // The `tree-write: safe` pragmas below lean on this: the cache root is the mkdtemp dir, so nothing lands in the tree (review b8289f14.2).
      require_(
        path.relative(dir, src) !== '' && !path.relative(dir, src).startsWith('..'),
        'the lease typecheck-cache control must write under its own temp directory, never the tree'
      );
      const prefixLive = path.relative(src, live).split(path.sep).join('/');
      const prefixLease = path.relative(cacheDirFor(lease, dir), lease).split(path.sep).join('/');
      const body = `{"packageJsons":["${prefixLive}/node_modules/a/package.json"]}`;
      // tree-write: safe under the mkdtemp dir passed to cacheDirFor as the cache root, never the tree
      fs.writeFileSync(path.join(src, 'p.tsbuildinfo'), body);
      const stampBody = JSON.stringify({
        v: 1,
        args: ['--tsBuildInfoFile', path.join(src, 'p.tsbuildinfo')],
        files: { [path.join(live, 'a.ts')]: null },
      });
      // tree-write: safe under the mkdtemp dir passed to cacheDirFor as the cache root, never the tree
      fs.writeFileSync(path.join(src, 'p.stamp.json'), stampBody);
      const note = seedTypecheckCache(lease, live, dir);
      const got = fs.readFileSync(path.join(cacheDirFor(lease, dir), 'p.tsbuildinfo'), 'utf8');
      require_(
        got === body.split(prefixLive).join(prefixLease) && prefixLive !== prefixLease,
        "the seeded tsbuildinfo must name the lease's files, not the main checkout's"
      );
      const seededStamp = JSON.parse(
        fs.readFileSync(path.join(cacheDirFor(lease, dir), 'p.stamp.json'), 'utf8')
      ) as { args: string[]; files: Record<string, null> };
      require_(
        seededStamp.args[1] === path.join(cacheDirFor(lease, dir), 'p.tsbuildinfo') &&
          path.join(lease, 'a.ts') in seededStamp.files &&
          !(path.join(live, 'a.ts') in seededStamp.files) &&
          note.includes('1 stamp(s)'),
        "a seeded stamp must name the lease's cache file and the lease's inputs, so its sha1 fallback judges the lease's own files"
      );
      require_(
        fs.readFileSync(path.join(src, 'p.tsbuildinfo'), 'utf8') === body,
        "the seed must never write into the main checkout's cache"
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  // A tsbuildinfo that cannot be read costs a cold typecheck, never the lease seed (review 91209a47.1).
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-lease-tsbad-'));
    const live = path.join(dir, 'live');
    const lease = path.join(dir, 'trees', 'lease');
    try {
      fs.mkdirSync(live, { recursive: true });
      fs.mkdirSync(lease, { recursive: true });
      const src = cacheDirFor(live, dir);
      // tree-write: safe under the mkdtemp dir passed to cacheDirFor as the cache root, never the tree
      fs.mkdirSync(path.join(src, 'bad.tsbuildinfo'), { recursive: true });
      // tree-write: safe under the mkdtemp dir passed to cacheDirFor as the cache root, never the tree
      fs.writeFileSync(path.join(src, 'good.tsbuildinfo'), '{}');
      let note = '';
      let threw = false;
      try {
        note = seedTypecheckCache(lease, live, dir);
      } catch {
        threw = true;
      }
      require_(
        !threw &&
          note.includes('1 tsbuildinfo') &&
          note.includes('1 unreadable') &&
          fs.existsSync(path.join(cacheDirFor(lease, dir), 'good.tsbuildinfo')),
        `an unreadable tsbuildinfo must be skipped while a readable one still seeds, got ${threw ? 'a throw' : note}`
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  // seedPublicKeys: copies only the public lines, and each skip branch says why (review 4de21416.1).
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-lease-keys-'));
    const live = path.join(dir, 'live');
    const lease = path.join(dir, 'lease');
    const keyRel = 'private/account/.cache/public-keys.env';
    try {
      fs.mkdirSync(path.join(lease, 'private', 'account'), { recursive: true });
      require_(
        seedPublicKeys(lease, live).includes('none in the main checkout') &&
          !fs.existsSync(path.join(lease, keyRel)),
        'CONTROL: a main checkout with no public-key cache seeds none'
      );
      fs.mkdirSync(path.dirname(path.join(live, keyRel)), { recursive: true });
      const text =
        '# rediacc public-key cache v1\nACCOUNT_ED25519_PUBLIC_KEY=abc\n# secret note\nACCOUNT_PRIVATE_KEY_X=zzz\nOTHER=1\n';
      fs.writeFileSync(path.join(live, keyRel), text);
      require_(
        publicKeyLines(text).join('|') ===
          '# rediacc public-key cache v1|ACCOUNT_ED25519_PUBLIC_KEY=abc',
        'only the version header and ACCOUNT_*_PUBLIC_KEY= lines may travel'
      );
      seedPublicKeys(lease, live);
      require_(
        fs.readFileSync(path.join(lease, keyRel), 'utf8') ===
          '# rediacc public-key cache v1\nACCOUNT_ED25519_PUBLIC_KEY=abc\n',
        'the seeded cache must hold the public lines and nothing else'
      );
      const bare = path.join(dir, 'bare');
      fs.mkdirSync(bare);
      require_(
        seedPublicKeys(bare, live).includes('no private/account in this tree') &&
          !fs.existsSync(path.join(bare, keyRel)),
        'a tree with no private/account gets no cache directory'
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
  require_(
    wholeLane('/main') === '`npm run ci:quick` in /main' && narrowScript('/main') === 'ci',
    'in a lease the narrow messages must name the main checkout and the script a lease can run'
  );
  require_(
    wholeLane(undefined) === '`npm run ci:quick`' && narrowScript(undefined) === 'ci:quick',
    'CONTROL: outside a lease the narrow messages name ci:quick and no other checkout'
  );
  let relRefused = false;
  try {
    parseArgs(['--receipt-out', 'relative/receipt.json']);
  } catch {
    relRefused = true;
  }
  require_(
    relRefused,
    '--receipt-out must refuse a relative path, which would resolve against an arbitrary cwd'
  );
  require_(
    narrowingFlags(parseArgs(['--quick', '--receipt-out', '/snap/r.json'])).length === 0,
    '--receipt-out must not narrow the lane: it changes where the verdict is written, not which gates run'
  );
  // A narrowed run keeps an existing whole receipt; a whole run replaces anything.
  {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-receipt-'));
    const dest = path.join(dir, 'receipt.json');
    try {
      require_(
        !narrowedWouldReplaceWhole(dest, false),
        'CONTROL: a narrowed run with no receipt on disk writes one'
      );
      fs.writeFileSync(dest, JSON.stringify({ whole: true }));
      require_(
        narrowedWouldReplaceWhole(dest, false),
        'a narrowed run must not replace a whole receipt'
      );
      require_(
        !narrowedWouldReplaceWhole(dest, true),
        'CONTROL: a whole run replaces a whole receipt'
      );
      fs.writeFileSync(dest, JSON.stringify({ whole: false }));
      require_(
        !narrowedWouldReplaceWhole(dest, false),
        'CONTROL: a narrowed run replaces a narrowed receipt'
      );
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // T2.10: --lane/--shard PARSING. Both required together, or neither -- a lone --lane silently running the WHOLE manifest (because opts.only stayed undefined) would look exactly like a successful, narrower replay.
  const laneShardParseCases: [string[], boolean][] = [
    [['--lane', 'quality-code'], true],
    [['--shard', '1/4'], true],
    [['--lane', 'quality-code', '--shard', '1/4'], false],
    [[], false],
    [['--shard', 'abc'], true],
    [['--shard', '0/4'], true],
    [['--shard', '5/4'], true],
  ];
  for (const [argv, wantThrow] of laneShardParseCases) {
    let threw = false;
    try {
      parseArgs(argv);
    } catch {
      threw = true;
    }
    require_(
      threw === wantThrow,
      `parseArgs(${JSON.stringify(argv)}) should ${wantThrow ? '' : 'NOT '}throw`
    );
  }

  // T2.10: resolveLaneShard, against a synthetic manifest so this control never depends on what any real lane happens to hold today.
  const laneDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-lane-'));
  const shardsDir = path.join(laneDir, '.ci', 'config', 'shards');
  fs.mkdirSync(shardsDir, { recursive: true });
  const gateSpecs: GateSpec[] = [
    syntheticSpec('selftest:lane-a', 'true'),
    syntheticSpec('selftest:lane-b', 'true'),
  ];
  fs.writeFileSync(
    path.join(shardsDir, 'fixture-lane.json'),
    JSON.stringify({
      lane: 'fixture-lane',
      of: 2,
      generatedAt: '2026-09-26T00:00:00.000Z',
      legs: [
        { index: 1, ids: ['selftest:lane-a'] },
        { index: 2, ids: ['selftest:lane-b'] },
      ],
    })
  );
  fs.writeFileSync(
    path.join(shardsDir, 'fixture-test-lane.json'),
    JSON.stringify({
      lane: 'fixture-test-lane',
      of: 1,
      generatedAt: '2026-09-26T00:00:00.000Z',
      legs: [{ index: 1, ids: ['playwright:some-spec.test.ts'] }],
    })
  );
  fs.writeFileSync(
    path.join(shardsDir, 'fixture-mixed.json'),
    JSON.stringify({
      lane: 'fixture-mixed',
      of: 1,
      generatedAt: '2026-09-26T00:00:00.000Z',
      legs: [{ index: 1, ids: ['selftest:lane-a', 'playwright:some-spec.test.ts'] }],
    })
  );
  require_(
    resolveLaneShard('fixture-lane', { index: 1, of: 2 }, gateSpecs, laneDir).join(',') ===
      'selftest:lane-a',
    'resolveLaneShard must return exactly leg 1 of a gate-backed lane'
  );
  let missingRefused = false;
  try {
    resolveLaneShard('no-such-lane', { index: 1, of: 1 }, gateSpecs, laneDir);
  } catch {
    missingRefused = true;
  }
  require_(missingRefused, 'resolveLaneShard must refuse a lane with no committed manifest');
  let testLaneRefused = false;
  try {
    resolveLaneShard('fixture-test-lane', { index: 1, of: 1 }, gateSpecs, laneDir);
  } catch (err) {
    testLaneRefused = /are check gates/.test((err as Error).message);
  }
  require_(
    testLaneRefused,
    'resolveLaneShard must refuse (by name) a leg whose units are not check gates'
  );
  let mixedRefused = false;
  try {
    resolveLaneShard('fixture-mixed', { index: 1, of: 1 }, gateSpecs, laneDir);
  } catch (err) {
    mixedRefused = /mixed leg cannot be replayed/.test((err as Error).message);
  }
  require_(mixedRefused, 'resolveLaneShard must refuse a leg mixing gate and non-gate units');
  fs.rmSync(laneDir, { recursive: true, force: true });

  // T2.10 END TO END, against the REAL committed manifest, through main() itself -- the same `listGateLines` harness the --list/--only control above uses. Skips only while no lane has ever been sharded to disk yet, which this box's own acceptance requires this session to have already fixed by the time selftest runs.
  const realManifest = path.join(REPO_ROOT, '.ci', 'config', 'shards', 'quality-code.json');
  if (fs.existsSync(realManifest)) {
    const file = parseShardManifest(fs.readFileSync(realManifest, 'utf-8'), 'quality-code');
    const leg1 = legIds(file, 1, file.of);
    // Some of leg 1's ids are `gate: false` prerequisite steps (`check:lint` is the shared step several `check:lint:*` gates ride, per shardPlan's own step-sharing merge), and `select()` never selects those on their own -- they run only through a real gate's `needs` closure. `--list` therefore prints one "gate " line per real gate in the leg, not one per id in the manifest.
    const gateFlagById = new Map(GATES.map((g) => [g.id, g.gate]));
    const wantGateLines = leg1.filter((id) => gateFlagById.get(id) === true).length;
    const printed = await listGateLines([
      '--list',
      '--lane',
      'quality-code',
      '--shard',
      `1/${file.of}`,
    ]);
    require_(
      printed === wantGateLines,
      `--lane quality-code --shard 1/${file.of} must print exactly leg 1's ${wantGateLines} gate(s) (of ${leg1.length} unit id(s)), printed ${printed}`
    );
  } else {
    require_(
      false,
      'CONTROL: .ci/config/shards/quality-code.json must exist for the end-to-end check to mean anything'
    );
  }

  // THE RUSAGE WRAPPER (PLAN-ci-quick-cpu-scheduling 2.1), both directions: a busy gate must read as CPU and a sleeping one must not, or cpuMs is a wall clock under another name. Then the two exit paths the wrapper sits in front of: a signal must still read as a signal, and CANNOT_RUN must still reach the pool as blocked.
  const wrapOpts = { cwd: REPO_ROOT, mergeOutput: false };
  if (process.platform !== 'win32') {
    const busy = await execGate(
      // A FIXED AMOUNT OF WORK, not a wall-clock window: `while (( SECONDS < e ))` burned whatever CPU the host left it in about 1-2 s, and on a loaded host (2026-10-01: a VM fleet and two writers) that was 466 ms against a 500 ms floor. 400k iterations cost about 0.3-0.9 s of CPU whatever the load; the floor sits well above the sleeping control's 100 ms.
      syntheticSpec('selftest:cpu-busy', 'i=0; while (( i < 400000 )); do ((i++)); done'),
      wrapOpts
    );
    require_(
      (busy.cpuMs ?? 0) > 200,
      `a busy gate must report cpuMs > 200, got ${busy.cpuMs} over ${busy.ms} ms wall`
    );
    const idle = await execGate(syntheticSpec('selftest:cpu-sleep', 'sleep 1'), wrapOpts);
    require_(
      idle.cpuMs !== undefined && idle.cpuMs < 100,
      `CONTROL: a sleeping gate must report cpuMs < 100, got ${idle.cpuMs} -- or cpuMs is wall time`
    );
    const killed = await execGate(syntheticSpec('selftest:kill9', 'kill -9 $$'), wrapOpts);
    require_(
      killed.code === null && killed.stderr.includes('terminated by signal'),
      `kill -9 $$ must still report a signal, got code ${killed.code}`
    );
    const termed = await execGate(syntheticSpec('selftest:term', 'kill -TERM $BASHPID'), wrapOpts);
    require_(
      termed.code === null && termed.stderr.includes('signal SIGTERM'),
      `a gate killed by SIGTERM (outer status 143) must report the signal, got code ${termed.code}`
    );
    // THE KILL TIMER, in process, both directions: a gate that never exits is killed at its limit WITH its whole group (the `tail` is a grandchild of the spawned shell, so killing the shell alone would leave it), and a gate that finishes inside its limit is untouched.
    const hungPidFile = path.join(os.tmpdir(), `ci-runner-hung-${process.pid}.pid`);
    // Raced against a 20 s watchdog, so a broken timer fails this case instead of hanging the selftest.
    let dog: NodeJS.Timeout | undefined;
    const hung = await Promise.race([
      execGate(
        syntheticSpec(
          'selftest:hung',
          `(echo $BASHPID > ${hungPidFile}; exec tail -f /dev/null); true`
        ),
        { ...wrapOpts, timeoutMs: 300 }
      ),
      new Promise<ExecOutcome>((resolve) => {
        dog = setTimeout(() => {
          killPidFile(hungPidFile);
          resolve({ code: -1, stdout: '', stderr: 'selftest watchdog: never settled', ms: 20_000 });
        }, 20_000);
      }),
    ]);
    clearTimeout(dog);
    const hungPid = Number(fs.readFileSync(hungPidFile, 'utf8').trim());
    fs.rmSync(hungPidFile, { force: true });
    await new Promise((r) => setTimeout(r, 100));
    // `tail -f` dies at once when the host's inotify instances are exhausted, which reads as "the timer did not fire". Name the cause: the fix is a sysctl, not the timer (`./run.sh setup --check` reports the floor).
    // CONTROL for the matcher: it must fire on tail's limit messages and stay quiet on the timer's own message, or the refusal below is unproven. The two literals are copied from the tail binaries, not invented: uutils tail (the notify crate's "OS file watch limit reached." and its tail-error-backend-cannot-be-used-too-many-files string, read with `strings /usr/lib/cargo/bin/coreutils/tail` on 2026-11-28) and GNU tail's "inotify cannot be used, reverting to polling". They prove the regex against those strings; whether a given host's tail prints them is what the live `tail -f` run below shows.
    const inotifyRe = /file watch limit reached|inotify/i;
    require_(
      inotifyRe.test('tail: OS file watch limit reached') &&
        inotifyRe.test('tail: inotify cannot be used, reverting to polling: Too many open files') &&
        !inotifyRe.test('selftest:hung TIMED OUT after 300ms'),
      "the host-inotify matcher must match tail's limit messages and not the kill-timer message"
    );
    require_(
      !inotifyRe.test(hung.stderr),
      `host inotify limit: \`tail -f\` failed with "${hung.stderr.trim().split('\n')[0]}" (fs.inotify.max_user_instances exhausted), so the kill-timer control cannot run; raise it with: sudo sysctl -w fs.inotify.max_user_instances=1024 fs.inotify.max_user_watches=524288 (./run.sh setup writes /etc/sysctl.d/60-rediacc-inotify.conf)`
    );
    require_(
      hung.timedOutMs === 300 &&
        hung.code === null &&
        hung.stderr.includes('selftest:hung TIMED OUT after') &&
        !pidAlive(hungPid),
      `a gate past its kill timer must be killed with its process group and named, got timedOutMs ${hung.timedOutMs}, code ${hung.code}, grandchild ${hungPid} alive ${pidAlive(hungPid)}`
    );
    const quick = await execGate(syntheticSpec('selftest:in-time', 'echo in-time'), {
      ...wrapOpts,
      timeoutMs: 10_000,
    });
    require_(
      quick.timedOutMs === undefined && quick.code === 0,
      `CONTROL: a gate inside its kill timer must pass untouched, got timedOutMs ${quick.timedOutMs}, code ${quick.code}`
    );
    // The heavy-lock timer runs in a child runner (SELFTEST_PARTS, 'heavy-lock').
  }
  const cannot = await runPool([syntheticSpec('selftest:cannot-run', 'exit 77')], {
    jobs: 1,
    heavyLimit: 1,
    failFast: false,
    durations: new Map(),
    exec: (spec) => execGate(spec, wrapOpts),
  });
  require_(cannot[0]?.status === 'blocked', `exit 77 must stay blocked, got ${cannot[0]?.status}`);
  require_(
    cannot[0]?.startAt !== undefined &&
      cannot[0].endAt !== undefined &&
      cannot[0].endAt >= cannot[0].startAt,
    'the pool must stamp startAt/endAt on a result'
  );

  // THE DURATION CACHE MUST KEEP cpu AND rssMb ACROSS A RUN THAT DID NOT TOUCH THE GATE. saveDurations rebuilds the file from loadDurationRecords, so a field the loader drops vanishes from every gate on the next write; the second save below names only another gate for exactly that reason.
  const cpuDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-cpu-'));
  const cpuCache = path.join(cpuDir, 'gate-durations.json');
  saveDurations(cpuCache, new Map(), [
    { ...durResult('selftest:cpu-a', 'ok', 2000), cpuMs: 1500, rssMb: 120 },
    durResult('selftest:cpu-none', 'ok', 900),
  ]);
  saveDurations(cpuCache, loadDurations(cpuCache), [durResult('selftest:cpu-b', 'ok', 700)]);
  const cpuRecords = loadDurationRecords(cpuCache);
  fs.rmSync(cpuDir, { recursive: true, force: true });
  const kept = cpuRecords.get('selftest:cpu-a');
  require_(
    kept?.cpu?.[0] === 1500 && kept.rssMb?.[0] === 120,
    `cpu/rssMb must survive a cache round trip, got ${JSON.stringify(kept)}`
  );
  require_(
    cpuRecords.get('selftest:cpu-none')?.cpu === undefined,
    'CONTROL: a gate that reported no cpuMs must not gain a cpu field'
  );

  // THE TWO MEMORY METHODS STAY APART, and a red run still teaches: its passing gate gains a PSS figure, which replaces the RSS one for the scheduler however large that was, and its failed gate gains nothing in this file. The failed gate's own PSS is kept apart (saveFailCosts) and budgets it until a passing run has a PSS (costsFrom).
  const memDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-mem-'));
  const memCache = path.join(memDir, 'gate-durations.json');
  const old = { ewma: 1000, recent: [1000], cpu: [900], rssMb: [11003, 22152] };
  fs.writeFileSync(
    memCache,
    JSON.stringify({ 'selftest:mem-pass': old, 'selftest:mem-red': old, 'selftest:mem-old': old })
  );
  const memRun = [
    { ...durResult('selftest:mem-pass', 'ok', 1000), rssMb: 18000, pssMb: 9000 },
    { ...durResult('selftest:mem-red', 'fail', 1000), cpuMs: 900, rssMb: 18000, pssMb: 9000 },
    { ...durResult('selftest:mem-old', 'fail', 400), cpuMs: 300, pssMb: 50 },
  ];
  saveDurations(memCache, loadDurations(memCache), memRun);
  saveFailCosts(memCache, memRun);
  // A later failure of the gate that has passed: its larger PSS must not outvote the passing one.
  saveFailCosts(memCache, [
    { ...durResult('selftest:mem-pass', 'fail', 2000), cpuMs: 900, pssMb: 30000 },
  ]);
  const memFailed = loadFailCosts(memCache);
  const memRecords = loadDurationRecords(memCache);
  const memFile = JSON.parse(fs.readFileSync(memCache, 'utf-8')) as Record<string, DurationRecord>;
  fs.rmSync(memDir, { recursive: true, force: true });
  const memCosts = costsFrom(memRecords, memFailed);
  const memPassOnly = costsFrom(memRecords);
  const memOf = (id: string): string =>
    `${memCosts.get(id)?.rssMb} ${memCosts.get(id)?.memMethod} ${memFile[id]?.memMethod}`;
  require_(
    memOf('selftest:mem-pass') === '9000 pss pss' &&
      memRecords.get('selftest:mem-pass')?.rssMb?.join() === '11003,22152,18000',
    `a passing gate of a red run must be budgeted at its PSS peak and never at the older RSS one, got ${memOf('selftest:mem-pass')}`
  );
  require_(
    memRecords.get('selftest:mem-red')?.pssMb === undefined &&
      memRecords.get('selftest:mem-red')?.rssMb?.length === 2 &&
      memPassOnly.get('selftest:mem-red')?.rssMb === 22152,
    `CONTROL: a failed gate must not enter gate-durations.json, got ${memOf('selftest:mem-red')}`
  );
  require_(
    memCosts.get('selftest:mem-red')?.rssMb === 9000 &&
      memCosts.get('selftest:mem-red')?.memMethod === 'pss',
    `a failed gate's PSS must stand in for its passing RSS while no passing run has a PSS, got ${memOf('selftest:mem-red')}`
  );
  require_(
    memFailed.get('selftest:mem-pass')?.pssMb?.join() === '30000',
    `CONTROL: the failed run's larger PSS was recorded, so the passing figure won over it, got ${JSON.stringify(memFailed.get('selftest:mem-pass'))}`
  );
  require_(
    memOf('selftest:mem-old') === '22152 rss rss',
    `CONTROL: a gate that failed in 0.4 s where it passes in 1 s keeps its passing RSS figure, named so, got ${memOf('selftest:mem-old')}`
  );

  // A FAILED RUN'S COST IS KEPT APART AND FILLS ONLY WHAT NO PASS MEASURED (costsFrom). The wall oracle's file must not gain the failure; the cores rule must see it.
  const failDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-fail-'));
  const failCache = path.join(failDir, 'gate-durations.json');
  const failed = (id: string, ms: number, cpuMs: number): GateResult => ({
    ...durResult(id, 'fail', ms),
    cpuMs,
    elastic: true,
    grantedCores: 10,
  });
  saveDurations(failCache, new Map(), [
    failed('selftest:only-failed', 1_000_000, 9_000_000),
    { ...durResult('selftest:passed-too', 'ok', 4000), cpuMs: 3000 },
  ]);
  saveFailCosts(failCache, [
    failed('selftest:only-failed', 1_000_000, 9_000_000),
    failed('selftest:passed-too', 500, 100),
    durResult('selftest:fail-no-cpu', 'fail', 700),
  ]);
  const failCosts = costsFrom(loadDurationRecords(failCache), loadFailCosts(failCache));
  const failRecords = loadDurationRecords(failCache);
  const failFile = loadFailCosts(failCache);
  fs.rmSync(failDir, { recursive: true, force: true });
  const only = failCosts.get('selftest:only-failed');
  require_(
    only?.cpuMs === 9_000_000 && only.wallMs === 1_000_000 && only.perCore === 0.9,
    `a gate that has only failed must be costed from its failed run, got ${JSON.stringify(only)}`
  );
  require_(
    !failRecords.has('selftest:only-failed'),
    "CONTROL: a failed run must not enter gate-durations.json, the tier oracle's wall"
  );
  require_(
    failCosts.get('selftest:passed-too')?.cpuMs === 3000,
    `CONTROL: a passing sample must win over a failed one, got ${JSON.stringify(failCosts.get('selftest:passed-too'))}`
  );
  require_(
    !failFile.has('selftest:fail-no-cpu'),
    'CONTROL: a failed run that reported no cpu must not be recorded'
  );

  // THE SAMPLER CROSS-CHECK: a capture that saw far more CPU than `times` flags undercount and wins; one within 20% leaves `times` alone. Only this run's lines count.
  const capDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-runner-cap-'));
  const tick = (run: string, rss: number, cpuTicks: number): string =>
    `${JSON.stringify({ v: 1, k: 'S', run, p: [{ rss_kb: rss, utime: cpuTicks, stime: 0, cutime: 0, cstime: 0 }] })}\n`;
  fs.writeFileSync(
    captureFile(capDir, 'selftest:cap'),
    tick('r1', 102400, 50) +
      tick('r1', 204800, 300) +
      tick('other-run', 9999999, 99999) +
      `${JSON.stringify({ v: 1, k: 'RUN', run: 'r1', clk_tck: 100 })}\n`
  );
  const [under, fine] = applyCaptures(
    [
      { ...durResult('selftest:cap', 'ok', 4000), cpuMs: 1000 },
      { ...durResult('selftest:cap', 'ok', 4000), cpuMs: 2900 },
    ],
    capDir,
    'r1'
  );
  fs.rmSync(capDir, { recursive: true, force: true });
  require_(
    under.undercount === true && under.cpuMs === 3000 && under.rssMb === 200,
    `a sampler total 3x times must flag undercount and win, got ${JSON.stringify(under)}`
  );
  require_(
    fine.undercount === undefined && fine.cpuMs === 2900,
    `CONTROL: a sampler within 20% of times must leave it alone, got ${JSON.stringify(fine)}`
  );

  // THE SCHEDULER (PLAN-ci-quick-cpu-scheduling section 3), through sim.ts, which drives the same admit() runPool does: the synthetic mix under both rules, and a control per claim (epsilon infinite trips the cap check, all-one-core matches slots within 1%, no reservation starves a d-8 gate, d > C runs alone on an idle pool, two 20 GB gates never overlap under M 32 GB).
  const sim = schedulerSelftest();
  for (const f of sim.failures) require_(false, `scheduler: ${f}`);
  // --sched is refused when misspelt rather than quietly falling back, or an A/B would compare slots with slots.
  require_(parseArgs(['--sched', 'cores']).sched === 'cores', '--sched cores must parse');
  let badSched = false;
  try {
    parseArgs(['--sched', 'core']);
  } catch {
    badSched = true;
  }
  require_(badSched, "CONTROL: --sched core (a typo) must be refused, not read as 'slots'");
  // W13 (PLAN-ciquick-cpu, carrying PLAN-ci-quick-cpu-scheduling P2): `cores` is the pool's OWN default, not only the runner's, so a caller that names no rule packs by measured width.
  const schedDefault = await defaultSchedSelftest();
  require_(schedDefault.length === 0, schedDefault.join('\n'));
  // W14 (PLAN-ciquick-cpu, carrying PLAN-ci-quick-cpu-scheduling P4): lanes balance on the baseline cost, and `heavy` is the measurement wherever gate-costs.json has one, on fixtures and on the real lock.
  const lanesCost = laneCostSelftest();
  require_(lanesCost.length === 0, lanesCost.join('\n'));
  // Worklist #514f8f11: a selected gate with no measured wall here is priced by the baseline, its budget or the median, so a long one starts first.
  const startOrder = await startOrderSelftest();
  require_(startOrder.length === 0, startOrder.join('\n'));

  // THE INCREMENTAL RECEIPT (input-hash.ts and the carry in this file): INCREMENTAL-PROOF-1..3 and their controls, run in a child runner started at the top (SELFTEST_PARTS).

  // --quick DIFF SELECTION (quick-select.ts). The pure half: touch, import closure, npm script change, the mutant matcher, the budget, the base fallback.
  const qs = quickSelectSelftest(os.tmpdir(), matchesAny);
  for (const f of qs.failures) require_(false, `quick-select: ${f}`);
  // THE --changed NAME-SHAPED SCOPE (select.ts, W2.4), under the runner's own glob dialect.
  const sel = selectSelftest(matchesAny);
  for (const f of sel.failures) require_(false, `select: ${f}`);
  require_(sel.assertions > 0, 'select: the selftest asserted nothing');
  // THE LOCAL ADVISORY GATE (local-warn.ts): warning in the quick lane, still blocking in CI, read from the real manifest and workflow.
  const lw = localWarnSelftest(REPO_ROOT, GATES);
  for (const f of lw.failures) require_(false, `local-warn: ${f}`);
  // THE RECEIPT CARRIES THE SOFTENED RUN: `warned` and the real exit code reach the gate's receipt entry, the verdict stays ok with exitCode 0, and an unsoftened gate carries neither.
  {
    const spec = GATES.find((g) => g.gate);
    if (spec === undefined) {
      require_(false, 'local-warn receipt: the manifest has no gate to build a receipt entry from');
    } else {
      const soft = new Map<string, string>();
      const codes = new Map<string, number | null>();
      soft.set(spec.id, `${spec.id} exited 7; fixture`);
      codes.set(spec.id, 7);
      const input = {
        specs: [spec],
        results: [{ id: spec.id, status: 'ok', exitCode: 7 }],
        carry: new Map<string, PriorGate>(),
        hashes: new Map<string, GateHash>(),
        findings: {},
        tree: 'fixture',
        disposable: false,
      };
      const warnedEntry = receiptGates({ ...input, warned: soft, warnedCodes: codes })[spec.id];
      const plainEntry = receiptGates({ ...input, warned: new Map(), warnedCodes: new Map() })[
        spec.id
      ];
      require_(
        warnedEntry?.verdict === 'ok' &&
          warnedEntry.exitCode === 0 &&
          warnedEntry.warned === `${spec.id} exited 7; fixture` &&
          warnedEntry.warnedExitCode === 7,
        `local-warn receipt: a softened gate's entry must keep verdict ok and exitCode 0 and carry warned and warnedExitCode 7, got ${JSON.stringify(warnedEntry)}`
      );
      // A gate killed by a signal has no exit code: its warnedExitCode is null, never 0 (the entry's own exitCode stays 0, the verdict being ok).
      const killedEntry = receiptGates({
        ...input,
        warned: soft,
        warnedCodes: new Map<string, number | null>([[spec.id, null]]),
      })[spec.id];
      require_(
        killedEntry?.verdict === 'ok' &&
          killedEntry.exitCode === 0 &&
          killedEntry.warnedExitCode === null,
        `local-warn receipt: a softened gate killed by a signal must carry warnedExitCode null, got ${JSON.stringify(killedEntry)}`
      );
      require_(
        plainEntry !== undefined &&
          plainEntry.warned === undefined &&
          plainEntry.warnedExitCode === undefined,
        `local-warn receipt: an unsoftened gate carries neither field, got ${JSON.stringify(plainEntry)}`
      );
    }
  }
  // END TO END THROUGH select() ITSELF, so the lane wiring is under test and not only the helper: a touched slow gate is selected, an untouched one deferred, the fast gate kept. The leaves are real files with no relative imports, so neither can reach the other's closure.
  {
    // Each fixture DECLARES paths that match nothing in the diff: a slow gate without paths is selected by any change (quick-select rule 4), which would hide whether the leaf rule selected it. The leaves sit outside scripts/ci-runner/, since a change there is a GLOBAL_INPUTS change that selects every scoped gate (rule 1) and would hide the leaf rule the same way.
    const slowSpec = (id: string, leaf: string): GateSpec => ({
      ...syntheticSpec(id, 'true'),
      slow: true,
      leaves: [leaf],
      paths: ['selftest-no-such-dir/**'],
      pathsOrigin: 'declared',
    });
    const qSpecs = [
      syntheticSpec('selftest:q-fast', 'true'),
      slowSpec('selftest:q-touched', 'scripts/lib/crc32.ts'),
      slowSpec('selftest:q-untouched', 'scripts/lib/doc-regions.ts'),
    ];
    const deps = (files: string[] | undefined, disposable = false): QuickDiffDeps => ({
      diff: () => ({ files, label: 'selftest-base' }),
      scriptsNow: () => ({}),
      disposable: () => disposable,
    });
    let said = '';
    const capture = (t: string): void => {
      said += t;
    };
    const quick = { ...EMPTY_OPTS, quick: true };
    const sel = select(qSpecs, quick, capture, deps(['scripts/lib/crc32.ts']));
    require_(
      sel.ids.has('selftest:q-touched'),
      '--quick must SELECT a slow gate whose leaf is in the diff'
    );
    require_(
      !sel.ids.has('selftest:q-untouched'),
      '--quick must DEFER a slow gate the diff does not touch'
    );
    require_(sel.ids.has('selftest:q-fast'), 'CONTROL: the fast gate must stay in the quick lane');
    require_(
      /deferred, untouched \(1\): selftest:q-untouched/.test(said),
      `the untouched slow gate must be LISTED as deferred, said: ${said}`
    );
    require_(
      select(qSpecs, quick, () => {}, deps(['scripts/lib/doc-regions.ts'])).ids.has(
        'selftest:q-untouched'
      ),
      'CONTROL: the deferred gate must be selectable when ITS leaf changes, or its deferral above says nothing about the diff'
    );
    require_(
      !select(qSpecs, quick, () => {}, deps([])).ids.has('selftest:q-touched'),
      'CONTROL: an empty diff must select no slow gate, or selection ignores the diff'
    );
    // ONE PASS (PLAN-prepush-full-cpu part 2): the touched slow gate is in this run and named in slowAdmitted, and nothing is dropped. A budget restored anywhere in the selection would drop it here, or name a budget.
    require_(
      (sel.slowAdmitted ?? []).join() === 'selftest:q-touched' &&
        (sel.droppedTouched ?? ['unset']).length === 0 &&
        !/DROPPED|budget/.test(said),
      `a touched slow gate must run in this one pass, in slowAdmitted, with nothing dropped; got slowAdmitted ${JSON.stringify(sel.slowAdmitted)}, droppedTouched ${JSON.stringify(sel.droppedTouched)}, said: ${said}`
    );
    said = '';
    const lost = select(qSpecs, quick, capture, deps(undefined));
    require_(
      !lost.ids.has('selftest:q-touched') && /could not find the last push/.test(said),
      'an unresolvable push base must select no slow gate and SAY so'
    );
    require_(
      select(qSpecs, EMPTY_OPTS, () => {}, deps([])).ids.size === 3,
      'CONTROL: without --quick every gate stays selected'
    );
    // A TOUCHED TREE WRITER IS REFUSED BY NAME, whatever it costs; the identical spec without the claim is admitted, so the refusal is about the claim.
    said = '';
    const writer = {
      ...qSpecs[1],
      mutex: ['tree:repo'],
      writesTree: 'appends a fixture row',
    };
    const wSel = select([qSpecs[0], writer], quick, capture, deps(['scripts/lib/crc32.ts']));
    require_(
      !wSel.ids.has('selftest:q-touched') &&
        /DROPPED selftest:q-touched.*writes the shared tree/.test(said),
      `a touched slow gate that writes the tree must be dropped BY NAME, said: ${said}`
    );
    // THE DROP REACHES THE SELECTION, so the receipt can name it: kind tree, and the command that runs it.
    const wDrop = wSel.droppedTouched ?? [];
    require_(
      wDrop.length === 1 &&
        wDrop[0].id === 'selftest:q-touched' &&
        wDrop[0].kind === 'tree' &&
        wDrop[0].run.includes('--only selftest:q-touched') &&
        wDrop[0].why.includes('crc32.ts'),
      `a dropped touched gate must reach sel.droppedTouched with kind tree and its --only command, got ${JSON.stringify(wDrop)}`
    );
    require_(
      (
        select([qSpecs[0], writer], quick, () => {}, deps(['scripts/lib/doc-regions.ts']))
          .droppedTouched ?? ['unset']
      ).length === 0,
      'CONTROL: the same writer with its leaf outside the diff must leave droppedTouched empty'
    );
    require_(
      (select(
        [qSpecs[0], writer],
        { ...quick, receiptOut: '/snap/r.json' },
        () => {},
        deps(['scripts/lib/crc32.ts'])
      ).droppedTouched ?? [])[0]?.run.endsWith('--receipt-out /snap/r.json') === true,
      "a dropped gate's command must carry this run's --receipt-out, so its re-run lands in the same receipt"
    );
    // A CLEAN, DISPOSABLE CLONE admits the writer; the shared checkout does not.
    said = '';
    const dSel = select([qSpecs[0], writer], quick, capture, deps(['scripts/lib/crc32.ts'], true));
    require_(
      dSel.ids.has('selftest:q-touched') &&
        /SELECTED selftest:q-touched \(tree writer; disposable clone/.test(said) &&
        (dSel.treeWritersAdmitted ?? []).includes('selftest:q-touched'),
      `in a disposable clone a touched tree writer must be SELECTED and named as one, said: ${said}`
    );
    require_(
      (dSel.droppedTouched ?? ['unset']).length === 0,
      'CONTROL: a disposable clone that admitted the writer drops nothing'
    );
  }

  // A `--only` RUN OF A DROPPED GATE MERGES INTO THE WHOLE RECEIPT OF THE SAME TREE, and nothing else does.
  {
    const whole = {
      headTree: 't',
      whole: true,
      exitCode: 0,
      failed: [] as string[],
      findings: {},
      droppedTouched: [{ id: 'x', why: 'w', reason: 'r', kind: 'tree', run: 'c' }],
      droppedVerified: {},
    };
    const onlyRun = (tree: string, ids: string[], status: string): OnlyRun => ({
      tree,
      ids,
      results: ids.map((id) => ({ id, status })),
      findings: status === 'fail' ? Object.fromEntries(ids.map((id) => [id, ['k1']])) : {},
      finishedAt: 'now',
      judgedRoot: '/r',
      stable: true,
    });
    const green = mergeDroppedVerified(whole, onlyRun('t', ['x'], 'ok')).merged;
    require_(
      green !== undefined &&
        green.whole === true &&
        sparse(green.droppedVerified).x?.exitCode === 0 &&
        sparse(green.droppedVerified).x?.headTree === 't' &&
        green.exitCode === 0 &&
        green.failed.length === 0,
      `a passing --only x at the receipt's tree must land in droppedVerified and keep whole, got ${JSON.stringify(green)}`
    );
    require_(
      mergeDroppedVerified(whole, onlyRun('u', ['x'], 'ok')).merged === undefined,
      'CONTROL: an --only run at another tree must not merge'
    );
    const step = (from: string, to: string): Advance => ({
      from,
      to,
      paths: [],
      gates: {},
      finishedAt: '',
    });
    const advanced = { ...whole, advances: [step('t', 'u')] };
    require_(
      mergeDroppedVerified(advanced, onlyRun('u', ['x'], 'ok')).merged?.droppedVerified.x
        ?.headTree === 'u',
      'an --only run at the tree a record-only advance reached must merge'
    );
    require_(
      mergeDroppedVerified(advanced, onlyRun('t', ['x'], 'ok')).merged === undefined,
      'CONTROL: once the receipt advanced, an --only run at the tree it left must not merge'
    );
    require_(
      mergeDroppedVerified({ ...whole, advances: [step('z', 'u')] }, onlyRun('u', ['x'], 'ok'))
        .merged === undefined,
      'CONTROL: an advance that does not start at the receipt tree reaches nothing'
    );
    require_(
      mergeDroppedVerified(
        { ...whole, advances: [step('t', 'u'), step('z', 'w'), step('u', 'v')] },
        onlyRun('v', ['x'], 'ok')
      ).merged === undefined,
      'CONTROL: a step past a break in the chain reaches nothing'
    );
    require_(
      mergeDroppedVerified(whole, onlyRun('', ['x'], 'ok')).merged === undefined,
      'CONTROL: an --only run whose HEAD moved (no tree) must not merge'
    );
    require_(
      mergeDroppedVerified(whole, onlyRun('t', ['y'], 'ok')).merged === undefined,
      'CONTROL: an --only run of a gate the receipt did not drop must not merge (it stays "kept")'
    );
    require_(
      mergeDroppedVerified({ ...whole, whole: false }, onlyRun('t', ['x'], 'ok')).merged ===
        undefined,
      'CONTROL: a narrowed receipt is never merged into'
    );
    const red = mergeDroppedVerified(whole, onlyRun('t', ['x'], 'fail')).merged;
    require_(
      red?.failed.includes('x') === true &&
        red.exitCode === 1 &&
        sparse(red.droppedVerified).x?.exitCode === 1 &&
        JSON.stringify(red.findings.x) === '["k1"]',
      `a red --only x must land in failed with exitCode 1 and its findings, got ${JSON.stringify(red)}`
    );
    const healed = mergeDroppedVerified(red, onlyRun('t', ['x'], 'ok')).merged;
    require_(
      healed !== undefined &&
        healed.failed.length === 0 &&
        healed.exitCode === 0 &&
        !('x' in healed.findings),
      `a later passing --only x must clear the red an earlier merge recorded, got ${JSON.stringify(healed)}`
    );
    const wholeRed = mergeDroppedVerified(
      { ...red, failed: ['check:a', 'x'], exitCode: 1 },
      onlyRun('t', ['x'], 'ok')
    ).merged;
    require_(
      wholeRed !== undefined && wholeRed.failed.join() === 'check:a' && wholeRed.exitCode === 1,
      `CONTROL: a pass of x must keep the whole lane's own failures and exit code, got ${JSON.stringify(wholeRed)}`
    );
  }

  // THE GRANT REACHES THE GATE (PLAN-prepush-full-cpu part 1): CI_RUNNER_CORES always, CI_CORE_LEASE_HELD only when the lease backs it, and an inherited held flag is dropped when this run does not hold one. 11 assertions.
  {
    const probe = syntheticSpec(
      'selftest:grant',
      `echo "granted=[$${CORES_ENV}] held=[$${LEASE_HELD_ENV}]"`
    );
    const held = await execGate(probe, { ...wrapOpts, grant: { cores: 7, leaseHeld: true } });
    require_(
      held.stdout.trim() === 'granted=[7] held=[1]',
      `a granted gate must see CI_RUNNER_CORES=7 and CI_CORE_LEASE_HELD=1, saw ${held.stdout.trim()}`
    );
    const unheld = gateEnv(probe, { cores: 3, leaseHeld: false }, { [LEASE_HELD_ENV]: '1' });
    require_(
      unheld[CORES_ENV] === '3' && unheld[LEASE_HELD_ENV] === undefined,
      `a grant the lease does not back must drop an inherited CI_CORE_LEASE_HELD, got ${JSON.stringify(unheld)}`
    );
    const declared = gateEnv({ env: { [CORES_ENV]: '99' } }, { cores: 4, leaseHeld: false }, {});
    require_(
      declared[CORES_ENV] === '4',
      `the grant must win over a declared env value, got ${declared[CORES_ENV]}`
    );
    const none = gateEnv(probe, undefined, { [CORES_ENV]: '5' });
    require_(
      none[CORES_ENV] === '5',
      'CONTROL: with no grant (a direct execGate call) the inherited env passes through untouched'
    );
    // THROUGH runPool: an elastic gate beside four one-core gates is told the area rule's grant; every gate is told a grant. C 8, the elastic gate measured at 40 cpu-s, the others 1 s each: other = 4 s, k = floor(8 / (1 + 4/40)) = 7.
    const seen = new Map<string, number>();
    const elasticSpecs: GateSpec[] = [
      { ...syntheticSpec('selftest:elastic', 'true'), cores: { min: 2, max: 'all' } },
      ...[1, 2, 3, 4].map((n) => syntheticSpec(`selftest:one-${n}`, 'true')),
    ];
    const pooled = await runPool(elasticSpecs, {
      jobs: 8,
      heavyLimit: 1,
      failFast: false,
      durations: new Map(),
      sched: 'cores',
      budget: { cores: 8, epsilon: 0, maxProcs: 16, memMb: 64 * 1024 },
      costs: new Map([
        ['selftest:elastic', { cpuMs: 40_000, wallMs: 5_000, perCore: 1 }],
        ...[1, 2, 3, 4].map((n): [string, GateCost] => [
          `selftest:one-${n}`,
          { cpuMs: 1_000, wallMs: 1_000 },
        ]),
      ]),
      exec: async (spec, grant) => {
        seen.set(spec.id, grant.cores);
        return { code: 0, stdout: '', stderr: '', ms: 1 };
      },
    });
    require_(
      seen.get('selftest:elastic') === 7,
      `the elastic gate must be granted the area rule's 7 of C 8, got ${seen.get('selftest:elastic')}`
    );
    require_(
      [1, 2, 3, 4].every((n) => seen.get(`selftest:one-${n}`) === 1),
      `every one-core gate must be told a grant of 1, got ${JSON.stringify([...seen])}`
    );
    require_(
      pooled.find((r) => r.id === 'selftest:elastic')?.grantedCores === 7 &&
        pooled.find((r) => r.id === 'selftest:elastic')?.elastic === true,
      'the grant and the elastic flag must land on the GateResult'
    );
    require_(
      grantsOf(pooled)['selftest:one-1'] === 1 && grantsOf(pooled)['selftest:elastic'] === 7,
      `the receipt's grantedCores must carry every launched gate, got ${JSON.stringify(grantsOf(pooled))}`
    );
    // A LEASE SHORT OF `min` HOLDS THE ELASTIC GATE while something runs, and the gate still runs once the lease frees: a fake lease with 1 free core and a running one-core gate.
    const order: string[] = [];
    let held1 = 0;
    const fakeLease: PoolLease = {
      held: true,
      available: async (inUse) => ({ free: Math.max(0, 2 - inUse), share: 2, total: 2 }),
      reconcile: async (c) => {
        held1 = Math.min(2, Math.ceil(c - 1e-9));
        return held1;
      },
    };
    const leased = await runPool(
      [
        { ...syntheticSpec('selftest:lease-wide', 'true'), cores: { min: 2, max: 'all' } },
        syntheticSpec('selftest:lease-one', 'true'),
      ],
      {
        jobs: 8,
        heavyLimit: 1,
        failFast: false,
        durations: new Map([
          ['selftest:lease-one', 9_000_000],
          ['selftest:lease-wide', 1_000],
        ]),
        sched: 'cores',
        budget: { cores: 8, epsilon: 0, maxProcs: 16, memMb: 64 * 1024 },
        lease: fakeLease,
        exec: async (spec, grant) => {
          order.push(`${spec.id}@${grant.cores}${grant.leaseHeld ? '+held' : ''}`);
          await new Promise((r) => setTimeout(r, spec.id === 'selftest:lease-one' ? 50 : 1));
          return { code: 0, stdout: '', stderr: '', ms: 1 };
        },
      }
    );
    require_(
      order.join() === 'selftest:lease-one@1+held,selftest:lease-wide@2+held' &&
        leased.find((r) => r.id === 'selftest:lease-wide')?.blockedBy === 'lease',
      `a lease with fewer free cores than min must hold the elastic gate with 'lease' until it frees, got ${order.join()} blockedBy ${leased.find((r) => r.id === 'selftest:lease-wide')?.blockedBy}`
    );
    require_(held1 === 0, `every token must be released when the pool drains, ${held1} still held`);

    // B11: ONE FREE TOKEN AND NOTHING RUNNING HOLDS, never launches at `min` on one token. The fake lease has 4 tokens, 3 held by another run until 150 ms; the gate's fair wall (60 cpu-s over a share of 4) is 15 s, far past the release, so it must wait for it and then start on tokens it holds.
    const t0 = Date.now();
    let mine = 0;
    const othersHold = (): number => (Date.now() - t0 < 150 ? 3 : 0);
    const lone: { at: number; cores: number }[] = [];
    const loneLease: PoolLease = {
      held: true,
      available: async (inUse) => ({
        free: Math.max(0, 4 - othersHold() - mine) + Math.max(0, mine - inUse),
        share: 4,
        total: 4,
      }),
      reconcile: async (c) => {
        mine = Math.min(Math.ceil(c - 1e-9), 4 - othersHold());
        return mine;
      },
    };
    const alone = await runPool(
      [{ ...syntheticSpec('selftest:lease-alone', 'true'), cores: { min: 2, max: 'all' } }],
      {
        jobs: 8,
        heavyLimit: 1,
        failFast: false,
        durations: new Map(),
        sched: 'cores',
        budget: { cores: 8, epsilon: 0, maxProcs: 16, memMb: 64 * 1024 },
        costs: new Map([['selftest:lease-alone', { cpuMs: 60_000, wallMs: 30_000, perCore: 1 }]]),
        lease: loneLease,
        leasePollMs: 20,
        exec: async (_spec, grant) => {
          lone.push({ at: Date.now() - t0, cores: grant.cores });
          return { code: 0, stdout: '', stderr: '', ms: 1 };
        },
      }
    );
    const aloneResult = alone.find((r) => r.id === 'selftest:lease-alone');
    require_(
      lone.length === 1 &&
        lone[0].at >= 150 &&
        lone[0].cores === 4 &&
        aloneResult?.blockedBy === 'lease' &&
        aloneResult.overLease === undefined,
      `a lease with 1 free token and nothing running must hold the elastic gate until the tokens free, then run on 4 it holds, got ${JSON.stringify(lone)} blockedBy ${aloneResult?.blockedBy} overLease ${JSON.stringify(aloneResult?.overLease)}`
    );
    require_(
      mine === 0,
      `the lone gate's tokens must be released when the pool drains, ${mine} held`
    );
    // LOAD-AWARE ADMISSION (L1, pool.ts LoadGate): a fake load of 2C starts no gate while it lasts, prints the wait message once, and the bound ends the wait; a fake 0.5C starts the gates at once; a load that falls ends the wait early. Every run here is on a virtual clock (sim.ts virtualClock) with an injected load reader and core count, at the production bound and poll (LOAD_WAIT_MAX_MS, LOAD_POLL_MS), so no wall time, timer or host load reaches a verdict: on 2026-11-29 the real-time version went red under ci:quick on a host at load 20-60, when a 50 ms event-loop stall between two 10 ms polls read as a silent gap, restarted the hold clock and printed the wait message twice.
    {
      // Set when the runs lose the race to the real timer: every reader then reports no load, so an abandoned pool starts its gate on its next poll and the failure ends the process promptly instead of holding it for the leaked real waits.
      const batch = { abandoned: false };
      const loadRun = async (
        read: (now: number) => number | undefined,
        opts: {
          clock?: PoolClock;
          maxWaitMs?: number;
          pollMs?: number;
          batch?: { abandoned: boolean };
        } = {}
      ): Promise<{ startedAt: number[]; said: string[]; ok: boolean; reads: number }> => {
        const clock = opts.clock ?? virtualClock();
        const t1 = clock.now();
        const startedAt: number[] = [];
        const said: string[] = [];
        let reads = 0;
        const load: LoadGate = {
          read: () => {
            reads += 1;
            return opts.batch?.abandoned === true ? undefined : read(clock.now() - t1);
          },
          cores: 4,
          maxWaitMs: opts.maxWaitMs ?? LOAD_WAIT_MAX_MS,
          pollMs: opts.pollMs ?? LOAD_POLL_MS,
          say: (m) => said.push(m),
        };
        const out = await runPool([syntheticSpec('selftest:load-a', 'true')], {
          jobs: 4,
          heavyLimit: 1,
          failFast: false,
          durations: new Map(),
          sched: 'cores',
          budget: { cores: 4, epsilon: 0, maxProcs: 8, memMb: 64 * 1024 },
          load,
          clock,
          exec: async () => {
            startedAt.push(clock.now() - t1);
            return { code: 0, stdout: '', stderr: '', ms: 1 };
          },
        });
        return { startedAt, said, ok: out.every((r) => r.status === 'ok'), reads };
      };
      // ISOLATION: the real load reader is poisoned for the simulated runs (os.loadavg reports 1000 and counts its callers) and they race a real 10 s timer. The poison is first shown to reach the production reader (loadGateFor's), then the simulated runs must call it zero times while their injected readers are called: a pool that read the real load fails on the count (and on `calm`), and one that slept on a real timer needs 120 s of wall for `high` and fails on the race.
      const STALL_MS = 60;
      const realLoadavg = os.loadavg;
      const wallStart = Date.now();
      let realReads = 0;
      const poisonedLoadavg = (): number[] => {
        realReads += 1;
        return [1000, 1000, 1000];
      };
      const unpoisonLoadavg = (): void => {
        os.loadavg = realLoadavg;
      };
      os.loadavg = poisonedLoadavg;
      // Review c84337dc.1: this call runs before the try whose finally restores os.loadavg, so a throw here restores it itself rather than leaving the poison installed.
      // Review fbee353e.1, eb61b045.1/.2: the restore-on-throw path is a helper the selftest drives directly, and it is driven with the production closure (`unpoisonLoadavg`, the one the guarded call below passes) so a no-op restore there fails the selftest.
      const restoreOnThrow = <T>(fn: () => T, restore: () => void): T => {
        try {
          return fn();
        } catch (err) {
          restore();
          throw err;
        }
      };
      let restoredOnThrow = false;
      let rethrown = false;
      try {
        restoreOnThrow(
          () => {
            throw new Error('planted');
          },
          () => {
            restoredOnThrow = true;
          }
        );
      } catch {
        rethrown = true;
      }
      require_(
        restoredOnThrow && rethrown,
        'restoreOnThrow must run its restore and rethrow when the guarded call throws'
      );
      // The production restore closure itself: a throw while the poison is installed must leave the real os.loadavg back, then the poison goes in again for the real call.
      let realRestored = false;
      try {
        restoreOnThrow(() => {
          throw new Error('planted');
        }, unpoisonLoadavg);
      } catch {
        realRestored = os.loadavg === realLoadavg;
      }
      require_(
        realRestored,
        'the production restore closure puts the real os.loadavg back when the guarded call throws'
      );
      os.loadavg = poisonedLoadavg;
      const poisonSeen = restoreOnThrow(
        () =>
          loadGateFor(undefined, false, () => loadReading({ [LOAD_GATE_ENV]: 'loadavg' }))?.read(),
        unpoisonLoadavg
      );
      const poisonReads = realReads;
      realReads = 0;
      let simulated:
        | {
            high: Awaited<ReturnType<typeof loadRun>>;
            calm: Awaited<ReturnType<typeof loadRun>>;
            falling: Awaited<ReturnType<typeof loadRun>>;
            unread: Awaited<ReturnType<typeof loadRun>>;
            stalled: Awaited<ReturnType<typeof loadRun>>;
            fired: number;
          }
        | 'real-timer';
      let realTimer: NodeJS.Timeout | undefined;
      let leakedReads = 0;
      try {
        simulated = await Promise.race([
          (async () => {
            const counted = virtualClock();
            const high = await loadRun(() => 8, { clock: counted, batch });
            const calm = await loadRun(() => 2, { batch });
            const falling = await loadRun((t) => (t < 6_000 ? 8 : 1), { batch });
            const unread = await loadRun(() => undefined, { batch });
            // A reader that blocks the real event loop for STALL_MS on every poll, past the 50 ms silent-gap line of a 10 ms poll: real time passes, virtual time does not, so the hold stays one wait.
            const stalled = await loadRun(
              () => {
                const until = Date.now() + STALL_MS;
                while (Date.now() < until) {
                  /* a real stall, the stressor of the 2026-11-29 flake */
                }
                return 8;
              },
              { maxWaitMs: 150, pollMs: 10, batch }
            );
            return { high, calm, falling, unread, stalled, fired: counted.fired };
          })(),
          new Promise<'real-timer'>((resolve) => {
            realTimer = setTimeout(() => resolve('real-timer'), 10_000);
          }),
        ]);
      } finally {
        clearTimeout(realTimer);
        leakedReads = realReads;
        os.loadavg = realLoadavg;
      }
      require_(
        poisonSeen === 1000 && poisonReads === 1,
        `CONTROL: the poisoned os.loadavg must reach the production load reader, or the zero-reads check below proves nothing, got ${poisonSeen} after ${poisonReads} read(s)`
      );
      require_(
        leakedReads === 0,
        `the simulated load runs must read only their injected readers, but the real load reader (os.loadavg) was called ${leakedReads} time(s)`
      );
      batch.abandoned = simulated === 'real-timer';
      const wallMs = Date.now() - wallStart;
      require_(
        simulated !== 'real-timer',
        `the simulated load runs must finish on virtual time, but 10 s of wall passed (a real timer or a real-time wait leaked into the pool)`
      );
      if (simulated !== 'real-timer') {
        const { high, calm, falling, unread, stalled, fired } = simulated;
        require_(
          high.ok &&
            high.startedAt.length === 1 &&
            high.startedAt[0] >= LOAD_WAIT_MAX_MS &&
            high.startedAt[0] <= LOAD_WAIT_MAX_MS + LOAD_POLL_MS &&
            high.said.length === 2 &&
            high.reads >= LOAD_WAIT_MAX_MS / LOAD_POLL_MS &&
            /holding gate starts for up to 120 s/.test(high.said[0]) &&
            /starting gates anyway/.test(high.said[1]) &&
            fired >= LOAD_WAIT_MAX_MS / LOAD_POLL_MS,
          `a load of 2C must hold every start until the bound, print the wait message and the bound message once each, then start the gate, got ${JSON.stringify({ ...high, fired })}`
        );
        require_(
          calm.ok &&
            calm.startedAt.length === 1 &&
            calm.startedAt[0] === 0 &&
            calm.said.length === 0,
          `a load of 0.5C must start the gate at once and print nothing, whatever the real host's load, got ${JSON.stringify(calm)}`
        );
        require_(
          falling.ok &&
            falling.startedAt[0] >= 6_000 &&
            falling.startedAt[0] <= 6_000 + LOAD_POLL_MS &&
            falling.said.length === 1,
          `a load that falls must end the wait before the bound, at the first poll after it falls, got ${JSON.stringify(falling)}`
        );
        require_(
          unread.ok && unread.startedAt[0] === 0 && unread.said.length === 0,
          `a machine that reports no load must never hold, got ${JSON.stringify(unread)}`
        );
        require_(
          stalled.ok &&
            stalled.said.length === 2 &&
            stalled.startedAt[0] >= 150 &&
            stalled.startedAt[0] <= 160,
          `a reader that stalls the real event loop must not split a simulated hold, got ${JSON.stringify(stalled)}`
        );
        require_(
          wallMs < 10_000,
          `the simulated load runs took ${wallMs} ms of wall; virtual time must not wait on real time`
        );
      }
      // CONTROL for the stall: the same STALL_MS stall on the REAL clock, three times, splits the hold into a fresh wait per stall (the 2026-11-29 shape), so the stressor above is one that the virtual clock is shown to absorb, not one that never mattered.
      {
        let stalls = 3;
        const real = await loadRun(
          () => {
            if (stalls > 0) {
              stalls -= 1;
              const until = Date.now() + STALL_MS;
              while (Date.now() < until) {
                /* a real stall */
              }
            }
            return 8;
          },
          { clock: realClock, maxWaitMs: 150, pollMs: 10 }
        );
        require_(
          real.ok && real.said.filter((m) => /holding gate starts/.test(m)).length >= 2,
          `CONTROL: on the real clock a ${STALL_MS} ms stall per poll must restart the hold (the flake's shape); it did not, so the stall control proves nothing, got ${JSON.stringify(real)}`
        );
      }
      require_(
        loadGateFor(undefined, false) !== undefined &&
          loadGateFor(2, false) === undefined &&
          loadGateFor(undefined, true) === undefined,
        'the load gate is built only for a run with no --jobs and no inherited grant'
      );
      // THE RUN'S OWN STALL (stall-gate.ts), with the machine's load at twice its cores in every case: a run whose own tasks get their CPU starts at once; one whose tasks wait is held, at most the bound; and without a figure, or under the switch, the load average holds as it always did. The files are a map, so no real scope is read.
      {
        const SLICE = '/user.slice/rediacc.slice/rediacc-gate.slice';
        const SCOPE = `${SLICE}/run-p1-i2.scope`;
        const DIR = `/sys/fs/cgroup${SCOPE}`;
        const psi = (avg10: string): string =>
          `some avg10=${avg10} avg60=99.00 avg300=99.00 total=1\nfull avg10=99.00 avg60=0.00 avg300=0.00 total=1\n`;
        // A gate's own cgroup below the scope, so the walk up to it is part of every case, and a slice above it at full stall with a limit of its own, which holds every other check run too and must never be the one read.
        const tree = (pressure: string): Record<string, string> => ({
          '/proc/self/cgroup': `0::${SCOPE}/child\n`,
          [`${DIR}/memory.max`]: '26251100160\n',
          [`${DIR}/cpu.pressure`]: pressure,
          [`/sys/fs/cgroup${SLICE}/memory.max`]: '26251100160\n',
          [`/sys/fs/cgroup${SLICE}/cpu.pressure`]: psi('100.00'),
        });
        const stallRun = async (
          files: Record<string, string>,
          env: NodeJS.ProcessEnv = {},
          at: (now: number) => Record<string, string> = () => files
        ): Promise<{ startedAt: number; said: string[] }> => {
          const clock = virtualClock();
          const real = os.loadavg;
          const twice = 2 * Math.max(1, os.availableParallelism());
          os.loadavg = () => [twice, twice, twice];
          try {
            const built = loadGateFor(undefined, false, () =>
              loadReading(env, (f) => {
                const text = at(clock.now())[f];
                if (text === undefined) throw new Error(`ENOENT ${f}`);
                return text;
              })
            );
            const said: string[] = [];
            let startedAt = Number.NaN;
            await runPool([syntheticSpec('selftest:stall-a', 'true')], {
              jobs: 4,
              heavyLimit: 1,
              failFast: false,
              durations: new Map(),
              load: built === undefined ? undefined : { ...built, say: (m) => said.push(m) },
              clock,
              exec: async () => {
                startedAt = clock.now();
                return { code: 0, stdout: '', stderr: '', ms: 1 };
              },
            });
            return { startedAt, said };
          } finally {
            os.loadavg = real;
          }
        };
        const free = await stallRun(tree(psi('0.40')));
        require_(
          free.startedAt === 0 && free.said.length === 0,
          `a run whose own tasks do not wait must start its gates whatever the machine's load, got ${JSON.stringify(free)}`
        );
        const starved = await stallRun(tree(psi(`${STALL_LIMIT_PCT + 5}.00`)));
        require_(
          starved.startedAt >= LOAD_WAIT_MAX_MS &&
            starved.startedAt <= LOAD_WAIT_MAX_MS + LOAD_POLL_MS &&
            starved.said.length === 2 &&
            starved.said.every((m) =>
              /own CPU stall .*cpu\.pressure some avg10 of run-p1-i2\.scope/.test(m)
            ),
          `a run whose own tasks wait must hold its starts to the bound and name the file it read, got ${JSON.stringify(starved)}`
        );
        const eased = await stallRun(tree(psi('0.00')), {}, (now) =>
          tree(psi(now < 6_000 ? '100.00' : `${STALL_LIMIT_PCT}.00`))
        );
        require_(
          eased.startedAt === 6_000 && eased.said.length === 1,
          `a stall back at the limit must end the wait at the next poll, got ${JSON.stringify(eased)}`
        );
        // The figure goes missing in the middle of a hold (review 01a94a0d.1): the last one read stands, so the hold keeps its bound instead of ending at the lost read.
        const lost = await stallRun(tree(psi('0.00')), {}, (now) =>
          now < 6_000 ? tree(psi('100.00')) : {}
        );
        require_(
          lost.startedAt >= LOAD_WAIT_MAX_MS && lost.said.length === 2,
          `a stall figure lost during a hold must not release the held gates, got ${JSON.stringify(lost)}`
        );
        const held = (r: { startedAt: number; said: string[] }): boolean =>
          r.startedAt >= LOAD_WAIT_MAX_MS && r.said.every((m) => m.startsWith('ci-runner: load '));
        const { [`${DIR}/cpu.pressure`]: _gone, ...noFile } = tree('');
        const fallbacks: Record<string, Record<string, string>> = {
          'no cgroup file (macOS)': {},
          'no run scope (CI)': { '/proc/self/cgroup': '0::/system.slice/runner.service\n' },
          'a scope with no memory limit': { ...tree(psi('0.40')), [`${DIR}/memory.max`]: 'max\n' },
          'an unreadable cpu.pressure': noFile,
          'a cpu.pressure with no figure': tree('\n'),
        };
        for (const [name, files] of Object.entries(fallbacks)) {
          const r = await stallRun(files);
          require_(held(r), `with ${name} the load average must decide, got ${JSON.stringify(r)}`);
        }
        const switched = await stallRun(tree(psi('0.40')), { [LOAD_GATE_ENV]: 'loadavg' });
        require_(
          held(switched),
          `${LOAD_GATE_ENV}=loadavg must bring the load average back, got ${JSON.stringify(switched)}`
        );
      }
      // A hold clock left armed across a gap with no reading must restart, not end the next wait at once (review c2c50947.1).
      const gate: LoadGate = { read: () => 8, cores: 4, maxWaitMs: 120_000, pollMs: 2_000 };
      const state: LoadWaitState = { expired: false };
      const steady = [0, 2_000, 4_000].map((t) => loadVerdict(gate, state, t));
      const afterGap = loadVerdict(gate, state, 400_000);
      const stillHeld = loadVerdict(gate, state, 402_000);
      // The run's own gates are off the reading: load 8 on 4 cores with 4 of them its own is 4, under the line (review c2c50947.2).
      const selfLoad = loadVerdict(gate, { expired: false }, 0, 4);
      const outsideLoad = loadVerdict(gate, { expired: false }, 0, 1);
      require_(
        selfLoad === 'go' && outsideLoad === 'wait',
        `a run's own cores must not count toward the load that holds it, got own=4 ${selfLoad}, own=1 ${outsideLoad}`
      );
      const edge: LoadWaitState = { expired: false };
      let control = 'wait';
      for (let t = 0; t <= 120_000; t += 2_000) control = loadVerdict(gate, edge, t);
      require_(
        steady.every((v) => v === 'wait') &&
          afterGap === 'wait' &&
          stillHeld === 'wait' &&
          control === 'go',
        `a hold clock must survive polls, restart after a silent gap, and still end at the bound, got ${JSON.stringify({ steady, afterGap, stillHeld, control })}`
      );
    }
    // CORE RELEASE and the reclaim loop run in a child runner (SELFTEST_PARTS, 'core-release' and 'reclaim-loop').
  }

  // A RETIRED FIELD IS REFUSED BY NAME; a well-formed range is not. 4 assertions.
  {
    const weighted = retiredFieldFindings([{ id: 'g', weight: 2 }]);
    require_(
      weighted.length === 1 && /g: `weight` is retired/.test(weighted[0]),
      `a spec carrying weight must be refused by name, got ${JSON.stringify(weighted)}`
    );
    require_(
      retiredFieldFindings([{ id: 'g', cores: { min: 0, max: 'all' } }]).length === 1 &&
        retiredFieldFindings([{ id: 'g', cores: { min: 4, max: 2 } }]).length === 1,
      'a cores range with min < 1 or max < min must be refused'
    );
    require_(
      retiredFieldFindings([
        { id: 'g', cores: { min: 2, max: 'all' } },
        { id: 'h', cores: { min: 1, max: 8 } },
        { id: 'i' },
      ]).length === 0,
      'CONTROL: well-formed cores ranges and a spec with none must pass'
    );
    require_(
      retiredFieldFindings(GATES as unknown[]).every((f) => !f.includes('`cores`')),
      'the real manifest must carry no malformed cores range'
    );
  }

  // THE LEASE CLIENT against fake brokers (lease-client.ts).
  const leaseCheck = await leaseClientSelftest(os.tmpdir());
  for (const f of leaseCheck.failures) require_(false, `lease-client: ${f}`);

  // PER-GATE GRANTS for launchers outside the pool (gate-cores.ts, PR-TASK 79b7e92e): a full 4-token lease makes a third take wait until a give, and an unleased run still names every gate's width.
  const gateCoreFailures = await gateCoresSelftest();
  require_(gateCoreFailures.length === 0, `gate-cores: ${gateCoreFailures.join('; ')}`);

  // THE ADVANCE (PLAN-prepush-full-cpu part 5): every refusal, the red rule, the carried-input rule and the chain. 22 assertions.
  {
    const policy = parseRecordPolicy(
      JSON.stringify({
        records: [
          { glob: 'agent/reviews/**', readers: [{ id: 'g:plan', evidence: 'x' }] },
          {
            glob: 'agent/worklist/*.jsonl',
            except: ['agent/worklist/epics.jsonl'],
            readers: [{ id: 'g:tree', evidence: 'y' }],
          },
          { glob: 'agent/quiet/**', readers: [] },
        ],
      })
    );
    const known = new Set(['g:plan', 'g:tree']);
    const whole = {
      schema: SCHEMA,
      whole: true,
      headTree: 'T0',
      exitCode: 0,
      failed: [] as string[],
      advances: [] as Advance[],
    };
    const at =
      (paths: string[]) =>
      (from: string, to: string): string[] | undefined =>
        from === 'T0' && to === 'T1' ? paths : undefined;
    const plan = (receipt: unknown, paths: string[]) =>
      planAdvance({ receipt, headTree: 'T1', policy, diff: at(paths), known });
    const ok = plan(whole, ['agent/reviews/main/clean.jsonl', 'agent/worklist/d.jsonl']);
    require_(
      ok.kind === 'advance' && ok.from === 'T0' && ok.readers.join() === 'g:plan,g:tree',
      `a record-only diff must advance with the union of its readers, got ${JSON.stringify(ok)}`
    );
    const quiet = plan(whole, ['agent/quiet/a']);
    require_(
      quiet.kind === 'advance' && quiet.readers.length === 0,
      'a record glob with no reader must advance with no gate to run'
    );
    // #ea5e31cd: a record-only commit over a red receipt must not read as green.
    require_(
      advanceExit(0, { exitCode: 1, failed: ['g'] }) === 1,
      'an advance whose readers passed over a red receipt must exit non-zero'
    );
    require_(
      advanceExit(0, { exitCode: 0, failed: ['g'] }) === 1,
      'a non-empty failed list must redden an advance whatever exitCode says'
    );
    require_(advanceExit(3, { exitCode: 0, failed: [] }) === 3, "a reader's own red must survive");
    require_(
      advanceExit(0, { exitCode: 0, failed: [] }) === 0,
      'CONTROL: an advance over a green receipt with green readers exits 0'
    );
    require_(
      plan(whole, ['agent/reviews/x.md', 'scripts/ci-runner/run.ts']).kind === 'full',
      'a diff holding one code path must run the whole lane'
    );
    require_(
      plan(whole, ['agent/worklist/epics.jsonl']).kind === 'full',
      'an `except` path must count as outside the record set'
    );
    require_(
      planAdvance({
        receipt: whole,
        headTree: 'T1',
        policy: undefined,
        diff: at(['agent/reviews/x.md']),
        known,
      }).kind === 'full',
      'no policy at HEAD must run the whole lane'
    );
    require_(
      plan({ ...whole, whole: false }, ['agent/reviews/x.md']).kind === 'full' &&
        plan({ ...whole, headTree: '' }, ['agent/reviews/x.md']).kind === 'full' &&
        plan(undefined, ['agent/reviews/x.md']).kind === 'full',
      'a narrowed receipt, a receipt naming no tree, and no receipt must each run the whole lane'
    );
    // THE RED RULE (2026-11-16): a red receipt advances past records its reds do not read, and only those.
    const red = { ...whole, exitCode: 1, failed: ['g:other'] };
    const redOk = plan(red, ['agent/reviews/x.md']);
    require_(
      redOk.kind === 'advance' && redOk.readers.join() === 'g:plan',
      `a red receipt whose failed gate reads no touched record must advance, got ${JSON.stringify(redOk)}`
    );
    const redReader = plan({ ...red, failed: ['g:other', 'g:plan'] }, ['agent/reviews/x.md']);
    require_(
      redReader.kind === 'full' && redReader.why.includes('g:plan'),
      `a red receipt whose failed gate READS a touched record must run the lane and name it, got ${JSON.stringify(redReader)}`
    );
    require_(
      plan({ ...red, failed: ['g:other', 'g:plan'] }, ['agent/worklist/d.jsonl']).kind ===
        'advance',
      'CONTROL: the same red reader does not block a step that touches only a record it does not read'
    );
    require_(
      plan(red, ['agent/reviews/x.md', 'scripts/ci-runner/run.ts']).kind === 'full',
      'a code path in the range must run the whole lane over a red receipt too'
    );
    require_(
      plan({ ...whole, exitCode: 1 }, ['agent/reviews/x.md']).kind === 'full',
      'a red receipt that lists no failed gate must run the lane: there is nothing to judge the records against'
    );
    require_(
      plan({ ...whole, failed: ['g:plan'] }, ['agent/reviews/x.md']).kind === 'full',
      'a failed list alone (exitCode 0) still counts as red for the gates it names'
    );
    for (const damaged of ['g:plan', { 0: 'g:plan' }, [7], null]) {
      require_(
        plan({ ...whole, failed: damaged } as unknown as typeof whole, ['agent/reviews/x.md'])
          .kind === 'full',
        `a receipt whose failed list is ${JSON.stringify(damaged)} must run the lane, not advance as if nothing failed`
      );
    }
    require_(
      plan({ ...whole, failed: [] }, ['agent/reviews/x.md']).kind === 'advance',
      'CONTROL: an empty failed list on a green receipt still advances'
    );
    require_(
      advanceExit(0, red) === 1,
      'an advance over a red receipt must still exit non-zero, so the red is never read as cleared'
    );
    // A CARRIED VERDICT OVER A TOUCHED INPUT: the push guard recomputes it at the pushed tree, so the advance refreshes it or the lane runs.
    const carriedEntry = (globs: string[]): ReceiptGate => ({
      inputHash: 'h',
      defHash: 'd',
      filesHash: 'f',
      inputs: { globs, files: [], scripts: [] },
      verdict: 'ok',
      exitCode: 0,
      findings: null,
      judgedTree: 'TA',
      carriedFrom: { headTree: 'TA', head: 'c', finishedAt: '' },
    });
    const carryingReader = {
      ...whole,
      gates: { 'g:plan': carriedEntry(['agent/reviews/**']), 'g:tree': carriedEntry(['src/**']) },
    };
    const refreshPlan = plan(carryingReader, ['agent/reviews/x.md']);
    require_(
      refreshPlan.kind === 'advance' && refreshPlan.refresh.join() === 'g:plan',
      `a carried reader whose inputs the step touched must be refreshed, and only it, got ${JSON.stringify(refreshPlan)}`
    );
    const okPlan = plan(whole, ['agent/reviews/x.md']);
    require_(
      okPlan.kind === 'advance' && okPlan.refresh.length === 0,
      'CONTROL: with nothing carried there is nothing to refresh'
    );
    const carryingOther = {
      ...whole,
      gates: { 'g:tree': carriedEntry(['**']) },
    };
    const unreadPlan = plan(carryingOther, ['agent/reviews/x.md']);
    // PLAN-ciquick-gate-contract R1: a carried verdict over a touched input that no record lists as a reader is re-run ALONE beside the readers and refreshed; it never sends a record-only commit through the lane.
    require_(
      unreadPlan.kind === 'advance' &&
        unreadPlan.readers.join() === 'g:plan' &&
        unreadPlan.refresh.join() === 'g:tree',
      `a carried verdict over a touched input that is no reader of it must be re-run alone and refreshed, not the lane, got ${JSON.stringify(unreadPlan)}`
    );
    const redUnread = plan({ ...carryingOther, exitCode: 1, failed: ['g:tree'] }, [
      'agent/reviews/x.md',
    ]);
    require_(
      redUnread.kind === 'full' &&
        redUnread.code === 'red-reader' &&
        redUnread.why.includes('g:tree'),
      `CONTROL: the same carried entry listed as failed falls under the red rule and runs the lane, got ${JSON.stringify(redUnread)}`
    );
    // NAME-SHAPED CARRIED INPUTS (W2.4): a carried entry recording `lists`/`names` is stale when the step changed the listing, which no content glob of it sees; one recording `refs` is stale on every step.
    const lsEntry = (p: string): LsEntry => ({ mode: '100644', type: 'blob', oid: 'o', path: p });
    const trees: Record<string, LsEntry[]> = {
      T0: [lsEntry('agent/reviews/old.md'), lsEntry('src/a.ts')],
      T1: [lsEntry('agent/reviews/old.md'), lsEntry('agent/reviews/new.md'), lsEntry('src/a.ts')],
    };
    const namedEntry = (
      named: { lists?: string[]; names?: string[]; refs?: string[] },
      globs: string[] = ['package-lock.json']
    ): ReceiptGate => ({
      ...carriedEntry(globs),
      inputs: { globs, files: [], scripts: [], ...named },
    });
    const planNamed = (
      gates: Record<string, ReceiptGate>,
      paths: string[],
      entriesAt: ((t: string) => LsEntry[] | undefined) | undefined = (t) => trees[t]
    ) =>
      planAdvance({
        receipt: { ...whole, gates },
        headTree: 'T1',
        policy,
        diff: at(paths),
        known,
        entriesAt,
      });
    const listAdd = planNamed({ 'g:plan': namedEntry({ lists: ['agent/reviews'] }) }, [
      'agent/reviews/new.md',
    ]);
    require_(
      listAdd.kind === 'advance' && listAdd.refresh.join() === 'g:plan',
      `a child added to a listed directory must refresh the carried lists reader (no content glob of it matches the path), got ${JSON.stringify(listAdd)}`
    );
    const nameAdd = planNamed({ 'g:plan': namedEntry({ names: ['agent/reviews/*.md'] }) }, [
      'agent/reviews/new.md',
    ]);
    require_(
      nameAdd.kind === 'advance' && nameAdd.refresh.join() === 'g:plan',
      `a new names match must refresh the carried names reader, got ${JSON.stringify(nameAdd)}`
    );
    const sameListing = (t: string): LsEntry[] | undefined =>
      trees.T0.map((e) => ({ ...e, oid: t }));
    const listEdit = planNamed(
      { 'g:plan': namedEntry({ lists: ['agent/reviews'], names: ['agent/reviews/*.md'] }) },
      ['agent/reviews/old.md'],
      sameListing
    );
    require_(
      listEdit.kind === 'advance' && listEdit.refresh.length === 0,
      `CONTROL: a content edit that leaves the listing alone must refresh nothing, got ${JSON.stringify(listEdit)}`
    );
    const otherList = planNamed({ 'g:plan': namedEntry({ lists: ['src'] }) }, [
      'agent/reviews/new.md',
    ]);
    require_(
      otherList.kind === 'advance' && otherList.refresh.length === 0,
      `CONTROL: a child added to an unlisted directory must refresh nothing, got ${JSON.stringify(otherList)}`
    );
    const listNonReader = planNamed({ 'g:tree': namedEntry({ lists: ['agent/reviews'] }) }, [
      'agent/reviews/new.md',
    ]);
    require_(
      listNonReader.kind === 'advance' && listNonReader.refresh.join() === 'g:tree',
      `a carried lists entry whose listing moved and that no touched record reads must be re-run alone and refreshed, got ${JSON.stringify(listNonReader)}`
    );
    require_(
      planNamed(
        { 'g:plan': namedEntry({ lists: ['agent/reviews'] }) },
        ['agent/reviews/old.md'],
        () => undefined
      ).kind === 'advance' &&
        (() => {
          const p = planNamed(
            { 'g:tree': namedEntry({ lists: ['agent/reviews'] }) },
            ['agent/reviews/old.md'],
            () => undefined
          );
          return p.kind === 'advance' && p.refresh.join() === 'g:tree';
        })(),
      'a tree git cannot list counts a lists entry as moved: the re-run direction, never a carry'
    );
    const refReader = planNamed({ 'g:plan': namedEntry({ refs: ['HEAD'] }) }, [
      'agent/reviews/old.md',
    ]);
    const refOther = planNamed({ 'g:tree': namedEntry({ refs: ['HEAD'] }) }, [
      'agent/reviews/old.md',
    ]);
    require_(
      refReader.kind === 'advance' &&
        refReader.refresh.join() === 'g:plan' &&
        refOther.kind === 'advance' &&
        refOther.refresh.join() === 'g:tree',
      `a carried refs entry is stale on every step (a new commit moves HEAD): reader or not, it is re-run and refreshed, got ${JSON.stringify([refReader, refOther])}`
    );
    require_(
      planNamed({ 'g:tree': carriedEntry(['src/**']) }, ['agent/reviews/new.md']).kind ===
        'advance',
      'CONTROL: a carried entry recording no lists/names/refs is untouched by the listing check'
    );
    const refreshed = refreshCarried(carryingReader.gates, ['g:plan'], { 'g:plan': 0 }, 'T1');
    require_(
      refreshed['g:plan'].carriedFrom === null &&
        refreshed['g:plan'].judgedTree === 'T1' &&
        refreshed['g:plan'].inputHash === null &&
        refreshed['g:tree'].carriedFrom !== null,
      `a refreshed reader must be an uncarried verdict of the step's tree with no input hash, and nothing else may move, got ${JSON.stringify(refreshed)}`
    );
    require_(
      refreshCarried(carryingReader.gates, ['g:plan'], { 'g:plan': 1 }, 'T1')['g:plan']
        .carriedFrom !== null,
      'a reader that failed at the step must keep its entry: the guard refuses that step on its exit code'
    );
    const writtenStep: Advance = {
      from: 'T0',
      to: 'T1',
      paths: ['agent/reviews/x.md'],
      gates: { 'g:plan': 0 },
      findings: {},
      finishedAt: 'now',
    };
    const written = advancedReceipt(
      carryingReader as unknown as Receipt,
      ['g:plan'],
      { 'g:plan': 0 },
      'T1',
      writtenStep
    );
    const writtenGates: Partial<typeof written.gates> = written.gates;
    require_(
      writtenGates['g:plan']?.judgedTree === 'T1' &&
        writtenGates['g:plan'].carriedFrom === null &&
        writtenGates['g:tree'] !== undefined &&
        writtenGates['g:tree'].carriedFrom !== null &&
        written.advances.length === 1 &&
        written.advances[0] === writtenStep &&
        written.headTree === carryingReader.headTree,
      `the receipt written by an advance must carry the refreshed gates and the appended step, got ${JSON.stringify(written)}`
    );
    require_(
      planAdvance({ receipt: whole, headTree: 'T0', policy, diff: at([]), known }).kind === 'full',
      'CONTROL: a receipt already naming HEAD is not advanced'
    );
    require_(
      planAdvance({
        receipt: whole,
        headTree: 'T1',
        policy,
        diff: at(['agent/reviews/x.md']),
        known: new Set(['g:tree']),
      }).kind === 'full',
      'a policy naming a reader that is no manifest gate must run the whole lane'
    );
    const chained = planAdvance({
      receipt: {
        ...whole,
        advances: [{ from: 'T0', to: 'T1', paths: [], gates: {}, finishedAt: '' }],
      },
      headTree: 'T2',
      policy,
      diff: (from, to) => (from === 'T1' && to === 'T2' ? ['agent/reviews/y.md'] : undefined),
      known,
    });
    require_(
      chained.kind === 'advance' && chained.from === 'T1' && chained.to === 'T2',
      `a second advance must start where the chain ends, got ${JSON.stringify(chained)}`
    );
    // F11: a red reader's finding keys ride the step beside its exit code; a passing reader has none.
    const outcome = advanceOutcome(
      ['g:plan', 'g:tree'],
      [
        {
          id: 'g:plan',
          status: 'fail',
          exitCode: 1,
          stdout: '::finding::P-A1:179633a798a4\n',
          stderr: '',
        },
        { id: 'g:tree', status: 'ok', exitCode: 0, stdout: '', stderr: '' },
      ],
      () => {}
    );
    require_(
      outcome.gates['g:plan'] === 1 &&
        outcome.gates['g:tree'] === 0 &&
        JSON.stringify(outcome.findings) === '{"g:plan":["P-A1:179633a798a4"]}',
      `an advance must record a red reader's findings and none for a green one, got ${JSON.stringify(outcome)}`
    );
    require_(
      typeof parseRecordPolicy('{"records":[{"glob":"a/**","readers":["bare-string"]}]}') ===
        'string' && typeof parseRecordPolicy('not json') === 'string',
      'a malformed policy must be refused with a reason, never half-read'
    );
    // K2 + K3 WIRED THROUGH decideRanking (PLAN-ciquick-gate-contract): an aged-pin gate in the preflight floor (a clock kind in carry-exempt.json, here 13 s, p_red 0.01 and in neither clock_set nor an association) is ranked into the preflight, and its red stops a --stop-on-stage-red=preflight run when the preflight settles, inside 60 s and long before the 600 s gate ends; nothing reaches the receipt (stopRun exits 3). CONTROL: with no floor the same gate is not preflight and its red stops nothing. The resume order pins the last receipt's failed gate, and only when a prior receipt was read.
    {
      const fxGate = (obs: number, pr: number, wall: number) => ({
        obs,
        p_red: pr,
        p_red_by_class: {},
        wall_ms: wall,
        class: 'real',
      });
      const parsedModel = parseModel(
        JSON.stringify({
          v: 1,
          built_at: '2026-11-28T00:00:00Z',
          cold_start: { on: false, reason: '' },
          runs: 20,
          gates: {
            'fx:pin-age': fxGate(20, 0.01, 13_000),
            'fx:slow': fxGate(20, 0.02, 600_000),
            'fx:other': fxGate(20, 0.05, 30_000),
            'fx:quiet': fxGate(20, 0.0, 20_000),
          },
          clock_set: [],
          clusters: [],
          associations: {},
          companions: [],
        })
      );
      const fxGraph = ['fx:pin-age', 'fx:slow', 'fx:other', 'fx:quiet'].map(
        (id) => ({ id, run: `true ${id}`, gate: true, leaves: [] }) as unknown as GateSpec
      );
      const fxDurations = new Map([
        ['fx:pin-age', 13_000],
        ['fx:slow', 600_000],
        ['fx:other', 30_000],
        ['fx:quiet', 20_000],
      ]);
      const rankWith = (extra: Partial<RunContext>): RankingDecision =>
        decideRanking(
          fxGraph,
          { model: parsedModel, classes: [], carried: [], ...extra } as unknown as RunContext,
          { jobs: 4, heavyLimit: 1, durations: fxDurations, sched: 'slots' },
          false
        );
      // A FAKE CLOCK (review 7de2a5ff.1): every gate starts at 0 and settles at its duration, fed to the stream in settling order; the stop's time is the moment the stream returns it, so a stop that waits on the 600 s gate reads 600 s and fails the 60 s bound.
      const stopsAt = (decision: RankingDecision): { stop?: StageStop; atMs: number } => {
        const st = createStream({
          run: 'r',
          out: () => {},
          events: { file: undefined, emit: () => {} },
          stages: decision.on
            ? { preflight: decision.order.preflight, stage1: decision.order.stage1 }
            : undefined,
          carried: [],
          stopAt: 'preflight',
        });
        const settling = [...fxDurations].sort(([, a], [, b]) => a - b);
        for (const [id, ms] of settling) {
          const red = id === 'fx:pin-age';
          const result: GateResult = {
            id,
            gate: true,
            status: red ? 'fail' : 'ok',
            ms,
            exitCode: red ? 1 : 0,
            stdout: red ? '::finding::pin-age:cli-tool:msys2-libzstd\n' : '',
            stderr: '',
            rerun: `npm run ${id}`,
          };
          const stop = st.finish(result, ms);
          if (stop !== undefined) return { stop, atMs: ms };
        }
        return { atMs: Math.max(...fxDurations.values()) };
      };
      const floored = rankWith({ floor: reuseFloor(new Map([['fx:pin-age', 'clock']])) });
      const flooredStop = stopsAt(floored);
      require_(
        floored.on &&
          floored.order.preflight.includes('fx:pin-age') &&
          flooredStop.stop?.stage === 'preflight' &&
          flooredStop.stop.reds.join() === 'fx:pin-age' &&
          flooredStop.atMs <= 60_000,
        `K2: an aged-pin floor gate must be preflight and its red must stop a =preflight run within 60 s, got ${JSON.stringify(floored.on ? floored.order.preflight : floored)} / ${JSON.stringify(flooredStop)}`
      );
      const bare = rankWith({});
      require_(
        bare.on && !bare.order.preflight.includes('fx:pin-age') && stopsAt(bare).stop === undefined,
        `K2 CONTROL: with no floor the same gate is not preflight and its red stops nothing, got ${JSON.stringify(bare.on ? bare.order.preflight : bare)}`
      );
      const resumed = rankWith({ lastFailed: ['fx:other', 'fx:gone'] });
      require_(
        resumed.on && resumed.order.pinned.has('fx:other') && !resumed.order.pinned.has('fx:gone'),
        `K3: the last receipt's failed gate must be pinned first, and one not about to run dropped, got ${JSON.stringify(resumed.on ? [...resumed.order.pinned] : resumed)}`
      );
      require_(
        bare.on && !bare.order.pinned.has('fx:other'),
        'K3 CONTROL: with no prior receipt read the same gate is not pinned'
      );
      require_(
        failedOfPrior({ failed: ['a', 1, 'b'] })?.join() === 'a,b' &&
          failedOfPrior({}) === undefined &&
          failedOfPrior(undefined) === undefined,
        'failedOfPrior reads the string ids of a held receipt and nothing else'
      );
      const warned: string[] = [];
      require_(
        floorOf(
          '{"schema": 1, "exempt": [{"id": "g:a", "kind": "network"}, {"id": "g:b", "kind": "history"}]}',
          (l) => warned.push(l)
        )?.has('g:a') === true &&
          floorOf('not json', (l) => warned.push(l)) === undefined &&
          warned.length === 1 &&
          floorOf(undefined, (l) => warned.push(l)) === undefined,
        `floorOf: network/clock rows form the floor, an unreadable file is no floor and says so once, got ${JSON.stringify(warned)}`
      );
    }
    // THE PARITY CORPUS (PLAN-ciquick-gate-contract R1): every case of ADVANCE_PARITY_REL gets its expected verdict here, as block_unverified_push plan_advance gives it in test-block_unverified_push.py (PARITY cases).
    {
      const corpus = JSON.parse(
        fs
          .readFileSync(path.join(REPO_ROOT, ADVANCE_PARITY_REL), 'utf8')
          // `<carried-reds>` stands for the carry file path, so the json inventory does not read the corpus as its wiring.
          .replaceAll('<carried-reds>', CARRIED_REL)
      ) as {
        cases: Array<{
          name: string;
          receipt: unknown;
          headTree: string;
          policy: unknown;
          paths: string[] | null;
          chain?: string[];
          diffs?: Record<string, string[]>;
          known?: string[];
          entries?: Record<string, [string, string, string, string][]>;
          carried?: Record<string, unknown>;
          expect: { kind: string; code?: string; readers?: string[]; refresh?: string[] };
        }>;
      };
      const verdictOf = (c: (typeof corpus.cases)[number]) => {
        const got = planAdvance({
          receipt: c.receipt,
          headTree: c.headTree,
          policy: c.policy === null ? undefined : parseRecordPolicy(JSON.stringify(c.policy)),
          diff: (a, b) => c.diffs?.[`${a}..${b}`] ?? c.paths ?? undefined,
          chainAt: () => c.chain,
          known: c.known === undefined ? undefined : new Set(c.known),
          entriesAt: (t) =>
            c.entries?.[t]?.map(([mode, type, oid, p]) => ({ mode, type, oid, path: p })),
          carriedAt: (t) => {
            const raw = c.carried?.[t];
            return raw === undefined
              ? undefined
              : typeof raw === 'string'
                ? raw
                : JSON.stringify(raw);
          },
        });
        return got.kind === 'full'
          ? { kind: 'full', code: got.code }
          : { kind: 'advance', readers: got.readers, refresh: got.refresh };
      };
      const parted = corpus.cases.filter(
        (c) => JSON.stringify(verdictOf(c)) !== JSON.stringify(c.expect)
      );
      require_(
        corpus.cases.length >= 30 && parted.length === 0,
        `planAdvance must give every ${ADVANCE_PARITY_REL} case its expected verdict (block_unverified_push plan_advance does): ${parted
          .map(
            (c) =>
              `${c.name}: got ${JSON.stringify(verdictOf(c))}, want ${JSON.stringify(c.expect)}`
          )
          .join('; ')}`
      );
      // block_unverified_push tree_chain_between is the twin (test-block_unverified_push.py, the same three cases).
      require_(
        treeChainBetween(['c', 'c', 'b', 'a', 'z'], 'a', 'c')?.join() === 'a,b,c' &&
          treeChainBetween(['c', 'b'], 'a', 'c') === undefined &&
          treeChainBetween(['b', 'a'], 'a', 'c') === undefined,
        'treeChainBetween: oldest first, an empty commit collapses, a missing end is undefined'
      );
    }
    require_(
      Array.isArray(policy) && policy.length === 3,
      'CONTROL: the well-formed fixture policy must parse, or every refusal above is about the parser'
    );
  }

  // THE SLOW ROTATION, both directions: N buckets partition the slow set exactly (every gate measured within N nights, none twice), the split is balanced (the two longest never share a night), and a bucket is not the whole set (or "rotation" is a full run under another name).
  {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const ms: Record<string, number> = { a: 500, b: 400, c: 100, d: 90, e: 80, f: 10, g: 5 };
    const buckets = [1, 2, 3].map((i) => rotationBucket(ids, (id) => ms[id], i, 3));
    const flat = buckets.flat().sort();
    require_(
      JSON.stringify(flat) === JSON.stringify(ids),
      `--slow-rotation buckets must partition the slow set exactly, got ${JSON.stringify(buckets)}`
    );
    require_(
      !buckets.some((b) => b.includes('a') && b.includes('b')),
      `--slow-rotation must not put the two longest gates on one night, got ${JSON.stringify(buckets)}`
    );
    require_(
      buckets.every((b) => b.length > 0 && b.length < ids.length),
      `CONTROL: every bucket must hold some but not all gates, got ${JSON.stringify(buckets)}`
    );
    let refused = false;
    try {
      parseArgs(['--slow-rotation', '1/5', '--quick']);
    } catch {
      refused = true;
    }
    require_(refused, '--slow-rotation with --quick must be refused, not silently combined');
    let bare = false;
    try {
      parseArgs(['--no-diff-slow']);
    } catch {
      bare = true;
    }
    require_(bare, '--no-diff-slow without --quick must be refused');
    require_(
      narrowingFlags(parseArgs(['--quick', '--no-diff-slow'])).includes('--no-diff-slow'),
      '--no-diff-slow runs less than the quick lane, so it must narrow the receipt'
    );
  }

  // THE LEARNED SCHEDULER (agent/plans/PLAN-gate-scheduling-learned.md T6-T9): the order, the ledger writer, the stream, and the cross-module controls (the property over archived timelines, the stage stop through a real runner, no gate id in the learned half).
  const rankCheck = rankSelftest();
  for (const f of rankCheck.failures) require_(false, `rank: ${f}`);
  const ledgerCheck = await ledgerSelftest(os.tmpdir());
  for (const f of ledgerCheck.failures) require_(false, `ledger: ${f}`);
  const streamCheck = streamSelftest();
  for (const f of streamCheck.failures) require_(false, `stream: ${f}`);
  // quick-clone runs in a child runner (SELFTEST_PARTS).
  const learned = await learnedSelftest();
  for (const f of learned.failures) require_(false, `learned: ${f}`);
  // narrow-record runs in a child runner (SELFTEST_PARTS).
  for (const row of learned.table) process.stdout.write(`ci-runner: ${row}\n`);

  // THE ACCOUNT PER-UNIT CARRY (PLAN-ciquick-gate-contract K7): one changed vitest file re-runs one unit, an unrelated change carries all. It runs in a child runner (SELFTEST_PARTS); its controls print their own ok/FAIL lines.

  // THE CHILD'S VERDICT IS READ, NOT TRUSTED: a dead child, a missing or torn result, a part missing from it or one that asserted nothing is a failure by name (readSelftestPart).
  {
    const fixed = (o: object): string => JSON.stringify(o);
    const all = Object.fromEntries(SELFTEST_PARTS.map((name) => [name, 1]));
    require_(
      readSelftestPart(0, fixed({ failures: [], assertions: all }), SELFTEST_PARTS).failures
        .length === 0,
      'CONTROL: a child that exited 0 with every part asserting must read clean'
    );
    require_(
      readSelftestPart(1, fixed({ failures: [], assertions: all }), SELFTEST_PARTS).failures.some(
        (f) => f.includes('exited 1')
      ),
      'a child that exited 1 must be a failure, whatever its result file says'
    );
    require_(
      readSelftestPart(0, undefined, SELFTEST_PARTS).failures.some((f) =>
        f.includes('wrote no result')
      ),
      'a child that wrote no result must be a failure'
    );
    require_(
      readSelftestPart(0, '{"failures": [', SELFTEST_PARTS).failures.some((f) =>
        f.includes('unreadable')
      ),
      'a torn result file must be a failure'
    );
    require_(
      readSelftestPart(
        0,
        fixed({ failures: ['incremental: planted'], assertions: all }),
        SELFTEST_PARTS
      ).failures.includes('incremental: planted'),
      "a part's failure must reach the selftest's failures"
    );
    const { incremental: _dropped, ...missing } = all;
    require_(
      readSelftestPart(
        0,
        fixed({ failures: [], assertions: missing }),
        SELFTEST_PARTS
      ).failures.some((f) => f.includes('incremental')),
      'a part missing from the result must be a failure by name'
    );
    require_(
      readSelftestPart(
        0,
        fixed({ failures: [], assertions: { ...all, 'quick-clone': 0 } }),
        SELFTEST_PARTS
      ).failures.some((f) => f.includes('quick-clone')),
      'a part that asserted nothing must be a failure by name'
    );
    require_(
      readSelftestPart(0, 'null', SELFTEST_PARTS).failures.some((f) =>
        f.includes('not a JSON object')
      ),
      'a result file holding JSON null must be a failure, not a crash'
    );
    // The watchdog and the spawn error path of startSelftestPart, driven on stand-in children.
    const [hung, absent, quick] = await Promise.all([
      startSelftestPart(['incremental'], {
        command: process.execPath,
        args: ['-e', 'setTimeout(() => {}, 60000)'],
        timeoutMs: 400,
      }),
      startSelftestPart(['incremental'], {
        command: path.join(os.tmpdir(), 'ci-runner-no-such-command'),
        args: [],
      }),
      startSelftestPart(['incremental'], {
        command: process.execPath,
        args: ['-e', '0'],
        timeoutMs: 20_000,
      }),
    ]);
    require_(
      hung.failures.some((f) => f.includes('SIGKILLed')),
      'a child still running past the watchdog must be killed and read as a failure'
    );
    require_(
      absent.failures.some((f) => f.includes('did not start')),
      'a child that cannot be spawned must be a failure, not a hang'
    );
    require_(
      !quick.failures.some((f) => f.includes('SIGKILLed') || f.includes('did not start')),
      'CONTROL: a child that exits at once is neither killed nor a spawn failure'
    );
    // Every part runs in exactly one child: a part added to SELFTEST_PARTS and left out of every group would never run, and nothing else would notice.
    const byName = (a: string, b: string): number => a.localeCompare(b);
    const placed = (platform: NodeJS.Platform): string[] =>
      selftestPartGroups(platform).flat().sort(byName);
    require_(
      JSON.stringify(placed('linux')) === JSON.stringify([...SELFTEST_PARTS].sort(byName)),
      `every selftest part must sit in exactly one child group on linux, got ${JSON.stringify(placed('linux'))}`
    );
    require_(
      JSON.stringify(placed('win32')) ===
        JSON.stringify(SELFTEST_PARTS.filter((n) => n !== 'heavy-lock').sort(byName)),
      `on Windows every part but the heavy-lock timer must sit in exactly one group, got ${JSON.stringify(placed('win32'))}`
    );
  }

  const timeoutAssertions = gateTimeoutSelftest();
  const proc = await processCheck;
  failures.push(...proc.failures);
  const partResults = await Promise.all(partChecks);
  for (const r of partResults) failures.push(...r.failures);
  const parts = { assertions: partResults.reduce((n, r) => n + r.assertions, 0) };

  // The total: every require_ above, plus the assertions each sub-selftest counted itself (their failures reach `failures` through require_ or a push, their passes only through `.assertions`).
  const subAssertions = [
    keyed,
    sim,
    qs,
    sel,
    lw,
    leaseCheck,
    parts,
    proc,
    rankCheck,
    ledgerCheck,
    streamCheck,
    learned,
  ].reduce((n, r) => n + r.assertions, timeoutAssertions);
  const total = requireCount + subAssertions;
  const ownCount = requireCount;
  // Sub-selftests alone count above the total floor, so require_ has its own: 188 calls counted when this was written.
  require_(
    ownCount > SELFTEST_REQUIRE_FLOOR,
    `only ${ownCount} require_ call(s) counted, not above the floor of ${SELFTEST_REQUIRE_FLOOR}: require_ stopped counting`
  );
  // ANTI-VACUITY FLOOR: 413 is what the hand-kept sum printed before the count was real. A count at or below it means require_ stopped counting or a sub-selftest stopped reporting, not that the suite is smaller.
  require_(
    total > SELFTEST_ASSERTION_FLOOR,
    `the selftest counted ${total} assertion(s) (${requireCount} require_ + ${subAssertions} from sub-selftests), not above the floor of ${SELFTEST_ASSERTION_FLOOR}: the count collapsed`
  );

  if (failures.length > 0) {
    process.stderr.write('CONTROL FAILED: ci-runner --selftest did not fire\n');
    for (const f of failures) process.stderr.write(`  - ${f}\n`);
    process.stderr.write('--- selftest transcript ---\n');
    process.stderr.write(text);
    return 1;
  }
  process.stdout.write(
    `ci-runner: selftest ok (${requireCount + subAssertions} assertions: ${requireCount} require_, the floor check included, + ${subAssertions} from sub-selftests)\n`
  );
  return 0;
}

/**
 * THE RECEIPT EXISTS SO A PUSH CAN BE CHECKED IN MICROSECONDS.
 *
 * The pre-push guard runs in the PreToolUse chain, which fires on every single
 * Bash call, so it cannot afford to run a gate -- but it can afford one
 * `git rev-parse` and one file read. The expensive half happens here, once,
 * and leaves an artifact naming exactly what it proved.
 *
 * KEYED ON `HEAD^{tree}`, NOT ON THE WORKING TREE, and that choice is load-bearing
 * twice over. CI checks out the pushed commit, so the tree object is precisely
 * what CI will judge. And this repo's tree normally holds dozens of dirty paths
 * from OTHER live sessions -- keying on the working tree would invalidate the
 * receipt on someone else's keystroke and make it unobtainable.
 *
 * The honest residual: the gates ran against the WORKING TREE, not against
 * `HEAD^{tree}`. So the digest of the dirty set is recorded too, and the guard
 * warns (naming files) when it has moved while the tree object has not.
 */
interface Receipt {
  /** Receipt schema (input-hash.ts SCHEMA). The push guard reads only this version. */
  schema: number;
  /** Node, python, platform and toolchain.env digest; a carried verdict needs an equal salt (input-hash.ts saltHash). */
  saltHash: string;
  /** One entry per gate the run knows about: ran, carried, deferred or CI-only (`receiptGates`). */
  gates: Record<string, ReceiptGate>;
  headTree: string;
  head: string;
  branch: string;
  dirtyDigest: string;
  /**
   * Did the working tree hold still for the whole run?
   *
   * false means at least one file changed between the first and last sample, so
   * the gates did not all judge the same tree and a red may belong to the churn
   * rather than to the code. Not a guarantee of the converse: an edit made and
   * reverted inside the window leaves both samples equal, and two samples cannot
   * see that.
   */
  stable: boolean;
  selection: string | null;
  /**
   * The lane ran WHOLE. `--only`, `--skip` and `--changed` all narrow it, and a
   * receipt from a one-gate run would otherwise read exactly like a receipt
   * from all 254 -- the guard would then honour a push proven by nothing.
   * Recorded as a flag rather than left for the guard to infer from the
   * selection prose, because a guard parsing English is a guard that fails open
   * on a rewording.
   *
   * `--changed` was MISSING from this condition until 2026-09-06. It is the
   * narrowing that matters most, because `select()` drops every gate declaring
   * `paths` that the diff does not touch -- so a `--changed` run can execute a
   * small fraction of the lane and still write `whole: true`, and
   * `.claude/hooks/pre-bash/block-unverified-push.sh` reads exactly this field
   * to authorise the push. Unlike `--only`, which a human types deliberately
   * about one gate, `--changed` is the flag a session reaches for BECAUSE it
   * believes it is running the relevant lane, which is what made the hole quiet.
   */
  whole: boolean;
  /**
   * Which flags narrowed the lane; empty exactly when `whole` is true.
   *
   * Diagnostic, not load-bearing: the guard reads `whole`. It exists because
   * that guard's refusal text names `--only/--skip` only, so a run refused for
   * `--changed` would otherwise leave the reader nothing to go on.
   */
  narrowedBy: string[];
  /**
   * Gates that COULD NOT RUN here. Recorded separately from `failed` because
   * the guard treats them differently -- it warns, it does not refuse. A
   * missing toolchain is not evidence about the code, and a lane that refuses
   * on it is a lane that gets bypassed.
   */
  blocked: string[];
  exitCode: number;
  failed: string[];
  /**
   * The finding keys each FAILED gate printed as `::finding::<key>` lines (scripts/ci-runner/findings.ts), one entry per failed gate, inserted in gate-id order so this block is byte-stable for identical gate output. `null` means the gate printed no valid line, or more than the cap: never read as zero findings. The push guard compares these with the keys `.ci/config/carried-reds.json` carries, so a carried gate cannot hide a new finding.
   */
  findings: Record<string, string[] | null>;
  wallMs: number;
  finishedAt: string;
  /** The checkout the gates actually ran in. Differs from the pushing checkout when `--receipt-out` wrote this from a snapshot clone. */
  judgedRoot: string;
  /** How the suite behind the check:ci-pytest verdict ran (`pytestScopeOf`). Diagnostic; the push guard does not read it. Absent when the receipt's run neither ran nor carried the suite, and on a receipt written before 2026-12-24. */
  pytestScope?: PytestScope;
  /** Where the run's CPU went (report.ts Utilisation). Diagnostic; the push guard does not read it. */
  utilisation: Utilisation | null;
  /** The core lease this run drew from (lease-client.ts leaseRecord): kind, the header note, and the mid-run failure or null. Diagnostic; the push guard does not read it. Absent on a receipt written before 2026-12-07. */
  lease?: LeaseRecord;
  /**
   * Slow gates the change set touched that this lane DROPPED (a tree writer, over budget, or unpriced), each with the command that runs it. Always written, `[]` when nothing dropped. The push guard refuses while any of them has no passing `droppedVerified` entry at this tree, and refuses a receipt with no such field at all.
   */
  droppedTouched: DroppedTouched[];
  /** `--only` runs of dropped gates merged into this receipt (`mergeDroppedVerified`), by gate id. Starts `{}`. */
  droppedVerified: Record<string, DroppedVerification>;
  /** The base the quick diff was taken against, with any tracking ref it skipped. Diagnostic; the guard does not read it. */
  pushBase: PushBaseRecord | null;
  /** The touched slow gates this one pass ran, in touch order (agent/plans/PLAN-prepush-full-cpu.md part 2). Diagnostic; the guard does not read it. Always written, `[]` when none. */
  slowAdmitted: string[];
  /** `{gate id: cores}` the pool granted each gate it launched, the CI_RUNNER_CORES its process saw. Diagnostic. Always written. */
  grantedCores: Record<string, number>;
  /** `{gate id: nice value}` each launched gate ran at (PLAN-two-track-merge-dev D3: 0 on the critical path, NONCRITICAL_NICE off it). Diagnostic; the guard does not read it. Absent on a receipt written before 2026-11-20. */
  niceness?: Record<string, number>;
  /** `{gate id: {ready, start, end, cores}}` in ms from the run's start, every launched gate (report.ts timelineOf). Diagnostic; the guard does not read it. Always written on a fresh run; absent on a receipt written before 2026-10-06. */
  timeline?: Record<string, GateTiming>;
  /**
   * Record-only steps this receipt was carried across, oldest first, each starting where the previous one (or `headTree`) ended (`runAdvance`). `[]` on a fresh whole run. The push guard accepts a pushed tree other than `headTree` only through this chain, recomputing every step's diff itself.
   */
  advances: Advance[];
}

/** One gate's line in a v2 receipt; PriorGate (input-hash.ts) is the subset the carry reads back. */
interface ReceiptGate extends PriorGate {
  defHash: string;
  filesHash: string;
  inputs: GateHash['inputs'];
  verdict: 'ok' | 'fail' | 'blocked' | 'deferred' | 'ciOnly';
  /** Set on a gate the local quick lane downgraded from red (local-warn.ts): verdict stays `ok`, which is all the push guard admits, and this names what failed. */
  warned?: string;
  /** With `warned`: the real exit code of the softened run (null when killed), since `exitCode` reads 0 there. */
  warnedExitCode?: number | null;
}

function gitOut(args: readonly string[]): string {
  return execFileSync('git', [...args], { cwd: REPO_ROOT, encoding: 'utf-8' }).trim();
}

function dirtyDigest(): string {
  try {
    const porcelain = execFileSync('git', ['status', '--porcelain=v1', '-z'], {
      cwd: REPO_ROOT,
      encoding: 'utf-8',
      maxBuffer: 64 * 1024 * 1024,
    });
    return createHash('sha256').update(porcelain).digest('hex').slice(0, 16);
  } catch {
    return 'unreadable';
  }
}

const RECEIPT_PATH = path.join(REPO_ROOT, '.ci', 'cache', 'prepush-receipt.json');

/**
 * Every flag that makes this run LESS than the whole lane.
 *
 * `--quick` is deliberately not one of them: the receipt is only written for
 * quick runs, the lane IS quick by definition, and the push guard's own message
 * says so ("a PARTIAL run ... slower gates are deferred to CI").
 *
 * Extracted from the receipt literal so the selftest can assert it. The bug it
 * exists to keep out was one missing term in an inline boolean, which nothing
 * could reach.
 */
function narrowingFlags(opts: Options): string[] {
  const flags: string[] = [];
  if (opts.only !== undefined) flags.push('--only');
  if (opts.skip !== undefined) flags.push('--skip');
  if (opts.changed) flags.push('--changed');
  if (opts.slowRotation !== undefined) flags.push('--slow-rotation');
  if (opts.noDiffSlow) flags.push('--no-diff-slow');
  // A gate --fail-fast never launched is a `skipped` result, which receiptGates writes with verdict `blocked`, and the push guard accepts `blocked` as a verdict: a --fail-fast receipt whose only red was carried claimed a whole lane with unjudged gates (agent/plans/PLAN-gate-scheduling-learned.md, the push-guard hole, T1). --narrow runs less than the lane by design.
  // --stop-on-stage-red IS NOT ONE (PLAN-ciquick-gate-contract K2): a run that stops writes no receipt at all (stopRun exits 3 before main reaches it), and a run that does not stop ran the whole lane, so counting the flag marked every green quick-clone run narrowed and the push guard refused its receipt.
  // --stop-on-cheap-red is none either, for the same two reasons.
  if (opts.failFast) flags.push('--fail-fast');
  if (opts.narrow) flags.push('--narrow');
  return flags;
}

/**
 * The tree a receipt may vouch for. A run judges the tree HEAD named when it STARTED; if HEAD moved before the receipt was written (a commit landed mid-run), no single tree was judged, so the receipt vouches for none and the push guard, which demands tree equality, refuses it. Found 2026-09-24: the tree used to be read at write time, so a mid-run commit bound a verdict to a tree nothing had judged.
 */
function receiptTree(atStart: string, atEnd: string): string {
  return atStart !== '' && atStart === atEnd ? atStart : '';
}

/**
 * `git rev-parse HEAD^{tree}`, or '' when git cannot answer or a submodule checkout disagrees with its gitlink.
 *
 * HEAD^{tree} names each submodule by its gitlink, so a checkout left at another commit (a `+` line in `git submodule status`) means the gates judged code the tree does not contain. Found 2026-10-05 (#a423d9ab): a push clone reset with `git reset --hard` kept private/account at c5cc76f against gitlink 050e15c, and check:deps and every account gate passed judgement on the old account. Such a run vouches for no tree, the same rule as a mid-run HEAD move.
 */
function headTreeNow(): string {
  let tree: string;
  try {
    tree = gitOut(['rev-parse', 'HEAD^{tree}']);
  } catch {
    return '';
  }
  const stale = staleSubmodules();
  if (stale.length > 0) {
    process.stderr.write(
      `ci-runner: the receipt vouches for no tree: submodule checkout(s) disagree with their gitlinks (${stale.join(', ')}). Run \`git submodule update --init\` and re-run.\n`
    );
    return '';
  }
  return tree;
}

/** Submodule paths whose checkout is at another commit than the gitlink (`git submodule status` `+` lines); [] when git cannot answer. */
function staleSubmodules(): string[] {
  let out: string;
  try {
    out = gitOut(['submodule', 'status']);
  } catch {
    return [];
  }
  return parseStaleSubmodules(out);
}

/** The paths on `git submodule status` lines that start with `+` (checked out off the gitlink). */
function parseStaleSubmodules(status: string): string[] {
  return status
    .split('\n')
    .filter((line) => line.startsWith('+'))
    .map((line) => line.slice(1).trim().split(/\s+/)[1] ?? line);
}

/** The receipt an advance plans from: `--advance-from` when given, else the destination it writes. */
function advanceBasePath(opts: Options): string {
  return opts.advanceFrom ?? receiptPathFor(opts);
}

/** The receipt's destination: `--receipt-out` when given, else this checkout's own cache. */
function receiptPathFor(opts: Options): string {
  return opts.receiptOut ?? RECEIPT_PATH;
}

/**
 * A narrowed run (`--only`, `--skip`, `--changed`) never replaces a WHOLE receipt. Found 2026-09-30: a one-gate `--quick --only` re-check after a push-clone receipt overwrote `.ci/cache/prepush-receipt.json` with `whole: false`, so the push that the whole lane had just authorised was refused. The whole receipt still names its own tree, so the guard's tree check keeps it honest when HEAD has moved since.
 */
function narrowedWouldReplaceWhole(dest: string, whole: boolean): boolean {
  if (whole) return false;
  try {
    return (JSON.parse(fs.readFileSync(dest, 'utf8')) as Partial<Receipt>).whole === true;
  } catch {
    return false;
  }
}

/** What one `--only` run hands `mergeDroppedVerified`. */
interface OnlyRun {
  tree: string;
  ids: readonly string[];
  results: ReadonlyArray<{ id: string; status: string }>;
  findings: Record<string, string[] | null>;
  finishedAt: string;
  judgedRoot: string;
  stable: boolean;
  /** `pytestScopeOf` for this run; absent when it did not run the suite. */
  pytestScope?: PytestScope;
}

/**
 * A `--only` run of DROPPED gates merges into the whole receipt of the same tree, and nothing else does. `existing` must be `whole: true`, name `run.tree` (non-empty), and list every one of `run.ids` in its `droppedTouched`; anything else returns `merged: undefined` with the reason, and the caller keeps today's behaviour. Each id lands in `droppedVerified`; a failure joins `failed` and its findings, a pass leaves both, and `exitCode` is the worst of the whole lane and the dropped runs.
 */
function mergeDroppedVerified(existing: unknown, run: OnlyRun): { merged?: Receipt; why: string } {
  if (existing === null || typeof existing !== 'object') return { why: 'no receipt to merge into' };
  const prior = existing as Partial<Receipt>;
  if (prior.whole !== true) return { why: 'the receipt on disk is not a whole-lane receipt' };
  // The tree the receipt vouches for now: its own, moved along each record-only advance. A step counts only when it starts where the one before ended, and the walk stops at the first that does not. Without the walk a receipt advanced past a record-only commit could never take a dropped gate's pass, while the push guard, which reads the same chain, went on asking for it.
  let vouched = prior.headTree;
  for (const step of Array.isArray(prior.advances) ? prior.advances : []) {
    if (step.from !== vouched) break;
    vouched = step.to;
  }
  if (run.tree === '' || vouched !== run.tree)
    return {
      why: `the receipt judged tree ${vouched || '(none)'}, this run ${run.tree || '(none)'}`,
    };
  const dropped = new Set(
    (Array.isArray(prior.droppedTouched) ? prior.droppedTouched : []).map((d) => d.id)
  );
  const outside = run.ids.filter((id) => !dropped.has(id));
  if (run.ids.length === 0 || outside.length > 0)
    return {
      why: `not every selected gate was dropped by that receipt (${outside.join(', ') || 'none selected'})`,
    };
  const verified: Record<string, DroppedVerification> = { ...(prior.droppedVerified ?? {}) };
  const priorFailedDrop = Object.values(verified).some((v) => v.exitCode !== 0);
  // A dropped gate never ran in the whole lane, so any id of it in `failed` came from an earlier merge.
  const wholeFailed = (prior.failed ?? []).filter(
    (id) => !(id in verified) && !run.ids.includes(id)
  );
  const findings: Record<string, string[] | null> = { ...(prior.findings ?? {}) };
  // Each merged gate's verdict moves with its exit code, so `failed` and `blocked` stay the sets of gates with verdict fail and blocked (the push guard refuses a receipt where they differ, 2026-10-31).
  const gates: Record<string, ReceiptGate> = { ...((prior as Partial<Receipt>).gates ?? {}) };
  const blocked = ((prior as Partial<Receipt>).blocked ?? []).filter((id) => !run.ids.includes(id));
  for (const id of run.ids) {
    const status = run.results.find((r) => r.id === id)?.status;
    if (gates[id])
      gates[id] = {
        ...gates[id],
        verdict: status === 'ok' ? 'ok' : status === 'blocked' ? 'blocked' : 'fail',
      };
    if (status === 'blocked') blocked.push(id);
    verified[id] = {
      exitCode: status === 'ok' ? 0 : status === 'blocked' ? 77 : 1,
      headTree: run.tree,
      finishedAt: run.finishedAt,
      judgedRoot: run.judgedRoot,
      stable: run.stable,
    };
    delete findings[id];
    if (status === 'fail' && id in run.findings) findings[id] = run.findings[id];
  }
  const droppedFailed = Object.keys(verified).filter(
    (id) => verified[id].exitCode !== 0 && verified[id].exitCode !== 77
  );
  const failed = [...wholeFailed, ...droppedFailed.filter((id) => !wholeFailed.includes(id))];
  const priorExit = typeof prior.exitCode === 'number' ? prior.exitCode : 1;
  const wholeExit = priorFailedDrop ? (wholeFailed.length > 0 ? priorExit : 0) : priorExit;
  return {
    merged: {
      ...(prior as Receipt),
      ...(run.pytestScope === undefined ? {} : { pytestScope: run.pytestScope }),
      droppedVerified: verified,
      failed,
      blocked,
      gates,
      findings,
      exitCode: Math.max(wholeExit, droppedFailed.length > 0 ? 1 : 0),
    },
    why: 'merged',
  };
}

/** How many archived receipts (`receipts/<headTree>.json`) a destination keeps. Carry reads all of them (PLAN-ciquick-cpu A1), so this is how far back a verdict can still be reused; at about 340 KB each, 200 is about 70 MB on disk. */
const RECEIPT_ARCHIVE_KEEP = 200;

/** Writes `receipt` to `<dirname(dest)>/receipts/<headTree>.json`, where the guard looks up a carried entry's origin, and drops all but the newest RECEIPT_ARCHIVE_KEEP by mtime. */
function archiveReceipt(receipt: Receipt, dest: string): void {
  if (receipt.headTree === '') return;
  const dir = path.join(path.dirname(dest), 'receipts');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `${receipt.headTree}.json`),
    `${JSON.stringify(receipt, null, 2)}\n`
  );
  const aged = fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .map((name) => ({ name, mtime: fs.statSync(path.join(dir, name)).mtimeMs }))
    .sort((a, b) => b.mtime - a.mtime || (a.name < b.name ? 1 : -1));
  for (const old of aged.slice(RECEIPT_ARCHIVE_KEEP)) fs.rmSync(path.join(dir, old.name));
}

/** What the incremental step needs, so the runtime and the selftest feed `incrementalPlan` the same shape. */
interface IncrementalInput {
  root: string;
  /** The judged tree: HEAD^{tree} of a clean disposable clone. */
  tree: string;
  /** The gate lock keyed by id (gates.lock.json at `tree`). */
  lock: Record<string, LockEntry>;
  /** Root package.json `scripts` at `tree`. */
  scripts: Record<string, string>;
  /** carry-exempt.json's text at `tree`, or null. */
  exemptText: string | null;
  /** Every receipt the destination holds before this run replaces it, newest first: the latest and the archive (`loadPriorReceipts`). */
  priors: readonly PriorReceipt[];
  disposable: boolean;
  /** The gate ids the run selected. */
  selected: string[];
  /** The entry the runner schedules for an id (manifest.ts); a gate whose lock entry differs is never hashed (`manifest-drift`). Undefined is said out loud, so a caller cannot forget it. */
  scheduledOf: ((id: string) => unknown) | undefined;
}

/**
 * The carry decision, pure. Only a disposable clone carries (the tree is then the bytes the gates read); anywhere else every selected gate runs. Inside a clone `planCarry` (input-hash.ts) decides, and only a green carries there: a red at unchanged inputs re-runs and comes back in `rejudged`.
 */
function decideCarry(input: {
  disposable: boolean;
  priors: readonly PriorReceipt[];
  hashes: Map<string, GateHash>;
  selected: string[];
  salt: string;
}): { carry: Map<string, PriorGate>; run: string[]; rejudged: string[] } {
  if (!input.disposable) return { carry: new Map(), run: [...input.selected], rejudged: [] };
  return planCarry(input.priors, input.hashes, input.selected, input.salt);
}

/** Hashes every gate at the judged tree, then decides which selected gates keep the prior verdict. */
function incrementalPlan(input: IncrementalInput): {
  carry: Map<string, PriorGate>;
  run: string[];
  /** Selected gates whose input hash matched but whose prior verdict was red, so they run instead of carrying. */
  rejudged: string[];
  hashes: Map<string, GateHash>;
  salt: string;
} {
  const salt = saltHash(input.root, input.tree);
  const hashes = computeGateHashes(input.root, input.tree, input.lock, {
    exempt: exemptIdsOf(input.exemptText),
    scriptsOf: (id) => scriptsMapOf(String(input.lock[id]?.run ?? ''), input.scripts),
    leafFilesOf: (id) => {
      const leaves = input.lock[id]?.leaves;
      const closure = leafClosure(input.root, Array.isArray(leaves) ? (leaves as string[]) : []);
      return { files: [...closure.files], capped: closure.capped };
    },
    scheduledOf: input.scheduledOf,
  });
  return { ...decideCarry({ ...input, hashes, salt }), hashes, salt };
}

/** The incremental inputs a real run reads from git at `tree`; undefined when the lock or package.json cannot be read. */
function incrementalInputOf(
  tree: string,
  priors: readonly PriorReceipt[],
  disposable: boolean,
  selected: string[]
): IncrementalInput | undefined {
  const lockText = gitTry(['show', `${tree}:scripts/ci-runner/gates.lock.json`]);
  const pkgText = gitTry(['show', `${tree}:package.json`]);
  if (lockText === undefined || pkgText === undefined) return undefined;
  const lock: Record<string, LockEntry> = {};
  for (const entry of JSON.parse(lockText) as LockEntry[]) lock[entry.id] = entry;
  const scheduled = new Map(GATES.map((spec) => [spec.id, spec]));
  return {
    scheduledOf: (id) => scheduled.get(id),
    root: REPO_ROOT,
    tree,
    lock,
    scripts: (JSON.parse(pkgText) as { scripts?: Record<string, string> }).scripts ?? {},
    exemptText: gitTry(['show', `${tree}:${CARRY_EXEMPT_REL}`]) ?? null,
    priors,
    disposable,
    selected,
  };
}

/**
 * Every receipt `dest` still holds, NEWEST FIRST by `finishedAt`: the latest file and each archived `receipts/<headTree>.json` beside it (PLAN-ciquick-cpu A1). Before this the carry read the latest file alone, so a red run followed by a one-line fix threw away every verdict the archive still held. A file that does not parse, or is not an object, is skipped: `planCarry` judges usability, and an unreadable receipt can only cost a re-run.
 */
export function loadPriorReceipts(dest: string): PriorReceipt[] {
  const out: PriorReceipt[] = [];
  const read = (file: string): void => {
    try {
      const doc = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
      if (doc !== null && typeof doc === 'object' && !Array.isArray(doc))
        out.push(doc as PriorReceipt);
    } catch {
      // absent or unreadable: nothing to carry from it
    }
  };
  read(dest);
  const dir = path.join(path.dirname(dest), 'receipts');
  let names: string[] = [];
  try {
    names = fs.readdirSync(dir).filter((n) => n.endsWith('.json'));
  } catch {
    names = [];
  }
  for (const n of names.sort()) read(path.join(dir, n));
  // Stable: the latest file was read first, so on a tie with its own archive copy it stays first.
  return out
    .map((r, i) => ({ r, i, at: typeof r.finishedAt === 'string' ? r.finishedAt : '' }))
    .sort((a, b) => (a.at === b.at ? a.i - b.i : a.at < b.at ? 1 : -1))
    .map((x) => x.r);
}

/** `failed`, `findings` and `exitCode` over fresh AND carried verdicts. `decideCarry` carries only greens, so a carried entry is never `fail`; one that is still counts as failed rather than vanishing from `failed`. */
function mergeVerdicts(
  results: ReadonlyArray<{ id: string; status: string }>,
  freshExit: number,
  freshFindings: Record<string, string[] | null>,
  carry: ReadonlyMap<string, PriorGate>
): { failed: string[]; findings: Record<string, string[] | null>; exitCode: number } {
  const failed = results.filter((r) => r.status === 'fail').map((r) => r.id);
  const findings: Record<string, string[] | null> = { ...freshFindings };
  for (const [id, pg] of carry) {
    if (pg.verdict !== 'fail') continue;
    failed.push(id);
    findings[id] = pg.findings;
  }
  const sorted: Record<string, string[] | null> = {};
  for (const id of Object.keys(findings).sort((a, b) => Number(a > b) - Number(a < b)))
    sorted[id] = findings[id];
  return {
    failed,
    findings: sorted,
    exitCode: failed.length > 0 ? Math.max(freshExit, 1) : freshExit,
  };
}

type PytestScope = 'full' | 'impact' | 'unknown';

const PYTEST_GATE = 'check:ci-pytest';
/** check_pytest.py's per-run scope record (its SCOPE_RELPATH): removed when a run of the suite starts, written only by a green one. */
const PYTEST_SCOPE_REL = path.join('.ci', 'cache', 'quality-pytest', 'scope.json');

/**
 * The receipt's `pytestScope`: whether the suite behind its check:ci-pytest verdict ran whole or on the impact selection. A run in this pass reads the judged tree's scope record, and only under a green that was not softened: a gate that never reached check_pytest.py (a lock wait, a kill) leaves an earlier run's record on disk. A carried verdict keeps the value of the receipt it was judged in, found the way planCarry finds that origin (whole, this salt, newest first). Everything without that evidence is 'unknown', never 'full'. Undefined when the receipt holds no verdict of the suite from a run or a carry.
 */
function pytestScopeOf(input: {
  root: string;
  results: ReadonlyArray<{ id: string; status: string }>;
  carry: ReadonlyMap<string, PriorGate>;
  priors: readonly PriorReceipt[];
  salt: string;
  /** The local-warn records to read; this run's by default. */
  warned?: ReadonlyMap<string, string>;
}): PytestScope | undefined {
  const known = (value: unknown): PytestScope =>
    value === 'full' || value === 'impact' ? value : 'unknown';
  const carried = input.carry.get(PYTEST_GATE);
  if (carried !== undefined) {
    const tree = carried.carriedFrom?.headTree;
    const origin = input.priors.find(
      (p) => p.headTree === tree && p.whole && p.schema === SCHEMA && p.saltHash === input.salt
    ) as (PriorReceipt & { pytestScope?: unknown }) | undefined;
    return known(origin?.pytestScope);
  }
  const status = input.results.find((r) => r.id === PYTEST_GATE)?.status;
  if (status === undefined || status === 'skipped') return undefined;
  if (status !== 'ok' || warnedFor(PYTEST_GATE, input.warned) !== undefined) return 'unknown';
  try {
    const doc = JSON.parse(fs.readFileSync(path.join(input.root, PYTEST_SCOPE_REL), 'utf8')) as {
      pytestScope?: unknown;
    } | null;
    return known(doc?.pytestScope);
  } catch {
    return 'unknown';
  }
}

/** A `Record<string, T>` read the way an index access really behaves: an absent key is `undefined` (noUncheckedIndexedAccess is off, so the plain type claims otherwise). */
function sparse<T>(record: Record<string, T>): Partial<Record<string, T>> {
  return record;
}

/** Every gate the run knows about gets an entry: ran, carried, deferred (slow, not selected) or ciOnly. */
function receiptGates(input: {
  specs: readonly GateSpec[];
  results: ReadonlyArray<{ id: string; status: string; exitCode: number | null }>;
  carry: ReadonlyMap<string, PriorGate>;
  hashes: ReadonlyMap<string, GateHash>;
  findings: Record<string, string[] | null>;
  tree: string;
  /** Only a disposable clone's hashes are a statement about the judged bytes; elsewhere inputHash is null. */
  disposable: boolean;
  /** The local-warn records to read; this run's by default. A selftest passes its own. */
  warned?: ReadonlyMap<string, string>;
  warnedCodes?: ReadonlyMap<string, number | null>;
}): Record<string, ReceiptGate> {
  const out: Record<string, ReceiptGate> = {};
  const byResult = new Map(input.results.map((r) => [r.id, r]));
  for (const spec of input.specs) {
    const h = input.hashes.get(spec.id);
    const base = {
      inputHash: input.disposable ? (h?.inputHash ?? null) : null,
      defHash: h?.defHash ?? '',
      filesHash: h?.filesHash ?? '',
      inputs: h?.inputs ?? { globs: [], files: [], scripts: [] },
    };
    const carried = input.carry.get(spec.id);
    const ran = byResult.get(spec.id);
    if (carried !== undefined) {
      out[spec.id] = {
        ...base,
        verdict: carried.verdict as ReceiptGate['verdict'],
        exitCode: carried.exitCode,
        findings: carried.findings,
        judgedTree: carried.judgedTree,
        carriedFrom: carried.carriedFrom,
      };
    } else if (ran !== undefined) {
      const verdict = ran.status === 'ok' ? 'ok' : ran.status === 'fail' ? 'fail' : 'blocked';
      out[spec.id] = {
        ...base,
        verdict,
        // A softened gate is ok with exit code 0; the real code rides in warnedExitCode.
        exitCode:
          verdict === 'ok' && warnedFor(spec.id, input.warned) !== undefined ? 0 : ran.exitCode,
        findings: verdict === 'fail' ? (input.findings[spec.id] ?? null) : null,
        judgedTree: input.tree,
        carriedFrom: null,
        ...(warnedFor(spec.id, input.warned) === undefined
          ? {}
          : {
              warned: warnedFor(spec.id, input.warned),
              warnedExitCode: warnedExitCodeFor(spec.id, input.warnedCodes),
            }),
      };
    } else if (spec.gate) {
      out[spec.id] = {
        ...base,
        verdict: spec.ciOnly !== undefined ? 'ciOnly' : 'deferred',
        exitCode: null,
        findings: null,
        judgedTree: input.tree,
        carriedFrom: null,
      };
    }
  }
  return out;
}

/**
 * The incremental receipt end to end over a scratch repo, through the same `incrementalPlan` / `receiptGates` / `mergeVerdicts` the runtime uses. Three named proofs and the controls that keep them honest.
 */
function incrementalSelftest(tmpDir: string): { failures: string[]; assertions: number } {
  const failures: string[] = [];
  let assertions = 0;
  const check = (cond: boolean, message: string): void => {
    assertions++;
    if (!cond) failures.push(message);
  };
  try {
    inputHashSelftest(tmpDir);
    assertions++;
  } catch (err) {
    failures.push((err as Error).message);
  }
  const root = fs.mkdtempSync(path.join(tmpDir, 'incremental-'));
  try {
    const git = (...args: string[]): string =>
      execFileSync('git', args, { cwd: root, encoding: 'utf-8' }).trim();
    git('init', '-q');
    git('config', 'user.email', 't@example.invalid');
    git('config', 'user.name', 't');
    git('config', 'commit.gpgsign', 'false');
    const write = (rel: string, text: string): void => {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), text);
    };
    const commit = (message: string): string => {
      git('add', '-A');
      git('commit', '-q', '-m', message);
      return git('rev-parse', 'HEAD^{tree}');
    };
    write('a/x.txt', 'x1\n');
    write('b/y.txt', 'y1\n');
    write('.devcontainer/toolchain.env', 'NODE=1\n');
    const lockOf = (runB: string): Record<string, LockEntry> => ({
      'g:a': { id: 'g:a', run: 'true', paths: ['a/**'] },
      'g:b': { id: 'g:b', run: runB, paths: ['b/**'] },
      'g:none': { id: 'g:none', run: 'true' },
    });
    const ids = ['g:a', 'g:b', 'g:none'];
    const specs = ids.map((id) => syntheticSpec(id, 'true'));
    const plan = (
      tree: string,
      prior: PriorReceipt | readonly PriorReceipt[] | null,
      opts: {
        lock?: Record<string, LockEntry>;
        disposable?: boolean;
        scheduledOf?: (id: string) => unknown;
      } = {}
    ) =>
      incrementalPlan({
        scheduledOf: opts.scheduledOf,
        root,
        tree,
        lock: opts.lock ?? lockOf('true'),
        scripts: {},
        exemptText: null,
        priors: prior === null ? [] : Array.isArray(prior) ? prior : [prior as PriorReceipt],
        disposable: opts.disposable ?? true,
        selected: ids,
      });
    /** A whole receipt over `tree`, as the runtime would write it, from `status` per fresh gate. */
    const receiptOf = (
      tree: string,
      p: ReturnType<typeof plan>,
      status: Record<string, 'ok' | 'fail'>
    ): PriorReceipt => {
      const results = p.run.map((id) => ({
        id,
        status: status[id] ?? 'ok',
        exitCode: (status[id] ?? 'ok') === 'ok' ? 0 : 1,
      }));
      const findings = Object.fromEntries(
        results.filter((r) => r.status === 'fail').map((r) => [r.id, [`${r.id}:key`]])
      );
      return {
        schema: SCHEMA,
        whole: true,
        headTree: tree,
        head: 'h',
        finishedAt: 'now',
        saltHash: p.salt,
        gates: receiptGates({
          specs,
          results,
          carry: p.carry,
          hashes: p.hashes,
          findings,
          tree,
          disposable: true,
        }),
      };
    };

    const t1 = commit('one');
    const first = plan(t1, null);
    check(
      first.carry.size === 0 && first.run.length === 3,
      'with no prior receipt every gate runs'
    );
    const r1 = receiptOf(t1, first, {});

    // INCREMENTAL-PROOF-1: a one-file change re-runs only the gate whose paths reach it.
    write('a/x.txt', 'x2\n');
    const t2 = commit('touch a');
    const second = plan(t2, r1);
    check(
      [...second.carry.keys()].join() === 'g:b' && second.run.includes('g:a'),
      `INCREMENTAL-PROOF-1: a change under a/ must re-run g:a and carry g:b, carried ${[...second.carry.keys()].join()} ran ${second.run.join()}`
    );
    check(
      second.carry.get('g:b')?.carriedFrom?.headTree === t1,
      'INCREMENTAL-PROOF-1: a carried entry names the tree that originally judged it'
    );
    check(
      second.run.includes('g:none'),
      'CONTROL: a gate declaring no paths re-runs on any tracked change, because any change may reach what it reads'
    );
    const identical = plan(t1, r1);
    check(
      identical.run.length === 0 && identical.carry.has('g:none'),
      `at an identical tree every gate carries, the one declaring no paths included; ran ${identical.run.join()}`
    );
    check(
      identical.hashes.get('g:none')?.inputs.globs[0] === WHOLE_TREE_GLOB,
      'a gate declaring no paths records the whole tree as its input, which is what the push guard recomputes'
    );
    // A verdict of a command the lock does not hold is neither carried nor left for a later run to carry.
    const drifting = plan(t1, r1, {
      scheduledOf: (id) => ({ ...lockOf('true')[id], ...(id === 'g:b' ? { run: 'exit 0' } : {}) }),
    });
    check(
      drifting.run.join() === 'g:b' &&
        drifting.hashes.get('g:b')?.reason === 'manifest-drift' &&
        receiptOf(t1, drifting, {}).gates['g:b'].inputHash === null,
      `a gate whose manifest entry differs from its lock entry must run and record no hash, ran ${drifting.run.join()}`
    );
    const r2 = receiptOf(t2, second, {});
    check(
      sparse(r2.gates)['g:b']?.carriedFrom?.headTree === t1 && r2.gates['g:b'].judgedTree === t1,
      'a carried receipt entry keeps its origin tree and judgedTree'
    );

    // INCREMENTAL-PROOF-2: a planted change to a carried gate's input forces its re-run.
    write('b/y.txt', 'y2\n');
    const t3 = commit('touch b');
    const third = plan(t3, r2);
    check(
      third.run.includes('g:b') && !third.carry.has('g:b'),
      'INCREMENTAL-PROOF-2: a change to b/y.txt must re-run the gate carried on the previous receipt'
    );
    check(
      third.carry.has('g:a'),
      'CONTROL: the untouched gate stays carried when only the other input moves'
    );

    // INCREMENTAL-PROOF-3: a planted red is never carried; an unchanged failing gate runs again.
    const redFirst = plan(t3, null);
    const rRed = receiptOf(t3, redFirst, { 'g:b': 'fail' });
    const sameTree = plan(t3, rRed);
    check(
      sameTree.run.includes('g:b') && !sameTree.carry.has('g:b'),
      `INCREMENTAL-PROOF-3: an unchanged failing gate must re-run, never carry; carried ${[...sameTree.carry.keys()].join()} ran ${sameTree.run.join()}`
    );
    check(
      [...sameTree.carry.values()].every((pg) => pg.verdict === 'ok'),
      `INCREMENTAL-PROOF-3: every carried verdict is ok, got ${JSON.stringify([...sameTree.carry])}`
    );
    check(
      sameTree.hashes.get('g:b')?.inputHash === rRed.gates['g:b'].inputHash,
      "INCREMENTAL-PROOF-3: the red's input hash is unchanged, so only its verdict sends it to run"
    );
    check(
      sameTree.carry.get('g:a')?.verdict === 'ok' && sameTree.carry.get('g:none')?.verdict === 'ok',
      `CONTROL: the unchanged green gates beside the red still carry as ok; carried ${[...sameTree.carry.keys()].join()} ran ${sameTree.run.join()}`
    );
    check(
      sameTree.rejudged.join() === 'g:b' && identical.rejudged.length === 0,
      `rejudged names exactly the red at unchanged inputs and is empty when nothing was red, got ${sameTree.rejudged.join()} / ${identical.rejudged.join()}`
    );
    const blockedPrior: PriorReceipt = {
      ...rRed,
      gates: { ...rRed.gates, 'g:a': { ...rRed.gates['g:a'], verdict: 'blocked', exitCode: null } },
    };
    check(
      plan(t3, blockedPrior).run.includes('g:a'),
      'INCREMENTAL-PROOF-3: a gate whose prior verdict was blocked re-runs'
    );
    const merged = mergeVerdicts([], 0, {}, new Map([['g:b', rRed.gates['g:b']]]));
    check(
      merged.failed.join() === 'g:b' && merged.exitCode === 1,
      `a fail entry handed to mergeVerdicts as carried still counts as failed with exitCode 1, got ${JSON.stringify(merged)}`
    );
    check(
      mergeVerdicts([], 0, {}, new Map()).exitCode === 0,
      'CONTROL: with nothing failed, fresh or carried, the exit code is 0'
    );

    // CONTROLS.
    check(
      plan(t3, rRed, { lock: lockOf('echo changed') }).run.includes('g:b'),
      'a changed `run` command must re-run its gate'
    );
    check(
      plan(t3, { ...rRed, saltHash: 'other-toolchain' }).carry.size === 0,
      'a salt mismatch must run every gate'
    );
    check(
      plan(t3, rRed, { disposable: false }).carry.size === 0,
      'a non-disposable checkout must run every gate'
    );
    check(
      plan(t3, { ...rRed, whole: false }).carry.size === 0,
      'a narrowed prior receipt must carry nothing'
    );
    check(
      plan(t3, { ...rRed, schema: 1 }).carry.size === 0,
      'a schema 1 prior receipt must carry nothing'
    );
    check(
      planAdvance({
        receipt: { ...rRed, schema: 1, advances: [] },
        headTree: 'T9',
        policy: undefined,
        diff: () => [],
        known: new Set(),
      }).kind === 'full',
      'a schema 1 receipt must never be advanced'
    );

    // Entries: every spec appears, deferred and ciOnly are named, non-disposable hashes are null.
    const mixed = receiptGates({
      specs: [
        { ...syntheticSpec('s:slow', 'true'), slow: true },
        { ...syntheticSpec('s:ci', 'true'), slow: true, ciOnly: 'CI runs it' },
        syntheticSpec('s:ran', 'true'),
      ],
      results: [{ id: 's:ran', status: 'skipped', exitCode: null }],
      carry: new Map(),
      hashes: new Map(),
      findings: {},
      tree: 'T',
      disposable: false,
    });
    check(
      sparse(mixed)['s:slow']?.verdict === 'deferred' &&
        sparse(mixed)['s:ci']?.verdict === 'ciOnly' &&
        sparse(mixed)['s:ran']?.verdict === 'blocked' &&
        mixed['s:ran'].inputHash === null,
      `receiptGates must name deferred, ciOnly and blocked (a skipped gate), got ${JSON.stringify(mixed)}`
    );

    // A1: CARRY FROM A RECEIPT TWO RUNS BACK. r1 judged b/y.txt at y1 green; a red run at a broken b/y.txt follows; restoring y1 must carry g:b from r1 even though the newest receipt never judged that hash.
    write('b/y.txt', 'yBAD\n');
    const tBad = commit('break b');
    const badPlan = plan(tBad, r1);
    const rBad = { ...receiptOf(tBad, badPlan, { 'g:b': 'fail' }), finishedAt: 'z-later' };
    write('b/y.txt', 'y1\n');
    const tFix = commit('fix b');
    const fixed = plan(tFix, [rBad, r1]);
    check(
      fixed.carry.get('g:b')?.carriedFrom?.headTree === t1 && fixed.rejudged.length === 0,
      `A1: the fix restores the inputs r1 judged green two runs back, so g:b carries from r1; carried ${[...fixed.carry.keys()].join()} ran ${fixed.run.join()}`
    );
    check(
      plan(tFix, rBad).run.includes('g:b'),
      'CONTROL: with only the latest (red) receipt, as before A1, the restored gate runs'
    );
    write('b/y.txt', 'y9\n');
    const tOther = commit('other b');
    check(
      plan(tOther, [rBad, r1]).run.includes('g:b'),
      'CONTROL: an inputHash no receipt judged carries from none of them'
    );
    // loadPriorReceipts: the latest file and the archive, newest first.
    const ldest = path.join(root, 'load', 'receipt.json');
    fs.mkdirSync(path.join(root, 'load', 'receipts'), { recursive: true });
    fs.writeFileSync(ldest, JSON.stringify({ ...r1, finishedAt: '2026-01-03' }));
    fs.writeFileSync(
      path.join(root, 'load', 'receipts', 'a.json'),
      JSON.stringify({ ...r1, headTree: 'a', finishedAt: '2026-01-01' })
    );
    fs.writeFileSync(
      path.join(root, 'load', 'receipts', 'b.json'),
      JSON.stringify({ ...r1, headTree: 'b', finishedAt: '2026-01-02' })
    );
    fs.writeFileSync(path.join(root, 'load', 'receipts', 'c.json'), 'not json');
    const loaded = loadPriorReceipts(ldest).map((r) => r.finishedAt);
    check(
      loaded.join() === '2026-01-03,2026-01-02,2026-01-01',
      `loadPriorReceipts reads the latest and the archive newest first and skips an unreadable file, got ${loaded.join()}`
    );
    check(
      loadPriorReceipts(path.join(root, 'nowhere', 'receipt.json')).length === 0,
      'CONTROL: no receipt at all loads none'
    );

    // The archive keeps the newest RECEIPT_ARCHIVE_KEEP, and the one just written.
    const dest = path.join(root, 'out', 'receipt.json');
    for (let i = 0; i < RECEIPT_ARCHIVE_KEEP + 3; i++) {
      archiveReceipt({ ...(rRed as unknown as Receipt), headTree: `tree${i}` }, dest);
      const stamp = new Date(Date.now() - (RECEIPT_ARCHIVE_KEEP + 10 - i) * 60_000);
      fs.utimesSync(path.join(path.dirname(dest), 'receipts', `tree${i}.json`), stamp, stamp);
    }
    archiveReceipt({ ...(rRed as unknown as Receipt), headTree: 'newest' }, dest);
    const kept = fs.readdirSync(path.join(path.dirname(dest), 'receipts'));
    check(
      kept.length === RECEIPT_ARCHIVE_KEEP &&
        kept.includes('newest.json') &&
        !kept.includes('tree0.json'),
      `the archive must keep ${RECEIPT_ARCHIVE_KEEP} receipts, newest first, got ${kept.length}`
    );

    // THE FOLLOW PASS (agent/plans/PLAN-push-decoupling.md R2, D1.2): after `ci:quick --commit <sha>` judged a pinned ancestor, quick-clone.ts runs `--quick --receipt-out <latest> --advance-from <pinned receipt>` at HEAD. The advance plans from the pinned receipt, and a lane run carries from the archive the pinned run filled.
    // Under .git, so the scratch repository never commits the receipts it holds.
    const fol = path.join(root, '.git', 'fol');
    const pinnedPath = path.join(fol, 'pinned-receipt.json');
    const latestPath = path.join(fol, 'prepush-receipt.json');
    const followOpts = parseArgs([
      '--quick',
      '--receipt-out',
      latestPath,
      '--advance-from',
      pinnedPath,
    ]);
    check(
      advanceBasePath(followOpts) === pinnedPath && narrowingFlags(followOpts).length === 0,
      '--advance-from must name the receipt the advance plans from, and must not narrow the lane'
    );
    check(
      advanceBasePath(parseArgs(['--quick', '--receipt-out', latestPath])) === latestPath,
      'CONTROL: with no --advance-from the advance plans from the destination'
    );
    const greenOf = (tree: string): Receipt =>
      ({
        ...receiptOf(tree, plan(tree, null), {}),
        exitCode: 0,
        failed: [],
        advances: [],
      }) as unknown as Receipt;
    const followPolicy = parseRecordPolicy(
      JSON.stringify({
        records: [{ glob: 'agent/reviews/**', readers: [{ id: 'g:a', evidence: 'x' }] }],
      })
    );
    const noRenames = (from: string, to: string): string[] =>
      git('diff', '--name-only', '--no-renames', from, to).split('\n').filter(Boolean);
    const followPlan = (base: unknown, headTree: string, diff = noRenames) =>
      planAdvance({
        receipt: base,
        headTree,
        policy: followPolicy,
        diff,
        known: new Set(ids),
      });
    write('a/x.txt', 'xPinned\n');
    const tPin = commit('the pinned commit');
    const pinned = greenOf(tPin);
    fs.mkdirSync(fol, { recursive: true });
    fs.writeFileSync(pinnedPath, JSON.stringify(pinned));
    archiveReceipt(pinned, pinnedPath);
    fs.writeFileSync(latestPath, JSON.stringify({ ...r1, exitCode: 0, failed: [], advances: [] }));
    const baseOf = (opts: Options): unknown =>
      JSON.parse(fs.readFileSync(advanceBasePath(opts), 'utf8'));

    // Record-only movement: one step from the pinned tree, and only the record's reader runs.
    write('agent/reviews/r.md', 'r\n');
    const tRec = commit('a record after the pin');
    const recPlan = followPlan(baseOf(followOpts), tRec);
    check(
      recPlan.kind === 'advance' &&
        recPlan.from === tPin &&
        recPlan.to === tRec &&
        recPlan.readers.join() === 'g:a',
      `a record-only commit after the pinned tree must advance from it with the record's reader alone, got ${JSON.stringify(recPlan)}`
    );
    if (recPlan.kind === 'advance') {
      const step: Advance = {
        from: recPlan.from,
        to: recPlan.to,
        paths: recPlan.paths,
        gates: { 'g:a': 0 },
        findings: {},
        finishedAt: 'now',
      };
      const advanced = advancedReceipt(
        baseOf(followOpts) as Receipt,
        recPlan.refresh,
        step.gates,
        recPlan.to,
        step
      );
      check(
        advanced.advances.length === 1 &&
          advanced.headTree === tPin &&
          advanced.advances[0].to === tRec &&
          Object.keys(advanced.advances[0].gates).join() === 'g:a',
        `the follow pass must append exactly one step to the pinned receipt, got ${JSON.stringify(advanced.advances)}`
      );
    }
    check(
      followPlan(baseOf(parseArgs(['--quick', '--receipt-out', latestPath])), tRec).kind === 'full',
      'CONTROL: planned from the older latest receipt, the code change between it and the pin runs the lane'
    );

    // Code movement: no advance, and the lane carries every gate whose input hash the pinned run judged.
    write('b/y.txt', 'yFollow\n');
    const tCode = commit('code after the pin');
    check(
      followPlan(baseOf(followOpts), tCode).kind === 'full',
      'a code commit after the pinned tree must not advance'
    );
    const carriedPlan = plan(tCode, loadPriorReceipts(latestPath));
    check(
      carriedPlan.carry.get('g:a')?.carriedFrom?.headTree === tPin &&
        carriedPlan.run.includes('g:b') &&
        carriedPlan.run.includes('g:none'),
      `the lane after a code commit must carry g:a from the pinned tree and run the rest, carried ${[...carriedPlan.carry.keys()].join()} ran ${carriedPlan.run.join()}`
    );
    check(
      plan(
        tCode,
        loadPriorReceipts(path.join(root, '.git', 'fol-none', 'prepush-receipt.json'))
      ).run.includes('g:a'),
      'CONTROL: with no archived pinned receipt the same gate runs'
    );

    // A rename from code into the record set: the --no-renames diff lists the old code path, so it does not advance.
    const tBefore = git('rev-parse', 'HEAD^{tree}');
    git('mv', 'a/x.txt', 'agent/reviews/moved.md');
    const tMoved = commit('move code into the records');
    check(
      followPlan(greenOf(tBefore), tMoved).kind === 'full',
      'a rename from a code path to a record path must not advance'
    );
    check(
      followPlan(greenOf(tBefore), tMoved, (from, to) =>
        git('diff', '--name-only', '-M', from, to).split('\n').filter(Boolean)
      ).kind === 'advance',
      'CONTROL: a rename-following diff lists only the record path, which is why the follow pass diffs with --no-renames'
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
  return { failures, assertions };
}

/** Writes the receipt; true when it landed. */
function writeReceipt(receipt: Receipt, dest: string, warn: (text: string) => void): boolean {
  if (narrowedWouldReplaceWhole(dest, receipt.whole)) {
    warn(
      `ci-runner: a narrowed run does not replace the whole-lane receipt at ${dest}; that receipt is kept\n`
    );
    return false;
  }
  try {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, `${JSON.stringify(receipt, null, 2)}\n`);
    if (receipt.whole) archiveReceipt(receipt, dest);
    return true;
  } catch (err) {
    // LOUD, unlike the duration cache. That cache is an optimisation and is deliberately non-load-bearing; this authorises a push, so a silent failure to write it would present as "you never ran the gates".
    warn(`ci-runner: could not write the push receipt: ${(err as Error).message}\n`);
    return false;
  }
}

/**
 * T2.10 local reproduction: `npm run ci -- --lane <lane> --shard i/N` replays exactly one
 * committed leg, read from `.ci/config/shards/<lane>.json` -- the SAME file a CI leg's
 * `--shard-manifest` would read, never a live `shardPlan` re-run, so a local replay can
 * never disagree with what was reviewed and committed.
 *
 * ONLY WORKS TODAY FOR A GATE-BACKED LANE (`quality-code`): its shard ids are gate ids
 * already in `specs`, so translating them into `--only` reuses the whole pool unchanged.
 * A TEST lane's shard holds test-runner unit ids (a spec file, a Go package, ...), which
 * this pool does not know how to execute -- refusing by name here is the honest answer,
 * not a silent zero-gate run.
 */
function resolveLaneShard(
  lane: string,
  shard: { index: number; of: number },
  specs: readonly GateSpec[],
  root: string = REPO_ROOT
): string[] {
  const rel = shardManifestPath(lane);
  const abs = path.join(root, rel);
  if (!fs.existsSync(abs)) {
    throw new Error(
      `ci-runner: --lane ${lane}: no shard manifest at ${rel}. It is generated alongside ` +
        "the workflow's shard-strategy region; run gate-bind's writer, or ask the lane's owner."
    );
  }
  const file = parseShardManifest(fs.readFileSync(abs, 'utf-8'), lane);
  const ids = legIds(file, shard.index, shard.of);
  const specIds = new Set(specs.map((s) => s.id));
  const known = ids.filter((id) => specIds.has(id));
  if (known.length === 0) {
    throw new Error(
      `ci-runner: --lane ${lane}: none of this leg's ${ids.length} unit(s) are check gates ` +
        '(this is a test lane, not a quality lane). Local replay for a test lane is not ' +
        "implemented here yet; run the lane's own test command with this leg's manifest " +
        `directly: ${rel}.`
    );
  }
  if (known.length !== ids.length) {
    const missing = ids.filter((id) => !specIds.has(id));
    throw new Error(
      `ci-runner: --lane ${lane}: ${missing.length} of this leg's ${ids.length} unit(s) are ` +
        `not check gates (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ', ...' : ''}). ` +
        'A mixed leg cannot be replayed through this pool.'
    );
  }
  return known;
}

async function listUnits(lane: string | undefined): Promise<number> {
  try {
    for (const unit of await unitsFrom(lane ?? '', REPO_ROOT)) {
      process.stdout.write(`${JSON.stringify(unit)}\n`);
    }
    return 0;
  } catch (error) {
    process.stderr.write(`ci-runner: ${(error as Error).message}\n`);
    return 2;
  }
}

/** D3: a gate is critical when ranking is on and the rank pinned it (the long-chain gates); with ranking off every gate keeps base priority (undefined). */
export function criticalOf(
  ranking: { on: true; order: { pinned: ReadonlySet<string> } } | { on: false } | undefined,
  id: string
): boolean | undefined {
  return ranking?.on ? ranking.order.pinned.has(id) : undefined;
}

/** `{gate id: nice value}` for every gate whose executor reported one; the receipt's `niceness`. */
function nicenessOf(results: readonly GateResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of results) if (r.niceness !== undefined) out[r.id] = r.niceness;
  return out;
}

/** `{gate id: cores granted}` for every gate that launched; the receipt's `grantedCores`. */
function grantsOf(results: readonly GateResult[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of results) if (r.grantedCores !== undefined) out[r.id] = r.grantedCores;
  return out;
}

/**
 * What the main run hands runGraph beyond the graph (agent/plans/PLAN-gate-scheduling-learned.md T6-T8): the ledger, the events stream, the model and the diff's classes for ranking, the stage stop. An advance's readers run without one, exactly as before it existed.
 */
interface RunContext {
  runId: string;
  ledger: GateLedger;
  events: EventSink;
  /** The ledger's input key for one gate (ledger.ts inputKey). */
  keyOf: (id: string) => { key: string; kind: string };
  /** model.json parsed, or why there is none. */
  model: { model: ModelV1 } | { error: string };
  /** The diff's path classes (rank.ts classesOf). */
  classes: string[];
  carried: CarriedEntry[];
  stopAt?: 'preflight' | '1';
  /** `--stop-on-cheap-red` (Options.stopOnCheapRed). */
  stopOnCheapRed?: boolean;
  /** K2: the preflight floor, carry-exempt.json's clock and network gates (rank.ts reuseFloor); undefined when the file does not read. */
  floor?: ReadonlySet<string>;
  /** K3: the newest held receipt's `failed` list; undefined when this run read no prior receipt, which leaves the learned order alone. */
  lastFailed?: readonly string[];
}

/** K3: what the resume order adds to a ranking input: the newest receipt's failed gates pinned first and every other gate about to run marked never-run (rank.ts resumeOf), or nothing when no prior receipt was read. */
function resumeInput(
  lastFailed: readonly string[] | undefined,
  run: readonly string[]
): { failedFirst?: string[]; neverRan?: Set<string> } {
  return lastFailed === undefined ? {} : resumeOf(lastFailed, run);
}

/** The `failed` ids of a held receipt, read off the raw document (PriorReceipt does not type the field); undefined when there is no receipt or no list. */
function failedOfPrior(prior: unknown): string[] | undefined {
  const failed = (prior as { failed?: unknown } | null | undefined)?.failed;
  return Array.isArray(failed)
    ? failed.filter((x): x is string => typeof x === 'string')
    : undefined;
}

/** K2: carry-exempt.json's text to the preflight floor; undefined, with the reason printed, when the file is absent or does not read. */
function floorOf(text: string | undefined, warn: (line: string) => void): Set<string> | undefined {
  if (text === undefined) return undefined;
  try {
    return reuseFloor(exemptRowsOf(text));
  } catch (e) {
    warn(`ranking: no preflight floor (${(e as Error).message})\n`);
    return undefined;
  }
}

/** The longest recorded time a check of the first phase may have, ms. */
const CHEAP_CHECK_MS = 30_000;
/** The exit code of a run `--stop-on-cheap-red` ended: not 1 (the run went to its end red), 3 (a stage stop) or 4 (an advance refused, quick-clone.ts). */
const CHEAP_RED_EXIT = 5;

/**
 * THE FIRST PHASE of one graph (pool.ts FirstPhase): `ids` is every check with a recorded time of CHEAP_CHECK_MS or less and no prerequisite left in the graph, `held` every other gate but a prerequisite as cheap and as free, which may be built meanwhile. A gate `scheduleEstimates` had to guess has no recorded time and counts as long. Taken from the recorded times alone, never from the learned order, which was off in all 16 runs from 2026-12-24T03:49Z on, so that a check of 6 s was found red after 4 to 15 minutes. Undefined when the graph has no such check, or no gate over that time: there is then nothing to put first. Pure.
 */
function firstPhaseOf(
  graph: readonly Pick<GateSpec, 'id' | 'gate' | 'needs'>[],
  estimates: ReadonlyMap<string, number>,
  guessed: readonly string[]
): FirstPhase | undefined {
  const unknown = new Set(guessed);
  const inGraph = new Set(graph.map((spec) => spec.id));
  const short = (id: string): boolean =>
    !unknown.has(id) && (estimates.get(id) ?? Number.POSITIVE_INFINITY) <= CHEAP_CHECK_MS;
  if (graph.every((spec) => short(spec.id))) return undefined;
  const free = graph.filter(
    (spec) => short(spec.id) && !(spec.needs ?? []).some((n) => inGraph.has(n))
  );
  const ids = new Set(free.filter((spec) => spec.gate).map((spec) => spec.id));
  const held = new Set(inGraph);
  for (const spec of free) held.delete(spec.id);
  return ids.size === 0 ? undefined : { ids, held };
}

/** The end of the first phase: every red of it, the ones the carried list does not cover, and the checks that could not run. */
interface FirstPhaseEnd {
  uncovered: string[];
  carried: string[];
  blocked: string[];
  /** What the run prints then, once. */
  text: string;
}

/** Collects the first phase's results; `finish` answers undefined until its last check has settled, then the phase's end, once. A red is covered by the runner's own reading of the carried list (report.ts coveredByCarried), the one a stage stop uses. */
function firstPhaseWatch(ids: ReadonlySet<string>, carriedList: readonly CarriedEntry[]) {
  const left = new Set(ids);
  const reds: { r: GateResult; covered: boolean }[] = [];
  const blocked: string[] = [];
  return {
    finish(r: GateResult, atMs: number): FirstPhaseEnd | undefined {
      if (!left.delete(r.id)) return undefined;
      if (r.status === 'blocked') blocked.push(r.id);
      if (r.status === 'fail') {
        const keys = receiptFindings([r], () => {})[r.id] ?? null;
        reds.push({ r, covered: coveredByCarried(r.id, keys, carriedList) });
      }
      if (left.size > 0) return undefined;
      const open = reds.filter((x) => !x.covered);
      const held = reds.filter((x) => x.covered);
      const line = (x: { r: GateResult }, word: string): string =>
        `  ${word}  ${x.r.id} ${(x.r.ms / 1000).toFixed(1)}s ${firstError(x.r)}\n        rerun: ${x.r.rerun}\n`;
      const at = `at ${Math.round(atMs / 1000)}s: ${ids.size} check(s)`;
      const tail =
        (held.length > 0 ? `  carried: ${held.map((x) => x.r.id).join(', ')}\n` : '') +
        (blocked.length > 0 ? `  could not run: ${blocked.join(', ')}\n` : '');
      const bar = `${'='.repeat(78)}\n`;
      return {
        uncovered: open.map((x) => x.r.id),
        carried: held.map((x) => x.r.id),
        blocked,
        text:
          open.length === 0
            ? `first phase done ${at}, no red that carried-reds.json does not cover\n${tail}`
            : `${bar}FIRST PHASE RED ${at}, ${open.length} red that carried-reds.json does not cover\n${open.map((x) => line(x, 'RED')).join('')}${tail}${bar}`,
      };
    },
  };
}

/** Why a run ends before its last gate, as stopRun prints and records it. */
interface RunStop {
  /** What had just ended. */
  after: string;
  flag: string;
  /** The run-end event's reason. */
  why: string;
  exit: number;
  reds: string[];
}

/** The narrow re-run's two commands, printed by a stage stop. */
const NARROW_HINT = 'npm run ci:quick -- --narrow --print   (then without --print to run it)';

/** Machine cores, for the safety simulation's processor sharing. */
function machineCores(): number {
  return Math.max(1, os.availableParallelism());
}

/** Where decideRanking records each decision's inputs before it simulates, and how many it keeps. */
const RANKING_INPUTS_DIR = path.join(REPO_ROOT, '.ci', 'cache', 'ranking-inputs');
const RANKING_INPUTS_KEEP = 5;

/** The ranking decision's wall deadline: CI_RUNNER_RANK_DEADLINE_MS when it is a positive number, else rank.ts RANKING_DEADLINE_MS. */
function rankingDeadlineMs(env: NodeJS.ProcessEnv = process.env): number {
  const raw = Number(env.CI_RUNNER_RANK_DEADLINE_MS);
  return Number.isFinite(raw) && raw > 0 ? raw : RANKING_DEADLINE_MS;
}

/** Write one decision's inputs under RANKING_INPUTS_DIR and drop all but the newest RANKING_INPUTS_KEEP; the path, or undefined with the reason printed when the write fails (a record is a diagnosis aid and never costs the run). */
function recordRankingInputs(inp: RankingInputs, warn: (line: string) => void): string | undefined {
  try {
    fs.mkdirSync(RANKING_INPUTS_DIR, { recursive: true });
    const file = path.join(
      RANKING_INPUTS_DIR,
      `ranking-${inp.at.replace(/[:.]/g, '-')}-${process.pid}.json`
    );
    fs.writeFileSync(file, JSON.stringify(inp));
    const old = fs
      .readdirSync(RANKING_INPUTS_DIR)
      .filter((f) => f.startsWith('ranking-') && f.endsWith('.json'))
      .sort()
      .slice(0, -RANKING_INPUTS_KEEP);
    for (const f of old) fs.rmSync(path.join(RANKING_INPUTS_DIR, f), { force: true });
    return file;
  } catch (e) {
    warn(`ranking: inputs not recorded (${(e as Error).message})\n`);
    return undefined;
  }
}

/**
 * THE RANKING DECISION for one graph: cold start, then the safety simulation (rank.ts planRanking over sim.ts predictMakespan, through sim.ts decideRankingFrom). Never throws: a simulation that fails turns ranking off with the reason. Its inputs are recorded first (RANKING_INPUTS_DIR) when `record` is set, and the whole decision runs under a wall deadline (rankingDeadlineMs) that the engine polls once per iteration, so a simulation that does not end costs the run its ranking, never its start: on 2026-12-21 two land batches spun about 55 minutes here.
 */
function decideRanking(
  graph: readonly GateSpec[],
  ctx: RunContext,
  plan: {
    jobs: number;
    heavyLimit: number;
    durations: Map<string, number>;
    sched: Sched;
    budget?: CoreBudget;
    costs?: Map<string, GateCost>;
  },
  record: boolean
): RankingDecision {
  if ('error' in ctx.model) return { on: false, reason: ctx.model.error };
  const model = ctx.model.model;
  const gateIds = graph.filter((s) => s.gate).map((s) => s.id);
  const cold = coldStart(model, gateIds);
  if (!cold.on) return cold;
  const deadlineMs = rankingDeadlineMs();
  const deadline = wallDeadline(deadlineMs);
  try {
    const resume = resumeInput(ctx.lastFailed, gateIds);
    const inp: RankingInputs = {
      v: 1,
      at: new Date().toISOString(),
      machineCores: machineCores(),
      graph: [...graph],
      plan: {
        jobs: plan.jobs,
        heavyLimit: plan.heavyLimit,
        durations: [...plan.durations],
        sched: plan.sched,
        budget:
          plan.budget === undefined
            ? undefined
            : {
                ...plan.budget,
                memMb: Number.isFinite(plan.budget.memMb) ? plan.budget.memMb : null,
              },
        costs: plan.costs === undefined ? undefined : [...plan.costs],
      },
      model,
      classes: [...ctx.classes],
      floor: ctx.floor === undefined ? undefined : [...ctx.floor],
      failedFirst: resume.failedFirst === undefined ? undefined : [...resume.failedFirst],
      neverRan: resume.neverRan === undefined ? undefined : [...resume.neverRan],
    };
    const recorded = record
      ? recordRankingInputs(inp, (line) => process.stderr.write(line))
      : undefined;
    const decision = decideRankingFrom(inp, deadline);
    if (!decision.on && /wall deadline/.test(decision.reason))
      process.stderr.write(
        `ci-runner: ranking turned OFF after its ${deadlineMs} ms wall deadline (CI_RUNNER_RANK_DEADLINE_MS overrides it); this run proceeds unranked${recorded === undefined ? '' : `; replay with: npx tsx scripts/ci-runner/sim.ts --replay-ranking ${recorded}`}\n`
      );
    return decision;
  } catch (e) {
    return { on: false, reason: `the safety simulation failed (${(e as Error).message})` };
  }
}

/**
 * Schedule one graph through the pool and print it: the budget, the lease, the per-gate lines and the footer. Shared by the lane and by an advance's readers, so both draw from the same lease and report the same shape.
 */
async function runGraph(
  graph: readonly GateSpec[],
  opts: Options,
  description: string | undefined,
  humanOut: (text: string) => void,
  ctx?: RunContext
): Promise<{
  results: GateResult[];
  exitCode: number;
  wallMs: number;
  util?: Utilisation;
  startedAt: number;
  ranking?: RankingDecision;
  lease: LeaseRecord;
}> {
  // A runner nested inside a gate sizes itself from the grant it was launched with, never from the whole machine.
  const jobs = opts.jobs ?? grantFromEnv() ?? Math.max(1, os.availableParallelism() - 2);
  const heavyLimit = opts.heavyLimit ?? Math.max(2, Math.floor(jobs / 4));
  // A synthetic manifest must not pollute (or be scheduled by) the real duration cache, so caching is off unless the caller names a path.
  const cachePath =
    process.env.CI_RUNNER_CACHE ?? (opts.manifest === undefined ? DEFAULT_CACHE : undefined);
  const durations = loadDurations(cachePath);
  // Scheduling estimates (scheduleEstimates): this machine's timings, else the committed CI step p90, else the gate-costs.json baseline, so a long gate never timed here (a fresh clone's pytest) still starts in the first wave; a gate with none takes its budget or the graph's median. The cache keeps learning from `durations` alone.
  const ciP90 = opts.manifest === undefined ? ciStepP90() : new Map<string, number>();
  const { estimates, guessed } = scheduleEstimates(graph, {
    local: durations,
    ciP90,
    baseline: opts.manifest === undefined ? startOrderBaseline(humanOut) : {},
  });
  // THE KILL TIMERS (gate-timeout.ts), one per gate, from the slowest thing measured of it: the CI step p90, this machine's ewma, its largest recent passing wall.
  const records = loadDurationRecords(cachePath);
  const limits = new Map(
    graph.map((spec) => {
      const rec = records.get(spec.id);
      const measured = slowestMeasurement(ciP90.get(spec.id), rec?.ewma, ...(rec?.recent ?? []));
      return [spec.id, gateTimeoutMs(spec, measured, opts.gateTimeoutMs)] as const;
    })
  );
  const sched: Sched = opts.sched ?? DEFAULT_SCHED;
  // Under `cores`, --jobs names C, the core budget, rather than a slot count.
  const lease: RunnerLease | undefined =
    sched === 'cores'
      ? await openLease({
          root: REPO_ROOT,
          warn: humanOut,
          // A mid-run degrade lands in the events stream beside the run-start that named the lease.
          onDegrade: (why) =>
            ctx?.events.emit({
              ev: 'lease-degraded',
              run: ctx.runId,
              at: new Date().toISOString(),
              why,
            }),
        })
      : undefined;
  const budget = sched === 'cores' ? coreBudget(opts.jobs, lease?.total) : undefined;

  const reporter = createReporter({
    idWidth: Math.min(46, Math.max(...graph.map((spec) => spec.id.length))),
    out: humanOut,
    jsonOut: opts.json ? (text: string) => process.stdout.write(text) : undefined,
  });
  // THE INCREMENTAL REPORT (--report-file): the run row before the first launch, so a runner killed at once still leaves the planned ids. A file that cannot be opened throws here, before any gate runs: the caller asked for a record and a run without one could not be read back.
  const reportSink = openReportFile(opts.reportFile, humanOut);
  reportSink.open(
    graph.map((spec) => spec.id),
    description
  );
  const started = Date.now();
  const meta = {
    jobs,
    failFast: opts.failFast,
    selection: description,
    wallMs: 0,
    sched:
      budget === undefined
        ? undefined
        : `sched cores: C ${budget.cores} +${Math.round(budget.epsilon * 100)}%, K ${budget.maxProcs}, M ${(budget.memMb / 1024).toFixed(1)} GB`,
  };
  reporter.header(graph.length, meta);
  {
    const all = [...limits.values()];
    humanOut(
      opts.gateTimeoutMs !== undefined
        ? `ci-runner: kill timer ${(opts.gateTimeoutMs / 1000).toFixed(0)}s for every gate (--gate-timeout)\n`
        : `ci-runner: kill timers ${(Math.min(...all) / 1000).toFixed(0)}-${(Math.max(...all) / 1000).toFixed(0)}s per gate (${all.filter((ms) => ms === GATE_TIMEOUT_FLOOR_MS).length} at the floor; scripts/ci-runner/gate-timeout.ts)\n`
    );
  }
  if (lease !== undefined) humanOut(`ci-runner: ${lease.note}\n`);
  const loadGate = loadGateFor(opts.jobs, grantFromEnv() !== undefined);
  if (loadGate !== undefined)
    humanOut(
      `ci-runner: load gate: ${loadGate.stall === undefined ? "the machine's load average" : `the run's own CPU stall, ${loadGate.stall.source}, limit ${loadGate.stall.limitPct}%`}\n`
    );
  if (guessed.length > 0)
    humanOut(
      `ci-runner: start order: ${guessed.length} gate(s) with no measured wall are placed by their budget or the median: ${guessed.join(', ')}\n`
    );
  const costs =
    sched === 'cores'
      ? costsFrom(loadDurationRecords(cachePath), loadFailCosts(cachePath))
      : undefined;
  // THE LEARNED ORDER (rank.ts), decided before the first launch and printed, ON or OFF with the reason.
  const ranking =
    ctx === undefined
      ? undefined
      : decideRanking(
          graph,
          ctx,
          { jobs, heavyLimit, durations: estimates, sched, budget, costs },
          // A synthetic manifest (the selftest's child runners) records nothing, so its runs never rotate a real run's inputs out.
          opts.manifest === undefined
        );
  const order = ranking?.on === true ? ranking.order : undefined;
  const firstPhase = ctx === undefined ? undefined : firstPhaseOf(graph, estimates, guessed);
  const phaseWatch =
    ctx === undefined || firstPhase === undefined
      ? undefined
      : firstPhaseWatch(firstPhase.ids, ctx.carried);
  if (firstPhase !== undefined)
    humanOut(
      `ci-runner: first phase: ${firstPhase.ids.size} check(s) of ${CHEAP_CHECK_MS / 1000} s or less without a prerequisite end before the other ${firstPhase.held.size} gate(s) start; ${ctx?.stopOnCheapRed === true ? `a red among them ends the run (--stop-on-cheap-red, exit ${CHEAP_RED_EXIT})` : 'the run goes on after a red among them (--stop-on-cheap-red ends it there)'}\n`
    );
  else if (ctx?.stopOnCheapRed === true)
    humanOut(
      `ci-runner: --stop-on-cheap-red has no first phase to judge: this run has no check with a recorded time of ${CHEAP_CHECK_MS / 1000} s or less and no prerequisite, or no longer gate; it goes to its end\n`
    );
  let stream: ReturnType<typeof createStream> | undefined;
  let stopping = false;
  if (ctx !== undefined && ranking !== undefined) {
    humanOut(
      `ci-runner: pid ${process.pid}; \`kill -TERM ${process.pid}\` stops this run without a receipt\n`
    );
    humanOut(
      ranking.on
        ? `ranking: ON (${'model' in ctx.model ? `model ${ctx.model.model.built_at}, ${ctx.model.model.runs} run(s)` : ''}; pinned ${ranking.order.pinned.size}, preflight ${ranking.order.preflight.length}, stage1 ${ranking.order.stage1.length}; simulated ${(ranking.rankedMs / 1000).toFixed(0)}s against ${(ranking.baseMs / 1000).toFixed(0)}s today${ranking.pinsAdded.length > 0 ? `; safety pins: ${ranking.pinsAdded.join(', ')}` : ''})\n` +
            (ranking.order.preflight.length > 0
              ? `  preflight: ${ranking.order.preflight.join(', ')}\n`
              : '')
        : `ranking: OFF for this run (${ranking.reason}); today's order runs\n`
    );
    if (!ranking.on)
      humanOut(
        `ci-runner: ranking is OFF, so neither the stage stop${ctx.stopAt !== undefined ? ` (--stop-on-stage-red=${ctx.stopAt})` : ''} nor the resume order (the last receipt's failed gates first, never-run gates next) applies; ${ctx.stopOnCheapRed === true ? "today's order runs, and only the first phase can end this run early" : "this run goes to the end in today's order"}\n`
      );
    ctx.events.emit({
      ev: 'run-start',
      run: ctx.runId,
      at: new Date().toISOString(),
      pid: process.pid,
      gates: graph.length,
      sched,
      lease: leaseRecord(lease),
      ranking: ranking.on
        ? {
            on: true,
            base_ms: ranking.baseMs,
            ranked_ms: ranking.rankedMs,
            pins_added: ranking.pinsAdded,
          }
        : {
            on: false,
            reason: ranking.reason,
            base_ms: ranking.baseMs ?? null,
            ranked_ms: ranking.rankedMs ?? null,
          },
      pinned: ranking.on ? [...ranking.order.pinned] : [],
      preflight: ranking.on ? ranking.order.preflight : [],
      stage1: ranking.on ? ranking.order.stage1 : [],
      stop_on_stage_red: ctx.stopAt ?? null,
      first_phase: firstPhase?.ids.size ?? 0,
      stop_on_cheap_red: ctx.stopOnCheapRed === true,
    });
    stream = createStream({
      run: ctx.runId,
      out: humanOut,
      events: ctx.events,
      stages: ranking.on
        ? { preflight: ranking.order.preflight, stage1: ranking.order.stage1 }
        : undefined,
      carried: ctx.carried,
      stopAt: ranking.on ? ctx.stopAt : undefined,
    });
  }
  // THE STAGE STOP: no new launches, every live gate killed (SIGTERM, SIGKILL after the grace), the reds and the narrow command printed, the run-end event and the ledger's end row written, exit 3 (CHEAP_RED_EXIT after the first phase). main() never reaches the receipt.
  const stopRun = (stop: RunStop, atMs: number): void => {
    if (stopping || ctx === undefined) return;
    stopping = true;
    refuseNewGates();
    const live = liveGates();
    humanOut(
      `ci-runner: STOPPED after ${stop.after} (${stop.flag}): ${stop.reds.length} red(s) carried-reds.json does not cover: ${stop.reds.join(', ')}\n` +
        `  killing ${live.length} live gate(s)${live.length > 0 ? `: ${live.map((g) => g.id).join(', ')}` : ''}; NO receipt is written; exit ${stop.exit}\n` +
        `  narrow re-run: ${NARROW_HINT}\n`
    );
    ctx.events.emit({
      ev: 'run-end',
      run: ctx.runId,
      t_ms: atMs,
      exit: stop.exit,
      receipt: 'none',
      why: stop.why,
      reds: stop.reds,
    });
    // The end row goes last, after the killed gates' cancel rows.
    const finish = (): void => {
      ctx.ledger.write({
        t: 'end',
        run: ctx.runId,
        wall_ms: Date.now() - started,
        exit: stop.exit,
        cut: true,
      });
      void ctx.ledger.close().then(() => process.exit(stop.exit));
    };
    if (killLiveGates('SIGTERM') === 0) {
      finish();
      return;
    }
    const deadline = Date.now() + KILL_GRACE_MS;
    const poll = setInterval(() => {
      if (liveGates().length > 0 && Date.now() < deadline) return;
      clearInterval(poll);
      killLiveGates('SIGKILL');
      finish();
    }, 50);
  };
  const cpuSampler = startCpuSampler();
  // L0 of PLAN-ciquick-cpu.md: the load by process class, every 30 s, into the event stream (read-only; no scheduling input).
  const loadSampler =
    ctx === undefined
      ? undefined
      : startLoadSampler({ emit: (e) => ctx.events.emit(e), run: ctx.runId });
  // W12: each elastic gate's own busy cores, so the pool can release what its tail no longer uses. `cores` only, like the release itself.
  const busySampler =
    sched === 'cores'
      ? startBusySampler(new Set(graph.filter((s) => s.cores !== undefined).map((s) => s.id)))
      : undefined;
  // Each gate's memory with shared pages counted once, for the next run's budget (DurationRecord.pssMb).
  const pssSampler = startPssSampler(
    () => liveGates(),
    undefined,
    undefined,
    (m) => humanOut(`ci-runner: ${m}\n`)
  );
  let pooled: GateResult[];
  try {
    pooled = await runPool(graph, {
      jobs,
      heavyLimit,
      failFast: opts.failFast,
      durations: estimates,
      sched,
      budget,
      costs,
      order,
      firstPhase,
      lease,
      // A width someone chose (--jobs) or a grant this runner was launched under is a ceiling on this run, not a figure to improve on: only a run sized to the machine may spend the machine's idle.
      idleCoreMs:
        opts.jobs === undefined && grantFromEnv() === undefined ? cpuSampler.idleCoreMs : undefined,
      busyCores: busySampler?.busyCores,
      // Only a run sized to the machine waits on its load: a width someone chose, or a nested runner under a grant, is a ceiling the caller owns.
      load: loadGate,
      exec: async (spec, grant: Grant) =>
        softenLocalWarn(
          spec,
          opts.quick && opts.lane === undefined,
          await execGate(spec, {
            cwd: REPO_ROOT,
            mergeOutput: opts.mergeOutput,
            ...PROFILE_OPTS,
            grant,
            timeoutMs: limits.get(spec.id),
            critical: criticalOf(ranking, spec.id),
          })
        ),
      // Start lines under --json too, where they go to stderr: a serial capture otherwise shows nothing between the plan and the end, and a hang cannot be told from a slow gate.
      onStart: (spec, launch) => {
        if (refusingNewGates()) return;
        if (opts.verbose || opts.json)
          reporter.start(spec.id, {
            sinceStartMs: Date.now() - started,
            limitMs: limits.get(spec.id),
          });
        ctx?.events.emit({
          ev: 'gate-start',
          run: ctx.runId,
          gate: spec.id,
          t_ms: launch.at - started,
          ready_ms: launch.readyAt - started,
          cores: launch.cores,
          borrowed: launch.borrowed,
          held_by: launch.heldBy,
        });
      },
      onHold: (hold) => {
        // Like gate-end below: nothing follows the run-end of a stage stop.
        if (stopping) return;
        ctx?.events.emit({
          ev: 'hold',
          run: ctx.runId,
          t_ms: Date.now() - started,
          gate: hold.id,
          why: hold.why,
          behind: hold.behind,
          in_ms: hold.inMs === undefined ? undefined : Math.round(hold.inMs),
          quiet_ms: hold.quietMs,
          ready: hold.ready,
          running: hold.running,
        });
      },
      onFinish: (result) => {
        const atMs = Date.now() - started;
        // Not once the stage stop has written run-end, which closes the stream: a gate it killed has a gate-start and no gate-end.
        if (!stopping)
          ctx?.events.emit({
            ev: 'gate-end',
            run: ctx.runId,
            gate: result.id,
            t_ms: atMs,
            status: result.status,
            exit: result.exitCode,
            wall_ms: result.ms,
            reason: result.reason,
          });
        // A gate the stage stop killed has no verdict: recorded as a cancel, never printed as a FAIL.
        if (stopping) {
          ctx?.ledger.write({
            t: 'g',
            run: ctx.runId,
            gate: result.id,
            outcome: 'cancel',
            wall_ms: result.ms,
            t0_ms: result.startAt === undefined ? null : result.startAt - started,
            ...ledgerKey(ctx, result.id),
            findings: null,
            attr: 'own',
          });
          return;
        }
        const stop = stream?.finish(result, atMs);
        reporter.finish(result);
        reportSink.gate(result);
        if (ctx !== undefined) {
          const findings =
            result.status === 'fail'
              ? (receiptFindings([result], () => {})[result.id] ?? null)
              : null;
          ctx.ledger.write({
            t: 'g',
            run: ctx.runId,
            gate: result.id,
            outcome: outcomeOf(result),
            wall_ms: result.ms,
            t0_ms: result.startAt === undefined ? null : result.startAt - started,
            ...ledgerKey(ctx, result.id),
            findings,
            attr: 'own',
          });
        }
        const phaseEnd = phaseWatch?.finish(result, atMs);
        if (phaseEnd !== undefined) {
          humanOut(phaseEnd.text);
          ctx?.events.emit({
            ev: 'first-phase-done',
            run: ctx.runId,
            t_ms: atMs,
            gates: firstPhase?.ids.size ?? 0,
            red: phaseEnd.uncovered,
            carried: phaseEnd.carried,
            blocked: phaseEnd.blocked,
          });
        }
        if (stop !== undefined)
          stopRun(
            {
              after: stop.stage === 'preflight' ? 'PREFLIGHT' : 'STAGE1',
              flag: '--stop-on-stage-red',
              why: `stop-on-stage-red ${stop.stage}`,
              exit: 3,
              reds: stop.reds,
            },
            atMs
          );
        else if (
          ctx?.stopOnCheapRed === true &&
          phaseEnd !== undefined &&
          phaseEnd.uncovered.length > 0
        )
          stopRun(
            {
              after: 'the FIRST PHASE',
              flag: '--stop-on-cheap-red',
              why: 'stop-on-cheap-red',
              exit: CHEAP_RED_EXIT,
              reds: phaseEnd.uncovered,
            },
            atMs
          );
      },
    });
  } finally {
    busySampler?.stop();
    pssSampler.stop();
    lease?.close();
  }
  // A SIGNAL CUT THIS RUN SHORT: its last gate may settle before the handler's exit, and finishing from here would print a footer and a --json document over a run that has no verdict. The handler exits the process; this only stops the run from finishing first.
  if (refusingNewGates()) await new Promise<never>(() => {});
  meta.wallMs = Date.now() - started;
  loadSampler?.stop();
  const cpu = cpuSampler.stop();
  const results = applyCaptures(pooled, PROFILE_OPTS.profileDir, PROFILE_OPTS.profileRunId).map(
    (r) => {
      const pssMb = pssSampler.peakMb(r.id);
      return r.status === 'skipped' || pssMb === undefined ? r : { ...r, pssMb };
    }
  );
  const util: Utilisation | undefined = utilisation(
    cpu.ticks,
    cpu.cores,
    results,
    criticalPath(graph, results),
    meta.wallMs
  );
  saveDurations(cachePath, durations, results);
  saveFailCosts(cachePath, results);
  const exitCode = reporter.footer(results, { ...meta, util, startedAt: started });
  reportSink.end(exitCode, meta.wallMs);
  // A grant above the tokens held is the bounded lease hold expiring, never routine; each one is named so a run that oversubscribed the machine says so.
  for (const r of results)
    if (r.overLease !== undefined)
      humanOut(
        `ci-runner: ${r.id} ran on ${r.overLease.granted} core(s) holding ${r.overLease.held} lease token(s): its lease hold reached its bound\n`
      );
  // A core release (W12) changes what the pool budgeted mid-gate, so each one is named with when it happened.
  for (const r of results)
    if (r.released !== undefined)
      humanOut(
        `ci-runner: core release: ${r.id} ${r.released.from} -> ${r.released.to} core(s) at ${Math.round((r.released.at - started) / 1000)} s (its workers went idle; ${r.released.from - r.released.to} core(s) back to the pool)\n`
      );
  return {
    results,
    exitCode,
    wallMs: meta.wallMs,
    util,
    startedAt: started,
    ranking,
    lease: leaseRecord(lease),
  };
}

/** One gate's `key` and `key_kind` for its ledger row. */
function ledgerKey(ctx: RunContext, id: string): { key: string; key_kind: string } {
  const k = ctx.keyOf(id);
  return { key: k.key, key_kind: k.kind };
}

/**
 * THE RECORD SET (agent/plans/PLAN-prepush-full-cpu.md part 5): globs a commit may touch without voiding a receipt, each with the gates that read them. `.ci/policy/record-paths.json` at HEAD, owned by check:ci-record-paths, which derives the readers from every gate's leaves and reds when this list differs. The runner reads only `glob`, `except` and each reader's `id`:
 *
 *   { "records": [ { "glob": "agent/reviews/**", "except": [], "readers": [ { "id": "check:ci-plan-implementation", "evidence": "..." } ] } ] }
 */
interface RecordGlob {
  glob: string;
  except: string[];
  readers: string[];
}

/** The record set from the policy's text, or a sentence saying why it cannot be used. */
function parseRecordPolicy(raw: string): RecordGlob[] | string {
  let doc: unknown;
  try {
    doc = JSON.parse(raw);
  } catch (e) {
    return `record-paths.json is not JSON (${(e as Error).message})`;
  }
  const records = (doc as { records?: unknown } | null)?.records;
  if (!Array.isArray(records) || records.length === 0)
    return 'record-paths.json has no non-empty `records` array';
  const out: RecordGlob[] = [];
  for (const [i, r] of records.entries()) {
    const rec = r as { glob?: unknown; except?: unknown; readers?: unknown } | null;
    const except = rec?.except ?? [];
    if (
      typeof rec?.glob !== 'string' ||
      rec.glob === '' ||
      !Array.isArray(except) ||
      !except.every((e) => typeof e === 'string') ||
      !Array.isArray(rec.readers) ||
      !rec.readers.every((x) => typeof (x as { id?: unknown } | null)?.id === 'string')
    )
      return `record-paths.json records[${i}] is not { glob: string, except?: string[], readers: [{ id: string }] }`;
    out.push({
      glob: rec.glob,
      except: except as string[],
      readers: (rec.readers as { id: string }[]).map((x) => x.id),
    });
  }
  return out;
}

/** One record-only step a receipt was carried across without re-running the lane. */
interface Advance {
  /** The tree the step starts at: the receipt's headTree, or the previous step's `to`. */
  from: string;
  /** HEAD^{tree} when the readers ran, unchanged from start to end. */
  to: string;
  /** `git diff --name-only <from> <to>` as the runner saw it. The guard recomputes it rather than trusting this. */
  paths: string[];
  /** Every reader of every touched glob, with its exit code: 0 passed, 77 could not run, anything else failed. `{}` when the touched globs have no reader. */
  gates: Record<string, number>;
  /** The finding keys each RED reader printed (`::finding::<key>`, scripts/ci-runner/findings.ts), as the main run records them in the receipt's `findings`; `null` when it printed none parsable. Absent for a reader that passed, and on a step an older runner wrote: the push guard then treats the red reader as recording none. */
  findings?: Record<string, string[] | null>;
  finishedAt: string;
}

type AdvancePlan =
  | {
      kind: 'advance';
      from: string;
      to: string;
      paths: string[];
      readers: string[];
      /** CARRIED receipt entries whose inputs the step touched, readers or not: `runAdvance` runs each beside the readers and rewrites it as judged at `to` once it passes there (`refreshCarried`). */
      refresh: string[];
    }
  | {
      kind: 'full';
      /** The refusal's id, the one block_unverified_push `plan_advance` returns for the same input (scripts/ci-runner/advance-parity.json). */
      code: AdvanceRefusal;
      why: string;
    };

/** Every refusal of the record-only decision, in the order both halves judge them. */
type AdvanceRefusal =
  | 'not-whole'
  | 'schema'
  | 'no-tree'
  | 'failed-damaged'
  | 'red-unlisted'
  | 'head-unreadable'
  | 'same-tree'
  | 'policy'
  | 'no-diff'
  | 'outside'
  | 'unknown-reader'
  | 'red-reader'
  | 'carry-file';

/** The parity corpus (PLAN-ciquick-gate-contract R1): this planner and block_unverified_push `plan_advance` must give each case its expected verdict. */
const ADVANCE_PARITY_REL = 'scripts/ci-runner/advance-parity.json';

/** A record glob as block_unverified_push `record_glob_re` and check_record_paths read it: `**` spans directories, `*` and `?` stop at `/`. Not `globToRegExp`, whose `?` crosses `/`. */
function recordGlobRe(glob: string): RegExp {
  const body = glob.replace(/\*\*\/|\*\*|[*?.+^${}()|[\]\\]/g, (token) => {
    if (token === '**/') return '(?:.*/)?';
    if (token === '**') return '.*';
    if (token === '*') return '[^/]*';
    if (token === '?') return '[^/]';
    return `\\${token}`;
  });
  return new RegExp(`^${body}$`);
}

/**
 * The carried receipt entries whose recorded inputs cover a changed path. block_unverified_push recomputes every carried entry's `filesHash` at the pushed tree (`_carried_refusal`), so each of these is refused there with "filesHash differs" unless the advance replaces it. Reproduced 2026-11-16: check:ci-plan-bindings is carried in 12 of the last 40 receipts and its `paths` cover agent/plans/**, so a plan-only advance over such a receipt was written by the runner and then refused at the push. Pure.
 */
function carriedOverPaths(gates: unknown, paths: readonly string[], step?: StepTrees): string[] {
  if (gates === null || typeof gates !== 'object') return [];
  const out: string[] = [];
  for (const [id, raw] of Object.entries(gates as Record<string, unknown>)) {
    const e = raw as Partial<ReceiptGate> | null;
    if (e === null || typeof e !== 'object' || e.carriedFrom == null) continue;
    const globs = Array.isArray(e.inputs?.globs) ? e.inputs.globs : [];
    const files = Array.isArray(e.inputs?.files) ? e.inputs.files : [];
    if (
      paths.some((p) => files.includes(p) || globs.some((g) => matchGlob(g, p))) ||
      namedInputsMoved(e.inputs, step)
    )
      out.push(id);
  }
  return out.sort((a, b) => Number(a > b) - Number(a < b));
}

/** The two trees of one advance step and a reader of their listings, so a carried entry's `lists` and `names` lines can be compared across the step. `entriesAt` answers undefined when git cannot list a tree. */
interface StepTrees {
  from: string;
  to: string;
  entriesAt: (tree: string) => readonly LsEntry[] | undefined;
}

/**
 * Whether a carried entry's NAME-SHAPED inputs (PLAN-ciquick-cpu W2.4, input-hash.ts) moved across the step, which the push guard would see as "filesHash differs". The changed paths alone cannot say it: an add under a listed directory matches no content glob of a gate that reads only the listing. So:
 *   - `lists` and `names`: the `list`/`name` lines of the step's `from` tree against its `to` tree, exactly as input-hash.ts builds them. A tree git cannot list counts as moved, the re-run direction.
 *   - `refs`: always moved. The receipt does not record the commit a ref resolved to, and an advance is a new commit by construction (its `to` differs from its `from`), so `HEAD` has moved and any other ref may have. A moved ref means a re-run, never a carry the guard then refuses.
 * An entry recording none of the three never moves here, which keeps every pre-W2.4 receipt's advance unchanged. Pure over `step`.
 */
function namedInputsMoved(
  inputs: Partial<GateHash['inputs']> | undefined,
  step?: StepTrees
): boolean {
  const arr = (v: unknown): string[] =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const lists = arr(inputs?.lists);
  const names = arr(inputs?.names);
  if (arr(inputs?.refs).length > 0) return true;
  if (lists.length === 0 && names.length === 0) return false;
  const before = step?.entriesAt(step.from);
  const after = step?.entriesAt(step.to);
  if (before === undefined || after === undefined) return true;
  const lines = (entries: readonly LsEntry[]): string =>
    [...new Set([...listLines(entries, lists), ...nameLines(entries, names)])]
      .sort((a, b) => Number(a > b) - Number(a < b))
      .join('\n');
  return lines(before) !== lines(after);
}

/**
 * The receipt's `gates` after an advance: each `refresh` reader that passed at the step stops being a carry and becomes a verdict of the step's tree. `inputHash` is cleared because the entry's hashes describe the older inputs, so a later run can never carry from it; the reader ran here, which is what an uncarried entry says. A reader that did not pass is left as it was, and the push guard refuses that step on the reader's exit code. Pure.
 */
function refreshCarried(
  gates: Record<string, ReceiptGate>,
  refresh: readonly string[],
  stepGates: Record<string, number>,
  to: string
): Record<string, ReceiptGate> {
  const out = { ...gates };
  for (const id of refresh) {
    const entry = sparse(out)[id];
    if (entry === undefined || stepGates[id] !== 0) continue;
    out[id] = {
      ...entry,
      inputHash: null,
      verdict: 'ok',
      exitCode: 0,
      findings: null,
      judgedTree: to,
      carriedFrom: null,
    };
  }
  return out;
}

/** The receipt `runAdvance` writes: the old one with its refreshed readers re-judged at `to` and the step appended. Pure, so the selftest reads the very object that reaches the disk. */
function advancedReceipt(
  receipt: Receipt,
  refresh: readonly string[],
  stepGates: Record<string, number>,
  to: string,
  step: Advance,
  pytestScope?: PytestScope
): Receipt & { advances: Advance[] } {
  return {
    ...receipt,
    ...(pytestScope === undefined ? {} : { pytestScope }),
    gates: refreshCarried(receipt.gates, refresh, stepGates, to),
    advances: [...((receipt.advances as Advance[] | undefined) ?? []), step],
  };
}

/**
 * Whether a `--quick` run may ADVANCE the receipt instead of running the lane: the receipt on disk is whole and names a tree, HEAD has moved from the end of its chain, every path that moved lies inside the record set, no gate the receipt lists as failed reads a record that moved, and a carried-reds.json change is a shrink of that file alone. A CARRIED verdict whose inputs the step touched is re-run beside the readers (`refresh`), never a reason to run the lane (PLAN-ciquick-gate-contract R1: on 2026-11-28 three such carried gates sent four record-only commits through the whole lane, ~15 min each, while the push guard said "advance"). A red receipt stays red across the advance (`advanceExit`); the step only spares the lane. Pure, so the selftest drives every refusal; the caller supplies the diff and the policy.
 *
 * THE SAME DECISION AS block_unverified_push `plan_advance`, refusal for refusal and code for code, pinned by ADVANCE_PARITY_REL on both sides.
 */
function planAdvance(input: {
  receipt: unknown;
  headTree: string;
  policy: RecordGlob[] | string | undefined;
  diff: (from: string, to: string) => string[] | undefined;
  /** The manifest gate ids; undefined skips the check (the guard's call). */
  known?: ReadonlySet<string>;
  /** The tracked entries of a tree, for carried entries that record `lists` or `names`; absent or undefined counts their inputs as moved. */
  entriesAt?: (tree: string) => readonly LsEntry[] | undefined;
  /** carried-reds.json text at a tree, undefined when absent; read only when the step touches that file. */
  carriedAt?: (tree: string) => string | undefined;
  /** The first-parent tree chain from the step's start to HEAD^{tree}, oldest first (`treeChainBetween`), so a carry-file commit is judged on its own diff; undefined judges the range as one step. */
  chainAt?: (from: string, to: string) => readonly string[] | undefined;
}): AdvancePlan {
  const full = (code: AdvanceRefusal, why: string): AdvancePlan => ({ kind: 'full', code, why });
  const r = input.receipt as Partial<Receipt> | null | undefined;
  if (r === null || typeof r !== 'object' || r.whole !== true)
    return full('not-whole', 'no whole-lane receipt to advance');
  if (r.schema !== SCHEMA)
    return full('schema', `the receipt is not schema ${SCHEMA}; a whole run writes one`);
  if (typeof r.headTree !== 'string' || r.headTree === '')
    return full('no-tree', 'the receipt vouches for no tree');
  // A RED RECEIPT ADVANCES ONLY PAST RECORDS ITS REDS DO NOT READ (operator ruling 2026-11-16, judged below once the readers are known). A red with no `failed` list names nothing to compare the readers with, so it runs the lane.
  // A `failed` that is present but not a list of ids is a damaged receipt: reading it as an empty list would advance a receipt that may be red.
  if (
    r.failed !== undefined &&
    (!Array.isArray(r.failed) || r.failed.some((g) => typeof g !== 'string'))
  )
    return full('failed-damaged', "the receipt's failed list is not a list of gate ids");
  const failed = Array.isArray(r.failed) ? r.failed : [];
  if (r.exitCode !== 0 && failed.length === 0)
    return full(
      'red-unlisted',
      'the receipt is red and lists no failed gate to judge the records against'
    );
  const chain = Array.isArray(r.advances) ? r.advances : [];
  let from: unknown = r.headTree;
  if (chain.length > 0) {
    const last = chain[chain.length - 1] as Partial<Advance> | null;
    from = last !== null && typeof last === 'object' ? last.to : undefined;
    if (typeof from !== 'string' || from === '')
      return full('no-tree', "the receipt's last advance names no tree");
  }
  const start = from as string;
  if (input.headTree === '') return full('head-unreadable', 'HEAD^{tree} is unreadable');
  if (start === input.headTree) return full('same-tree', 'the receipt already names this tree');
  if (input.policy === undefined) return full('policy', 'HEAD carries no record-paths policy');
  if (typeof input.policy === 'string') return full('policy', input.policy);
  const paths = input.diff(start, input.headTree);
  if (paths === undefined || paths.length === 0)
    return full(
      'no-diff',
      `git could not list what changed between ${start.slice(0, 9)} and ${input.headTree.slice(0, 9)}`
    );
  const policy = input.policy;
  const matching = (p: string): RecordGlob[] =>
    policy.filter(
      (g) => recordGlobRe(g.glob).test(p) && !g.except.some((e) => recordGlobRe(e).test(p))
    );
  const outside = paths.filter((p) => matching(p).length === 0);
  if (outside.length > 0)
    return full(
      'outside',
      `${outside.length} changed path(s) lie outside the record set, e.g. ${outside.slice(0, 3).join(', ')}`
    );
  const readers = [...new Set(paths.flatMap((p) => matching(p).flatMap((g) => g.readers)))].sort(
    (a, b) => Number(a > b) - Number(a < b)
  );
  const unknown = input.known === undefined ? [] : readers.filter((id) => !input.known?.has(id));
  if (unknown.length > 0)
    return full(
      'unknown-reader',
      `record-paths.json names reader(s) that are not manifest gates: ${unknown.join(', ')}`
    );
  // THE RED RULE. `failed`, `findings` and `exitCode` keep describing the receipt's own tree after an advance (block_unverified_push step_refusal reads them that way). That stays true only for a red gate whose inputs the step did not touch: a failed gate that reads a touched record would be re-run here and its old verdict left standing beside the new one, so the lane runs again and judges it whole.
  const redReaders = readers.filter((id) => failed.includes(id));
  if (redReaders.length > 0)
    return full(
      'red-reader',
      `the receipt is red on ${redReaders.join(', ')}, which read(s) the changed record path(s); the lane must judge them again`
    );
  // A CARRY-FILE COMMIT: the push guard admits it only as a shrink of that file alone (`carried_shrink_refusal`), judged per commit of the range on both sides (`carryRangeProblem`), so an advance over anything else would be written here and refused there.
  if (paths.includes(CARRIED_REL)) {
    const problem = carryRangeProblem({
      paths,
      from: start,
      to: input.headTree,
      chain: input.chainAt?.(start, input.headTree),
      diff: input.diff,
      textAt: input.carriedAt ?? (() => undefined),
      judged: {
        failed: new Set(failed),
        findings:
          r.findings !== null && typeof r.findings === 'object'
            ? (r.findings as Record<string, unknown>)
            : {},
      },
    });
    if (problem !== undefined) return full('carry-file', problem);
  }
  // A CARRIED VERDICT OVER A TOUCHED INPUT (`carriedOverPaths`): the push guard recomputes it at the pushed tree, so the step re-runs it beside the readers and refreshes its entry. A carried RED over a touched input falls under the red rule.
  const refresh = carriedOverPaths(r.gates, paths, {
    from: start,
    to: input.headTree,
    entriesAt: input.entriesAt ?? (() => undefined),
  });
  const redRefresh = refresh.filter((id) => failed.includes(id));
  if (redRefresh.length > 0)
    return full(
      'red-reader',
      `the receipt is red on ${redRefresh.join(', ')}, carried over input(s) the change touched; the lane must judge them again`
    );
  return { kind: 'advance', from: start, to: input.headTree, paths, readers, refresh };
}

/** The record-set policy as HEAD carries it (the guard reads the same copy), parsed; undefined when HEAD has none. */
function recordPolicyAtHead(): RecordGlob[] | string | undefined {
  const raw = gitTry(['show', 'HEAD:.ci/policy/record-paths.json']);
  return raw === undefined ? undefined : parseRecordPolicy(raw);
}

/**
 * What an advance records per reader: the exit code (0 passed, 77 could not run, else failed) and, for each FAILED reader, the finding keys it printed, parsed exactly as the main run does for the receipt's `findings`. The push guard (`step_refusal`) admits a red reader under a keyed carry only from these keys. Pure, so the selftest drives it.
 */
function advanceOutcome(
  readers: readonly string[],
  results: ReadonlyArray<{
    id: string;
    status: string;
    exitCode: number | null;
    stdout: string;
    stderr: string;
  }>,
  warn: (text: string) => void
): { gates: Record<string, number>; findings: Record<string, string[] | null> } {
  const gates: Record<string, number> = {};
  for (const id of readers) {
    const r = results.find((x) => x.id === id);
    gates[id] = r === undefined ? 1 : r.status === 'ok' ? 0 : (r.exitCode ?? 1) || 1;
  }
  return { gates, findings: receiptFindings(results, warn) };
}

/**
 * Run an advance: the readers of the touched globs (none when they have no reader), then append the step to the receipt. The step is written only when HEAD held still, for the same reason a receipt vouches for no tree after a mid-run commit.
 */
async function runAdvance(
  specs: readonly GateSpec[],
  plan: Extract<AdvancePlan, { kind: 'advance' }>,
  receipt: Receipt,
  dest: string,
  opts: Options,
  humanOut: (text: string) => void
): Promise<number> {
  const shown = plan.paths.slice(0, 5).join(', ') + (plan.paths.length > 5 ? ', ...' : '');
  const extra = plan.refresh.filter((id) => !plan.readers.includes(id));
  const toRun = [...plan.readers, ...extra];
  humanOut(
    `ci-runner: --quick ADVANCE ${plan.from.slice(0, 9)} -> ${plan.to.slice(0, 9)}: ${plan.paths.length} record path(s) changed (${shown}); ` +
      (plan.readers.length > 0
        ? `running their ${plan.readers.length} reader(s) instead of the lane: ${plan.readers.join(', ')}`
        : 'no gate reads them') +
      (extra.length > 0
        ? `; re-running ${extra.length} carried verdict(s) whose inputs changed: ${extra.join(', ')}\n`
        : toRun.length === 0
          ? ', so nothing runs\n'
          : '\n')
  );
  let gates: Record<string, number> = {};
  let findings: Record<string, string[] | null> = {};
  let exitCode = 0;
  let pytestScope: PytestScope | undefined;
  if (toRun.length > 0) {
    const ran = await runGraph(
      buildGraph(specs, new Set(toRun)),
      opts,
      `--quick advance (${plan.readers.length} reader(s) of ${plan.paths.length} record path(s), ${extra.length} carried re-run(s))`,
      humanOut
    );
    exitCode = ran.exitCode;
    ({ gates, findings } = advanceOutcome(toRun, ran.results, humanOut));
    pytestScope = pytestScopeOf({
      root: REPO_ROOT,
      results: ran.results,
      carry: new Map(),
      priors: [],
      salt: '',
    });
  }
  if (receiptTree(plan.to, headTreeNow()) === '') {
    humanOut(
      'WARNING: HEAD moved while the readers ran, so this advance names no tree and is NOT recorded. Re-run on a HEAD that stays put.\n'
    );
    return 1;
  }
  const step: Advance = {
    from: plan.from,
    to: plan.to,
    paths: plan.paths,
    gates,
    findings,
    finishedAt: new Date().toISOString(),
  };
  try {
    const priorAdvances = receipt.advances as Advance[] | undefined;
    const advanced = advancedReceipt(receipt, plan.refresh, gates, plan.to, step, pytestScope);
    fs.writeFileSync(dest, `${JSON.stringify(advanced, null, 2)}\n`);
    const refreshed = plan.refresh.filter((id) => gates[id] === 0);
    if (refreshed.length > 0)
      humanOut(
        `ci-runner: ${refreshed.length} carried verdict(s) whose inputs this step touched are now judged at ${plan.to.slice(0, 9)}: ${refreshed.join(', ')}\n`
      );
    humanOut(
      `ci-runner: receipt at ${dest} advanced to tree ${plan.to.slice(0, 9)} (advances[${(priorAdvances ?? []).length}])\n`
    );
  } catch (err) {
    humanOut(`ci-runner: could not write the push receipt: ${(err as Error).message}\n`);
    return 1;
  }
  const carriedRed = advanceExit(exitCode, receipt);
  if (carriedRed !== exitCode)
    humanOut(
      `ci-runner: the readers passed, but the advanced receipt is still RED: exitCode ${receipt.exitCode}, failed: ${receipt.failed.join(', ') || '(none listed)'}. Those verdicts are of tree ${String(receipt.headTree).slice(0, 9)}; run this again at the same HEAD for a whole run that judges them afresh.\n`
    );
  return carriedRed;
}

/** What an advance exits with: its readers' code, unless the receipt it leaves is red. An advance never touches `failed` or `exitCode`, so a record-only commit over a red receipt used to print a green and exit 0 (#ea5e31cd). */
function advanceExit(readersExit: number, receipt: Partial<Receipt>): number {
  if (readersExit !== 0) return readersExit;
  return receipt.exitCode !== 0 || (receipt.failed ?? []).length > 0 ? 1 : 0;
}

/**
 * THE RUNNER'S OWN SIGTERM AND SIGINT. Every gate runs in its own process group (exec.ts LIVE), so a signal to the runner no longer reaches the gates by itself, and before this handler existed the runner died on it with no word and left them running: `kill -TERM <runner>` exited 143 with the planted gate still alive (2026-10-07). Now the runner names every gate still running and how long it has run, stops launching, SIGTERMs each group, SIGKILLs what is left after KILL_GRACE_MS, and exits 128+n. A second signal skips the grace. No footer and no --json document are written (exec.ts never settles a gate it refused): a run cut short has no verdict, and an empty stdout is what a capture's validator refuses by name. A gate that WAS running still gets its FAIL block with everything it printed before the kill, which is the evidence of where it hung.
 */
/** Run once, synchronously, by the signal handler before it exits: the events stream's run-end, so a reader sees `receipt: none` rather than a stream that just stops. */
const abortHooks: (() => void)[] = [];

let signalsInstalled = false;
function installSignalHandlers(): void {
  if (signalsInstalled) return;
  signalsInstalled = true;
  let caught = 0;
  const onSignal = (signal: NodeJS.Signals): void => {
    caught += 1;
    const code = 128 + (os.constants.signals[signal] ?? 15);
    if (caught === 1)
      for (const hook of abortHooks.splice(0)) {
        try {
          hook();
        } catch {
          /* an abort hook never stands between a signal and the exit */
        }
      }
    refuseNewGates();
    const running = liveGates();
    process.stderr.write(
      `ci-runner: received ${signal} with ${running.length} gate(s) still running${running.length === 0 ? '' : `: ${running.map((g) => `${g.id} (${(g.ms / 1000).toFixed(1)}s)`).join(', ')}`}; killing their process groups and exiting ${code}\n`
    );
    if (caught > 1 || killLiveGates('SIGTERM') === 0) {
      killLiveGates('SIGKILL');
      process.exit(code);
    }
    const deadline = Date.now() + KILL_GRACE_MS;
    const poll = setInterval(() => {
      if (liveGates().length > 0 && Date.now() < deadline) return;
      clearInterval(poll);
      const left = liveGates();
      if (left.length > 0) {
        process.stderr.write(
          `ci-runner: SIGKILL to ${left.length} gate(s) that outlived the ${KILL_GRACE_MS / 1000}s grace: ${left.map((g) => g.id).join(', ')}\n`
        );
        killLiveGates('SIGKILL');
      }
      process.exit(code);
    }, 50);
  };
  process.on('SIGTERM', onSignal);
  process.on('SIGINT', onSignal);
}

const LOCK_PATH = path.join(REPO_ROOT, 'scripts', 'ci-runner', 'gates.lock.json');

/** The lock's entries, or [] when unreadable (classes then fall back to ~<two segments>, which only weakens ranking). */
function readLock(): LockEntry[] {
  try {
    const doc: unknown = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'));
    return Array.isArray(doc) ? (doc as LockEntry[]) : [];
  } catch {
    return [];
  }
}

/** The path-class anchors from the lock on disk (rank.ts anchorsFrom). */
function lockAnchors(lock: readonly LockEntry[]): Anchor[] {
  return anchorsFrom(lock as Parameters<typeof anchorsFrom>[0], (rel) => {
    if (path.isAbsolute(rel) || rel.includes('..')) return false;
    try {
      return fs.statSync(path.join(REPO_ROOT, rel)).isFile();
    } catch {
      return false;
    }
  });
}

/** The ledger directory this run reads model.json from and writes rows to. */
function ledgerDirHere(): string {
  return ledgerDir(process.env, gitTry(['remote', 'get-url', 'origin']), REPO_ROOT);
}

/** The paths changed since the tree the previous receipt at this destination judged (tree to tree), plus the dirty and untracked paths now; undefined when there is no such receipt or git cannot answer. */
function changedSincePreviousRun(
  opts: Options,
  synthetic: boolean
): { base: string; files: string[] } | undefined {
  if (synthetic) return undefined;
  let base = '';
  try {
    base =
      (JSON.parse(fs.readFileSync(receiptPathFor(opts), 'utf8')) as Partial<Receipt>).headTree ??
      '';
  } catch {
    return undefined;
  }
  if (base === '') return undefined;
  const between = gitTry(['diff', '--name-only', '--no-renames', base, 'HEAD^{tree}']);
  const dirty = gitTry(['diff', '--name-only', '--no-renames', 'HEAD']);
  const untracked = gitTry(['ls-files', '--others', '--exclude-standard']);
  if (between === undefined || dirty === undefined) return undefined;
  const files = [
    ...new Set([between, dirty, untracked ?? ''].flatMap((t) => t.split('\n')).filter(Boolean)),
  ];
  return { base, files: expandGitlinks(files, (t) => process.stderr.write(t)) };
}

/** model.json from the ledger, or why ranking cannot use one. A run that may not touch the ledger (CI, a synthetic manifest without an explicit directory) does not read it either. */
function loadModel(synthetic: boolean): { model: ModelV1 } | { error: string } {
  const wanted = ledgerWanted(process.env, synthetic);
  if (!wanted.on) return { error: `no ledger for this run (${wanted.why})` };
  const file = path.join(ledgerDirHere(), 'model.json');
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return {
      error: `cold start: no model at ${file} (python3 -m rediacc_ci.ci.gate_model refresh writes it)`,
    };
  }
  return parseModel(text);
}

/** carried-reds.json as HEAD carries it (the push guard reads the same copy), else the working tree's; [] when neither reads. */
function carriedAtHead(): CarriedEntry[] {
  const atHead = gitTry(['show', 'HEAD:.ci/config/carried-reds.json']);
  if (atHead !== undefined) return parseCarried(atHead);
  try {
    return parseCarried(
      fs.readFileSync(path.join(REPO_ROOT, '.ci', 'config', 'carried-reds.json'), 'utf8')
    );
  } catch {
    return [];
  }
}

/** How many `ci-quick-events/*.jsonl` the default events directory keeps, the receipt archive's count for the same reason: one per run for about two days of pushes. */
const EVENTS_KEEP = 50;

/** The default events file for a --quick run, with the directory pruned to the newest EVENTS_KEEP. */
function defaultEventsFile(opts: Options, runId: string): string {
  const dir = path.join(path.dirname(receiptPathFor(opts)), 'ci-quick-events');
  try {
    const aged = fs
      .readdirSync(dir)
      .filter((n) => n.endsWith('.jsonl'))
      .map((n) => ({ n, m: fs.statSync(path.join(dir, n)).mtimeMs }))
      .sort((a, b) => b.m - a.m);
    // tree-write: safe the directory is <receipt dir>/ci-quick-events, the scratch cache beside the push receipt
    for (const old of aged.slice(EVENTS_KEEP - 1))
      fs.rmSync(path.join(dir, old.n), { force: true });
  } catch {
    /* no directory yet */
  }
  return path.join(dir, `${runId}.jsonl`);
}

/** The whole lane, named where it can run: `ci:quick` is refused in a lease, whose main checkout is where the receipt comes from. */
function wholeLane(main: string | undefined): string {
  return main === undefined ? '`npm run ci:quick`' : `\`npm run ci:quick\` in ${main}`;
}

/** The script a narrow set runs under here: `ci:quick` routes to a refusal in a lease, and `ci` does not. */
function narrowScript(main: string | undefined): string {
  return main === undefined ? 'ci:quick' : 'ci';
}

/** Rule 4 (a gate with no `paths` is touched by any change) is off for `--narrow`: with it on, check:ci-account-server and every other path-less gate joined the set for any edit (hostinger bug report 2026-11-20, defect 7). */
const NARROW_FAIL_OPEN = false;

/** The four parts of a narrow set, each a list of gate ids. */
interface NarrowParts {
  F: readonly string[];
  C: readonly string[];
  T: readonly string[];
  A: readonly string[];
}

/**
 * The ids a narrow run takes from its parts: all four, or under `--touched` only T and A. A landing judges what its own paths select; F and C are another change's reds and their clusters, and they made a one-file check a 311-gate run (big-batch landing, 2026-12-04). Pure, so the selftest plants an F and a C and reads that neither comes back.
 */
export function narrowSetOf(parts: NarrowParts, touched: boolean): Set<string> {
  return new Set(
    touched ? [...parts.T, ...parts.A] : [...parts.F, ...parts.C, ...parts.T, ...parts.A]
  );
}

/** What `--narrow --print --json` writes to stdout: the set, its parts, the reason each touched gate is in it, the change set judged and the command that runs the same ids (null for an empty set). */
export interface NarrowDoc {
  mode: 'narrow' | 'touched';
  ids: string[];
  F: string[];
  C: string[];
  T: string[];
  A: string[];
  why: Record<string, string>;
  changed: string[] | null;
  changeSource: string | null;
  head: string | null;
  command: string | null;
}

/**
 * THE CHANGE SET `--narrow` judges, from what the commit in hand takes and not from the working tree (hostinger bug report 2026-11-20, defect 7: a 3-file commit selected gates for every dirty path in a shared tree and reported other sessions' uncommitted files).
 * `--paths` names the set outright; `--whole-tree` keeps the old reading (`git diff <head>` plus untracked files); the default is the staged set plus the commits since the receipt's head, so a commit already made is still judged, except in a lease (`inLease`), where the default is the working-tree reading, because a lease's uncommitted edits are the change in hand. `git` is a parameter so the selftest can plant a dirty tree. Undefined when git cannot answer.
 */
function narrowChangeSet(
  opts: Pick<Options, 'narrowPaths' | 'narrowWholeTree'>,
  head: string,
  git: (args: readonly string[]) => string | undefined,
  inLease = false
): { paths: string[]; source: string } | undefined {
  const lines = (raw: string | undefined): string[] | undefined =>
    raw === undefined ? undefined : raw.split('\n').filter(Boolean);
  if (opts.narrowPaths !== undefined)
    return { paths: [...new Set(opts.narrowPaths)], source: '--paths' };
  // A lease is one writer's own tree (finding N-24): its uncommitted and untracked edits ARE the change in hand, and the staged-only default saw none of them, so a dirty lease selected zero gates.
  if (opts.narrowWholeTree === true || inLease) {
    const named = lines(git(['diff', '--name-only', head]));
    if (named === undefined) return undefined;
    const untracked = lines(git(['ls-files', '--others', '--exclude-standard'])) ?? [];
    return {
      paths: [...new Set([...named, ...untracked])],
      source: `${inLease && opts.narrowWholeTree !== true ? 'lease working tree' : 'whole working tree'} since ${head.slice(0, 9)}`,
    };
  }
  const staged = lines(git(['diff', '--cached', '--name-only']));
  const committed = lines(git(['diff', '--name-only', head, 'HEAD']));
  if (staged === undefined || committed === undefined) return undefined;
  return {
    paths: [...new Set([...committed, ...staged])],
    source: `staged plus committed since ${head.slice(0, 9)}; other dirty files ignored`,
  };
}

/**
 * THE LEASE ANCHOR for `--narrow`: the base the lease's own record names (the commit it was cut at, verify-changed.ts `leaseBase`), else, with no record, the merge-base of the lease's HEAD with the branch the main checkout holds. The record comes first because the merge-base reads an old ancestor once the main checkout is reset or rebased onto another line, and every file that line changed since then would read as the lease's own change (the defect e609e670a8 fixed in verify-changed). Undefined when git cannot answer, and the receipt reading then applies. `git` and `recorded` are parameters so the selftest can plant answers; a corrupt record throws from `recorded` rather than falling back.
 */
function leaseAnchor(
  main: string,
  git: (args: readonly string[]) => string | undefined,
  recorded: () => string = () => ''
): string | undefined {
  const fromRecord = recorded();
  if (fromRecord !== '') return fromRecord;
  const branch = git(['-C', main, 'symbolic-ref', '--short', 'HEAD']);
  const tip = branch
    ? git(['-C', main, 'rev-parse', branch])
    : git(['-C', main, 'rev-parse', 'HEAD']);
  if (tip === undefined || tip === '') return undefined;
  const base = git(['merge-base', 'HEAD', tip]);
  return base === undefined || base === '' ? undefined : base;
}

/** The base `root`'s lease record names, read from the main checkout's git dir (`<main>/.git/rediacc-worktrees/<id>.json`); '' with no record, a throw for a corrupt one. The production wiring of `leaseAnchor`'s `recorded` parameter, a function of its own so the selftest drives the real path and argument order (review 8bca594a.1). */
function leaseRecordBase(main: string, root: string): string {
  return recordedLeaseBase(path.join(main, '.git'), root);
}

/** The receipt a lease narrows against, standing in for the copied main receipt: the anchor as head, nothing failed. The copied receipt's fails belong to other work, and re-running them cost about 146 s a run (PLAN-drain-throughput DT7). Pure, so the selftest pins that the lease branch never reads a receipt. */
function leaseReceipt(leaseBase: string): Partial<Receipt> {
  return { head: leaseBase, failed: [], findings: {} };
}

/** The receipt `--narrow` judges against: a lease's anchor stand-in WITHOUT calling `read` (the copied main receipt is never consulted there), else the parsed receipt `read` returns, undefined when it cannot be read, cannot be parsed, or parses to anything but a JSON object (`null` included). */
export function narrowReceipt(
  leaseBase: string | undefined,
  read: () => string
): Partial<Receipt> | undefined {
  if (leaseBase !== undefined) return leaseReceipt(leaseBase);
  try {
    const parsed: unknown = JSON.parse(read());
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Partial<Receipt>)
      : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The runner's own sources and every other in-tree input its `--selftest` reads: any edit to one changes the key. The non-runner roots come from an strace of a forced selftest (2026-11-29, worklist #5b659137): it reads the CI config and shards, the quality workflow, the rediacc_ci python it imports, the resource sampler hooks, the TypeScript and npm configs and .gitmodules. A key that missed one let a marker written for an older value of that input skip a run that would now fail. A `filter` narrows a root to the files that can be an input (the python package's sources, never its tests or caches).
 */
const SELFTEST_KEY_ROOTS: readonly { rel: string; filter?: (rel: string) => boolean }[] = [
  { rel: 'scripts/ci-runner' },
  { rel: 'scripts/lib' },
  { rel: 'package.json' },
  { rel: 'scripts/package.json' },
  { rel: 'tsconfig.json' },
  { rel: '.npmrc' },
  { rel: '.gitmodules' },
  { rel: '.ci/config' },
  { rel: '.github/workflows' },
  {
    rel: '.ci/rediacc_ci',
    filter: (rel) => rel.endsWith('.py') && !rel.split(path.sep).includes('tests'),
  },
  { rel: '.claude/hooks/stop/wl_ressample.py' },
  { rel: '.claude/rediacc_hooks/syspath.py' },
];

/** SHA-256 over every file under the key roots (path and bytes, sorted), every directory named `node_modules` or `__pycache__` skipped and `__tests__` included: a test edit changes what the selftest drives. Pure over `root`. */
export function selftestKey(root: string): string {
  const hash = createHash('sha256');
  const walk = (rel: string, filter: ((rel: string) => boolean) | undefined): void => {
    const abs = path.join(root, rel);
    const stat = fs.statSync(abs, { throwIfNoEntry: false });
    if (stat === undefined) return;
    if (stat.isDirectory()) {
      for (const name of fs.readdirSync(abs).sort())
        if (name !== 'node_modules' && name !== '__pycache__') walk(path.join(rel, name), filter);
      return;
    }
    if (filter !== undefined && !filter(rel)) return;
    hash.update(`${rel}\0`);
    hash.update(fs.readFileSync(abs));
  };
  for (const r of SELFTEST_KEY_ROOTS) walk(r.rel, r.filter);
  return hash.digest('hex');
}

/** Where a lease's selftest pass is recorded: under the home directory, outside every tree, one empty file per source key. */
const SELFTEST_PASS_DIR = path.join(os.homedir(), '.cache', 'rediacc-selftest-pass');

/** Runs `fn` with CI_RUNNER_SELFTEST_FORCE=1 in the environment and restores the prior value after: every runner `fn` starts, in-process or as a child, then runs its selftest for real and writes no pass marker. */
export async function forcingDescendants<T>(fn: () => Promise<T>): Promise<T> {
  const prior = process.env.CI_RUNNER_SELFTEST_FORCE;
  process.env.CI_RUNNER_SELFTEST_FORCE = '1';
  try {
    return await fn();
  } finally {
    if (prior === undefined) delete process.env.CI_RUNNER_SELFTEST_FORCE;
    else process.env.CI_RUNNER_SELFTEST_FORCE = prior;
  }
}

/**
 * `--selftest`, skipped in a lease when the same runner inputs already passed it. The 17 s preflight of `npm run ci -- --narrow` re-proved an unchanged runner on every call (PLAN-drain-throughput DT7). Only a lease takes the shortcut: the main checkout and CI always run it, because the receipt is minted only by a runner that proved it can fail.
 *
 * A marker means "a top-level, unforced run passed with exactly this content" (worklist #5b659137, where a lease skipped right after two red runs). A forced run (`CI_RUNNER_SELFTEST_FORCE=1`) never writes one, and a run sets that variable for everything it starts, so a runner nested under a selftest, in-process or as a child, runs and records nothing. The key is taken before AND after the run and the marker is written only when both agree, so an edit landing mid-run records nothing. A real run that fails, the forced one included, deletes the marker for its key: a red on that content proves the old pass no longer holds.
 */
async function selftestCached(
  io: {
    inLease: boolean;
    force: boolean;
    passDir: string;
    key: () => string;
    run: () => Promise<number>;
    log: (text: string) => void;
  } = {
    inLease: leaseMainOf(REPO_ROOT) !== undefined,
    force: process.env.CI_RUNNER_SELFTEST_FORCE === '1',
    passDir: SELFTEST_PASS_DIR,
    key: () => selftestKey(REPO_ROOT),
    run: () => forcingDescendants(selftest),
    log: (text) => process.stderr.write(text),
  }
): Promise<number> {
  if (!io.inLease) {
    const rc = await io.run();
    // A red here disproves a lease's earlier pass over the same content just as a red in the lease does: the marker is keyed by content, not by tree, so a main-checkout red erases it. The key is read only on a red, the cost of the hash is not paid by a pass.
    if (rc !== 0)
      // tree-write: safe the pass marker sits under the home directory (the selftest passes a temp dir), outside every tree
      fs.rmSync(path.join(io.passDir, io.key()), { force: true });
    return rc;
  }
  const before = io.key();
  const marker = path.join(io.passDir, before);
  if (!io.force && fs.existsSync(marker)) {
    io.log(
      `ci-runner: --selftest skipped: these runner inputs already passed it (key ${before.slice(0, 12)}; CI_RUNNER_SELFTEST_FORCE=1 re-runs it)\n`
    );
    return 0;
  }
  const code = await io.run();
  const after = io.key();
  if (code !== 0) {
    // tree-write: safe the pass marker sits under the home directory (the selftest passes a temp dir), outside every tree
    for (const k of new Set([before, after])) fs.rmSync(path.join(io.passDir, k), { force: true });
    return code;
  }
  if (io.force) return code;
  if (after !== before) {
    io.log(
      'ci-runner: --selftest passed, but its inputs changed while it ran; no pass marker recorded\n'
    );
    return code;
  }
  // tree-write: safe the pass marker sits under the home directory (the selftest passes a temp dir), outside every tree
  fs.mkdirSync(io.passDir, { recursive: true });
  // tree-write: safe the pass marker sits under the home directory (the selftest passes a temp dir), outside every tree
  fs.writeFileSync(marker, '');
  return code;
}

/** A gate as `--narrow`'s rules 1-3 see it: an absent `paths` becomes an empty one, which rule 1 never matches and rule 4 never sees; `lists` and `names` are not carried, so a narrow selection reads `paths` and leaves only. */
function narrowCandidate(s: GateSpec): SlowCandidate {
  return { id: s.id, run: s.run, paths: s.paths ?? [], leaves: s.leaves, ciOnly: s.ciOnly };
}

/**
 * THE NARROW SET (agent/plans/PLAN-gate-scheduling-learned.md section 5): F, the last receipt's fails carried-reds.json does not cover; C, the learned clusters holding any of them; T, the gates whose inputs the fix touched, quick-select.ts rules 1-3 against receipt.head..working tree (rule 4, "no paths means touched", is excluded on purpose: it would select every path-less gate on any edit); A, the gates the changed classes are associated with. Pure over its inputs except the git and file reads it names.
 */
function narrowPlan(
  specs: readonly GateSpec[],
  opts: Options,
  model: { model: ModelV1 } | { error: string },
  anchors: readonly Anchor[],
  carried: readonly CarriedEntry[]
): { ids?: Set<string>; lines: string[]; error?: string; doc?: NarrowDoc } {
  const touchedOnly = opts.narrowTouched;
  const leaseMain = leaseMainOf(REPO_ROOT);
  const leaseBase =
    leaseMain === undefined
      ? undefined
      : leaseAnchor(leaseMain, gitTry, () => leaseRecordBase(leaseMain, REPO_ROOT));
  const dest = receiptPathFor(opts);
  const held = narrowReceipt(leaseBase, () => fs.readFileSync(dest, 'utf8'));
  // `--touched --paths` takes the change set from the paths, and F and C stay out of the set. A receipt that exists is still read, and only its `head` is used: it is the base of the package.json scripts rule below. With no receipt it runs on an empty one, and that rule fails open for want of a base.
  const receipt: Partial<Receipt> | undefined =
    held ?? (touchedOnly && opts.narrowPaths !== undefined ? {} : undefined);
  if (receipt === undefined)
    return {
      lines: [],
      error: touchedOnly
        ? `ci-runner: --narrow --touched needs --paths <p...>, or the last receipt at ${dest} to diff against; run ${wholeLane(leaseMainOf(REPO_ROOT))} first or name the paths`
        : `ci-runner: --narrow needs the last receipt at ${dest}; run ${wholeLane(leaseMainOf(REPO_ROOT))} first`,
    };
  const gates = specs.filter((s) => s.gate);
  const known = new Set(gates.map((s) => s.id));
  const findings = receipt.findings ?? {};
  const failed = Array.isArray(receipt.failed) ? receipt.failed : [];
  const F = failed.filter(
    (id) => known.has(id) && !coveredByCarried(id, findings[id] ?? null, carried)
  );
  const carriedF = failed.filter((id) => !F.includes(id));
  const C = new Set<string>();
  const A = new Set<string>();
  let modelNote = '';
  if ('model' in model) {
    for (const cluster of model.model.clusters)
      if (cluster.some((id) => F.includes(id)))
        for (const id of cluster) if (known.has(id)) C.add(id);
  } else modelNote = ` (no model: ${model.error})`;
  const head = typeof receipt.head === 'string' ? receipt.head : '';
  let changed: string[] | undefined;
  let T: string[] = [];
  const why: Record<string, string> = {};
  let changeSource = '';
  let lockNote = '';
  // `--paths` is a change set with or without a head; the other readings diff against it.
  if (head !== '' || opts.narrowPaths !== undefined) {
    const picked = narrowChangeSet(opts, head, gitTry, leaseMain !== undefined);
    if (picked !== undefined) {
      changeSource = picked.source;
      changed = expandGitlinks(picked.paths, (t) => process.stderr.write(t));
    }
  }
  if (changed !== undefined) {
    let scriptsBase: Record<string, string> | undefined;
    try {
      // An empty head would read `:package.json`, the index's copy, as if it were the base.
      const raw = head === '' ? undefined : gitTry(['show', `${head}:package.json`]);
      scriptsBase =
        raw === undefined
          ? undefined
          : (JSON.parse(raw) as { scripts?: Record<string, string> }).scripts;
    } catch {
      scriptsBase = undefined;
    }
    // THE OWN SCOPE (finding #90ddbb41): a runner file selects the gates that declare it, the mechanism gates, and, for a lock change, the gates whose rows moved against the base; it selected every scoped gate (331 for a two-file runner change) and a lease's acceptance outran its 900 s limit.
    let lockRows: string[] | undefined;
    if (changed.includes(LOCK_FILE)) {
      let now: string | undefined;
      try {
        now = fs.readFileSync(path.join(REPO_ROOT, LOCK_FILE), 'utf8');
      } catch {
        now = undefined;
      }
      lockRows = lockRowsChanged(
        head === '' ? undefined : gitTry(['show', `${head}:${LOCK_FILE}`]),
        now
      );
      lockNote = narrowLockNote(lockRows, true, head);
    }
    const touches = touchedSlow(gates.map(narrowCandidate), {
      root: REPO_ROOT,
      changed,
      matches: matchesAny,
      scriptsNow: realQuickDiffDeps(opts).scriptsNow(),
      scriptsBase,
      failOpen: NARROW_FAIL_OPEN,
      ownGlobal: { globs: RUNNER_OWN_GLOBS, mechanism: RUNNER_MECHANISM_GATES, lockRows },
    });
    T = touches.map((t) => t.id);
    for (const t of touches) why[t.id] = t.why;
    if ('model' in model)
      for (const c of classesOf(changed, anchors))
        for (const [id, p] of Object.entries(model.model.associations[c] ?? {}))
          if (p >= ASSOC_MIN_P && known.has(id)) A.add(id);
  }
  const ids = narrowSetOf({ F, C: [...C], T, A: [...A] }, touchedOnly);
  const out = touchedOnly ? ' (NOT in the set: --touched)' : '';
  const list = (xs: Iterable<string>): string => {
    const a = [...xs];
    return a.length === 0 ? '0' : `${a.length}: ${a.join(', ')}`;
  };
  const lines = [
    `ci-runner: --narrow${touchedOnly ? ' --touched' : ''} from ${leaseBase !== undefined ? `the lease base ${leaseBase.slice(0, 9)} (main receipt not read)` : held === undefined ? '--paths alone (no receipt read)' : dest} (tree ${(receipt.headTree ?? '').slice(0, 9) || '(none)'}, head ${head.slice(0, 9) || '(none)'}, ${failed.length} failed, ${carriedF.length} of them carried):\n`,
    `  F  non-carried fails ${list(F)}${out}\n`,
    `  C  their learned clusters ${list(C)}${modelNote}${out}\n`,
    changed === undefined
      ? `  T  UNKNOWN: git could not list what changed since the receipt's head '${head === '' ? '(none)' : head}', so no touched gate is in the set\n`
      : `  T  inputs the fix touched (quick-select rules 1-3, ${changed.length} changed file(s): ${changeSource}) ${list(T)}\n`,
    `  A  associated with the changed classes ${list(A)}${modelNote}\n`,
    ...(lockNote === '' ? [] : [lockNote]),
    `  narrow set: ${ids.size} gate(s)\n`,
  ];
  const command =
    ids.size === 0 ? null : `npx tsx scripts/ci-runner/run.ts --only ${[...ids].join(',')}`;
  const doc: NarrowDoc = {
    mode: touchedOnly ? 'touched' : 'narrow',
    ids: [...ids],
    F,
    C: [...C],
    T,
    A: [...A],
    why,
    changed: changed ?? null,
    changeSource: changed === undefined ? null : changeSource,
    head: head === '' ? null : head,
    command,
  };
  if (ids.size === 0) {
    // A touched set that is empty is an answer, not a failure, when it is only printed: the landing reads `ids: []` and runs nothing. Asked to RUN, an empty set stays an error, since a run of zero gates is a green nothing judged.
    if (touchedOnly && opts.narrowPrint && changed !== undefined) return { ids, lines, doc };
    return {
      lines,
      error: touchedOnly
        ? `ci-runner: --narrow --touched found nothing to run: ${changed === undefined ? 'git could not list the change set' : 'the change set selects no gate and no association'}.`
        : `ci-runner: --narrow found nothing to run: no non-carried fail, no touched gate, no cluster or association. Run the whole lane: ${wholeLane(leaseMainOf(REPO_ROOT))}`,
    };
  }
  lines.push(
    touchedOnly
      ? `  run it: ${command}\n`
      : `  run it: npm run ${narrowScript(leaseMainOf(REPO_ROOT))} -- --narrow  (the same set: ${command})\n`
  );
  return { ids, lines, doc };
}

/** Whether this run writes the push receipt: a --quick run on the real manifest that is not a dropped-gate merge and not --narrow. A stage stop never reaches the question: it exits 3 from inside the run. */
function receiptDue(opts: Options, merged: boolean): boolean {
  return opts.quick && !opts.manifest && !merged && !opts.narrow;
}

/**
 * THE TEMP FILESYSTEM'S CAPACITY, refused before a single gate is selected (worklist #edd646a8). On 2026-10-09 /tmp (a tmpfs capped at 1,048,576 inodes) filled twice in one session, and `ci:quick` broke at 93% inode use with failures that named nothing about inodes. `rediacc_ci.core.tmp_capacity` owns the floor, the message and the fix, so this runs it rather than keeping a second copy
 * of either; the repo-root conftest.py runs the same check for pytest. Undefined means the run may start; a string is the one line to print before exiting 1. A python3 that cannot be started is a refusal too: a check that did not run has verified nothing.
 */
function tmpCapacityRefusal(okOut: (text: string) => void): string | undefined {
  const pythonPath = [path.join(REPO_ROOT, '.ci'), process.env.PYTHONPATH]
    .filter(Boolean)
    .join(path.delimiter);
  const probe = spawnSync(
    'python3',
    ['-m', 'rediacc_ci.core.tmp_capacity', '--path', os.tmpdir()],
    {
      cwd: REPO_ROOT,
      // No bytecode: the probe runs before any gate, inside the tree the run then judges, and a `__pycache__` it left would read as a dirty checkout.
      env: { ...process.env, PYTHONPATH: pythonPath, PYTHONDONTWRITEBYTECODE: '1' },
      encoding: 'utf8',
      timeout: 60_000,
    }
  );
  if (probe.error !== undefined)
    return `tmp-capacity: REFUSING to start: could not run \`python3 -m rediacc_ci.core.tmp_capacity\` (${probe.error.message}); put python3 on PATH and rerun`;
  if (probe.status === 0) {
    okOut(probe.stdout);
    return undefined;
  }
  const said = `${probe.stderr}${probe.stdout}`.trim();
  return said !== ''
    ? said
    : `tmp-capacity: REFUSING to start: the check exited ${probe.status ?? probe.signal} with no output`;
}

async function main(): Promise<number> {
  installSignalHandlers();
  // `--list-units <lane>` prints the lane's test units, one JSON object per line (PLAN-ci-time-budget T2.8): the input to a shard manifest and to the per-unit durations T1.6/T3.2 measure. Handled before parseArgs, which knows only gate flags.
  const listUnitsAt = process.argv.indexOf('--list-units');
  if (listUnitsAt >= 0) return listUnits(process.argv[listUnitsAt + 1]);
  // `--selftest-part <result.json>`: the git-fixture half of `--selftest`, started by it as a child (SELFTEST_PARTS). Before parseArgs and the tmp probe, which the parent already ran.
  const partAt = process.argv.indexOf('--selftest-part');
  if (partAt >= 0) return selftestPart(process.argv[partAt + 1], process.argv[partAt + 2]);
  const opts = parseArgs(process.argv.slice(2));
  // Before the selftest too: `ci:quick` runs `--selftest` first, and that is the step that broke on a full /tmp. `--list` only prints, and the selftest drives it in-process several times, so it is the one mode that skips the probe.
  if (!opts.list) {
    const refusal = tmpCapacityRefusal((text) =>
      (opts.json ? process.stderr : process.stdout).write(text)
    );
    if (refusal !== undefined) {
      process.stderr.write(`${refusal}\n`);
      return 1;
    }
  }
  if (opts.selftest) return selftestCached();

  const specs = await loadManifest(opts.manifest);
  if (specs.length === 0) {
    process.stderr.write('ci-runner: Refusing to run: the manifest declares zero gates.\n');
    return 1;
  }
  // A RETIRED FIELD IS REFUSED, NOT IGNORED: `weight` left in a manifest would be scheduled on a number nothing reads (gate-spec.ts retiredFieldFindings).
  const retired = retiredFieldFindings(specs);
  if (retired.length > 0) {
    process.stderr.write(
      `ci-runner: Refusing to run: the manifest carries ${retired.length} retired or malformed field(s):\n${retired.map((f) => `  - ${f}\n`).join('')}`
    );
    return 1;
  }

  if (opts.lane !== undefined && opts.shard !== undefined) {
    try {
      opts.only = [...(opts.only ?? []), ...resolveLaneShard(opts.lane, opts.shard, specs)];
    } catch (err) {
      process.stderr.write(`${(err as Error).message}\n`);
      return 1;
    }
  }

  const humanOut = opts.json
    ? (text: string) => process.stderr.write(text)
    : (text: string) => process.stdout.write(text);

  // THE ADVANCE (agent/plans/PLAN-prepush-full-cpu.md part 5): a whole `--quick` run whose receipt is only a record-only commit behind runs those records' readers and appends a step, rather than the whole lane again. Every refusal is printed, so a whole run says why it was not an advance.
  const advanceable =
    opts.quick && !opts.list && narrowingFlags(opts).length === 0 && opts.lane === undefined;
  if (opts.advanceOnly && !advanceable) {
    process.stderr.write(
      `ci-runner: --advance-only needs a whole --quick run (no --list, --lane or narrowing flag), so nothing ran\n`
    );
    return ADVANCE_REFUSED_EXIT;
  }
  if (advanceable) {
    const dest = receiptPathFor(opts);
    let existing: unknown;
    try {
      existing = JSON.parse(fs.readFileSync(advanceBasePath(opts), 'utf8'));
    } catch {
      existing = undefined;
    }
    const plan = planAdvance({
      receipt: existing,
      headTree: headTreeNow(),
      policy: recordPolicyAtHead(),
      // `--no-renames`: a rename lists only its NEW path, so `code.ts` moved to `agent/reviews/x.md` read as record-only and advanced, where block_unverified_push (which diffs with --no-renames) then refused the push. Both sides must list the old path too.
      diff: (from, to) =>
        gitTry(['diff', '--name-only', '--no-renames', from, to])?.split('\n').filter(Boolean),
      known: new Set(specs.map((spec) => spec.id)),
      carriedAt: (tree) => gitTry(['show', `${tree}:${CARRIED_REL}`]),
      chainAt: (from, to) => {
        const log = gitTry(['log', '--first-parent', '--format=%T', '-n', '2000', 'HEAD']);
        return log === undefined ? undefined : treeChainBetween(log.split('\n'), from, to);
      },
      entriesAt: (() => {
        const memo = new Map<string, LsEntry[] | undefined>();
        return (tree: string) => {
          if (!memo.has(tree)) {
            try {
              memo.set(tree, lsTree(REPO_ROOT, tree));
            } catch {
              memo.set(tree, undefined);
            }
          }
          return memo.get(tree);
        };
      })(),
    });
    if (plan.kind === 'advance')
      return runAdvance(specs, plan, existing as Receipt, dest, opts, humanOut);
    if (opts.advanceOnly) {
      humanOut(`ci-runner: --advance-only REFUSED, no lane runs: ${plan.why}\n`);
      return ADVANCE_REFUSED_EXIT;
    }
    humanOut(`ci-runner: --quick runs the whole lane, not an advance: ${plan.why}\n`);
  }

  // `--list` USED TO RETURN BEFORE `select()` RAN, so `--list --changed` printed all 314 specs whatever the scoping did. That is worse than unhelpful: it is an instrument that answers a question it never asked, and it is how --changed stayed inert without anyone noticing. Measured 2026-08-27 -- a reader (me) concluded from it that --changed scoped nothing, on evidence that could
  // not have shown otherwise.
  // THE NARROW RE-RUN: its own selection, printed in full, and with --print nothing runs.
  const synthetic = opts.manifest !== undefined;
  const model = loadModel(synthetic);
  const lock = synthetic ? [] : readLock();
  const anchors = lockAnchors(lock);
  const carried = carriedAtHead();
  let narrowed: Set<string> | undefined;
  if (opts.narrow) {
    const n = narrowPlan(specs, opts, model, anchors, carried);
    humanOut(n.lines.join(''));
    if (n.error !== undefined || n.ids === undefined) {
      process.stderr.write(`${n.error ?? 'ci-runner: --narrow produced no set'}\n`);
      return 1;
    }
    if (opts.narrowPrint) {
      // One document, on stdout alone: the lines above went to stderr under --json.
      if (opts.json && n.doc !== undefined) process.stdout.write(`${JSON.stringify(n.doc)}\n`);
      return 0;
    }
    narrowed = n.ids;
  }

  let selection: Selection;
  try {
    selection =
      narrowed !== undefined
        ? {
            ids: narrowed,
            description: `--narrow${opts.narrowTouched ? ' --touched' : ''} (${narrowed.size} gate(s))`,
          }
        : select(specs, opts, humanOut);
  } catch (err) {
    // A REFUSAL IS NOT A CRASH, and it must not read as one. `--changed` with a change set it cannot trust exits 1 with the reason and the fix on stderr, rather than selecting the 418 gates that happen to declare no `paths` and reporting a green over the 46 it dropped.
    if (err instanceof ChangeSetRefusal) {
      process.stderr.write(`ci-runner: ${err.message}\n`);
      return 1;
    }
    throw err;
  }
  if (opts.list) {
    const rows = listRows(specs, selection.ids);
    // `--json` was ignored here until 2026-11-23, so `--list --json` printed the text table and a reader asking whether a gate is slow or what it needs got neither (PLAN-ciquick-cpu W13's Accept reads exactly that).
    if (opts.json) {
      process.stdout.write(`${JSON.stringify(rows, null, 2)}\n`);
      return 0;
    }
    for (const row of rows)
      process.stdout.write(`${row.gate ? 'gate ' : 'prereq'} ${row.id.padEnd(48)} ${row.run}\n`);
    return 0;
  }

  // BEFORE runPool, not after: manifest.ts:2817 records a gate that writes a temp .ts into packages/cli and breaks check:format, and check-python-lint plants an untracked probe. A digest taken afterwards would record the gates' own leavings and drift from the tree the session actually has.
  const dirtyAtStart = dirtyDigest();
  const headTreeAtStart = headTreeNow();

  // THE INCREMENTAL RECEIPT (agent/plans/PLAN-fast-loop.md Part 1). A whole `--quick` run in a clean disposable clone keeps the prior receipt's verdict for every gate whose inputs hash the same, and removes it from the graph before the pool sees it. Carried ids leave `needs` too, or buildGraph would pull them back in as prerequisites.
  const recording = opts.quick && !opts.manifest && opts.lane === undefined && !opts.narrow;
  const disposable = recording && isDisposableClone(opts);
  let carry = new Map<string, PriorGate>();
  let hashes = new Map<string, GateHash>();
  let salt = '';
  let lastFailed: string[] | undefined;
  // Read before the run replaces the latest receipt: a carried verdict's `pytestScope` comes from the receipt it was judged in.
  let heldReceipts: readonly PriorReceipt[] = [];
  if (recording && headTreeAtStart !== '') {
    const priors = loadPriorReceipts(receiptPathFor(opts));
    heldReceipts = priors;
    lastFailed = failedOfPrior(priors[0]) ?? (priors.length > 0 ? [] : undefined);
    // NOTHING CARRIES when quick-clone.ts says so: a clone made this run holds no build output while a carried prerequisite leaves `needs` and is not rebuilt, and `--no-carry` asks for every gate to be judged again.
    const noCarry = process.env[NO_CARRY_ENV] === '1';
    if (noCarry) humanOut('incremental: carry is off for this run, every selected gate runs\n');
    const input = incrementalInputOf(
      headTreeAtStart,
      narrowingFlags(opts).length === 0 && !noCarry ? priors : [],
      disposable,
      [...selection.ids]
    );
    if (input === undefined) {
      humanOut('incremental: off (gates.lock.json or package.json unreadable at HEAD)\n');
    } else {
      const plan = incrementalPlan(input);
      carry = plan.carry;
      hashes = plan.hashes;
      salt = plan.salt;
      if (disposable) {
        const uncarriable = plan.run.filter((id) => hashes.get(id)?.inputHash === null).length;
        humanOut(
          `incremental: ${carry.size} carried from ${new Set([...carry.values()].map((pg) => pg.carriedFrom?.headTree)).size} of ${input.priors.length} held receipt(s), ${plan.run.length} run (${uncarriable} that may never carry: an env entry, carry-exempt.json, or such a prerequisite; ${plan.rejudged.length} red at unchanged inputs, re-judged because a red never carries)\n`
        );
        if (plan.rejudged.length > 0) humanOut(`  re-judged: ${plan.rejudged.join(', ')}\n`);
        const named = [...carry.keys()].slice(0, 10);
        if (named.length > 0)
          humanOut(
            `  carried: ${named.join(', ')}${carry.size > named.length ? `, +${carry.size - named.length} more` : ''}\n`
          );
      } else {
        humanOut('incremental: off (not a clean disposable clone), every selected gate runs\n');
      }
    }
  }
  const runIds = new Set([...selection.ids].filter((id) => !carry.has(id)));
  const graph = buildGraph(
    carry.size === 0
      ? specs
      : specs.map((spec) => ({ ...spec, needs: spec.needs?.filter((n) => !carry.has(n)) })),
    runIds
  );
  if (graph.length === 0 && carry.size === 0) {
    process.stderr.write('ci-runner: Refusing to run: the selection matched zero gates.\n');
    // `--quick` narrows first and `--only` narrows what is left, so `npm run ci:quick -- --only <slow gate>` matches nothing: the quick lane already deferred it (#1434d694).
    const only = opts.only?.join(',') ?? '';
    if (opts.quick && only !== '') {
      process.stderr.write(
        `ci-runner: --only narrows the --quick lane, which defers slow gates. To run ${only} on its own: npx tsx scripts/ci-runner/run.ts --only ${only}\n`
      );
    }
    return 1;
  }

  // THE LEDGER AND THE STREAM (agent/plans/PLAN-gate-scheduling-learned.md T6, T8): one run row now, a row per gate as it settles, an end row below; the events stream beside the receipt for a --quick run, or wherever --events says.
  const runId = `${new Date().toISOString().replace(/[-:.]/g, '').replace('T', '-').slice(0, 15)}-${process.pid}`;
  const events = openEventSink(
    opts.events ?? (opts.quick && !synthetic ? defaultEventsFile(opts, runId) : undefined),
    humanOut
  );
  // WHAT CHANGED, as gate_ledger.py defines it: since the previous run of this checkout (the tree its receipt judged), plus what is dirty now, since the gates judge the working tree. With no prior receipt, since the last push. The same set names the diff's classes for ranking, so what the model learned from and what it is asked about mean the same thing.
  const since = changedSincePreviousRun(opts, synthetic);
  const changedNow =
    since?.files ??
    selection.changedFiles ??
    (synthetic ? undefined : changedSinceLastPush().files);
  const classes = classesOf(changedNow ?? [], anchors);
  const wantLedger = ledgerWanted(process.env, synthetic);
  const ledger: GateLedger = wantLedger.on
    ? openLedger({ root: REPO_ROOT, dir: ledgerDirHere(), warn: humanOut })
    : {
        on: false,
        note: `gate ledger: off (${wantLedger.why})`,
        write: () => {},
        close: async () => {},
      };
  const clean = gitTry(['status', '--porcelain']) === '';
  const lockById = new Map(lock.map((e) => [e.id, e]));
  if (ledger.on) {
    const mergeBase = selection.pushBase?.mergeBase;
    ledger.write({
      t: 'run',
      id: runId,
      // `prepush` is the push clone's shape (isDisposableClone), not any run that names --receipt-out.
      src: !synthetic && isDisposableClone(opts) ? 'prepush' : 'quick',
      at: new Date().toISOString(),
      branch: gitTry(['branch', '--show-current']) ?? '',
      head: gitTry(['rev-parse', 'HEAD']) ?? '',
      tree: headTreeAtStart,
      salt,
      clean,
      base_tree:
        since?.base ??
        (mergeBase === undefined || mergeBase === null
          ? null
          : (gitTry(['rev-parse', `${mergeBase}^{tree}`]) ?? null)),
      ...cappedChanged(changedNow ?? []),
      lock_sha: (() => {
        try {
          return createHash('sha256').update(fs.readFileSync(LOCK_PATH)).digest('hex');
        } catch {
          return '';
        }
      })(),
      classes,
      whole: narrowingFlags(opts).length === 0,
      narrowed_by: narrowingFlags(opts),
      ci: null,
    });
  }
  const ctx: RunContext = {
    runId,
    ledger,
    events,
    keyOf: (id) => {
      const h = hashes.get(id);
      const paths = lockById.get(id)?.paths;
      return inputKey({
        parts:
          h === undefined
            ? { inputHash: null, defHash: '', filesHash: '', hasPaths: false }
            : {
                inputHash: h.inputHash,
                defHash: h.defHash,
                filesHash: h.filesHash,
                hasPaths: Array.isArray(paths) && paths.length > 0,
              },
        tree: headTreeAtStart,
        dirty: dirtyAtStart,
        salt,
      });
    },
    model,
    classes,
    carried,
    stopAt: opts.stopOnStageRed,
    stopOnCheapRed: opts.stopOnCheapRed,
    floor: synthetic
      ? undefined
      : floorOf(gitTry(['show', `${headTreeAtStart || 'HEAD'}:${CARRY_EXEMPT_REL}`]), humanOut),
    lastFailed,
  };
  abortHooks.push(() => {
    events.emit({ ev: 'run-end', run: runId, exit: null, receipt: 'none', why: 'signal' });
  });

  const { results, exitCode, wallMs, util, startedAt, ranking, lease } =
    graph.length === 0
      ? {
          results: [] as GateResult[],
          exitCode: 0,
          wallMs: 0,
          util: undefined,
          startedAt: Date.now(),
          ranking: undefined,
          lease: leaseRecord(undefined),
        }
      : await runGraph(graph, opts, selection.description, humanOut, ctx);

  // THE RECEIPT IS MINTED ONLY BY A RUNNER THAT PROVED IT CAN FAIL.
  //
  // `--quick` runs selftest() first (quick-clone.ts selftestThenLane), and selftest() refuses to return 0 unless a planted failing gate produced exit 1, both captured streams, and a skipped dependent. A runner that cannot fail authorising a push would be strictly worse than no lane at all: it would replace "nobody checked" with "something green says it checked".
  //
  // Minted on RED as well as green, carrying the failing ids. The guard decides what a red receipt is worth; the runner's job is to record what happened, not to editorialise. A receipt that appeared only on success would make "gates failed" and "gates never ran" the same observation at the guard -- the exact conflation this repo keeps paying for. SAMPLE THE TREE AGAIN, and
  // compare. dirtyAtStart alone answers "was the tree dirty when we began"; it cannot answer "did it hold still", and those are different questions once anything else is running in this working tree. Two whole-lane runs were spent on 2026-08-27 discovering that four gates failed only in the lane and passed standalone every time, because a peer session was editing files mid-run. The
  // lane read a moving tree and said nothing.
  const dirtyAtEnd = dirtyDigest();
  if (dirtyAtEnd !== dirtyAtStart) {
    const writers = selection.treeWritersAdmitted ?? [];
    humanOut(
      'WARNING: the working tree CHANGED while these gates ran, so they did not all judge\n' +
        '  the same tree and a failure here may belong to the churn rather than to the code.\n' +
        '  Re-run on a still tree before believing a red. This working tree may be shared.' +
        (writers.length > 0
          ? `\n  This disposable clone admitted tree-writing gate(s) that may account for it: ${writers.join(', ')}.`
          : '') +
        '\n'
    );
  }

  // A `--only` RUN OF DROPPED GATES MERGES into the whole receipt of the same tree, quick or not: the command a DROPPED line prints is exactly this, and before 2026-10-04 it wrote no receipt at all, so a dropped gate could not be proven run. Every other narrowed run keeps the "kept" behaviour below.
  const narrowedBy = narrowingFlags(opts);
  let merged = false;
  if (!opts.manifest && narrowedBy.length === 1 && narrowedBy[0] === '--only') {
    const dest = receiptPathFor(opts);
    let existing: unknown;
    try {
      existing = JSON.parse(fs.readFileSync(dest, 'utf8'));
    } catch {
      existing = undefined;
    }
    const verdict = mergeDroppedVerified(existing, {
      tree: receiptTree(headTreeAtStart, headTreeNow()),
      ids: [...selection.ids],
      results,
      findings: receiptFindings(results, humanOut),
      finishedAt: new Date().toISOString(),
      judgedRoot: REPO_ROOT,
      stable: dirtyAtEnd === dirtyAtStart,
      pytestScope: pytestScopeOf({ root: REPO_ROOT, results, carry, priors: heldReceipts, salt }),
    });
    if (verdict.merged !== undefined) {
      try {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, `${JSON.stringify(verdict.merged, null, 2)}\n`);
        humanOut(
          `ci-runner: merged ${[...selection.ids].join(', ')} into the whole-lane receipt at ${dest} (droppedVerified)\n`
        );
        merged = true;
      } catch (err) {
        humanOut(`ci-runner: could not write the push receipt: ${(err as Error).message}\n`);
      }
    } else if (existing !== undefined && (existing as Partial<Receipt>).whole === true) {
      humanOut(`ci-runner: this --only run did not merge into ${dest}: ${verdict.why}\n`);
    }
  }

  let receiptWritten = false;
  if (receiptDue(opts, merged)) {
    const freshFindings = receiptFindings(results, humanOut);
    const verdicts = mergeVerdicts(results, exitCode, freshFindings, carry);
    const receiptTreeNow = receiptTree(headTreeAtStart, headTreeNow());
    const pytestScope = pytestScopeOf({
      root: REPO_ROOT,
      results,
      carry,
      priors: heldReceipts,
      salt,
    });
    receiptWritten = writeReceipt(
      {
        schema: SCHEMA,
        saltHash: salt,
        gates: receiptGates({
          specs,
          results,
          carry,
          hashes,
          findings: freshFindings,
          tree: headTreeAtStart,
          disposable,
        }),
        headTree: (() => {
          const tree = receiptTreeNow;
          if (tree === '' && headTreeAtStart !== '') {
            humanOut(
              'WARNING: HEAD moved while these gates ran, so this receipt vouches for no tree and\n' +
                '  cannot authorise a push. Re-run on a HEAD that stays put.'
            );
          }
          return tree;
        })(),
        head: (() => {
          try {
            return gitOut(['rev-parse', 'HEAD']);
          } catch {
            return '';
          }
        })(),
        branch: (() => {
          try {
            return gitOut(['branch', '--show-current']);
          } catch {
            return '';
          }
        })(),
        dirtyDigest: dirtyAtStart,
        stable: dirtyAtEnd === dirtyAtStart,
        selection: selection.description ?? null,
        whole: narrowedBy.length === 0,
        narrowedBy,
        ...(pytestScope === undefined ? {} : { pytestScope }),
        exitCode: verdicts.exitCode,
        failed: verdicts.failed,
        findings: verdicts.findings,
        blocked: results.filter((r) => r.status === 'blocked').map((r) => r.id),
        wallMs,
        finishedAt: new Date().toISOString(),
        judgedRoot: REPO_ROOT,
        utilisation: util ?? null,
        lease,
        droppedTouched: selection.droppedTouched ?? [],
        droppedVerified: {},
        pushBase: selection.pushBase ?? null,
        slowAdmitted: selection.slowAdmitted ?? [],
        grantedCores: grantsOf(results),
        niceness: nicenessOf(results),
        timeline: timelineOf(results, startedAt),
        advances: [],
      },
      receiptPathFor(opts),
      humanOut
    );
  } else if (opts.narrow) {
    humanOut(
      'ci-runner: --narrow writes no receipt; run the whole lane (npm run ci:quick) when a push is due\n'
    );
  }
  const finalExit = mergeVerdicts(results, exitCode, {}, carry).exitCode;
  // THE LEASE NARROW RECORD (narrow-record.ts, operator rulings #8c525042 #9f7d2560): the land queue admits a lease only on a green narrow record of its current tree.
  if (opts.narrow && !synthetic) {
    const written = recordLeaseNarrow({
      root: REPO_ROOT,
      tree: receiptTree(headTreeAtStart, headTreeNow()),
      stable: dirtyAtEnd === dirtyAtStart,
      runExit: finalExit,
      selected: selection.ids,
      results,
      lockRows: lock,
      exempt: exemptIdsOf(
        gitTry(['show', `${headTreeAtStart || 'HEAD'}:${CARRY_EXEMPT_REL}`]) ?? null
      ),
      warn: (line) => process.stderr.write(line),
    });
    if (written !== undefined) humanOut(`ci-runner: lease narrow record written to ${written}\n`);
  }
  events.emit({
    ev: 'run-end',
    run: runId,
    t_ms: wallMs,
    exit: finalExit,
    receipt: receiptWritten || merged ? 'written' : 'none',
    wall_ms: wallMs,
    simulated_ms:
      ranking === undefined ? null : ranking.on ? ranking.rankedMs : (ranking.baseMs ?? null),
  });
  ledger.write({ t: 'end', run: runId, wall_ms: wallMs, exit: finalExit, cut: false });
  await ledger.close();
  return finalExit;
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  });
