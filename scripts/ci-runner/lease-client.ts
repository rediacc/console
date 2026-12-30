/**
 * The TypeScript side of the core contract (agent/plans/PLAN-prepush-full-cpu.md parts 1 and 4): how many cores this process may use, and the ci-runner's client of the machine-wide core lease.
 *
 * `grantedCores()` is the twin of `.ci/rediacc_ci/core_lease.py granted_cores()`: `CI_RUNNER_CORES` when it is a positive integer (the grant exec.ts exports to every gate it launches), else every core this process may run on. No caller keeps a cap of its own (operator ruling 2026-10-05: no static worker counts); a floor below which parallelism is pointless is the manifest's `cores.min`.
 *
 * THE LEASE. Two runs on one machine (a pre-push in a push clone and a session's pytest, or two worktrees) each used to assume every core was theirs. core_lease.py owns one token per core, held by flock, released by the kernel when the holder dies. The runner speaks to it through one `broker` process per run, JSON lines on stdin and stdout, and ends it by closing stdin. The interface this client ASSUMES, written here because the module grows in parallel with this file:
 *
 *   spawn   python3 -m rediacc_ci.core_lease broker      (cwd = repo root, PYTHONPATH gains <root>/.ci)
 *   request {"op":"free"}                                -> {"free": <int tokens free>, "total": <int tokens>, "held": [...], "runs": <int live registered runs, this one included>, "weight": <int this run's weight>, "weights": <int the live runs' weight sum>}
 *   request {"op":"acquire","min":<a>,"max":<b>}         -> {"ids": [<int token id>, ...]}   (0..b ids, non-blocking; fewer than a is a short grant, never a wait)
 *   request {"op":"release","ids":[...]}                 -> any JSON object without an "error" key
 *   any reply {"error": "..."} is a refusal; EOF on stdin releases everything the broker holds.
 *
 * The broker registers this run from spawn to exit, which is what `runs` counts; available() turns it into the run's share, ceil(total * weight / weights) (`weightedShare`, the formula of core_lease.py `weighted_share`; B11: a run that counted free tokens alone took 23 of 24 from a neighbour started a second later). The weight is `REDIACC_RUN_WEIGHT` in the broker's environment, which the broker inherits from this process, so a runner started with `REDIACC_RUN_WEIGHT=16` is a weight-16 run (the land batch's gate run, so its critical gate is not cut to one core by the floors and pytest runs beside it; core_lease.py's B11 note). A `free` reply without integer `free`, `total` and `runs` is malformed: at the handshake the run degrades to the whole machine, mid-run it degrades loudly, the same as any other bad reply. A reply without `weight` and `weights` is a broker that predates weights and reads as weight 1 over a sum of `runs`.
 *
 * DEGRADES, LOUDLY, TO "THE RUN OWNS THE WHOLE MACHINE". No module, no `broker` verb (today's core_lease.py answers any argv with its selftest), a reply that is not that JSON, or a broker that dies mid-run: the run continues on its own core budget, the reason is printed in the header, and gates are not told the lease is held. That is exactly the behaviour before the lease existed, so a missing lease costs contention, never a verdict. A runner launched under a held lease (`CI_CORE_LEASE_HELD=1`, e.g. a nested run inside a gate) does not lease again: its grant is its budget.
 */
