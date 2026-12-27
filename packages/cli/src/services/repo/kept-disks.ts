/**
 * Which archived records hold the key of a disk that a machine still keeps.
 *
 * A deleted original lies aside for at least a week, and its archived record has the only key that opens it. The machine's
 * own list is the truth. The fields in the record only say where to ask, and an older rdc can have dropped them: a record
 * without them is asked about on every machine, in every datastore that the config knows there. A machine that does not
 * answer proves nothing, so its records count as kept. The same holds for one that is not in the config any more, and for a
 * config without machines: nobody was asked. A person who knows better says so (`--kept-disks`).
 */

import { type AsideFields, asideFieldsOf } from '@rediacc/shared/config-slices';
import { t } from '../../i18n/index.js';
import type { ArchivedRepository } from '../../types/index.js';
import { utcTime } from '../../utils/utc-time.js';
import { namedDatastoreMount } from '../cluster/cluster-target.js';
import { configService } from '../config/config-resources.js';
import { type AsideNews, archiveKeyOf } from '../config/config-resources-archive.js';
import { shortArchived } from '../config/short-name.js';
import type { DeletedEntry, DeletedListAnswer } from './deleted-contract.js';
import { entryOf, listDeleted } from './deleted-week.js';
import { listRepoGuids } from './repo-mount-check.js';

/** A record whose key has to stay. */
export interface KeptDisk {
  record: ArchivedRepository;
  machine: string;
  /** The earliest end; null when the machine knows none. */
  until: string | null;
  /** Why the machine could not say; undefined when it has the disk. */
  reason?: string;
  /** It was brought back there, and is no deleted one any more. */
  lives?: true;
  /** `reason` is a sentence of rdc: there was no machine to ask. */
  isUnasked?: true;
}

/** One question: a machine, and the mount of the datastore that its answer has to cover. */
interface Question {
  machine: string;
  datastore?: string;
}

const keyOf = ({ machine, datastore = '' }: Question): string => `${machine}\u0000${datastore}`;

/** What each machine said to a question, or why it did not. */
type Answers = Map<string, DeletedListAnswer | Error>;

/**
 * - `kept`: the machine names the disk.
 * - `lives`: it is no deleted one any more. Somebody has brought it back on the machine, and this record is the only key.
 * - `gone`: neither. Only this lets a key go.
 * - `unsure`: the machine could not say.
 */
export type DiskState =
  | { is: 'kept'; entry: DeletedEntry }
  | { is: 'lives' }
  | { is: 'gone' }
  | { is: 'unsure'; reason: string };

/** The GUIDs that live in a datastore, asked once for each. */
type Living = Map<string, Promise<ReadonlySet<string>>>;

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * What became of the disk of `record`, by the list of `machine` and by what lives there. Missing in the list is not gone: a
 * repository that was brought back is missing there too.
 */
export async function diskStateOf(
  record: ArchivedRepository,
  { machine, datastore }: Question,
  list: DeletedListAnswer,
  living: Living = new Map()
): Promise<DiskState> {
  const entry = entryOf(list, record.repositoryGuid);
  if (entry) return { is: 'kept', entry };
  if (list.error !== null) return { is: 'unsure', reason: list.error };
  // The machine has said it itself, when it was asked about this one repository.
  if (typeof list.lives === 'boolean') return { is: list.lives ? 'lives' : 'gone' };
  const known = record.asideIn ?? datastore;
  const mounts = known === undefined ? [undefined, ...(await namedMountsOn(machine))] : [known];
  const said = await Promise.all(
    mounts.map((mount) => livesIn(record.repositoryGuid, { machine, datastore: mount }, living))
  );
  if (said.includes(true)) return { is: 'lives' };
  const unread = said.find((answer) => answer instanceof Error);
  return unread instanceof Error ? { is: 'unsure', reason: unread.message } : { is: 'gone' };
}

/** Whether a repository lives in one datastore of a machine, or why that cannot be read. */
async function livesIn(guid: string, question: Question, living: Living): Promise<boolean | Error> {
  const { machine, datastore } = question;
  const key = keyOf(question);
  const asked = living.get(key) ?? listRepoGuids(machine, { datastore });
  living.set(key, asked);
  try {
    return (await asked).has(guid.toLowerCase());
  } catch (error) {
    return new Error(messageOf(error));
  }
}

/** The mounts of the named datastores that the config knows on a machine. */
async function namedMountsOn(machine: string): Promise<string[]> {
  const attached = Object.entries((await configService.getCurrent())?.state?.datastores ?? {});
  return attached
    .filter(([, { attachedTo }]) => attachedTo === machine)
    .map(([name]) => namedDatastoreMount(name));
}

