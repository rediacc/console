/**
 * Waiting for a machine that went away in the middle of something, and that alone knows how far it has come.
 *
 * A command waits in the process that somebody started, with a terminal or without one. A served call, one of an AI over MCP and one
 * in the background have a caller with a clock of its own, and answer at once.
 */

import { CliExitError } from '../../utils/cli-exit-error.js';
import { currentRequestContext } from '../core/request-context.js';
import { isBackgroundRequested } from '../executor/executor-factory.js';
import { clientKindFromEnv } from '../jobs/attach.js';
import { MachineCallError, mayGoWellLater, NOT_UNDERSTOOD } from './machine-words.js';

/** A restart of a large server takes ten minutes and more. */
const LIMIT_MS = 15 * 60_000;
const PAUSE_MS = 10_000;

export const LIMIT_MINUTES = LIMIT_MS / 60_000;

interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}

const liveClock: Clock = {
  now: Date.now,
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
let clock = liveClock;

/** Test seam; no argument restores the real clock. */
export function setWaitClock(next: Clock = liveClock): void {
  clock = next;
}

export const clockNow = (): number => clock.now();

export const mayWait = (): boolean =>
  currentRequestContext() === undefined &&
  !isBackgroundRequested() &&
  clientKindFromEnv() === 'rdc';

/** One try: what was found out, or the machine that has not said it, with the reason. */
export type Try<T> = { found: T } | { silent: string; reason: string };
/** `ended`: the time was over, or a person pressed Ctrl-C. */
export type Waited<T> = { found: T } | { ended: 'time' | 'person'; silent: string; reason: string };

/** The reason of an error that can pass by itself. Any other one is thrown again. */
export function passing(error: unknown): string {
  if (error instanceof CliExitError && error.retryable !== true) throw error;
  // An answer that cannot be read is no refusal, and neither is a connection that did not come up.
  if (
    error instanceof MachineCallError &&
    error.fault.kind !== NOT_UNDERSTOOD.kind &&
    !mayGoWellLater(error.fault)
  ) {
    throw error;
  }
  return error instanceof Error ? error.message : String(error);
}

function onCtrlC(): { pressed: Promise<'person'>; dispose: () => void } {
  let dispose = () => {};
  const pressed = new Promise<'person'>((resolve) => {
    const fire = () => resolve('person');
    process.once('SIGINT', fire);
    dispose = () => void process.removeListener('SIGINT', fire);
  });
  return { pressed, dispose };
}

/**
 * Try until something is found out, the time is over, or Ctrl-C. `onSilence` is called once for each name that is waited for.
 * A single try is never cut short, however long it takes. Without {@link mayWait} there is one.
 */
export async function tryUntilFound<T>(
  once: () => Promise<Try<T>>,
  onSilence: (silent: string, reason: string) => void
): Promise<Waited<T>> {
  const until = clock.now() + (mayWait() ? LIMIT_MS : 0);
  const said = new Set<string>();
  const ctrlC = onCtrlC();
  const unlessStopped = <R>(work: Promise<R>) => Promise.race([work, ctrlC.pressed]);
  let last = { silent: '-', reason: '-' };
  try {
    let tried = await unlessStopped(once());
    while (tried !== 'person' && !('found' in tried)) {
      last = tried;
      if (clock.now() >= until) return { ended: 'time', ...last };
      if (!said.has(last.silent)) onSilence(last.silent, last.reason);
      said.add(last.silent);
      const pause = clock.sleep(PAUSE_MS).then(() => undefined);
      tried = (await unlessStopped(pause)) ?? (await unlessStopped(once()));
    }
    return tried === 'person' ? { ended: 'person', ...last } : tried;
  } finally {
    ctrlC.dispose();
  }
}
