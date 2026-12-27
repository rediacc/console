/** Waiting for an app that starts. */

import type { PlannedProgram } from './install-plan.js';
import type { InstallDeps } from './install-types.js';

const POLL_MS = 10_000;
const SPARE_SECONDS = 60;

/** All time limits together: a chain of programs that wait for each other is never slower. */
export const startLimitSeconds = (programs: readonly PlannedProgram[]): number =>
  programs.reduce((sum, program) => sum + program.startSeconds, SPARE_SECONDS);

/** Asks again until the answer is yes or the time is over. */
export async function waitFor(
  isReady: () => Promise<boolean>,
  limitSeconds: number,
  { now, sleep }: InstallDeps['clock']
): Promise<boolean> {
  const end = now() + limitSeconds * 1000;
  for (;;) {
    if (await isReady()) return true;
    if (now() >= end) return false;
    await sleep(POLL_MS);
  }
}
