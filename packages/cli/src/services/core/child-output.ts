/**
 * The output of a child process that shows its own progress (docker, a build, a package manager).
 *
 * On a terminal the child writes there itself. Into a pipe it must not: when the reader goes, the system would end the
 * child in the middle of its work. rdc reads the child's output instead and passes it on, so only the printing stops.
 */

import type { ChildProcess } from 'node:child_process';
import { currentRequestContext, writeStderr, writeStdout } from './request-context.js';

type OutputStream = 'stdout' | 'stderr';

/** The stdio entry of a child whose output belongs on `stream`. Inside a dispatch it belongs to the request, never to the server's own terminal. */
export function childOutput(stream: OutputStream): number | 'pipe' {
  if (currentRequestContext() || process[stream].isTTY !== true) return 'pipe';
  return stream === 'stdout' ? 1 : 2;
}

/** Pass on what a child started with {@link childOutput} prints; `stdout` names where its stdout belongs. */
export function passOnOutput(child: ChildProcess, stdout: OutputStream = 'stdout'): void {
  child.stdout?.on('data', stdout === 'stdout' ? writeStdout : writeStderr);
  child.stderr?.on('data', writeStderr);
}
