/**
 * Reading what a machine says about deleted repositories that it keeps for a week.
 *
 * An original is set aside for seven days when it is deleted. Only an `until` in the machine's answer proves that, and
 * only the machine's own list says what lies aside. Whatever is not said is an error here, never an "it is gone".
 */

import { t } from '../../i18n/index.js';
import { type CliExitError, stateMismatch } from '../../utils/cli-exit-error.js';
import { callFailed } from '../executor/busy.js';
import { getExecutor } from '../executor/executor-factory.js';
import { stripRelayPrefix } from '../executor/output-lines.js';
import { parseCapturedJson } from '../executor/renet-output.js';
import type { ExecuteResult } from '../executor/types.js';
import type {
  ArrivingCopy,
  CutStop,
  DeletedEntry,
  DeletedListAnswer,
  DeleteEndAnswer,
  DeleteKeepAnswer,
  DeleteRefusal,
  UndeleteAnswer,
} from './deleted-contract.js';
import { faultOf, MachineCallError, NOT_UNDERSTOOD } from './machine-words.js';

type Fields = Record<string, unknown>;

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Every JSON object that has a line of its own in what a machine said. */
export function objectsIn(output: string | undefined): Fields[] {
  return (output ?? '').split('\n').flatMap((line) => {
    const text = stripRelayPrefix(line).trim();
    if (!text.startsWith('{')) return [];
    try {
      const value: unknown = JSON.parse(text);
      return isFields(value) ? [value] : [];
    } catch {
      return [];
    }
  });
}

export const sameGuid = (a: unknown, b: string): boolean =>
  typeof a === 'string' && a.toLowerCase() === b.toLowerCase();

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));

/** The answer that proves the week of `guid`, or undefined: without an `until` for this very repository there is none. An answer is the last thing that a call says. */
export function readKeepAnswer(
  output: string | undefined,
  guid: string
): DeleteKeepAnswer | undefined {
  const found = objectsIn(output).findLast((o) => isTime(o.until) && sameGuid(o.guid, guid));
  return found as DeleteKeepAnswer | undefined;
}

/** What renet said of a delete at once: the end of a running week, or `{"name", "deleted", "now"}`. */
export function readNowAnswer(
  output: string | undefined
): DeleteEndAnswer | { name: string; deleted: true; now: true } | undefined {
  const found = objectsIn(output).findLast((o) => o.now === true);
  return found as DeleteEndAnswer | undefined;
}

/** What renet says it brought back, or undefined. */
export function readUndeleteAnswer(
  output: string | undefined,
  guid: string
): UndeleteAnswer | undefined {
  const found = objectsIn(output).findLast((o) => Array.isArray(o.needs) && sameGuid(o.guid, guid));
  return found as UndeleteAnswer | undefined;
}

/** The refusal in what a failed call left behind, or undefined when it failed in another way. */
export function readRefusal(
  result: Pick<ExecuteResult, 'stdout' | 'stderr' | 'error'>
): DeleteRefusal | undefined {
  const said = [result.stderr, result.stdout, result.error].flatMap(objectsIn);
  const found = said.find(
    (o) =>
      typeof o.code === 'string' &&
      typeof o.message === 'string' &&
      typeof o.guid === 'string' &&
      (typeof o.appStopped === 'boolean' || o.code === KEPT_AS_ANOTHER_NAME)
  );
  return found as DeleteRefusal | undefined;
}

/** The machine knows the repository as something else than this config: as an app and not as a fork, or the other way round. */
export const NOT_AS_EXPECTED = 'not_as_expected';

/** A promote has replaced these data, and the machine has them under another name. It comes without the facts of the week. */
export const KEPT_AS_ANOTHER_NAME = 'kept_as_another_name';

/** renet refuses the week for a copy. Whoever hears it may delete at once: this renet knows the difference. */
export const IS_A_COPY = 'is_a_copy';

/** renet's words for a function that it does not have. It says them before any work. */
const UNKNOWN_FUNCTION =
  /unknown function: repository_(?:delete_keep|delete_check|undelete|delete_end|deleted_list|move_finish|move_confirm|move_abandon|arriving_drop)\b/;

