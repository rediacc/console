/**
 * File names and lines of files that a command lists. A script needs the name of the real file, so into a pipe or a file every byte
 * goes out as it is. On a terminal a person reads them, and they are cleaned as every other text of a machine is.
 */

import { programLines } from './foreign-text.js';
import { isMachineReadable } from './output-format.js';
import { currentRequestContext, writeStdout } from './request-context.js';

/** Whether stdout is the terminal of a person. The executor that serves a request writes for somebody else, who decides it there. */
const isReadHere = (): boolean =>
  process.stdout.isTTY === true && !currentRequestContext() && !isMachineReadable();

export function writeNames(text: string): void {
  writeStdout(isReadHere() ? programLines(text) : text);
}
