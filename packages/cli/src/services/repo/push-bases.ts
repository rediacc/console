/**
 * The base copies of pushes: what a push to another machine keeps on both, so that the next one sends only the difference.
 *
 * None of them is an app. The machine lists them, and removes those that are named (renet's `repository_push_bases`).
 */

import { formatSizeBytes } from '@rediacc/shared/renet-contract';
import { t } from '../../i18n/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { callFailed } from '../executor/busy.js';
import { getExecutor } from '../executor/executor-factory.js';
import { parseCapturedJson } from '../executor/renet-output.js';
import { faultOf, MachineCallError, NOT_UNDERSTOOD } from './machine-words.js';

/** What a disk takes at most, and what only it has; null when nobody measured that. */
export interface BaseSize {
  bytes: number;
  frees: number | null;
}

/** One disk of the list. renet lists none that was ever opened there. */
export interface PushBase extends BaseSize {
  guid: string;
  /** The machine has a mark that says what it is. */
  noted: boolean;
  /** With a mark: `push`, or `move` for one that an open move still needs. */
  kind: string;
  /** With a mark: the GUID of the app. */
  app: string;
  since: string | null;
  /** Without a mark: the apps there whose disk header is the same one. */
  same_header: string[];
}

/** One datastore. With an `error` nothing was looked at there, and nothing was removed. */
export interface BaseStore {
  path: string;
  error: string;
  bases: PushBase[];
}

export interface BaseOrder extends BaseSize {
  guid: string;
  datastore: string;
  verdict: 'removed' | 'not_there' | 'is_app' | 'busy' | 'failed';
  text: string;
}

export interface PushBasesAnswer {
  /** The list is from before the removal. */
  datastores: BaseStore[];
  orders: BaseOrder[];
}

const UNKNOWN_FUNCTION = /unknown function: repository_push_bases\b/;

function readAnswer(output: string | undefined): PushBasesAnswer {
  const said = parseCapturedJson<Partial<PushBasesAnswer> | null>(output);
  if (!Array.isArray(said?.datastores)) {
    throw new MachineCallError(t('services.pushBases.badAnswer'), NOT_UNDERSTOOD);
  }
  return { datastores: said.datastores, orders: said.orders ?? [] };
}

/**
 * Ask every datastore of the machine, and remove what is named. Throws when the machine does not answer. With `asIs` no renet is
 * brought, for a caller that must change nothing.
 */
export async function askPushBases(
  machine: string,
  remove: readonly string[],
  { debug, asIs }: { debug?: boolean; asIs?: boolean } = {}
): Promise<PushBasesAnswer> {
  const result = await getExecutor().execute({
    functionName: 'repository_push_bases',
    machineName: machine,
    params: remove.length > 0 ? { remove: remove.join(',') } : {},
    captureOutput: true,
    quietSpinners: true,
    probe: true,
    ...(asIs && { asIs }),
    debug,
  });
  if (result.success) return readAnswer(result.stdout);
  const said = [result.error, result.stderr, result.stdout];
  if (said.some((text) => text !== undefined && UNKNOWN_FUNCTION.test(text))) {
    throw stateMismatch(t('services.pushBases.older', { machine }));
  }
  const words = result.error ?? `exit ${result.exitCode}`;
  throw result.busyWith ? callFailed(result, words) : new MachineCallError(words, faultOf(result));
}

/** The room that these give back: what only they have, or their whole size at most where that was not measured. */
export function roomOf(sizes: readonly BaseSize[]): string {
  const sum = (of: (one: BaseSize) => number) =>
    formatSizeBytes(sizes.reduce((n, one) => n + of(one), 0));
  return sizes.every(({ frees }) => frees !== null)
    ? t('services.pushBases.atLeast', { size: sum(({ frees }) => frees ?? 0) })
    : t('services.pushBases.upTo', { size: sum(({ bytes }) => bytes) });
}

/** Whether the disk is no base copy on that machine any more: it is gone, or somebody has opened it, and then it is an app. */
export function isSettled({ verdict }: BaseOrder, { datastores }: PushBasesAnswer): boolean {
  if (verdict === 'not_there') return datastores.every(({ error }) => error === '');
  return verdict === 'removed' || verdict === 'is_app';
}