import { type ChildProcessWithoutNullStreams, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { idleDivisor, type LeaseView, type PoolLease } from './lease-view';
import { CORES_ENV, LEASE_HELD_ENV } from './watched-spawn';

/** The lease module beside this runner, for the selftest's parity and real-broker cases. */
const CORE_LEASE_PY = fileURLToPath(new URL('../../.ci/rediacc_ci/core_lease.py', import.meta.url));

/** The CPUs this process may run on, at least 1. node's availableParallelism honours the affinity mask, as core_lease.py's sched_getaffinity does. */
function availableCores(): number {
  return Math.max(1, os.availableParallelism());
}

/** The positive integer grant in `CI_RUNNER_CORES`, or undefined when there is none (unset, zero, malformed). */
export function grantFromEnv(env: NodeJS.ProcessEnv = process.env): number | undefined {
  const raw = (env[CORES_ENV] ?? '').trim();
  return /^\d+$/.test(raw) && Number(raw) > 0 ? Number(raw) : undefined;
}

/** The cores granted to this process: the runner's grant when it made one, else every core it may run on. Never a constant. */
export function grantedCores(env: NodeJS.ProcessEnv = process.env): number {
  return grantFromEnv(env) ?? availableCores();
}

/** True when this process already runs inside a held lease, so it must not lease again. */
function leaseHeldByParent(env: NodeJS.ProcessEnv = process.env): boolean {
  return env[LEASE_HELD_ENV] === '1';
}

/** A PoolLease plus what the header prints about it and how to end it. */
export interface RunnerLease extends PoolLease {
  /** `broker`: tokens from the machine-wide lease; `inherited`: inside a parent's held lease; `whole-machine`: no lease (the reason is in `note`). */
  readonly kind: 'broker' | 'inherited' | 'whole-machine';
  /** One line for the run header, naming the lease and, when degraded, why. */
  readonly note: string;
  /** The broker's token total at the handshake, which is the run's core budget C (run.ts coreBudget). Absent when nothing is leased. */
  readonly total?: number;
  /** Why a broker lease failed mid-run; absent while it holds and for a lease that never was a broker. */
  readonly degradedReason?: string;
  /** Release everything and end the broker. Idempotent. */
  close(): void;
}

/** What a run records of its lease, in the run-start event and the receipt: the kind, the header note, and the mid-run failure (null while none). A run with no lease at all says so rather than leaving the field out. */
export interface LeaseRecord {
  kind: RunnerLease['kind'] | 'none';
  note: string;
  degraded: string | null;
}

export function leaseRecord(lease: RunnerLease | undefined): LeaseRecord {
  if (lease === undefined)
    return {
      kind: 'none',
      note: 'core lease: NONE, this run does not use the core scheduler (no lease opened)',
      degraded: null,
    };
  return { kind: lease.kind, note: lease.note, degraded: lease.degradedReason ?? null };
}

const UNBOUNDED: LeaseView = {
  free: Number.POSITIVE_INFINITY,
  share: Number.POSITIVE_INFINITY,
  total: Number.POSITIVE_INFINITY,
};

/** No lease: the run's share is its whole budget, so every field is unbounded and the pool's own budget is the only limit. */
function unleased(kind: 'inherited' | 'whole-machine', note: string): RunnerLease {
  return {
    kind,
    note,
    held: kind === 'inherited',
    available: async () => UNBOUNDED,
    reconcile: async () => Number.POSITIVE_INFINITY,
    close: () => {},
  };
}

/**
 * A run's share of `total` tokens: ceil(total * weight / weights), `weights` the live runs' weight sum with this run's own included (never read below `weight`), and never below 1. core_lease.py `weighted_share` is the same formula; the selftest runs one table through both.
 */
export function weightedShare(total: number, weight: number, weights: number): number {
  const w = Math.max(1, weight);
  return Math.max(1, Math.ceil((total * w) / Math.max(w, weights)));
}

interface FreeReply {
  free: number;
  total: number;
  runs: number;
  weight: number;
  weights: number;
}

/** The broker's `free` reply, or a thrown reason when any of its three integers is missing or out of range, or a weight it carries is not a positive integer. A reply with neither weight reads as weight 1 over a sum of `runs`. */
function parseFree(reply: Record<string, unknown>): FreeReply {
  const int = (v: unknown, least: number): v is number =>
    typeof v === 'number' && Number.isInteger(v) && v >= least;
  if (!int(reply.free, 0) || !int(reply.total, 1) || !int(reply.runs, 1))
    throw new Error(
      `its reply to {"op":"free"} needs integer "free" >= 0, "total" >= 1 and "runs" >= 1: ${JSON.stringify(reply)}`
    );
  if (reply.weight === undefined && reply.weights === undefined)
    return {
      free: reply.free,
      total: reply.total,
      runs: reply.runs,
      weight: 1,
      weights: reply.runs,
    };
  if (!int(reply.weight, 1) || !int(reply.weights, 1))
    throw new Error(
      `its reply to {"op":"free"} carries "weight" and "weights" as integers >= 1 or neither: ${JSON.stringify(reply)}`
    );
  return {
    free: reply.free,
    total: reply.total,
    runs: reply.runs,
    weight: reply.weight,
    weights: reply.weights,
  };
}

/** One JSON-lines conversation with the broker, strictly one request in flight at a time. */
class BrokerLink {
  private buffer = '';
  private waiting: ((line: string | undefined) => void) | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private dead: string | undefined;

  constructor(private readonly child: ChildProcessWithoutNullStreams) {
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      this.buffer += chunk;
      this.drain();
    });
    const die = (why: string): void => {
      this.dead ??= why;
      const w = this.waiting;
      this.waiting = undefined;
      w?.(undefined);
    };
    // 'close', not 'exit': it fires after stdout has drained, so a reply written just before the broker exits is still read.
    child.on('close', (code, signal) => die(`the broker exited (${signal ?? `code ${code}`})`));
    child.on('error', (e) => die(`the broker could not start: ${e.message}`));
    child.stdin.on('error', (e) => die(`the broker's stdin closed: ${e.message}`));
    child.stderr.resume();
  }

  private drain(): void {
    const nl = this.buffer.indexOf('\n');
    if (nl < 0 || this.waiting === undefined) return;
    const line = this.buffer.slice(0, nl);
    this.buffer = this.buffer.slice(nl + 1);
    const w = this.waiting;
    this.waiting = undefined;
    w(line);
  }

  /** Send one request and read one reply line, or reject with the reason the conversation failed. */
  request(body: Record<string, unknown>, timeoutMs: number): Promise<Record<string, unknown>> {
    const run = async (): Promise<Record<string, unknown>> => {
      if (this.dead !== undefined) throw new Error(this.dead);
      const line = await new Promise<string | undefined>((resolve) => {
        const timer = setTimeout(() => {
          this.waiting = undefined;
          this.dead ??= `no reply to ${JSON.stringify(body)} within ${timeoutMs} ms`;
          resolve(undefined);
        }, timeoutMs);
        this.waiting = (l) => {
          clearTimeout(timer);
          resolve(l);
        };
        this.child.stdin.write(`${JSON.stringify(body)}\n`);
        this.drain();
      });
      if (line === undefined) throw new Error(this.dead ?? 'the broker said nothing');
      let parsed: unknown;
      try {
        parsed = JSON.parse(line);
      } catch {
        throw new Error(
          `its reply to ${JSON.stringify(body)} was not JSON: ${JSON.stringify(line.slice(0, 120))}`
        );
      }
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))
        throw new Error(
          `its reply to ${JSON.stringify(body)} was not a JSON object: ${line.slice(0, 120)}`
        );
      const reply = parsed as Record<string, unknown>;
      if (typeof reply.error === 'string')
        throw new Error(`it refused ${JSON.stringify(body)}: ${reply.error}`);
      return reply;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  close(): void {
    try {
      this.child.stdin.end();
    } catch {
      /* already closed */
    }
    // EOF releases everything; the kill is the backstop for a broker that ignores it, and the kernel frees its flocks either way.
    const t = setTimeout(() => this.child.kill('SIGKILL'), 2000);
    t.unref();
    this.child.unref();
  }
}

