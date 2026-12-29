/** What a request hears of a machine call that failed. */

import { omitKey } from '@rediacc/shared/utils/omit-key';
import { isRenetFlagUnsupported, isRenetFunctionUnknown } from './job-client.js';
import type { ExecuteOptions, ExecuteResult } from './types.js';

const ENDED = 'renet exited with code ';
const endedWith = ({ exitCode }: ExecuteResult): string => `${ENDED}${exitCode}`;

/** Whether the machine ran the call, so that the words of the failure are its own and none of rdc. */
const hasMachineWords = ({ jobId, error, stderr }: ExecuteResult): boolean =>
  jobId !== undefined || !!stderr || error?.startsWith(ENDED) === true;

/** An old renet says which word it does not know, and commands go another way by that. */
const isOldRenet = (words: string): boolean =>
  isRenetFlagUnsupported(words) || isRenetFunctionUnknown(words);

/**
 * A failed call as a connection with limits hears it. A call for one app says why it failed, and one for the whole machine
 * gives its exit code.
 */
export function failureWithinLimits(
  result: ExecuteResult,
  { params }: Pick<ExecuteOptions, 'params'>
): ExecuteResult {
  if (result.success || params?.repository !== undefined || !hasMachineWords(result)) return result;
  if (isOldRenet(`${result.error}\n${result.stderr}`)) return result;
  const rest = omitKey(omitKey(result, 'stderr'), 'errorGuidance');
  return { ...rest, error: endedWith(result), withheld: true };
}
