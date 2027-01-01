/**
 * The way back of a deleted original whose disk a machine still keeps (`rdc repo undelete`), as far as the machine and the
 * config go. The config entry comes first, since the machine needs the disk key for its search; it goes back into the archive
 * when the machine refuses. A machine that did not answer may have done it, so it is asked again before anything is undone.
 */

import type { Placement } from '@rediacc/shared/config-schema';
import { type AsideFields, withAside } from '@rediacc/shared/config-slices';
import { t } from '../../i18n/index.js';
import type { ArchivedRepository } from '../../types/index.js';
import { CliExitError, stateMismatch } from '../../utils/cli-exit-error.js';
import { namedDatastoreMount } from '../cluster/cluster-target.js';
import { configService } from '../config/config-resources.js';
import { isKnownFork } from '../config/grand-tag.js';
import {
  allocateNetworkIdWithFloor,
  recordNetworkId,
  targetFloor,
} from '../config/network-id-discovery.js';
import { outputService } from '../core/output.js';
import { getExecutor } from '../executor/executor-factory.js';
import type { ExecuteResult } from '../executor/types.js';
import type { DeleteRefusal, UndeleteAnswer } from './deleted-contract.js';
import { refusalSentence } from './deleted-refusal.js';
import {
  entryOf,
  listDeleted,
  readRefusal,
  readUndeleteAnswer,
  sameGuid,
  saysWeekUnknown,
  weekUnknown,
} from './deleted-week.js';
import type { Left } from './family-apart.js';
import { LIMIT_MINUTES, mayWait, passing, type Try, tryUntilFound } from './machine-again.js';
import { faultOf, machineWords } from './machine-words.js';

/** What comes back, and where it lies. */
export interface Returning {
  guid: string;
  /** The name it gets, as a key of the config. */
  name: string;
  machine: string;
  datastore?: string;
  /** Its archived record; undefined when the config still has the live entry. */
  record?: ArchivedRepository;
  /** The config has it at the place it was moved to, and that place has nothing that could run. */
  movesBack?: true;
  /** It was given another name with `--as`. */
  isRenamed: boolean;
  debug?: boolean;
  /** What was said of the others before the question. One object for all copies of this one. */
  told?: { left?: Left };
}

export type UndeleteOutcome =
  | { is: 'back'; answer: UndeleteAnswer }
  /** The machine had it back already, and only the config entry was missing. */
  | { is: 'was back' }
  | { is: 'refused'; refusal: DeleteRefusal }
  | { is: 'failed'; result: ExecuteResult };

const asideOf = ({ record, machine, datastore }: Returning): AsideFields => ({
  asideUntil: record?.asideUntil ?? record?.deletedAt ?? new Date().toISOString(),
  asideOn: machine,
  ...(datastore !== undefined && { asideIn: datastore }),
});

/** An entry that is live again before the machine has agreed, and the record that it was. */
interface Restored {
  key: string;
  record: ArchivedRepository;
}

/** The entry of the config, live again under its name. Where it is, is written once the machine has it back. */
async function restoreEntry(returning: Returning): Promise<Restored | undefined> {
  const { record, machine, name, guid } = returning;
  if (!record) return undefined;
  // Read again: between two calls the archive can have changed.
  const own =
    (await configService.listArchivedRepositories()).find(
      (r) =>
        sameGuid(r.repositoryGuid, guid) &&
        (r.asideOn === machine || r.deletedAt === record.deletedAt)
    ) ?? record;
  const key = await configService.restoreArchivedRepository(guid, name, own.deletedAt, true);
  return { key, record: own.asideOn === undefined ? withAside(own, asideOf(returning)) : own };
}

/** Where a disk lies, as the config says it: in a named datastore that this machine has, or on the machine. */
async function placeOf({ machine, datastore }: Returning): Promise<Placement> {
  const stores = (await configService.getCurrent())?.state?.datastores ?? {};
  const named = Object.entries(stores).find(
    ([name, { attachedTo }]) => attachedTo === machine && namedDatastoreMount(name) === datastore
  );
  return named ? { datastore: named[0] } : { machine };
}

/**
 * The config has a family at one place, that of its app. So an app that comes back always sets it, and a fork only when it is
 * alone. The archived record of the disk goes: it is in use again.
 */
async function placeHere(returning: Returning): Promise<void> {
  const { guid, machine } = returning;
  const all = await configService.listRepositories();
  const own = all.find(({ config }) => sameGuid(config.repositoryGuid, guid));
  if (own) {
    const family = own.name.split(':')[0];
    const isAlone = all.every((one) => one === own || one.name.split(':')[0] !== family);
    if (isAlone || !isKnownFork(own.config)) {
      await configService.setRepositoryPlacement(family, await placeOf(returning));
    }
  }
  await configService.setArchivedAside([{ guid, machine }]);
}

/**
 * What the machine says of it now: back, still kept, or unknown. A machine that went away in the middle is waited for: only its
 * word says whether the entry of the config is right.
 */
