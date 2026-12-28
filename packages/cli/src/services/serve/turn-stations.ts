/**
 * When a chat turn passed each of its stations in the executor: milliseconds from the account server's receipt of the
 * request, and nothing else, so that a slow answer tells by itself where the time went. The first line of a turn carries
 * those passed so far to the page that asked (`{ kind: 'stations' }`), the last one all of them, which the page puts on
 * the browser's own performance timeline.
 */
import type { Context, Next } from 'hono';
import type { RequestTiming } from './request-timing.js';

/** One station and when it was passed. A model call is there once per call. */
export type Station =
  | 'received'
  | 'opened'
  | 'signed_in'
  | 'config_read'
  | 'session_ready'
  | 'turn_begins'
  | 'call_sent'
  | 'call_answered'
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

  constructor(request: Request, timing: Pick<RequestTiming, 'originMs' | 'receivedAtMs'>) {
    const arrived = arrivals.get(request) ?? timing.receivedAtMs;
    // The account and routing legs lie before the arrival; the clock of the request was started after it was opened.
    this.origin = timing.originMs - (timing.receivedAtMs - arrived);
    this.at('received', arrived);
    this.at('opened', timing.receivedAtMs);
  }

  pass(station: Station): void {
    this.at(station, Date.now());
  }

  /** The stations passed so far, as a line of the turn. */
  line(): { kind: 'stations'; stations: [Station, number][] } {
    return { kind: 'stations', stations: [...this.passed] };
  }

  private at(station: Station, ms: number): void {
    this.passed.push([station, Math.max(0, Math.round(ms - this.origin))]);
  }
}
