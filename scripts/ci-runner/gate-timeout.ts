/**
 * THE PER-GATE KILL TIMER, and the one place its numbers live.
 *
 * WHY IT EXISTS. Before it the runner waited on every gate for as long as the gate cared to run. On 2026-10-06 and 2026-10-07 ops-housekeeping.yml's `Gate cost capture` (a serial `run.ts --quick --jobs 1 --json`) sat silent until GitHub cancelled the job at fifteen minutes, against a healthy 277.5 s; the only trace of which gate was running was the runner's orphan list (`check:ci-docs-browse-invariants`, a 0.5 s gate, then `check:ci-no-client-key-composition`). One gate that never exits stalled the whole capture, and nothing named it.
 *
 * WHAT THE NUMBER IS. A gate's limit is GATE_TIMEOUT_FACTOR times the slowest thing ever measured of it (the committed CI step p90 in lane-durations.json, this machine's ewma, and the largest of its recent passing walls), never below GATE_TIMEOUT_FLOOR_MS. A gate measured nowhere gets the floor, or, when it is declared `slow`, its declared `budgetS` (gate-spec.ts), and GATE_TIMEOUT_UNMEASURED_SLOW_MS only when it declares none. `--gate-timeout <s>` replaces every limit for one run.
 *
 * WHY THESE VALUES, from the measurements they rest on (2026-10-07):
 *   - the fast tier's budget is 10 s (check-gate-manifest.ts BUDGET_MS); the slowest fast gate on the capture runner is 8.6 s serial (gate-costs.json build:cli), and the worst contended local sample of a lane gate is 42.7 s (check:types:incremental). A 300 s floor is seven times that sample.
 *   - the capture's healthy wall is 277.5 s and its job allows 900 s: one hung fast gate now ends at the floor plus KILL_GRACE_MS, about 585 s, and the capture still reports.
 *   - the slowest gate the CI table knows is check:ci-pytest at a 529.2 s step p90, so its limit is about 35 minutes: a timer, not a budget. Nothing here judges whether a gate is fast enough; the tier oracle does that.
 *   - a slow gate never measured anywhere (a new gate in a fresh clone) gets its declared budget, held to the floor; one declaring no budget gets 30 minutes, since its floor could be anything up to pytest's.
 */
import type { GateSpec } from './manifest';

/** No measured gate is killed sooner than this. */
export const GATE_TIMEOUT_FLOOR_MS = 300_000;
/** Headroom over the slowest measurement: load and a cold cache only ever add time. */
export const GATE_TIMEOUT_FACTOR = 4;
/**
 * Gates whose real wall sits near the floor and whose measurements understate it, with the lowest kill timer each may get. check:ci-plan-implementation walks 168 open plan boxes and needs 174 s unloaded (296.6 s measured in CI on a loaded runner), so the 300 s floor killed it under load on 2026-10-31; 900 s is five times the unloaded wall.
 */