/** What lives on a machine, in any datastore that the config knows there. Throws when one of them cannot be read. */
export async function guidsOn(machine: string): Promise<ReadonlySet<string>> {
  const mounts = [undefined, ...(await namedMountsOn(machine))];
  const lists = await Promise.all(mounts.map((datastore) => listRepoGuids(machine, { datastore })));
  return new Set(lists.flatMap((guids) => [...guids]));
}

/** Whether a repository lives on a machine. Throws like `guidsOn`. */
export async function livesOn(guid: string, machine: string): Promise<boolean> {
  return (await guidsOn(machine)).has(guid.toLowerCase());
}

/** The machines of the config. */
export async function configMachines(): Promise<string[]> {
  const config = await configService.getCurrent();
  return Object.keys(config?.resources?.machines ?? {});
}

async function askMachines(questions: readonly Question[], living: Living): Promise<Answers> {
  const once = new Map(questions.map((question) => [keyOf(question), question]));
  const asked = [...once].map(async ([key, { machine, datastore }]) => {
    const answer = await listDeleted(machine, { datastore }).catch((error: unknown) =>
      error instanceof Error ? error : new Error(String(error))
    );
    return { key, machine, datastore, answer };
  });
  const answers: Answers = new Map();
  // One after the other: each list is written into the config before the next one is compared with it.
  for (const { key, machine, datastore, answer } of await Promise.all(asked)) {
    answers.set(key, answer);
    if (!(answer instanceof Error)) await recordDeletedList(machine, answer, datastore, living);
  }
  return answers;
}

/** The later one of the two times of an entry, or null when the machine knows none. */
const endOf = ({ until, earliestEnd }: DeletedEntry): string | null => {
  const times = [until, earliestEnd].filter((at): at is string => at !== null).map(utcTime);
  return times.sort((a, b) => Number(a > b) - Number(a < b)).at(-1) ?? null;
};

/** Where an entry of a machine's list lies, as an archived record says it. */
function asideOf(
  entry: DeletedEntry,
  machine: string,
  record: ArchivedRepository | undefined
): AsideFields {
  // An entry without an end stays until a person ends it, so any time will do as the sign that it is kept.
  const asideUntil =
    endOf(entry) ?? record?.asideUntil ?? record?.deletedAt ?? new Date().toISOString();
  return { asideUntil, asideOn: machine, asideIn: entry.datastore };
}

/**
 * Write into the archived records what `list` of `machine` says. A served run does not write: the archive is no part of what
 * it may change. `datastore`: the mount that the machine was asked about.
 */
export async function recordDeletedList(
  machine: string,
  list: DeletedListAnswer,
  datastore?: string,
  living: Living = new Map()
): Promise<void> {
  const { currentRequestContext } = await import('../core/request-context.js');
  if (currentRequestContext() !== undefined) return;
  const news: AsideNews[] = [];
  const archive = await configService.listArchivedRepositories();
  for (const entry of list.deleted) {
    const of = archive.filter((r) => entryOf({ ...list, deleted: [entry] }, r.repositoryGuid));
    const own = of.find((r) => r.asideOn === machine) ?? of.at(0);
    news.push({ guid: entry.guid, machine, aside: asideOf(entry, machine, own) });
  }
  for (const record of archive) {
    if (record.asideOn !== machine || !provesGone(record, list, datastore)) continue;
    const { is } = await diskStateOf(record, { machine, datastore }, list, living);
    if (is === 'gone') news.push({ guid: record.repositoryGuid, machine });
  }
  await configService.setArchivedAside(news);
}

/**
 * Whether a list without this record can prove that its disk is gone. An attached datastore that is not mounted can be missing
 * from a list that calls itself complete. So the machine has to have been asked about that very datastore, or the known end
 * has to be past.
 */
function provesGone(
  record: ArchivedRepository,
  list: DeletedListAnswer,
  datastore: string | undefined
): boolean {
  if (list.error !== null) return false;
  const isOver = record.asideUntil !== undefined && Date.parse(record.asideUntil) < Date.now();
  return isOver || (datastore !== undefined && datastore === record.asideIn);
}

const isCopy = (record: ArchivedRepository): boolean =>
  !!record.grandGuid && record.grandGuid !== record.repositoryGuid;

