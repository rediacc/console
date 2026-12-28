/**
 * The steps that rdc itself does around a call on a machine (config, connect, software, check, license, the run), told while
 * they happen. They were recorded with the result and reached a console in one burst when all was over, so a card said for
 * 36 seconds that it prepares the answer (operator, 2026-12-28). A command in a terminal has its spinners and tells nothing here.
 */
import { currentRequestContext } from '../core/request-context.js';
import type { ExecuteResult } from './types.js';

/** One executor-side step of a call, as `ExecuteResult.cliSteps` keeps it. */
export type CliStep = NonNullable<ExecuteResult['cliSteps']>[number];

/** The machine leg of a call whose renet run streamed no step of its own. */
export const RENET_RUN_STEP = 'renet_run';

/** Who hears of the steps of a served command (serve/live-step-events.ts). */
export interface StepListener {
  begins: (name: string, startedAtMs: number) => void;
  ends: (step: CliStep) => void;
}

/** A step begins now, or began at `startedAtMs`; the instant goes into its record. */
export function beginStep(name: string, startedAtMs = Date.now()): number {
  currentRequestContext()?.steps?.begins(name, startedAtMs);
  return startedAtMs;
}

/** Keep a step that began at `startedAtMs` and ends now. */
export function keepStep(
  steps: CliStep[],
  name: string,
  startedAtMs: number,
  detail?: string
): void {
  const step = {
    name,
    duration_ms: Date.now() - startedAtMs,
    startedAtMs,
    ...(detail === undefined ? {} : { detail }),
  };
  steps.push(step);
  currentRequestContext()?.steps?.ends(step);
}
