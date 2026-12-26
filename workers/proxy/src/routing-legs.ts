/**
 * The routing legs the proxy Worker hands the executor (operator report 2026-12-01: a console run
 * showed renet time only): how long this Worker held the request, and of that how long the
 * executor pin took, which is a cold start when it started a container. The executor reports them
 * as the run's `routing` and `executor_start` steps (packages/cli request-timing.ts).
 */

/** Milliseconds the routing service held the request before it reached the executor (packages/cli request-timing.ts). */
export const LEG_ROUTING_HEADER = 'x-rediacc-leg-routing-ms';
/** Of the routing leg, the milliseconds the executor pin took: a cold start when it started a container. */
export const LEG_START_HEADER = 'x-rediacc-leg-start-ms';

/**
 * `request` with the routing legs measured from this Worker's receipt (operator report 2026-12-01: a
 * console run showed renet time only); a caller's own values never survive, and
 * neither does its signal: a caller who leaves must not cut a command that runs.
 */
export function withRoutingLegs(
  request: Request,
  receivedAt: number,
  pinMs: number,
  now: number = Date.now()
): Request {
  const headers = new Headers(request.headers);
  headers.set(LEG_ROUTING_HEADER, String(Math.max(0, Math.round(now - receivedAt))));
  headers.set(LEG_START_HEADER, String(Math.max(0, Math.round(pinMs))));
  return new Request(request, { headers, signal: null });
}