export const GATE_TIMEOUT_MIN_BY_ID: Readonly<Record<string, number>> = {
  // 898.5 s under a full ci:quick on 2026-10-31, against the earlier 900 s floor.
  'check:ci-plan-implementation': 1_500_000,
  // 153.7 s alone and killed at its 305.7 s timer twice under a full ci:quick on 2026-10-31.
  'check:ci-plan-citations': 900_000,
  // The CI step p90 is 12.0 s (lane-durations.json: CI runs only the guards a change touches), so the derived timer is the 300 s floor, while the full local run takes 440.6 s for the hook arm alone (2026-11-22) and 557 s (2026-11-21); killed at 300 s in every narrow and ci:quick run.
  'check:ci-guard-mutations-hooks': 1_200_000,
  // `cores: { min: 1 }` lets the pool run it one-wide, and one vitest worker takes 186.9 s on an idle machine (28.6 s wide, 2026-11-26); its derived timer is 4 x the 77.1 s CI p90, 308 s, which killed it in two consecutive narrow runs that day.
  'check:ci-test-account-web': 900_000,
  // 131.9 s measured unloaded, 277.0 s under a narrow run, and killed at its 300 s floor in the next narrow run (2026-11-26).
  'build:www': 900_000,
  // Same shape as check:ci-test-account-web: one vitest worker takes 153.0 s on an idle machine (40.7 s four-wide, 2026-11-26), and its derived 360 s timer killed it under a full ci:quick that day.
  'check:ci-account-backup': 900_000,
  // No CI step p90 and a 90 s budget, so a clone with no local measurement times it from its budget (the 300 s floor), against a 224 s local wall (gate-durations.json recent max, 2026-12-08).
  'check:i18n:key-usage': 900_000,
  // The CI step p90 is a run over what a change reaches, so the derived timer is 2,294 s, while the full 29,039 tests took 3,075 s and 3,463 s under two full ci:quick runs on 2026-12-25 and were killed at the timer in two on 2026-12-26.
  'check:ci-pytest': 5_400_000,
  // It tests what the change since the last push reaches: 14.7 s for a few packages (2026-12-26), and all 149 of them while go.mod differs, 306 s beside other work (2026-12-27). The derived timer of 389 s killed that run twice.
  'check:ci-renet-test-map': 1_500_000,
};
/**
 * THE HEAVY-LOCK WAIT IS NOT THE GATE'S RUN. check:deps, check:ci-account-server and build:www run through `core_lease.py heavy-lock`, which queues them behind the heavy gate of any other checkout. Until 2026-12-06 that queue counted against the kill timer: check:deps (41 s alone) was killed at its 300 s floor on 2026-11-26 and got a 900 s minimum here as a workaround, and check:ci-account-server was killed twice in one lease on 2026-12-06 without running a test, the second time after spending all 1294 s of its limit in the queue.
 * Now the runner (exec.ts) passes this bound to core_lease in HEAVY_WAIT_ENV, core_lease prints HEAVY_ACQUIRED_MARKER on stderr once it holds the lock, and the kill timer starts at that line. A wait past this bound is core_lease's exit 75 with a `waited N s for the heavy lock held by <checkout> (pid P)` line, which the runner reports as BLOCKED (could not run here), never as a failure of the gate.
 * 30 minutes: the longest heavy gate is the account-server suite (467 s on 2026-11-23), so this admits a queue of three of them from other checkouts.
 */
export const HEAVY_LOCK_WAIT_MS = 1_800_000;
/** The env var that carries HEAVY_LOCK_WAIT_MS to core_lease, in seconds (core_lease.py HEAVY_WAIT_ENV). */
export const HEAVY_WAIT_ENV = 'CI_RUNNER_HEAVY_WAIT_S';
/** The stderr text core_lease prints once it holds the heavy lock (core_lease.py HEAVY_ACQUIRED_MARKER, after its `core_lease: ` prefix). */
export const HEAVY_ACQUIRED_MARKER = 'core_lease: heavy-lock acquired after';
/** A gate body that queues on the heavy lock. */
export const HEAVY_LOCK_RUN_RE = /core_lease\.py heavy-lock\b/;

/**
 * A gate declared `slow` with no measurement anywhere and no `budgetS`. A slow gate that declares `budgetS` is killed at that budget instead (never below the floor): on 2026-12-08 check:ci-gate-paths-honest, slow with a 900 s budget and never measured, was still running at 29 minutes inside a narrow run because this 30-minute default, not its budget, was its timer (#4580b320). The kill itself was sound; the limit was twice the gate's own declared budget.
 */
export const GATE_TIMEOUT_UNMEASURED_SLOW_MS = 1_800_000;
/** SIGTERM to the gate's process group, then SIGKILL after this; the runner settles the gate after twice this even when a descendant that left the group still holds its pipes. */
export const KILL_GRACE_MS = 5_000;

/**
 * The kill timer for one gate, in ms. `measuredMs` is the slowest measurement known of it, undefined when there is none; `overrideMs` is `--gate-timeout`, which wins outright. An unmeasured slow gate's declared `budgetS` stands in for the measurement it lacks, at face value: a budget is already an upper bound, not a typical wall.
 */
