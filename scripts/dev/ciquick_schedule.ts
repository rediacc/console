/**
 * REPLAY A RECORDED ci:quick RUN THROUGH THE REAL POOL, on simulated time.
 *
 * run.ts writes every run's planning inputs (graph, durations, costs, budget) to `.ci/cache/ranking-inputs/` in the tree it ran in, and its receipt carries each gate's real start, end and cores (`timeline`). This drives runPool itself, never a model of it, over those inputs: planning reads the recorded estimates, and each gate then takes the wall it really took. So a change to pool.ts is judged against the run that asked for it.
 *
 *   npx tsx scripts/dev/ciquick_schedule.ts <ranking-inputs.json> --receipt <prepush-receipt.json> [--wall <gate>=<s>] [--rss <gate>=<capture.jsonl>] [--rss-scale <n>] [--no-headroom]
 *
 * WHAT IS REAL: the pool, the order (the recorded ranking decision, re-derived), C, K, M, the walls. WHAT IS MODELLED: a 16-token lone-run lease; the idle the budget may borrow from is C less the measured widths running, so other sessions' load is not in it; an elastic gate granted fewer cores than it had is stretched by the ratio and one granted more is NOT sped up; the live memory headroom is M / 0.75 less what is running, each gate at its recorded peak RSS for its whole life, or, with `--rss`, at what the resprofile sampler read of it at that moment of its life, times `--rss-scale` (the share of summed RSS the memory cgroup really charged). No load hold and no core release, so both sides of a comparison miss them alike. `--no-headroom` withholds the live memory reading, which is the pool as it was before the oversized-gate rule.
 */
import fs from 'node:fs';
import process from 'node:process';
import type { PoolLease } from '../ci-runner/lease-view';
import type { GateSpec } from '../ci-runner/manifest';
import { type GateResult, type PoolOptions, runPool } from '../ci-runner/pool';
import { decideRankingFrom, type RankingInputs, virtualClock } from '../ci-runner/sim';
import { isEntryPoint } from '../lib/entry-point.js';

interface Span {
  start: number;
  end: number;
  cores: number;
}

/** One reading of a gate's process tree: ms since the gate began, summed RSS in MB. */
interface RssSample {
  atMs: number;
  mb: number;
}

/** A resprofile capture (`check_ci-pytest.jsonl`) as its summed-RSS series. */
function readCapture(text: string): RssSample[] {
  const out: RssSample[] = [];
  for (const line of text.split('\n')) {
    let row: { k?: string; t_ms?: number; p?: { rss_kb?: number }[] };
    try {
      row = JSON.parse(line) as typeof row;
    } catch {
      continue; // The last line of a capture still being written is cut short.
    }
    if (row.k !== 'S' || row.t_ms === undefined) continue;
    out.push({
      atMs: row.t_ms,
      mb: (row.p ?? []).reduce((sum, x) => sum + (x.rss_kb ?? 0), 0) / 1024,
    });
  }
  if (out.length === 0) throw new Error('replay: the capture holds no sample');
  return out;
}

interface Replay {
  results: GateResult[];
  wallMs: number;
  /** Longest stretch in which a ready gate waited and nothing started, and the gates running through it. */
  hold: { ms: number; from: number; ready: number; running: string[] };
  /** Mean of the measured widths running over the wall. */
  busyCores: number;
  /** The most budgeted cores (borrows apart) and the most memory modelled as in use at the start of any gate or at a sample of a captured one. */
  peakCores: number;
  peakUsedMb: number;
  said: string[];
}