/** Whether a text of a failed call says that the machine's renet is older than the week. */
export function saysWeekUnknown(...texts: (string | undefined)[]): boolean {
  return texts.some((text) => text !== undefined && UNKNOWN_FUNCTION.test(text));
}

/** The refusal of a machine whose renet does not know the week. Nothing takes its place: an older delete is at once. */
export function weekUnknown(machine: string): CliExitError {
  return stateMismatch(t('commands.repo.delete.weekUnknown', { machine }), {
    next: {
      summary: t('commands.repo.delete.weekUnknownNext'),
      options: [
        {
          description: t('commands.repo.delete.weekUnknownSetup'),
          run: `rdc machine setup ${machine}`,
        },
      ],
    },
  });
}

interface ListOptions {
  debug?: boolean;
  asIs?: boolean;
  datastore?: string;
  /** An engine that does not know the list keeps none: answer with an empty list, `older`, instead of an error. */
  olderHasNone?: boolean;
  /** Asked about this one, the answer says in `lives` whether it is there and not deleted. */
  repository?: string;
}

/**
 * What lies aside on `machine`, in all of its datastores, and in the one at the mount `datastore` for certain. Throws when the machine does not answer or its renet is older.
 * With `asIs` no renet is brought. An answer with an `error` is not complete: it proves what it names, and never that something is not there.
 */
export async function listDeleted(
  machine: string,
  { debug, asIs, datastore, repository, olderHasNone }: ListOptions = {}
): Promise<DeletedListAnswer & { older?: true }> {
  const result = await getExecutor().execute({
    functionName: 'repository_deleted_list',
    machineName: machine,
    params: { ...(repository !== undefined && { repository }) },
    debug,
    captureOutput: true,
    probe: true,
    ...(asIs && { asIs }),
    ...(datastore !== undefined && { datastore }),
  });
  if (result.success) return readList(result.stdout);
  if (!saysWeekUnknown(result.error, result.stderr, result.stdout)) {
    const words = result.error ?? t('services.deletedWeek.noAnswer', { code: result.exitCode });
    throw result.busyWith
      ? callFailed(result, words)
      : new MachineCallError(words, faultOf(result, readRefusal(result)?.code));
  }
  if (olderHasNone) return { deleted: [], error: null, lives: null, older: true };
  throw weekUnknown(machine);
}

function readList(output: string | undefined): DeletedListAnswer {
  const said = parseCapturedJson<unknown>(output);
  if (!isFields(said) || !Array.isArray(said.deleted)) {
    throw new MachineCallError(t('services.deletedWeek.badAnswer'), NOT_UNDERSTOOD);
  }
  const error = typeof said.error === 'string' && said.error !== '' ? said.error : null;
  const lives = typeof said.lives === 'boolean' ? said.lives : null;
  return {
    deleted: said.deleted as DeletedEntry[],
    error,
    lives,
    ...(Array.isArray(said.arriving) && { arriving: said.arriving as ArrivingCopy[] }),
    ...(Array.isArray(said.stopped) && { stopped: said.stopped as CutStop[] }),
  };
}

/** What a delete would have answered of a disk that the list has. */
export function keptAnswerOf(entry: DeletedEntry): DeleteKeepAnswer {
  const until = entry.until ?? new Date().toISOString();
  return {
    ...entry,
    until,
    earliestEnd: entry.earliestEnd ?? until,
    sizeOnlyHere: null,
    freeBytes: null,
    alreadyAside: true,
    resumed: false,
  };
}

/** The entry of `guid` in a list. */
export function entryOf(list: DeletedListAnswer, guid: string): DeletedEntry | undefined {
  return list.deleted.find((entry) => sameGuid(entry.guid, guid));
}

/** The earliest time at which the week can really be over: the later one of the two times a machine names. */
export function earliestEnd({
  until,
  earliestEnd: end,
}: Pick<DeleteKeepAnswer, 'until' | 'earliestEnd'>): string {
  return isTime(end) && Date.parse(end) > Date.parse(until) ? end : until;
}
