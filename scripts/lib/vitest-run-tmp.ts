/**
 * Vitest `globalSetup` for every vitest config in the repo: one run directory per `vitest run`, with TMPDIR, TEMP and TMP (the pair `os.tmpdir()` reads on Windows) pointed at it
 * BEFORE the workers fork, so every `mkdtempSync(os.tmpdir(), ...)` a test leaks lands under it. Teardown removes it; a
 * run killed before teardown leaves a stamped directory that the next run's `runDir` sweeps (scripts/lib/runtmp.ts).
 *
 * Listed in each config as `globalSetup`, as a path relative to that config (agent/plans/PLAN-host-temp-disposal.md HT7).
 * Control: scripts/__tests__/vitest-run-tmp.control.ts.
 *
 * THE CORE LEASE. The same setup takes the run's workers from the machine-wide core lease (.ci/rediacc_ci/core_lease.py), because vitest sizes itself to every core and a `vitest run` typed in a checkout or a lease is outside scripts/ci-runner, the only place that handed vitest a grant.
 * Measured 2026-12-03 over 24 hours of writer transcripts: 1322 vitest calls, 85 of them with a worker cap, up to 19 heavy commands at once, load 70 to 90 on 24 cores.
 * `holdCoreLease` spawns `core_lease.py acquire --share --wait` with a pipe on its stdin, so the tokens live exactly as long as this process holds the pipe: teardown releases them, and so does this process's death by any signal.
 * The grant becomes the run's `maxWorkers`, and `CI_RUNNER_CORES` and `CI_CORE_LEASE_HELD` for whatever the tests spawn, so a nested tool never leases the same cores twice.
 * It takes no lease under an enclosing grant (`CI_CORE_LEASE_HELD`, which every scripts/ci-runner gate carries), in CI, on Windows (the lease is fcntl-based), or in a tree without core_lease.py.
 * The wait is bounded: a pool still full after `WAIT_SECONDS` runs one unleased worker and says so, and an unusable pool leaves the width alone and says so, so the lease can slow a test run and never fail it.
 */
import { type ChildProcess, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { removeTree, runDir } from './runtmp.js';

const VARS = ['TMPDIR', 'TEMP', 'TMP'] as const;

const LEASE_PY = fileURLToPath(new URL('../../.ci/rediacc_ci/core_lease.py', import.meta.url));
const REPO = fileURLToPath(new URL('../..', import.meta.url));
/** The grant contract of scripts/ci-runner/watched-spawn.ts (`CORES_ENV`, `LEASE_HELD_ENV`). */
const CORES_ENV = 'CI_RUNNER_CORES';
const HELD_ENV = 'CI_CORE_LEASE_HELD';
/** vitest's own knob; a caller that set it asked for at most that many workers. */
const WORKERS_ENV = 'VITEST_MAX_WORKERS';
/** The grant this process already took, for the second project of a multi-project run: its setup applies the number and leases nothing. */
const TAKEN_ENV = 'REDIACC_VITEST_LEASE_WORKERS';
/** How long a run waits for its first token. Under the 120 s default of an agent's shell call, so a wait ends in a slow run rather than a killed one. */
const WAIT_SECONDS = 60;

export interface CoreLease {
  /** `held`: tokens are held. `short`: the pool stayed full for the whole wait. `unusable`: the lease could not answer. `skipped`: no lease applies here. */
  state: 'held' | 'short' | 'unusable' | 'skipped';
  /** The worker count to run with; undefined leaves vitest's own width. */
  workers?: number;
  /** Returns the tokens. Safe to call twice, and for every state. */
  release: () => void;
}

export interface CoreLeaseOptions {
  env?: NodeJS.ProcessEnv;
  /** The run's file filters as vitest parsed them (`vitest run a.test.ts` gives `['a.test.ts']`). */
  filters?: readonly string[];
  cwd?: string;
  waitSeconds?: number;
}

function positiveInt(raw: string | undefined): number | undefined {
  if (raw === undefined || !/^\d+$/.test(raw.trim())) return undefined;
  const n = Number.parseInt(raw, 10);
  return n > 0 ? n : undefined;
}

/**
 * The number of test files a `vitest run a.test.ts b.test.ts` names, or undefined when the run is not confined to named files.
 * Every filter must be an existing file under one of `roots` (a `:line` suffix allowed): a directory or a substring filter is no count, and the run then asks for its whole share.
 */
export function namedFiles(
  filters: readonly string[] | undefined,
  roots: readonly string[]
): number | undefined {
  if (!filters || filters.length === 0) return undefined;
  for (const filter of filters) {
    const name = filter.replace(/:\d+$/, '');
    const found = roots.some((root) =>
      fs.statSync(path.resolve(root, name), { throwIfNoEntry: false })?.isFile()
    );
    if (!found) return undefined;
  }
  return filters.length;
}

function sleep(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** True when `pid` has exited and waits to be reaped. Linux only; elsewhere the caller's deadline decides. */
function exited(pid: number): boolean {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
    return stat.slice(stat.lastIndexOf(')') + 2).startsWith('Z');
  } catch {
    return process.platform === 'linux';
  }
}

/**
 * Takes this run's tokens from the machine-wide core lease and holds them until `release()` or this process's death.
 * Synchronous on purpose: a config or a global setup calls it before any worker exists, and the holder is a separate process, so nothing here needs the event loop.
 */
export function holdCoreLease(options: CoreLeaseOptions = {}): CoreLease {
  const env = options.env ?? process.env;
  const cwd = options.cwd ?? process.cwd();
  const waitSeconds = options.waitSeconds ?? WAIT_SECONDS;
  const none = (state: CoreLease['state'], workers?: number): CoreLease => ({
    state,
    workers,
    release: () => undefined,
  });
  const ci = (env.CI ?? '') !== '' && env.CI !== 'false' && env.CI !== '0';
  if (env[HELD_ENV] || ci || env.GITHUB_ACTIONS || process.platform === 'win32')
    return none('skipped');
  if (!fs.existsSync(LEASE_PY)) return none('skipped');

  const asked = positiveInt(env[WORKERS_ENV]) ?? namedFiles(options.filters, [cwd]);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'vitest-core-lease-'));
  const outPath = path.join(scratch, 'grant');
  const out = fs.openSync(outPath, 'w');
  let child: ChildProcess;
  try {
    child = spawn(
      'python3',
      [
        LEASE_PY,
        'acquire',
        '--share',
        '--min',
        '1',
        '--max',
        asked === undefined ? 'all' : String(asked),
        '--wait',
        '--timeout',
        String(waitSeconds),
        '--label',
        `vitest ${path.relative(REPO, cwd) || '.'}`,
      ],
      { env, stdio: ['pipe', out, 'inherit'] }
    );
  } finally {
    fs.closeSync(out);
  }
  // A spawn failure (no python3) is reported as an event; without a listener it would be thrown as uncaught.
  child.on('error', () => undefined);
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    child.stdin?.end();
    // The pipe's end is flushed by the event loop, which a caller may not return to; the holder's death frees the tokens in the kernel either way.
    child.kill();
  };
  // Nothing about the holder may keep this process alive: it ends when the pipe closes.
  child.unref();
  (child.stdin as { unref?: () => void } | null)?.unref?.();

  let answer = '';
  const deadline = Date.now() + (waitSeconds + 15) * 1000;
  while (child.pid !== undefined && Date.now() < deadline) {
    answer = fs.readFileSync(outPath, 'utf8');
    if (answer.includes('\n')) break;
    if (exited(child.pid)) {
      answer = fs.readFileSync(outPath, 'utf8');
      break;
    }
    sleep(20);
  }
  fs.rmSync(scratch, { recursive: true, force: true });
  const granted = positiveInt(answer.trim());
  if (granted !== undefined) return { state: 'held', workers: granted, release };
  release();
  if (answer.trim() === '0') {
    console.error(
      `vitest core lease: no core token came free in ${waitSeconds} s; running 1 unleased worker (who holds them: python3 ${LEASE_PY} status)`
    );
    return none('short', 1);
  }
  console.error(
    `vitest core lease: the lease did not answer, so this run keeps vitest's own width (probe: python3 ${LEASE_PY} free)`
  );
  return none('unusable');
}

