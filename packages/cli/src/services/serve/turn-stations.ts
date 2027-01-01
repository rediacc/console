/**
 * When a chat turn passed each of its stations in the executor: milliseconds from the account server's receipt of the
 * request, and nothing else, so that a slow answer tells by itself where the time went. The first line of a turn carries
 * those passed so far to the page that asked (`{ kind: 'stations' }`), the last one all of them, which the page puts on
 * the browser's own performance timeline.
 */
import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { Context, Next } from 'hono';
import type { RequestTiming } from './request-timing.js';

/** One station and when it was passed. A model call is there once per call. */
export type Station =
  /** The routing service began to start this executor, which was asleep. */
  | 'wake'
  | 'received'
  | 'opened'
  | 'signed_in'
  | 'config_read'
  | 'session_ready'
  | 'turn_begins'
  | 'call_sent'
  | 'call_answered'
  /** The model has said all of one call; what follows are its commands, or the end. */
  | 'call_ended'
  | 'model_done'
  | 'stored';

const arrivals = new WeakMap<Request, number>();

/** Ahead of every other step, so the time a sealed request takes to open is in the numbers too. */
export async function noteArrival(c: Context, next: Next): Promise<void> {
  arrivals.set(c.req.raw, Date.now());
  await next();
}

/** Carry an arrival over to the request a later step rebuilt. */
export function rebindArrival(from: Request, to: Request): void {
  const at = arrivals.get(from);
  if (at !== undefined) arrivals.set(to, at);
}

/** The stations of one turn. */
export class TurnStations {
  private readonly passed: [Station, number][] = [];
  private readonly origin: number;
  private watch:
    | { cpu: NodeJS.CpuUsage; loop: ReturnType<typeof monitorEventLoopDelay> }
    | undefined;
  private firstCall: { cpu_ms: number; blocked_ms: number } | undefined;

  constructor(
    request: Request,
    timing: Pick<RequestTiming, 'originMs' | 'receivedAtMs'> & Partial<Pick<RequestTiming, 'legs'>>
  ) {
    const arrived = arrivals.get(request) ?? timing.receivedAtMs;
    // The account and routing legs lie before the arrival; the clock of the request was started after it was opened.
    this.origin = timing.originMs - (timing.receivedAtMs - arrived);
    const woken = timing.legs?.find(({ name }) => name === 'executor_start')?.started_at_ms;
    // The legs are counted back from the start of the request's clock, which lies the opening of the request later.
    if (woken !== undefined) this.at('wake', woken - (timing.receivedAtMs - arrived));
    this.at('received', arrived);
    this.at('opened', timing.receivedAtMs);
  }

  pass(station: Station): void {
    this.at(station, Date.now());
    if (station === 'call_sent') this.watchFirstCall();
    if (station === 'call_answered') this.endWatch();
  }

  /** The stations passed so far, as a line of the turn. */
  line(): {
    kind: 'stations';
    stations: [Station, number][];
    first_call?: { cpu_ms: number; blocked_ms: number };
  } {
    return {
      kind: 'stations',
      stations: [...this.passed],
      ...(this.firstCall ? { first_call: this.firstCall } : {}),
    };
  }

  /** From the first call on: a small processor that is busy with something else reads the answer late. */
  private watchFirstCall(): void {
    if (this.watch || this.firstCall) return;
    const loop = monitorEventLoopDelay({ resolution: 10 });
    loop.enable();
    this.watch = { cpu: process.cpuUsage(), loop };
  }

  private endWatch(): void {
    if (!this.watch) return;
    const { cpu, loop } = this.watch;
    this.watch = undefined;
    loop.disable();
    const { user, system } = process.cpuUsage(cpu);
    this.firstCall = {
      cpu_ms: Math.round((user + system) / 1_000),
      blocked_ms: Math.round(loop.max / 1_000_000),
    };
  }

  private at(station: Station, ms: number): void {
    this.passed.push([station, Math.max(0, Math.round(ms - this.origin))]);
  }
}
