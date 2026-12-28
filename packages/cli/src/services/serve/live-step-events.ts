/**
 * The executor's own steps of a served command as events, each when it begins and when it ends, so that a console shows
 * where a run is. What was told live is not told again from the result ({@link LiveStepEvents.rest}).
 */

import { type CliStep, RENET_RUN_STEP, type StepListener } from '../executor/live-steps.js';
import type { RenetEvent } from '../executor/types.js';

/** Where an executor-side step of a call spends its time; a step not named here is the executor's. */
const CLI_STEP_PLACES: Readonly<Record<string, NonNullable<RenetEvent['place']>>> = {
  ssh_connect: 'network',
  renet_provision: 'network',
  machine_verify: 'machine',
  // The machine time of a renet run that streamed no step of its own (live-steps.ts).
  [RENET_RUN_STEP]: 'machine',
};
const DEFAULT_STEP_PLACE: NonNullable<RenetEvent['place']> = 'executor';

const placeOf = (name: string) => CLI_STEP_PLACES[name] ?? DEFAULT_STEP_PLACE;

function doneEvent(name: string, startedAtMs: number, durationMs: number): RenetEvent {
  return {
    type: 'step_done',
    name,
    duration_ms: durationMs,
    started_at_ms: startedAtMs,
    place: placeOf(name),
    ts: new Date(startedAtMs + durationMs).toISOString(),
  };
}

const keyOf = (name: string, startedAtMs: number) => `${name} ${startedAtMs}`;

/** The machine has this long to name a step of its own before its whole run is told as one. */
export const OWN_STEP_WITHIN_MS = 700;

export class LiveStepEvents implements StepListener {
  private readonly told = new Set<string>();
  /** The run on the machine that has named no step yet, and since when it is told as one. */
  private run:
    | { startedAtMs: number; timer: ReturnType<typeof setTimeout>; isTold: boolean }
    | undefined;

  constructor(private readonly emit: (event: RenetEvent) => void) {}

  begins(name: string, startedAtMs: number): void {
    if (name !== RENET_RUN_STEP) {
      this.tellBegin(name, startedAtMs);
      return;
    }
    this.dropRun();
    const timer = setTimeout(() => {
      if (!this.run) return;
      this.run.isTold = true;
      this.tellBegin(name, startedAtMs);
    }, OWN_STEP_WITHIN_MS);
    timer.unref();
    this.run = { startedAtMs, timer, isTold: false };
  }

  ends({ name, startedAtMs, duration_ms: durationMs }: CliStep): void {
    if (startedAtMs === undefined) return;
    if (name === RENET_RUN_STEP) this.dropRun();
    this.tellEnd(name, startedAtMs, durationMs);
  }

  /** The machine tells a step of its own: what came before it was its way there. */
  machineStep(): void {
    const { run } = this;
    this.dropRun();
    if (run?.isTold) this.tellEnd(RENET_RUN_STEP, run.startedAtMs, Date.now() - run.startedAtMs);
  }

  /** The steps of a result that nobody has told: those of an executor that keeps them to itself. */
  rest(steps: readonly CliStep[] | undefined = []): RenetEvent[] {
    this.dropRun();
    return steps.flatMap(({ name, startedAtMs, duration_ms: durationMs }) =>
      typeof startedAtMs === 'number' && !this.told.has(keyOf(name, startedAtMs))
        ? [doneEvent(name, startedAtMs, durationMs)]
        : []
    );
  }

  private dropRun(): void {
    clearTimeout(this.run?.timer);
    this.run = undefined;
  }

  private tellBegin(name: string, startedAtMs: number): void {
    const ts = new Date(startedAtMs).toISOString();
    this.emit({ type: 'step_start', name, started_at_ms: startedAtMs, place: placeOf(name), ts });
  }

  private tellEnd(name: string, startedAtMs: number, durationMs: number): void {
    this.told.add(keyOf(name, startedAtMs));
    this.emit(doneEvent(name, startedAtMs, durationMs));
  }
}