/** The records of `records` whose disk a machine keeps, or may keep. */
export async function findKeptDisks(records: readonly ArchivedRepository[]): Promise<KeptDisk[]> {
  const machines = await configMachines();
  // Only an original is ever set aside, and a record that says so.
  const toAsk = records.filter((r) => asideFieldsOf(r) !== undefined || !isCopy(r));
  const askedFor = (record: ArchivedRepository): Question[] =>
    machines
      .filter((machine) => record.asideOn === undefined || machine === record.asideOn)
      .map((machine) => ({ machine, datastore: record.asideIn }));
  const living: Living = new Map();
  const answers = await askMachines(toAsk.flatMap(askedFor), living);
  const kept: KeptDisk[] = [];
  for (const record of toAsk) {
    const said = await keptBy(record, askedFor(record), answers, living);
    kept.push(...(said.length > 0 ? said : unasked(record, machines)));
  }
  return kept;
}

/** The machine of a record that is not in the config, so that nobody could be asked there; none when it is. */
function unasked(record: ArchivedRepository, machines: readonly string[]): KeptDisk[] {
  const { placement, asideOn } = record;
  const placed = placement && 'machine' in placement ? placement.machine : undefined;
  const machine = asideOn ?? placed;
  if (machine === undefined) {
    if (machines.length > 0) return [];
    const reason = t('services.deletedWeek.noMachines');
    const none = t('services.deletedWeek.anyMachine');
    return [{ record, machine: none, until: null, reason, isUnasked: true }];
  }
  if (machines.includes(machine)) return [];
  const reason = t('services.deletedWeek.machineNotInConfig', { machine });
  return [{ record, machine, until: null, reason, isUnasked: true }];
}

/** What one machine says of `record`: it keeps the disk or has it living, it could not say, or neither (undefined). */
async function saysOf(
  record: ArchivedRepository,
  question: Question,
  answer: DeletedListAnswer | Error,
  living: Living
): Promise<KeptDisk | undefined> {
  const { machine } = question;
  if (answer instanceof Error) return { record, machine, until: null, reason: answer.message };
  const state = await diskStateOf(record, question, answer, living);
  if (state.is === 'kept') return { record, machine, until: endOf(state.entry) };
  if (state.is === 'lives') return { record, machine, until: null, lives: true };
  return state.is === 'gone' ? undefined : { record, machine, until: null, reason: state.reason };
}

/** The machine that has the disk of `record`; else one that could not say; else none. */
async function keptBy(
  record: ArchivedRepository,
  questions: readonly Question[],
  answers: Answers,
  living: Living
): Promise<KeptDisk[]> {
  const said: KeptDisk[] = [];
  for (const question of questions) {
    const answer = answers.get(keyOf(question));
    const disk = answer && (await saysOf(record, question, answer, living));
    if (disk) said.push(disk);
  }
  return [...said.filter((disk) => disk.reason === undefined), ...said].slice(0, 1);
}

/**
 * Drop the archived records past their age, and return them with those that stay as the last holder of a disk key. The disk
 * of an old one can lie aside without a mark, so each original is asked about first, and stays while a machine has it or
 * cannot say.
 */
export async function purgeExpiredRecords(): Promise<{
  expired: ArchivedRepository[];
  lastKeys: ArchivedRepository[];
}> {
  const { expired, lastKeys } = await configService.expiredArchives();
  if (expired.length === 0) return { expired, lastKeys };
  const kept = new Set((await findKeptDisks(expired)).map(({ record }) => archiveKeyOf(record)));
  const goes = expired.filter((r) => !kept.has(archiveKeyOf(r)));
  if (goes.length > 0) await configService.purgeArchivedRepositories(goes);
  return { expired: goes, lastKeys };
}

/**
 * The disks of moved apps that `machine` could not set aside, as entries of its list. The machine has them in their old place, so
 * its own list does not name them; only this config knows.
 */
export async function leftOn(machine: string): Promise<DeletedEntry[]> {
  const archive = await configService.listArchivedRepositories();
  return archive
    .filter((r) => r.asideOn === machine && r.asideLeft !== undefined)
    .map((r) => ({
      guid: r.repositoryGuid,
      name: shortArchived(r),
      datastore: r.asideIn ?? '',
      size: null,
      deletedAt: null,
      until: null,
      earliestEnd: null,
      runs: null,
      runsNeeded: null,
      step: null,
      reason: null,
      movedTo: null,
      problem: 'not_set_aside' as const,
      problemText: r.asideLeft ?? null,
      reservedPorts: [],
      reservedPortsText: null,
    }));
}
