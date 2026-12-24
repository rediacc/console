/**
 * Controls for the oversized-gate rule and the hold line (pool.ts OVERSIZED_SHARE, HOLD_SAY_MS), the real runPool on a virtual clock.
 *
 * The shape is the ci:quick of 2026-12-23: a long elastic gate whose recorded memory is over M, beside gates that fit. Cases: a neighbour runs beside it when the live headroom says so; no reading, or a short one, keeps it alone (controls); the plan stays inside M and C at every start, and two oversized gates never overlap; a neighbour too big for the room starts as soon as the oversized gate ends, past a queue of small ones; headroom that comes back starts a held gate with no gate ending; the hold line names the gate, the reason and what it waits for, once per change.
 */
import process from 'node:process';
import type { GateSpec } from '../manifest';
import {
  type GateCost,
  type GateResult,
  type LoadGate,
  type PoolHold,
  type PoolLaunch,
  runPool,
} from '../pool';
import { virtualClock } from '../sim';

let failed = 0;
let checks = 0;
function check(name: string, ok: boolean, got?: unknown): void {
  checks += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `: got ${JSON.stringify(got)}`}`);
  if (!ok) failed += 1;
}

const M = 16_000;
const C = 16;
/** What an oversized gate is charged of M (pool.ts OVERSIZED_SHARE), spelled here so that a changed share is a failure of the plan check, and so that the file loads against a pool without the rule. */
const SHARE = 0.7;
/** M is 0.75 of the headroom at the start (run.ts coreBudget). */
const FULL = M / 0.75;

interface Gate {
  id: string;
  s: number;
  mb: number;
  cores?: number;
  elastic?: boolean;
  pss?: boolean;
}
const BIG: Gate = { id: 'big', s: 2000, mb: 22_000, cores: 5, elastic: true };
const small = (i: number): Gate => ({ id: `small-${i}`, s: 20, mb: 500 });

async function run(
  gates: readonly Gate[],
  headroom?: (now: number, live: ReadonlySet<string>) => number,
  load?: LoadGate,
  reserve?: boolean,
  first?: string
): Promise<{
  at: Map<string, GateResult>;
  said: string[];
  holds: PoolHold[];
  launches: Map<string, PoolLaunch>;
  peakMb: number;
  peakCores: number;
}> {
  const clock = virtualClock();
  const live = new Set<string>();
  const said: string[] = [];
  const holds: PoolHold[] = [];
  const launches = new Map<string, PoolLaunch>();
  const by = new Map(gates.map((g) => [g.id, g]));
  let peakMb = 0;
  let peakCores = 0;
  const granted = new Map<string, number>();
  const results = await runPool(
    gates.map(
      (g): GateSpec => ({
        id: g.id,
        run: 'true',
        gate: true,
        leaves: [],
        cores: g.elastic === true ? { min: 2, max: g.cores ?? 2 } : undefined,
        ci: { kind: 'local-only', blocker: 'BLOCKER: synthetic test fixture' },
      })
    ),
    {
      jobs: C,
      heavyLimit: 3,
      failFast: false,
      sched: 'cores',
      budget: { cores: C, epsilon: 0, maxProcs: 2 * C, memMb: M, reserve },
      order:
        first === undefined
          ? undefined
          : { pinned: new Set(), preflight: [first], value: new Map() },
      durations: new Map(gates.map((g) => [g.id, g.s * 1000])),
      costs: new Map<string, GateCost>(
        gates.map((g) => [
          g.id,
          {
            cpuMs: (g.cores ?? 1) * g.s * 1000,
            wallMs: g.s * 1000,
            rssMb: g.mb,
            memMethod: g.pss === true ? 'pss' : 'rss',
            perCore: g.elastic === true ? 1 : undefined,
          },
        ])
      ),
      clock,
      say: (m) => said.push(m),
      onHold: (h) => holds.push(h),
      onStart: (spec, launch) => launches.set(spec.id, launch),
      load,
      memHeadroomMb: headroom === undefined ? undefined : () => headroom(clock.now(), live),
      exec: (spec, grant) => {
        live.add(spec.id);
        granted.set(spec.id, grant.cores);
        let mb = 0;
        let cores = 0;
        for (const id of live) {
          const g = by.get(id);
          mb += (g?.mb ?? 0) > M ? SHARE * M : (g?.mb ?? 0);
          cores += granted.get(id) ?? 0;
        }
        peakMb = Math.max(peakMb, mb);
        peakCores = Math.max(peakCores, cores);
        const ms = (by.get(spec.id)?.s ?? 0) * 1000;
        return new Promise((resolve) => {
          clock.setTimer(ms, () => {
            live.delete(spec.id);
            resolve({ code: 0, stdout: '', stderr: '', ms });
          });
        });
      },
    }
  );
  return {
    at: new Map(results.map((r) => [r.id, r])),
    said,
    holds,
    launches,
    peakMb,
    peakCores,
  };
}

const start = (r: { at: Map<string, GateResult> }, id: string): number =>
  r.at.get(id)?.startAt ?? Number.NaN;
const end = (r: { at: Map<string, GateResult> }, id: string): number =>
  r.at.get(id)?.endAt ?? Number.NaN;

/**
 * Whether a stalled pool gets past the hold line when gates end between two clock ticks. Returns the end, or the wait that did not move the clock.
 *
 * Two replays of a recorded run (2026-12-24) never ended: with walls like 2,116,843.333 ms the wait up to HOLD_SAY_MS came out as 2.3e-10 ms, less than the clock can tell apart at that size, so the same instant came back for ever. The real clock counts whole milliseconds and never did this.
 */
async function pastHoldLine(startS: number): Promise<number | string> {
  const clock = virtualClock();
  let last = -1;
  let still = 0;
  let stuck: (why: string) => void = () => {};
  const never = new Promise<string>((resolve) => {
    stuck = resolve;
  });
  const setTimer = clock.setTimer;
  clock.setTimer = (ms, fire) => {
    still = clock.now() === last ? still + 1 : 0;
    last = clock.now();
    if (still < 1000) return setTimer(ms, fire);
    stuck(`waits ${ms} ms at ${last} for ever`);
    return () => {};
  };
  const walls = new Map([
    ['first', startS * 1000],
    ['holder', 100_000],
    ['waiter', 1000],
  ]);
  const spec = (id: string, needs?: string[]): GateSpec => ({
    id,
    run: 'true',
    gate: true,
    needs,
    leaves: [],
    mutex: id === 'first' ? [] : ['one'],
    ci: { kind: 'local-only', blocker: 'BLOCKER: synthetic test fixture' },
  });
  const pooled = runPool([spec('first'), spec('holder', ['first']), spec('waiter', ['first'])], {
    jobs: C,
    heavyLimit: 3,
    failFast: false,
    sched: 'cores',
    durations: walls,
    clock,
    say: () => {},
    exec: (g) =>
      new Promise((resolve) => {
        const ms = walls.get(g.id) ?? 0;
        clock.setTimer(ms, () => resolve({ code: 0, stdout: '', stderr: '', ms }));
      }),
  }).then((results) => Math.max(...results.map((r) => r.endAt ?? 0)));
  return Promise.race([pooled, never]);
}

async function main(): Promise<void> {
  // 40 starts of a third of a millisecond each, so the rounding error does not hang on one lucky figure.
  const ends = await Promise.all(
    Array.from({ length: 40 }, (_, i) => pastHoldLine(2000 + i * 7.0001 + 1 / 3000))
  );
  check(
    'a pool on a clock with fractions of a millisecond gets past the hold line and ends',
    ends.every((e, i) => typeof e === 'number' && e > (2000 + i * 7) * 1000 + 100_000),
    ends.filter((e) => typeof e === 'string').slice(0, 2)
  );

  const crowd = [BIG, ...Array.from({ length: 60 }, (_, i) => small(i))];
  const ids = crowd.slice(1).map((g) => g.id);

  const measured = await run(crowd, () => FULL);
  check(
    'gates that fit run beside a gate recorded over M when the live headroom allows it',
    start(measured, 'big') === 0 && ids.every((id) => end(measured, id) < end(measured, 'big')),
    ids.filter((id) => end(measured, id) >= end(measured, 'big')).length
  );
  check(
    'the plan stays inside M and C beside it',
    measured.peakMb <= M && measured.peakCores <= C && measured.peakMb > SHARE * M + 4_000,
    [measured.peakMb, measured.peakCores]
  );

  const alone = (r: { at: Map<string, GateResult> }): boolean =>
    ids.every((id) => end(r, id) <= start(r, 'big') || start(r, id) >= end(r, 'big'));
  const blind = await run(crowd);
  check('CONTROL: with no live reading the oversized gate runs alone', alone(blind));
  const tight = await run(crowd, (_now, live) => (live.has('big') ? M / 3 + 499 : FULL));
  check(
    'CONTROL: nothing starts beside it while the headroom is under the slack plus the gate',
    ids.every(
      (id) => start(tight, id) <= start(tight, 'big') || start(tight, id) >= end(tight, 'big')
    ),
    ids.filter((id) => start(tight, id) > start(tight, 'big')).length
  );

  const exact = await run([{ ...BIG, pss: true }, ...crowd.slice(1)], () => FULL);
  check('CONTROL: a gate over M by PSS, which overstates nothing, runs alone', alone(exact));

  const twins = await run([BIG, { ...BIG, id: 'big-2' }], () => FULL);
  check(
    'two oversized gates never overlap',
    start(twins, 'big-2') >= end(twins, 'big') || start(twins, 'big') >= end(twins, 'big-2')
  );

  // Its 6,000 MB are over the 4,800 left beside `big`, and 400 long small gates could keep M's rest busy well past the end of it.
  const wide: Gate = { id: 'wide', s: 300, mb: 6_000, cores: 4 };
  const queue = Array.from({ length: 400 }, (_, i): Gate => ({ ...small(i), s: 250 }));
  const starved = await run([BIG, wide, ...queue], () => FULL);
  check(
    'a gate the room cannot hold is reserved: it starts the moment the oversized gate ends',
    start(starved, 'big') === 0 && start(starved, 'wide') === end(starved, 'big'),
    [start(starved, 'wide'), end(starved, 'big')]
  );
  check(
    'and small gates that end before that moment ran meanwhile',
    queue.filter((g) => end(starved, g.id) <= end(starved, 'big')).length > 50
  );

  const back = await run([BIG, small(0)], (now, live) =>
    // At the start there is room for `big` and 100 MB more.
    now >= 600_000 ? FULL : live.has('big') ? M / 3 : M / 3 + SHARE * M + 100
  );
  const late = start(back, 'small-0');
  check(
    'headroom that comes back starts the held gate, with no gate ending',
    start(back, 'big') === 0 && late >= 600_000 && late < 610_000,
    late
  );

  const holds = blind.said.filter((l) => l.includes('holding for'));
  check(
    'a stalled run says which gate it holds for, why, and what has to end, once',
    holds.length === 1 &&
      /holding for small-\d+ \(mem: 1\.0 core\(s\), 500 MB\); it fits when big ends/.test(holds[0]),
    holds
  );
  check(
    'CONTROL: a run that keeps starting gates says nothing',
    (await run(ids.slice(0, 40).map((_, i) => small(i)))).said.length === 0
  );

  // Which memory check refused: the live reading alone, or the plan, which with reservations off names no gate whose end would help.
  const readingHeld = back.said.filter((l) => l.includes('holding for small-0 (mem'));
  check(
    'a gate only the live reading refuses is said to fit the plan',
    readingHeld.length === 1 && readingHeld[0].includes('it fits the plan'),
    back.said
  );
  const unreserved = await run(
    [{ id: 'most', s: 2000, mb: M - 400 }, small(0)],
    undefined,
    undefined,
    false
  );
  check(
    'a gate the plan refuses is not, with reservations off',
    unreserved.said.length === 1 &&
      unreserved.said[0].includes('holding for small-0 (mem') &&
      unreserved.said[0].includes('the memory plan has no room for it'),
    unreserved.said
  );

  // THE SHORT LANE keeps its promise: the widest gate lets the short ones go first, and no other long gate takes the cores it left. 2026-12-24, replay on 20 threads: check:ci-pytest stepped back for seconds, two account suites took its cores in the same pass, and it started 900 s later.
  const suite: Gate = { id: 'suite', s: 950, mb: 500, cores: C, elastic: true };
  const rival = (i: number): Gate => ({ id: `rival-${i}`, s: 400, mb: 500, cores: 6 });
  const shorts = Array.from({ length: 24 }, (_, i): Gate => ({ ...small(i), s: 5 }));
  // 5 cores are taken, and the 11 left are exactly the width the suite asks for: that is when it steps back.
  const busy: Gate = { id: 'busy', s: 100, mb: 500, cores: 5 };
  const lane = await run(
    [suite, busy, rival(0), rival(1), ...shorts],
    undefined,
    undefined,
    undefined,
    'busy'
  );
  check(
    'a long gate that lets the short ones go first starts after them, not after the next long gate',
    start(lane, 'suite') > 0 &&
      start(lane, 'suite') <= 60_000 &&
      shorts.every((g) => start(lane, g.id) <= start(lane, 'suite')),
    [start(lane, 'suite'), start(lane, 'rival-0'), start(lane, 'rival-1')]
  );
  check(
    'CONTROL: with no short gate it starts at once, and the other long ones still run',
    start(
      await run([suite, busy, rival(0), rival(1)], undefined, undefined, undefined, 'busy'),
      'suite'
    ) === 0 && end(lane, 'rival-1') > 0
  );

  const told = blind.holds[0];
  check(
    'the event side gets the same answer once, with what runs meanwhile',
    blind.holds.length === 1 &&
      holds[0].includes(`holding for ${told.id} (mem`) &&
      told.why === 'mem' &&
      told.behind === 'big' &&
      (told.inMs ?? 0) > 0 &&
      told.running.join() === 'big',
    blind.holds
  );
  const first = blind.launches.get(told?.id ?? '');
  check(
    'a start says when the gate was ready, its cores and the check that held it',
    first !== undefined &&
      first.readyAt === 0 &&
      first.at === start(blind, told.id) &&
      first.cores === 1 &&
      first.heldBy === 'mem' &&
      blind.launches.get('big')?.cores === BIG.cores,
    first
  );
  // Load 40 on 16 cores until the bound (120 s) lets the starts go.
  const loaded = await run([small(0)], undefined, { read: () => 40, cores: C });
  check(
    'a load hold is one event, and leaves the printed line to the load gate',
    loaded.holds.length === 1 &&
      loaded.holds[0].why === 'load' &&
      loaded.holds[0].id === 'small-0' &&
      loaded.said.length === 0,
    [loaded.holds, loaded.said]
  );

  console.log(`pool-oversized: ${checks - failed}/${checks} check(s) hold`);
  if (failed > 0 || checks !== 19) process.exit(1);
}
void main();