/** The slice of vitest's TestProject this setup writes: the resolved `maxWorkers` the pool reads when it sizes a run. */
interface SizedProject {
  config?: { maxWorkers?: number; root?: string };
  vitest?: { config?: { maxWorkers?: number }; filenamePattern?: readonly string[] };
}

function applyWorkers(project: SizedProject | undefined, workers: number): void {
  // VITEST_MAX_WORKERS is read at config resolution, which is over by now, so the resolved value is set directly; the env is set too for a vitest a test starts.
  if (project?.vitest?.config) project.vitest.config.maxWorkers = workers;
  if (project?.config) project.config.maxWorkers = workers;
  process.env[WORKERS_ENV] = String(workers);
}

/**
 * Records this process's grant for the later projects of the same run. A grant that fixed a width (`held`, or `short` at one unleased worker) sets TAKEN_ENV, so a second project applies that number and leases nothing, rather than waiting out another WAIT_SECONDS; only a held grant marks tokens as held for child gates. `unusable` and `skipped` record nothing.
 */
export function recordGrant(lease: CoreLease): void {
  if (lease.workers === undefined) return;
  if (lease.state === 'held') {
    process.env[CORES_ENV] = String(lease.workers);
    process.env[HELD_ENV] = '1';
  }
  if (lease.state === 'held' || lease.state === 'short')
    process.env[TAKEN_ENV] = String(lease.workers);
}

export default function setup(project?: SizedProject): () => void {
  const leaseVars = [WORKERS_ENV, CORES_ENV, HELD_ENV, TAKEN_ENV] as const;
  const outer = [...VARS, ...leaseVars].map((k) => [k, process.env[k]] as const);
  let lease: CoreLease | undefined;
  const taken = positiveInt(process.env[TAKEN_ENV]);
  if (taken === undefined) {
    const root = project?.config?.root;
    lease = holdCoreLease({
      filters: project?.vitest?.filenamePattern,
      cwd: root ?? process.cwd(),
    });
    if (lease.workers !== undefined) applyWorkers(project, lease.workers);
    recordGrant(lease);
  } else {
    applyWorkers(project, taken);
  }
  const dir = runDir('rediacc-vitest-');
  for (const k of VARS) process.env[k] = dir;
  return () => {
    for (const [k, v] of outer) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    removeTree(dir);
    lease?.release();
  };
}
