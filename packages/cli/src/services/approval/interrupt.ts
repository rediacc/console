/** Ctrl-C while a person is waited for: the open request is taken back, so that it does not count against its person any longer. */

import { currentRequestContext } from '../core/request-context.js';

/** How long the end of the command waits for the account server to take a request back. */
export const WITHDRAW_MAX_MS = 2_000;

/**
 * `wait`, with Ctrl-C calling `withdraw` first and then ending rdc by the same signal, as it does without this. A second Ctrl-C ends
 * it at once. Whatever the wait answers after the first one is left alone: nothing runs on an approval that was taken back.
 * Inside a command service the signal belongs to the service.
 */
export async function withdrawnOnInterrupt<T>(
  withdraw: () => Promise<unknown>,
  wait: () => Promise<T>
): Promise<T> {
  if (currentRequestContext()) return wait();
  let interrupted = false;
  const onCtrlC = () => {
    interrupted = true;
    const late = new Promise((resolve) => setTimeout(resolve, WITHDRAW_MAX_MS));
    const done = withdraw().catch(() => undefined);
    void Promise.race([done, late]).then(() => process.kill(process.pid, 'SIGINT'));
  };
  process.once('SIGINT', onCtrlC);
  try {
    return await wait();
  } finally {
    process.removeListener('SIGINT', onCtrlC);
    if (interrupted) await new Promise(() => {});
  }
}
