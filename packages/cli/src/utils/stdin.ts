import { currentRequestContext } from '../services/core/request-context.js';

/**
 * Read all of stdin as UTF-8, minus one trailing newline (the one `echo`,
 * `printf '%s\n'` or `cat` adds); internal newlines are kept. The read path
 * for a value passed as `-`, which keeps a secret off argv and out of the
 * process list.
 */
export async function readStdinValue(): Promise<string> {
  // A served command has no stdin of its caller: the executor's own would block the request or hand over whatever the daemon was started with.
  if (currentRequestContext()) {
    throw new Error(
      'A value passed as "-" is read from stdin, which a command run through the executor does not have. Pass the value itself.'
    );
  }
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : (chunk as Buffer));
  }
  return Buffer.concat(chunks).toString('utf-8').replace(/\n$/, '');
}
