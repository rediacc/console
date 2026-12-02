/**
 * The legs of a request before it reached this executor, and the stamps that put every step of a
 * run on one clock (operator report 2026-12-01: a run's timing showed renet time only).
 *
 * The account server says how long it held the request before it sent it on
 * ({@link LEG_ACCOUNT_HEADER}), and the routing service (the proxy Worker) how long it held it,
 * of which a cold start took {@link LEG_START_HEADER}. From those and its own receipt the executor
 * names the run's origin, the instant the account server received the request on the executor's
 * clock, and reports each leg as a step with its start and place. A header the request does not
 * carry (a local executor, the dev gateway) leaves its leg out and the origin at the receipt.
 *
 * The browser's own leg (its network time to the account server) is not here: no server clock
 * sees the request leave the browser.
 */

import type { WireEvent } from '@rediacc/shared/cli-contract/wire';

/** The place a timing event is booked to when it names none. */
const DEFAULT_PLACE = 'machine';

/** Milliseconds the account server held the request before it sent it to the routing service. */
export const LEG_ACCOUNT_HEADER = 'x-rediacc-leg-account-ms';
/** Milliseconds the routing service held the request before it reached the executor. */
export const LEG_ROUTING_HEADER = 'x-rediacc-leg-routing-ms';
/** Of the routing leg, the milliseconds an executor start (a cold start) took. */
export const LEG_START_HEADER = 'x-rediacc-leg-start-ms';

/** The longest leg a header may claim; a larger or malformed value counts as absent. */
const MAX_LEG_MS = 10 * 60 * 1000;

/** The request's timing as the executor received it. */
export interface RequestTiming {
  /** The epoch milliseconds the executor received the request. */
  receivedAtMs: number;
  /** The epoch milliseconds the account server received it, on the executor's clock. */
  originMs: number;
  /** The account and routing legs, as step events with their start and place. */
  legs: WireEvent[];
}

function legOf(headers: Pick<Headers, 'get'>, name: string): number | undefined {
  const raw = headers.get(name);
  if (raw === null || !/^\d{1,9}$/.test(raw.trim())) return undefined;
  const ms = Number(raw.trim());
  return ms <= MAX_LEG_MS ? ms : undefined;
}

function stepEvent(
  name: string,
  place: NonNullable<WireEvent['place']>,
  startMs: number,
  durationMs: number
): WireEvent {
  return {
    type: 'step_done',
    name,
    place,
    started_at_ms: startMs,
    duration_ms: Math.max(0, Math.round(durationMs)),
    ts: new Date(startMs + durationMs).toISOString(),
  };
}

/** The timing of a request the executor received at `receivedAtMs`, from its leg headers. */
export function requestTimingOf(
  headers: Pick<Headers, 'get'>,
  receivedAtMs: number = Date.now()
): RequestTiming {
  const account = legOf(headers, LEG_ACCOUNT_HEADER);
  const routing = legOf(headers, LEG_ROUTING_HEADER);
  const started = Math.min(legOf(headers, LEG_START_HEADER) ?? 0, routing ?? 0);
  const originMs = receivedAtMs - (account ?? 0) - (routing ?? 0);
  const legs: WireEvent[] = [];
  if (account !== undefined) legs.push(stepEvent('account', 'account', originMs, account));
  if (routing !== undefined) {
    const routeStart = originMs + (account ?? 0);
    legs.push(stepEvent('routing', 'routing', routeStart, routing - started));
    if (started > 0) {
      legs.push(stepEvent('executor_start', 'routing', routeStart + routing - started, started));
    }
  }
  return { receivedAtMs, originMs, legs };
}

/**
 * The step events a run opens with: the request's legs, then the executor's own wait from its
 * receipt to this run's dispatch, named `wait` (`executor_admit` for a command request, where it
 * covers authorization and the intent audit; `ai_turn` for an assistant's call, where it covers the
 * model and the turn's earlier calls).
 */
export function openingSteps(
  timing: RequestTiming,
  wait: string,
  nowMs: number = Date.now()
): WireEvent[] {
  const waited = stepEvent(wait, 'executor', timing.receivedAtMs, nowMs - timing.receivedAtMs);
  return [...timing.legs, waited];
}

/**
 * `event` with its start on the executor's clock: a step start as it is relayed, a step end at the
 * relay less its duration. A step that already carries a start keeps it, and a renet step without
 * a place is the machine's.
 */
export function stampedStep<E extends WireEvent>(event: E, nowMs: number = Date.now()): E {
  if (event.type !== 'step_start' && event.type !== 'step_done') return event;
  const place = event.place ?? DEFAULT_PLACE;
  if (typeof event.started_at_ms === 'number') return { ...event, place };
  const duration = event.type === 'step_done' ? (event.duration_ms ?? 0) : 0;
  return { ...event, place, started_at_ms: nowMs - duration };
}