export function gateTimeoutMs(
  spec: Pick<GateSpec, 'slow' | 'budgetS'> & { id?: string },
  measuredMs: number | undefined,
  overrideMs?: number
): number {
  if (overrideMs !== undefined) return overrideMs;
  const own = (spec.id !== undefined ? GATE_TIMEOUT_MIN_BY_ID[spec.id] : undefined) ?? 0;
  // The declared budget of a slow gate, 0 when it has none.
  const declared =
    spec.slow === true &&
    spec.budgetS !== undefined &&
    Number.isFinite(spec.budgetS) &&
    spec.budgetS > 0
      ? spec.budgetS * 1000
      : 0;
  if (measuredMs === undefined || !Number.isFinite(measuredMs) || measuredMs <= 0)
    return Math.max(
      own,
      GATE_TIMEOUT_FLOOR_MS,
      declared || (spec.slow === true ? GATE_TIMEOUT_UNMEASURED_SLOW_MS : 0)
    );
  // Never below the declared budget either: check:ci-gate-paths-honest traces the gates a change selects, so a small change measures it at 91 s and a large one needs minutes. Its 363 s timer killed it in four full runs of 2026-12-24 although it declares 900 s.
  return Math.max(
    own,
    GATE_TIMEOUT_FLOOR_MS,
    declared,
    Math.ceil(GATE_TIMEOUT_FACTOR * measuredMs)
  );
}

/** The slowest of several measurements of one gate, ignoring absent and non-positive ones; undefined when none is usable. */
export function slowestMeasurement(...ms: readonly (number | undefined)[]): number | undefined {
  const kept = ms.filter((n): n is number => n !== undefined && Number.isFinite(n) && n > 0);
  return kept.length === 0 ? undefined : Math.max(...kept);
}

/** Selftest for the pure part: both directions of every branch. Returns the assertion count, or throws with the first failure. */
export function gateTimeoutSelftest(): number {
  const cases: [string, number, number][] = [
    ['an unmeasured fast gate gets the floor', gateTimeoutMs({}, undefined), GATE_TIMEOUT_FLOOR_MS],
    [
      'an unmeasured slow gate gets the slow default',
      gateTimeoutMs({ slow: true }, undefined),
      GATE_TIMEOUT_UNMEASURED_SLOW_MS,
    ],
    ['a 2 s gate is held up to the floor', gateTimeoutMs({}, 2_000), GATE_TIMEOUT_FLOOR_MS],
    [
      'a 529.2 s gate gets FACTOR x its measurement',
      gateTimeoutMs({ slow: true }, 529_200),
      Math.ceil(GATE_TIMEOUT_FACTOR * 529_200),
    ],
    [
      'an unmeasured slow gate that declares a budget is killed at that budget',
      gateTimeoutMs({ slow: true, budgetS: 900 }, undefined),
      900_000,
    ],
    [
      'a measured slow gate is not killed below the budget it declares',
      gateTimeoutMs({ slow: true, budgetS: 900 }, 90_800),
      900_000,
    ],
    [
      'CONTROL: a measurement whose headroom passes the budget still wins',
      gateTimeoutMs({ slow: true, budgetS: 900 }, 529_200),
      Math.ceil(GATE_TIMEOUT_FACTOR * 529_200),
    ],
    [
      'CONTROL: a budget on a gate that is not slow lifts nothing',
      gateTimeoutMs({ budgetS: 900 }, 2_000),
      GATE_TIMEOUT_FLOOR_MS,
    ],
    [
      'CONTROL: an unmeasured slow gate with a budget under the floor still gets the floor',
      gateTimeoutMs({ slow: true, budgetS: 30 }, undefined),
      GATE_TIMEOUT_FLOOR_MS,
    ],
    [
      'CONTROL: a measured slow gate is timed from its measurement, not its budget',
      gateTimeoutMs({ slow: true, budgetS: 900 }, 400_000),
      Math.ceil(GATE_TIMEOUT_FACTOR * 400_000),
    ],
    [
      '--gate-timeout wins over a measurement',
      gateTimeoutMs({ slow: true }, 529_200, 1_000),
      1_000,
    ],
    [
      'a gate with its own minimum is held to it over a small measurement',
      gateTimeoutMs({ id: 'check:ci-plan-implementation' }, 71_200),
      1_500_000,
    ],
    [
      'CONTROL: an id without a minimum still gets the floor',
      gateTimeoutMs({ id: 'check:other' }, 71_200),
      GATE_TIMEOUT_FLOOR_MS,
    ],
    ['a zero measurement counts as none', gateTimeoutMs({}, 0), GATE_TIMEOUT_FLOOR_MS],
    ['the slowest measurement is the max', slowestMeasurement(3, undefined, 7, 0) ?? -1, 7],
    ['no usable measurement is undefined', slowestMeasurement(undefined, 0) ?? -1, -1],
  ];
  for (const [what, got, want] of cases)
    if (got !== want) throw new Error(`gate-timeout: ${what}: got ${got}, want ${want}`);
  return cases.length;
}