async function replay(
  inp: RankingInputs,
  truth: ReadonlyMap<string, Span>,
  opts: { headroom: boolean; samples?: ReadonlyMap<string, readonly RssSample[]>; scale?: number }
): Promise<Replay> {
  const budget = inp.plan.budget;
  if (budget === undefined) throw new Error('replay: the recorded run had no core budget');
  const memMb = budget.memMb ?? Number.POSITIVE_INFINITY;
  const costs = new Map(inp.plan.costs ?? []);
  const durations = new Map(inp.plan.durations);
  const decision = decideRankingFrom(inp);
  const clock = virtualClock();
  const c = budget.cores;
  const width = (id: string, grant: number): number => {
    const cost = costs.get(id);
    if (cost?.perCore !== undefined) return cost.perCore * grant;
    return cost?.cpuMs !== undefined && cost.wallMs
      ? Math.min(c, Math.max(0.25, cost.cpuMs / cost.wallMs))
      : 1;
  };
  const rss = (id: string): number => costs.get(id)?.rssMb ?? 512;
  const live = new Map<string, number>();
  const began = new Map<string, number>();
  let peakUsedMb = 0;
  const usedMb = (): number => {
    let sum = 0;
    for (const id of live.keys()) {
      const samples = opts.samples?.get(id);
      const age = clock.now() - (began.get(id) ?? 0);
      const at = samples?.findLast((x) => x.atMs <= age);
      sum += samples === undefined ? rss(id) : (at?.mb ?? 0) * (opts.scale ?? 1);
    }
    peakUsedMb = Math.max(peakUsedMb, sum);
    return sum;
  };
  // Piecewise-constant busy cores, newest last: the seam run.ts fills from /proc/stat.
  const history: { from: number; busy: number }[] = [{ from: 0, busy: 0 }];
  const note = (): void => {
    let busy = 0;
    for (const w of live.values()) busy += w;
    history.push({ from: clock.now(), busy });
  };
  const idleCoreMs = (from: number, to: number): number | undefined => {
    if (from < 0) return undefined;
    let sum = 0;
    for (let i = history.length - 1; i >= 0; i -= 1) {
      const end = history[i + 1]?.from ?? to;
      const span = Math.min(end, to) - Math.max(history[i].from, from);
      if (span > 0) sum += span * Math.max(0, c - history[i].busy);
      if (history[i].from <= from) break;
    }
    return sum;
  };
  const lease: PoolLease = {
    held: true,
    openedAt: 0,
    available: async (inUse) => ({ free: c - inUse, share: c, total: c, runs: 1 }),
    reconcile: async (n) => Math.min(c, Math.ceil(n - 1e-9)),
  };
  const said: string[] = [];
  const options: PoolOptions = {
    jobs: inp.plan.jobs,
    heavyLimit: inp.plan.heavyLimit,
    failFast: false,
    durations,
    sched: inp.plan.sched,
    budget: { ...budget, memMb },
    costs,
    order: decision.on ? decision.order : undefined,
    lease,
    idleCoreMs,
    clock,
    say: (m) => said.push(`${Math.round(clock.now() / 1000)}s ${m}`),
    memHeadroomMb: opts.headroom ? () => memMb / 0.75 - usedMb() : () => undefined,
    exec: (spec: GateSpec, grant) => {
      const real = truth.get(spec.id);
      const est = durations.get(spec.id) ?? 5000;
      const stretch =
        real !== undefined && spec.cores !== undefined ? Math.max(1, real.cores / grant.cores) : 1;
      const ms = (real === undefined ? est : real.end - real.start) * stretch;
      live.set(spec.id, width(spec.id, grant.cores));
      began.set(spec.id, clock.now());
      note();
      usedMb();
      for (const x of opts.samples?.get(spec.id) ?? [])
        if (x.atMs < ms) clock.setTimer(x.atMs, () => void usedMb());
      return new Promise((resolve) => {
        clock.setTimer(ms, () => {
          live.delete(spec.id);
          note();
          resolve({ code: 0, stdout: '', stderr: '', ms });
        });
      });
    },
  };
  const results = await runPool(inp.graph, options);
  return { results, said, peakUsedMb, ...measure(results, width) };
}

