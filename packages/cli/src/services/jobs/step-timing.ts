/** How long the claims and the steps of a job took (run-job.ts). */

import { currentRequestContext } from '../core/request-context.js';

/** One timed piece of step work: a step's name, or `claim` for a claim exec. */
export interface StepTiming {
  name: string;
  duration_ms: number;
  startedAtMs: number;
}

/** The name a claim exec is timed under in the report's `timings`. */
export const CLAIM_TIMING = 'claim';

/** Run `fn`, recording its wall time under `name` in the report, even when it throws. */
export async function timed<T>(
  report: { timings?: StepTiming[] },
  name: string,
  fn: () => Promise<T>,
  onDone?: (timing: StepTiming) => void
): Promise<T> {
  const startedAtMs = Date.now();
  try {
    return await fn();
  } finally {
    const timing = { name, duration_ms: Date.now() - startedAtMs, startedAtMs };
    (report.timings ??= []).push(timing);
    onDone?.(timing);
  }
}

/** The name of the claim exec's leg in a served run's timing. */
const STEP_CLAIM_STEP = 'step_claim';

/**
 * Report one claim exec as the `step_claim` leg of the served run it belongs to (worklist
 * 3b7bc3fd: the claim after a `machine health` listing took over a second and no leg covered it).
 * Only the claim is reported: a step handler's time holds its own machine calls, whose legs the
 * run already shows. Outside a served dispatch there is no run to report to.
 */
export function reportClaimLeg(timing: StepTiming): void {
  currentRequestContext()?.onEvent?.({
    type: 'step_done',
    name: STEP_CLAIM_STEP,
    duration_ms: timing.duration_ms,
    started_at_ms: timing.startedAtMs,
    place: 'machine',
    ts: new Date(timing.startedAtMs + timing.duration_ms).toISOString(),
  });
}