interface OpenLeaseOptions {
  root: string;
  env?: NodeJS.ProcessEnv;
  /** Override the broker command (argv), for the selftest's fake brokers. */
  command?: readonly string[];
  /** Where a mid-run degradation is reported. */
  warn?: (text: string) => void;
  /** Called once, with the reason, when a broker lease fails mid-run (the event stream's `lease-degraded`). */
  onDegrade?: (why: string) => void;
  handshakeMs?: number;
  requestMs?: number;
}

/**
 * Open the runner's lease. Never throws: every way the broker can be missing or wrong ends in `whole-machine` with the reason in `note`.
 */
export async function openLease(opts: OpenLeaseOptions): Promise<RunnerLease> {
  const env = opts.env ?? process.env;
  if (leaseHeldByParent(env)) {
    const grant = grantFromEnv(env);
    return unleased(
      'inherited',
      `core lease: inside a held lease (${LEASE_HELD_ENV}=1${grant === undefined ? '' : `, ${CORES_ENV}=${grant}`}); this run does not lease again`
    );
  }
  const module = path.join(opts.root, '.ci', 'rediacc_ci', 'core_lease.py');
  if (opts.command === undefined && !fs.existsSync(module)) {
    return unleased(
      'whole-machine',
      `core lease: NONE, ${path.relative(opts.root, module)} is absent; this run assumes the whole machine`
    );
  }
  const argv = opts.command ?? ['python3', '-m', 'rediacc_ci.core_lease', 'broker'];
  // The broker registers the run when it starts, so the settle counts from the spawn.
  const openedAt = Date.now();
  let child: ChildProcessWithoutNullStreams;
  try {
    child = spawn(argv[0], argv.slice(1), {
      cwd: opts.root,
      env: {
        ...env,
        PYTHONPATH: [path.join(opts.root, '.ci'), env.PYTHONPATH]
          .filter(Boolean)
          .join(path.delimiter),
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
  } catch (e) {
    return unleased(
      'whole-machine',
      `core lease: NONE, the broker did not spawn (${(e as Error).message}); this run assumes the whole machine`
    );
  }
  const link = new BrokerLink(child);
  let first: FreeReply;
  try {
    first = parseFree(await link.request({ op: 'free' }, opts.handshakeMs ?? 3000));
  } catch (e) {
    link.close();
    return unleased(
      'whole-machine',
      `core lease: NONE, \`${argv.join(' ')}\` is not a usable broker (${(e as Error).message}); this run assumes the whole machine`
    );
  }

  const tokens: number[] = [];
  let degraded: string | undefined;
  const requestMs = opts.requestMs ?? 10_000;
  const degrade = (why: string): void => {
    if (degraded !== undefined) return;
    degraded = why;
    tokens.length = 0;
    link.close();
    opts.onDegrade?.(why);
    opts.warn?.(
      `ci-runner: WARNING: the core lease failed mid-run (${why}); the rest of this run assumes the whole machine, and its tokens are released\n`
    );
  };
  return {
    kind: 'broker',
    note: `core lease: machine-wide broker, ${first.free} of ${first.total} token(s) free at start, ${first.runs} run(s) registered, this run's weight ${first.weight} of ${Math.max(first.weight, first.weights)}`,
    total: first.total,
    openedAt,
    get held(): boolean {
      return degraded === undefined;
    },
    get degradedReason(): string | undefined {
      return degraded === undefined || degraded === 'closed' ? undefined : degraded;
    },
    available: async (inUse: number): Promise<LeaseView> => {
      if (degraded !== undefined) return UNBOUNDED;
      try {
        const { free, total, runs, weight, weights } = parseFree(
          await link.request({ op: 'free' }, requestMs)
        );
        return {
          free: free + Math.max(0, tokens.length - inUse),
          share: weightedShare(total, weight, weights),
          runs,
          weight,
          weights: Math.max(weight, weights),
          total,
        };
      } catch (e) {
        degrade((e as Error).message);
        return UNBOUNDED;
      }
    },
    reconcile: async (cores: number): Promise<number> => {
      if (degraded !== undefined) return Number.POSITIVE_INFINITY;
      const want = Math.max(0, Math.ceil(cores - 1e-9));
      try {
        if (tokens.length < want) {
          const reply = await link.request(
            { op: 'acquire', min: 0, max: want - tokens.length },
            requestMs
          );
          const ids = Array.isArray(reply.ids) ? reply.ids : undefined;
          if (ids === undefined || !ids.every((i) => typeof i === 'number'))
            throw new Error(`bad acquire reply ${JSON.stringify(reply)}`);
          tokens.push(...(ids as number[]));
        } else if (tokens.length > want) {
          const extra = tokens.splice(want);
          await link.request({ op: 'release', ids: extra }, requestMs);
        }
        return tokens.length;
      } catch (e) {
        degrade((e as Error).message);
        return Number.POSITIVE_INFINITY;
      }
    },
    close: () => {
      if (degraded === undefined) {
        degraded = 'closed';
        link.close();
      }
    },
  };
}

/**
 * The client's own controls, run from run.ts --selftest against fake brokers written to a temp dir, so the protocol, the short grant, the release and every degradation are proven without core_lease.py.
 */
export async function leaseClientSelftest(
  tmpRoot: string
): Promise<{ failures: string[]; assertions: number }> {
  const failures: string[] = [];
  let assertions = 0;
  const check = (ok: boolean, message: string): void => {
    assertions += 1;
    if (!ok) failures.push(message);
  };
  check(grantedCores({ [CORES_ENV]: '5' }) === 5, 'a positive CI_RUNNER_CORES must be honoured');
  check(grantedCores({}) === availableCores(), 'no grant must read the real core count');
  check(grantedCores({ [CORES_ENV]: '0' }) === availableCores(), 'a zero grant is not a grant');
  check(
    grantedCores({ [CORES_ENV]: 'eight' }) === availableCores(),
    'a malformed grant is not a grant'
  );

  // tree-write: safe the only caller passes os.tmpdir(), so the fake brokers live outside the repository
  const dir = fs.mkdtempSync(path.join(tmpRoot, 'ci-runner-lease-'));
  try {
    // A 4-token broker that speaks the assumed protocol and logs every request, so release is observable.
    const fake = path.join(dir, 'broker.py');
    const log = path.join(dir, 'requests.log');
    fs.writeFileSync(
      fake,
      [
        'import json, sys',
        `log = open(${JSON.stringify(log)}, "a")`,
        'free = set(range(4))',
        'for line in sys.stdin:',
        '    req = json.loads(line); log.write(line); log.flush()',
        '    if req["op"] == "free": out = {"free": len(free), "total": 4, "held": [], "runs": 3}',
        '    elif req["op"] == "acquire":',
        '        ids = sorted(free)[: req["max"]]; free.difference_update(ids); out = {"ids": ids}',
        '    elif req["op"] == "release": free.update(req["ids"]); out = {"ok": True}',
        '    else: out = {"error": "unknown op"}',
        '    sys.stdout.write(json.dumps(out) + "\\n"); sys.stdout.flush()',
        '',
      ].join('\n')
    );
    const env = { PATH: process.env.PATH ?? '' };
    const real = await openLease({ root: dir, env, command: ['python3', fake] });
    check(
      real.kind === 'broker' && real.held,
      `a broker that speaks the protocol must be used, got ${real.kind}: ${real.note}`
    );
    check(real.total === 4, `the handshake must carry the token total 4, got ${real.total}`);
    const view0 = await real.available(0);
    check(
      view0.free === 4 && view0.total === 4,
      `available() must report the broker's free tokens and total, got ${JSON.stringify(view0)}`
    );
    check(
      view0.share === 2,
      `a broker that predates weights (no "weight"/"weights") reads as weight 1: the share of 4 tokens over 3 runs must be ceil(4 / 3) = 2, got ${view0.share}`
    );
    check((await real.reconcile(2.5)) === 3, 'reconcile(2.5 cores) must hold ceil(2.5) = 3 tokens');
    check(
      (await real.available(2.5)).free === 1.5,
      'available() holding 3 tokens for 2.5 cores must be the broker free 1 plus the 0.5 slack'
    );
    check(
      (await real.reconcile(9)) === 4,
      'a short acquire must return what it got (4 of 9), not fail'
    );
    check((await real.reconcile(1)) === 1, 'reconcile down must release the extra tokens');
    real.close();
    const requests = fs.readFileSync(log, 'utf8');
    check(/"op": ?"release"/.test(requests), `the release must reach the broker, log: ${requests}`);

    // WEIGHTS. A fake broker answering one fixed `free` reply, so the share the client derives from each reply is observable.
    const fixedBroker = (name: string, reply: Record<string, unknown>): string => {
      const file = path.join(dir, name);
      fs.writeFileSync(
        file,
        `import json, sys\nreply = json.loads(${JSON.stringify(JSON.stringify(reply))})\nfor line in sys.stdin:\n    sys.stdout.write(json.dumps(reply) + "\\n"); sys.stdout.flush()\n`
      );
      return file;
    };
    const shareOf = async (reply: Record<string, unknown>): Promise<LeaseView | string> => {
      const lease = await openLease({
        root: dir,
        env,
        command: ['python3', fixedBroker(`fixed-${assertions}.py`, reply)],
        handshakeMs: 3000,
      });
      try {
        return lease.kind === 'broker' ? await lease.available(0) : lease.note;
      } finally {
        lease.close();
      }
    };
    const heavy = await shareOf({ free: 8, total: 8, held: [], runs: 5, weight: 4, weights: 8 });
    check(
      typeof heavy !== 'string' && heavy.share === 4 && heavy.weight === 4 && heavy.weights === 8,
      `a weight-4 run beside four weight-1 runs on 8 tokens must have share ceil(8 * 4 / 8) = 4, got ${JSON.stringify(heavy)}`
    );
    const even = await shareOf({ free: 8, total: 8, held: [], runs: 5, weight: 1, weights: 5 });
    check(
      typeof even !== 'string' && even.share === 2,
      `CONTROL: five weight-1 runs on 8 tokens keep ceil(8 / 5) = 2, got ${JSON.stringify(even)}`
    );
    check(
      typeof heavy !== 'string' && idleDivisor(heavy) === 2 && idleDivisor(even as LeaseView) === 5,
      'the idle a weight-4 run may borrow beside a weight sum of 8 is a half (divisor 2), and five weight-1 runs split it five ways'
    );
    check(
      idleDivisor({ free: 1, share: 1, total: 4, runs: 3 }) === 3 && idleDivisor(undefined) === 1,
      'CONTROL: a view without weights splits the idle by its run count, and no view by 1'
    );
    const badWeight = await shareOf({
      free: 8,
      total: 8,
      held: [],
      runs: 1,
      weight: 0,
      weights: 1,
    });
    check(
      typeof badWeight === 'string' && /"weight" and "weights"/.test(badWeight),
      `a weight of 0 must degrade by name, got ${JSON.stringify(badWeight)}`
    );

    // PARITY with core_lease.py weighted_share: one table through both formulas.
    const table: [number, number, number][] = [];
    for (const total of [1, 4, 8, 23, 24])
      for (const weight of [1, 2, 4, 16, 64])
        for (const weights of [1, 3, 5, 8, 17, 80]) table.push([total, weight, weights]);
    const py = spawnSync(
      'python3',
      [
        '-c',
        [
          'import importlib.util, json, sys',
          'spec = importlib.util.spec_from_file_location("core_lease_parity", sys.argv[1])',
          'mod = importlib.util.module_from_spec(spec); sys.modules[spec.name] = mod; spec.loader.exec_module(mod)',
          'print(json.dumps([mod.weighted_share(*row) for row in json.loads(sys.argv[2])]))',
        ].join('\n'),
        CORE_LEASE_PY,
        JSON.stringify(table),
      ],
      { encoding: 'utf8', timeout: 20_000 }
    );
    let pyShares: unknown;
    try {
      pyShares = JSON.parse(py.stdout);
    } catch {
      pyShares = undefined;
    }
    const tsShares = table.map(([t, w, s]) => weightedShare(t, w, s));
    check(
      py.status === 0 && JSON.stringify(pyShares) === JSON.stringify(tsShares),
      `weightedShare and core_lease.py weighted_share must agree on every row, python rc ${py.status} ${py.stderr}: ${py.stdout} vs ${JSON.stringify(tsShares)}`
    );

    // THE REAL BROKER: four weight-1 runs and one at REDIACC_RUN_WEIGHT=4 on an 8-token pool in a temp directory.
    const poolEnv = {
      ...env,
      REDIACC_CORE_LEASE_DIR: path.join(dir, 'pool'),
      REDIACC_CORE_LEASE_TOKENS: '8',
    };
    const brokerArgv = ['python3', CORE_LEASE_PY, 'broker'];
    const plain: RunnerLease[] = [];
    try {
      for (let i = 0; i < 4; i++)
        plain.push(await openLease({ root: dir, env: poolEnv, command: brokerArgv }));
      const weighted = await openLease({
        root: dir,
        env: { ...poolEnv, REDIACC_RUN_WEIGHT: '4' },
        command: brokerArgv,
      });
      plain.push(weighted);
      const wv = await weighted.available(0);
      check(
        weighted.kind === 'broker' && wv.share === 4 && wv.runs === 5 && wv.weights === 8,
        `the real broker at REDIACC_RUN_WEIGHT=4 beside four plain runs on 8 tokens must give share 4 over 5 runs of weight 8, got ${weighted.kind} ${JSON.stringify(wv)}: ${weighted.note}`
      );
      const pv = await plain[0].available(0);
      check(
        pv.share === 1 && pv.weight === 1,
        `a plain run beside the weight-4 run must have share ceil(8 / 8) = 1, got ${JSON.stringify(pv)}`
      );
      weighted.close();
      plain.pop();
      // The broker unregisters on EOF; poll until the sum drops.
      let after: LeaseView = pv;
      for (let i = 0; i < 50 && after.weights !== 4; i++) {
        await new Promise((r) => setTimeout(r, 100));
        after = await plain[0].available(0);
      }
      check(
        after.weights === 4 && after.share === 2,
        `once the weight-4 run ends, the four plain runs must read weights 4 and share 2, got ${JSON.stringify(after)}`
      );
    } finally {
      for (const l of plain) l.close();
    }

    // DEGRADATIONS, each must say why and assume the whole machine.
    const selftesting = path.join(dir, 'selftest.py');
    fs.writeFileSync(selftesting, 'print("  PASS  a positive grant is honoured")\n');
    const notBroker = await openLease({
      root: dir,
      env,
      command: ['python3', selftesting],
      handshakeMs: 2000,
    });
    check(
      notBroker.kind === 'whole-machine' &&
        !notBroker.held &&
        /not a usable broker/.test(notBroker.note),
      `a module that answers with its selftest must degrade by name, got ${notBroker.kind}: ${notBroker.note}`
    );
    const unbounded = await notBroker.available(0);
    check(
      unbounded.free === Number.POSITIVE_INFINITY && unbounded.share === Number.POSITIVE_INFINITY,
      'CONTROL: a degraded lease bounds nothing'
    );
    // A broker that predates run registration (no "runs") is malformed, never read as one run.
    const noRuns = path.join(dir, 'noruns.py');
    fs.writeFileSync(
      noRuns,
      'import json, sys\nfor line in sys.stdin:\n    sys.stdout.write(json.dumps({"free": 4, "total": 4, "held": []}) + "\\n"); sys.stdout.flush()\n'
    );
    const oldBroker = await openLease({
      root: dir,
      env,
      command: ['python3', noRuns],
      handshakeMs: 2000,
    });
    check(
      oldBroker.kind === 'whole-machine' && /"runs" >= 1/.test(oldBroker.note),
      `a free reply without "runs" must degrade by name, got ${oldBroker.kind}: ${oldBroker.note}`
    );
    const absent = await openLease({ root: dir, env });
    check(
      absent.kind === 'whole-machine' && /is absent/.test(absent.note),
      `a missing core_lease.py must degrade by name, got ${absent.note}`
    );
    const inherited = await openLease({
      root: dir,
      env: { ...env, [LEASE_HELD_ENV]: '1', [CORES_ENV]: '6' },
    });
    check(
      inherited.kind === 'inherited' && inherited.held && /CI_RUNNER_CORES=6/.test(inherited.note),
      `a runner inside a held lease must not lease again and must say so, got ${inherited.kind}: ${inherited.note}`
    );
    const dying = path.join(dir, 'dying.py');
    fs.writeFileSync(
      dying,
      'import json, sys\nline = sys.stdin.readline()\nsys.stdout.write(json.dumps({"free": 4, "total": 4, "held": [], "runs": 1}) + "\\n"); sys.stdout.flush()\n'
    );
    const warned: string[] = [];
    const mid = await openLease({
      root: dir,
      env,
      command: ['python3', dying],
      warn: (t) => warned.push(t),
      requestMs: 2000,
    });
    check(mid.kind === 'broker', 'CONTROL: the dying broker passes its handshake');
    check(
      (await mid.reconcile(2)) === Number.POSITIVE_INFINITY &&
        !mid.held &&
        warned.some((w) => /failed mid-run/.test(w)),
      `a broker that dies mid-run must degrade loudly and stop claiming the lease, warned: ${warned.join('')}`
    );
    mid.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { failures, assertions };
}
