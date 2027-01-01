/**
 * What an app has written, and what the engine itself says of a call.
 *
 * An app can write any line: a refusal, a licence error, a step. The engine marks no line of an app, so nothing is decided by the
 * text of a call that runs a program of an app, except by what stands where only the engine writes.
 */

import type { ExecuteResult } from './types.js';

const FUNCTIONS_WITH_APP_TEXT: ReadonlySet<string> = new Set([
  'container_logs',
  'repository_logs',
  'container_exec',
  'repository_exec',
]);

/**
 * They run functions of a Rediaccfile, and what these write comes among the lines of the engine. `repository_install` is not among
 * them: it learns in the middle of its work that the copy has no licence, and its text is the only place that says so. What a text
 * could bring about there is a licence for the very app that is installed, and one more start.
 */
const FUNCTIONS_WITH_HOOKS: ReadonlySet<string> = new Set([
  'backup_snapshot',
  'repository_delete',
  'repository_down',
  'repository_down_all',
  'repository_health',
  'repository_migrate',
  'repository_repair',
  'repository_up',
  'repository_up_all',
]);

/** Whether the answer of this function is what an app has written. */
export const hasAppText = (functionName: string | undefined): boolean =>
  functionName !== undefined && FUNCTIONS_WITH_APP_TEXT.has(functionName);

const runsProgramOfApp = (functionName: string): boolean =>
  hasAppText(functionName) || FUNCTIONS_WITH_HOOKS.has(functionName);

/** Behind these the engine repeats the last line of the program that it ran. */
const LINE_OF_PROGRAM = /(^|\n)(command failed|renet exited with code \d+):[\s\S]*$/;

/** The error of a failed call without the line of a program that it repeats. */
export const ownError = (error: string | undefined): string | undefined =>
  error?.replace(LINE_OF_PROGRAM, '$1$2');

/** The lines of a text output that the engine has written itself: before each line of the program stands the name of the function. */
export const ownLines = (text: string, functionName: string): string =>
  text
    .split('\n')
    .filter((line) => !line.startsWith(`[${functionName}] `))
    .join('\n');

/**
 * A failed call as it may be searched for a refusal, a licence error or what has the app. Of a call that ran a program of an app
 * that is the error alone, without the line of the program that it repeats.
 */
export function wordsOfRenet(
  result: ExecuteResult,
  functionName: string
): Pick<ExecuteResult, 'success' | 'error' | 'stderr' | 'stdout'> {
  if (!runsProgramOfApp(functionName)) return result;
  return { success: result.success, error: ownError(result.error) };
}

/** The line of an app in the text output, where the name of the function stands before it. That one name is taken off. */
export function appLineInText(line: string, functionName: string): string | undefined {
  const prefix = `[${functionName}] `;
  return hasAppText(functionName) && line.startsWith(prefix)
    ? line.slice(prefix.length)
    : undefined;
}
