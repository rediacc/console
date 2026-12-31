/**
 * What rdc says of a machine that gave no good answer.
 *
 * The words of a machine can name a delete at once, so an AI does not get them. It hears what kind of fault it is, and with
 * `--debug` the words go to stderr for whoever reports it.
 */

import { t } from '../../i18n/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { debugEnabled } from '../../utils/debug.js';
import { namesAtHand } from '../../utils/names-at-hand.js';
import { ownArgs } from '../../utils/own-args.js';
import { plainWords } from '../core/foreign-text.js';
import { NOT_SAID } from '../core/outside-names.js';
import { areNamesHidden, currentRequestContext, writeStderr } from '../core/request-context.js';
import type { ExecuteResult } from '../executor/types.js';

/**
 * - `refused`: the machine said no, with a code.
 * - `notReached`: nobody knows what the machine would say. A second try can go well.
 * - `inRdc`: the call ended in rdc, and the machine was not asked.
 * - `notUnderstood`: it answered, and rdc cannot read a yes or a no in it.
 */
export type Fault =
  | { kind: 'refused'; code: string; retry: boolean }
  | { kind: 'notReached' | 'inRdc' | 'notUnderstood' };

export const NOT_UNDERSTOOD: Fault = { kind: 'notUnderstood' };

/** ssh's own exit code for a connection that broke. */
const CONNECTION_LOST = 255;
const BUSY = 'busy';

/** The kind of a call without a good answer. `code`: that of the refusal in it, where one was found. */
export function faultOf(result: ExecuteResult, code?: string): Fault {
  if (result.neverSent) return { kind: 'inRdc' };
  if (code !== undefined || result.busyWith) {
    return { kind: 'refused', code: code ?? BUSY, retry: result.busyWith !== undefined };
  }
  const isLost = result.connectTarget !== undefined || result.exitCode === CONNECTION_LOST;
  return isLost ? { kind: 'notReached' } : NOT_UNDERSTOOD;
}

/** A failed call as an error that still knows its kind. */
export class MachineCallError extends Error {
  constructor(
    message: string,
    readonly fault: Fault
  ) {
    super(message);
    this.name = 'MachineCallError';
  }
}

/** The kind of what a call has thrown. An error without a kind of its own comes from rdc. */
export function faultIn(error: unknown): Fault {
  if (error instanceof MachineCallError) return error.fault;
  if (error instanceof CliExitError) {
    return { kind: 'refused', code: error.code, retry: error.retryable === true };
  }
  return { kind: 'inRdc' };
}

/** Whether the same command can go well a little later. */
export const mayGoWellLater = (fault: Fault): boolean =>
  fault.kind === 'notReached' || (fault.kind === 'refused' && fault.retry);

const KINDS: Record<Fault['kind'], (code: string) => string> = {
  refused: (code) => t('services.machineFault.refused', { code }),
  notReached: () => t('services.machineFault.notReached'),
  inRdc: () => t('services.machineFault.inRdc'),
  notUnderstood: () => t('services.machineFault.notUnderstood'),
};

const isDebugAsked = (): boolean =>
  debugEnabled() || (currentRequestContext() === undefined && ownArgs().includes('--debug'));

/** Whether the one who asks may read the words of a machine as they are: a person whose connection has no limits. */
export const readsTheWords = (): boolean => !isAiAsking() && !areNamesHidden();

/**
 * Words of a machine for a sentence of rdc, with the names of this config. An AI gets the kind of the fault, or hears that there are some.
 * A connection with limits hears that they are not given to it: they can name an app that nothing else in the answer names.
 */
export function machineWords(words: string, fault?: Fault): string {
  if (!isAiAsking()) return areNamesHidden() ? NOT_SAID : namesAtHand(words);
  if (isDebugAsked()) writeStderr(`[DEBUG] ${plainWords(words)}\n`);
  if (!fault) return t('commands.repo.delete.wordsForPerson');
  return KINDS[fault.kind]('code' in fault ? fault.code : '');
}