async function lookAgain(returning: Returning): Promise<'back' | 'kept' | 'unknown'> {
  const { guid, name, machine, datastore } = returning;
  const look = async (): Promise<Try<'back' | 'kept' | 'unknown'>> => {
    try {
      const list = await listDeleted(machine, { repository: guid, datastore });
      if (entryOf(list, guid) && !list.lives) return { found: 'kept' };
      if (list.lives === null) {
        return { silent: machine, reason: list.error ?? t('services.move.noWord') };
      }
      return { found: list.lives ? 'back' : 'unknown' };
    } catch (error) {
      return { silent: machine, reason: passing(error) };
    }
  };
  try {
    const waited = await tryUntilFound(look, (_, reason) => {
      const command = `rdc repo undelete ${guid}@${machine}`;
      const about = { name, machine, minutes: LIMIT_MINUTES, command };
      outputService.warn(
        t('commands.repo.undelete.waiting', { ...about, reason: machineWords(reason) })
      );
    });
    return 'found' in waited ? waited.found : 'unknown';
  } catch {
    return 'unknown';
  }
}

async function callMachine(
  returning: Returning,
  spare: number,
  althoughMoved: boolean
): Promise<ExecuteResult> {
  const { guid, name, machine, datastore, isRenamed, debug } = returning;
  return await getExecutor().execute({
    functionName: 'repository_undelete',
    machineName: machine,
    ...(datastore !== undefined && { datastore }),
    params: {
      repository: guid,
      new_network_id: spare,
      ...(isRenamed && { as: name }),
      ...(althoughMoved && { although_moved: true }),
    },
    label: name,
    captureOutput: true,
    // The answer decides about the config entry, so `--background` leaves it attached.
    probe: true,
    debug,
  });
}

/** Whether the machine has said something, yes or no. A job that was cut off has not. */
const hasAnswer = (result: ExecuteResult): boolean =>
  result.success ||
  result.neverSent === true ||
  result.busyWith !== undefined ||
  readRefusal(result) !== undefined ||
  saysWeekUnknown(result.error, result.stderr, result.stdout);

/**
 * The call, and the same one once more when its answer was lost and the disk is still kept: with the same values the machine goes on
 * from where it was cut.
 */
async function callUntilSaid(
  returning: Returning,
  spare: number,
  althoughMoved: boolean
): Promise<ExecuteResult> {
  const call = () => callMachine(returning, spare, althoughMoved);
  if (!mayWait()) return await call();
  const first = await call().catch((error: unknown) => {
    if (error instanceof CliExitError) throw error;
    return undefined;
  });
  if (first && hasAnswer(first)) return first;
  const now = await lookAgain(returning);
  return now === 'kept' || !first ? await call() : first;
}

/** What the machine said, for a sentence of rdc. Its own words can name a delete at once, so an AI does not get them. */
function wordsOf({ name, machine }: Returning, result: ExecuteResult): string {
  const refusal = readRefusal(result);
  const said = refusal && refusalSentence(refusal, name, machine);
  if (said) return said;
  return machineWords(refusal?.message ?? result.error ?? '-', faultOf(result, refusal?.code));
}

/**
 * After a call without a good answer: true when it is back all the same, else the config is as it was before. When that cannot be
 * saved, the entry stays live although the disk lies aside, so this is said together with what the machine had `said`.
 */
async function undoUnlessBack(
  returning: Returning,
  restored: Restored | undefined,
  said: string
): Promise<boolean> {
  if ((await lookAgain(returning)) === 'back') return true;
  if (!restored) return false;
  try {
    await configService.undoRestore(restored.record);
  } catch (error) {
    const { guid, machine } = returning;
    const reason = error instanceof Error ? error.message : String(error);
    const command = `rdc repo undelete ${guid}@${machine}`;
    throw stateMismatch(
      t('commands.repo.undelete.notUndone', { name: restored.key, machine, said, reason, command })
    );
  }
  return false;
}

/** Whether it is back, by the answer or by a second look, with what the config then has to know. */
async function backOf(
  returning: Returning,
  restored: Restored | undefined,
  result: ExecuteResult
): Promise<UndeleteOutcome | undefined> {
  const answer = result.success ? readUndeleteAnswer(result.stdout, returning.guid) : undefined;
  if (!answer && !(await undoUnlessBack(returning, restored, wordsOf(returning, result)))) {
    return undefined;
  }
  await placeHere(returning);
  if (!answer) return { is: 'was back' };
  if (answer.networkId.new !== null) {
    await recordNetworkId(restored?.key ?? returning.name, answer.networkId.new);
  }
  return { is: 'back', answer };
}

/** Bring it back on the machine and in the config, or leave both as they were. `althoughMoved`: a person has said so. */
export async function bringBack(
  returning: Returning,
  althoughMoved = false
): Promise<UndeleteOutcome> {
  // Only taken when another repository has its old number by now. Asked first: a machine that is silent leaves the config as it is.
  const spare = await allocateNetworkIdWithFloor(await targetFloor({ machine: returning.machine }));
  const restored = await restoreEntry(returning);
  let result: ExecuteResult;
  try {
    result = await callUntilSaid(returning, spare, althoughMoved);
  } catch (error) {
    await undoUnlessBack(
      returning,
      restored,
      error instanceof Error ? error.message : String(error)
    );
    throw error;
  }
  const back = await backOf(returning, restored, result);
  if (back) return back;
  if (saysWeekUnknown(result.error, result.stderr, result.stdout)) {
    throw weekUnknown(returning.machine);
  }
  const refusal = readRefusal(result);
  if (refusal) return { is: 'refused', refusal };
  if (!result.success) return { is: 'failed', result };
  throw stateMismatch(
    t('commands.repo.undelete.noAnswer', { repository: returning.name, machine: returning.machine })
  );
}