function measure(
  results: readonly GateResult[],
  width: (id: string, grant: number) => number
): Omit<Replay, 'results' | 'said' | 'peakUsedMb'> {
  const wallMs = Math.max(...results.map((r) => r.endAt ?? 0));
  const starts = results.map((r) => r.startAt ?? 0).sort((a, b) => a - b);
  let hold: Replay['hold'] = { ms: 0, from: 0, ready: 0, running: [] };
  for (const [i, from] of starts.entries()) {
    const to = starts[i + 1] ?? from;
    const mid = (from + to) / 2;
    const ready = results.filter((r) => (r.readyAt ?? 0) <= mid && (r.startAt ?? 0) > mid).length;
    if (to - from > hold.ms && ready > 0)
      hold = {
        ms: to - from,
        from,
        ready,
        running: results
          .filter((r) => (r.startAt ?? 0) <= mid && (r.endAt ?? 0) > mid)
          .map((r) => r.id),
      };
  }
  let busy = 0;
  let peakCores = 0;
  for (const r of results) {
    busy += width(r.id, r.grantedCores ?? 1) * ((r.endAt ?? 0) - (r.startAt ?? 0));
    const at = r.startAt ?? 0;
    const beside = results.filter((o) => (o.startAt ?? 0) <= at && (o.endAt ?? 0) > at);
    peakCores = Math.max(
      peakCores,
      beside.reduce(
        (sum, o) =>
          sum +
          (o.borrowed !== undefined
            ? 0
            : o.elastic === true
              ? (o.grantedCores ?? 1)
              : width(o.id, 1)),
        0
      )
    );
  }
  return { wallMs, hold, busyCores: busy / wallMs, peakCores };
}

function usage(): never {
  process.stderr.write(
    'usage: ciquick_schedule.ts <ranking-inputs.json> --receipt <prepush-receipt.json> [--wall <gate>=<s>]... [--rss <gate>=<capture.jsonl>]... [--rss-scale <n>] [--no-headroom]\n'
  );
  process.exit(2);
}

async function main(argv: readonly string[]): Promise<void> {
  let inputs: string | undefined;
  let receipt: string | undefined;
  let headroom = true;
  let scale = 1;
  const walls: [string, number][] = [];
  const samples = new Map<string, RssSample[]>();
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--receipt') receipt = argv[++i];
    else if (argv[i] === '--no-headroom') headroom = false;
    else if (argv[i] === '--rss-scale') scale = Number(argv[++i]);
    else if (argv[i] === '--rss') {
      const m = /^([^=]+)=(.+)$/.exec(argv[++i] ?? '');
      if (m === null) usage();
      samples.set(m[1], readCapture(fs.readFileSync(m[2], 'utf-8')));
    } else if (argv[i] === '--wall') {
      const m = /^(.+)=(\d+(?:\.\d+)?)$/.exec(argv[++i] ?? '');
      if (m === null) usage();
      walls.push([m[1], Number(m[2]) * 1000]);
    } else if (inputs === undefined && !argv[i].startsWith('--')) inputs = argv[i];
    else usage();
  }
  if (inputs === undefined || receipt === undefined || !(scale > 0)) usage();
  const inp = JSON.parse(fs.readFileSync(inputs, 'utf-8')) as RankingInputs;
  const doc = JSON.parse(fs.readFileSync(receipt, 'utf-8')) as { timeline?: Record<string, Span> };
  const truth = new Map(Object.entries(doc.timeline ?? {}));
  for (const [id, ms] of walls)
    truth.set(id, { start: 0, end: ms, cores: truth.get(id)?.cores ?? 1 });
  const known = inp.graph.filter((g) => truth.has(g.id)).length;
  if (known === 0) throw new Error('replay: the receipt times none of the recorded gates');
  const r = await replay(inp, truth, { headroom, samples, scale });
  const s = (ms: number): string => `${Math.round(ms / 1000)} s`;
  process.stdout.write(
    `${headroom ? 'with' : 'without'} the live memory headroom: ${r.results.length} gate(s), ${known} at their recorded wall\n` +
      `  wall ${s(r.wallMs)}, ${r.busyCores.toFixed(1)} of ${inp.plan.budget?.cores} cores busy on average\n` +
      `  longest hold ${s(r.hold.ms)} from ${s(r.hold.from)}, ${r.hold.ready} gate(s) ready, running ${r.hold.running.join(', ')}\n` +
      `  peak budgeted cores ${r.peakCores.toFixed(1)}, peak memory in use ${Math.round(r.peakUsedMb)} MB\n` +
      `${r.said.map((l) => `  ${l}\n`).join('')}  longest gates:\n`
  );
  const long = [...r.results].sort((a, b) => b.ms - a.ms).slice(0, 8);
  for (const g of long)
    process.stdout.write(
      `    ${g.id} ${s(g.startAt ?? 0)} -> ${s(g.endAt ?? 0)}, ${g.grantedCores} core(s)\n`
    );
}

if (isEntryPoint(import.meta.filename)) void main(process.argv.slice(2));
