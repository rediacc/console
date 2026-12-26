/** A question counts as answered only while the person can see it. */

import { t } from '../i18n/index.js';
import { closedOutputSignal, type OutputStream } from '../services/core/closed-output.js';
import { ERROR_CODES } from '../types/errors.js';
import { CliExitError } from './cli-exit-error.js';

function notSeen(): CliExitError {
  return new CliExitError(ERROR_CODES.VALIDATION_ERROR, t('errors.questionNotSeen'));
}

/**
 * Ask on the stream `shown`, and refuse when that one has no reader: before the question, while it waits, or by the time the answer is in.
 * `ask` gets the signal that takes the question back.
 */
export async function askWhileSeen<T>(
  shown: OutputStream,
  ask: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const signal = closedOutputSignal(shown);
  if (signal.aborted) throw notSeen();
  let stopWaiting: () => void = () => undefined;
  const unseen = new Promise<never>((_resolve, reject) => {
    stopWaiting = () => reject(notSeen());
    signal.addEventListener('abort', stopWaiting, { once: true });
  });
  try {
    const answer = await Promise.race([ask(signal), unseen]);
    // The last write of the question reports a closed output one turn of the event loop later.
    await new Promise((resolve) => setImmediate(resolve));
    if (signal.aborted) throw notSeen();
    return answer;
  } finally {
    signal.removeEventListener('abort', stopWaiting);
  }
}

/**
 * Put questions with inquirer on the stream `shown` while they can be seen there. inquirer pulls in rxjs and the whole prompt graph, so it is loaded
 * only here, when a question is really put; the module loader caches it for the next one.
 */
export async function promptWhileSeen<Answers>(
  questions: Record<string, unknown>[],
  shown: OutputStream = 'stdout'
): Promise<Answers> {
  const { createPromptModule } = await import('inquirer');
  return askWhileSeen(shown, (signal) => {
    // inquirer reads `signal` from these options; its types name only the streams.
    const options: Parameters<typeof createPromptModule>[0] & { signal: AbortSignal } = {
      output: process[shown],
      signal,
    };
    const prompt = createPromptModule(options) as unknown as (
      questions: Record<string, unknown>[]
    ) => Promise<Answers>;
    return prompt(questions);
  });
}
