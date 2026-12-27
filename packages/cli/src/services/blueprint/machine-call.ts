/** One call to the engine of a machine, whose output stays inside: a program may print a password. */

import { getExecutor } from '../executor/executor-factory.js';

/** Longer than the hour an up() may take, so no call comes back as a ticket. */
const WAIT_MS = 65 * 60_000;

/** A call that did not do its work. It names the function and a code, never what was printed. */
export class MachineCallError extends Error {
  override name = 'MachineCallError';
  constructor(
    what: string,
    readonly errorCode?: string
  ) {
    super(`The call did not succeed: ${what}`);
  }
}

/**
 * One job on the machine, followed to its end. No change of the config stands behind it, so it runs as a probe: it never becomes the result a served command answers with, and the output of an app stays here.
 */
export async function call(
  functionName: string,
  machineName: string,
  params: Record<string, unknown>
): Promise<string> {
  const result = await getExecutor().execute({
    functionName,
    machineName,
    params,
    captureOutput: true,
    quietSpinners: true,
    attachWindowMs: WAIT_MS,
    probe: true,
  });
  if (!result.success || result.state === 'running') {
    throw new MachineCallError(functionName, result.errorCode);
  }
  return result.stdout ?? '';
}
