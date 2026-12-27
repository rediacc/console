/**
 * Whose snapshot is it? The account keeps one line of snapshots per repository, machine, store and lineage, and a repository shares
 * its lineage with every fork and with every machine it ever ran on. So "the newest of the lineage" can be a fork from last month,
 * or the image that was kept on the old machine after a move, which is backed up every night and is newer than the last backup
 * of a machine that has died.
 *
 * Nothing here ever picks one of several lines by its time. The line of the named repository on the named machine is taken, or
 * a person chooses, or the command ends with the list. Whatever is taken is said before anything is read from it.
 *
 * One repository on one machine can have two lines all the same. An app that was made with `backup restore` has its first licence
 * for the lineage it was restored from, and stores its first backups there; the next licence is for the app itself, and so is what it
 * stores from then on. The earlier line is at rest (`replaced`). Both are one history of one repository, so a time is looked up in
 * both, and the person who names the app gets the state of that time without knowing where the app came from. A line is only read in
 * its own lineage.
 *
 * Every choice here is made from the line itself. The account's ranking of the stores is one of the whole lineage, so a store can come
 * first because a fork writes to it: the order is that of the newest snapshot of the line. And a machine is known by the codes this
 * config has seen, so a newer line from a code it has not seen is a reason to doubt, and not one to pass over.
 */

import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { personConfirms, personIsHere } from '../../utils/person-here.js';
import { accountServerFetch } from '../account/account-client.js';
import { machineCodesOf, machineNamesByCode } from '../account/machine-codes.js';
import { shortCode } from '../account/machine-view.js';
import { at, listDatastoreState } from '../config/config-datastores.js';
import { configService } from '../config/config-resources.js';
import { isOriginalKey, shortName } from '../config/short-name.js';
import { outputService } from '../core/output.js';
import { sayable } from '../core/outside-names.js';
import {
  ask,
  EARLIER,
  ownerText,
  runByThePerson,
  waysToEarlier,
  why,
  whyInDoubt,
} from './backup-line-list.js';
import { HOME_STORE, pickStores, type StorePick } from './backup-store-pick.js';

const STATUS_ROUTE = '/account/api/v1/backups/status';
const RESOLVE_ROUTE = '/account/api/v1/backups/snapshots/resolve';

/** One row of GET /backups/status, as far as it is needed here. */
interface StreamRow {
  streamId: string;
  storeId?: string;
  lineageGuid: string;
  repositoryGuid: string | null;
  machineId: string | null;
  newestSnapshotId: string | null;
  newestSnapshotAt: string | null;
  /** The repository goes on in another lineage since. An older server has one line for both, and does not send it. */
  replaced?: boolean;
}

/** What one repository has stored from one machine in one lineage, in every store. */
export interface BackupLine {
  repositoryGuid: string | null;
  machineId: string | null;
  /** What the account finds its snapshots by, and what a licence must be for to read them. */
  lineage: string;
  /** Earlier backups of an app, stored with those of the app it was restored from. */
  isReplaced: boolean;
  /** Its newest snapshot in each store, which names the line to the account. */
  anchors: Record<string, string>;
  streamIds: string[];
  /** As a person knows them. */
  repository: string;
  machine: string;
  isFork: boolean;
  /** The config has the repository on another machine: an image kept after a move, or a pushed copy. */
  isOldPlace: boolean;
  /** Its name in the config, and the machine's; undefined where the config has none, so that no command can name it. */
  key: string | undefined;
  machineName: string | undefined;
  /** The config has never seen its code. It may be the machine of the command after a reinstall, or any other one. */
  isUnknownMachine: boolean;
}

/** The commands that read a snapshot. Which ways on they have differs. */
export type Reader = 'restore' | 'browse' | 'check' | 'download';

/** The repository a command names, and the machine whose backups are meant; absent when the command has none. */
export interface NamedRepository {
  key: string;
  guid: string;
  lineage: string;
  machine?: string;
  command: Reader;
  /** It reads with the licence that the repository has on its machine: `browse` and `check` always do, `restore` with a path. */
  withItsLicence?: boolean;
  /**
   * The newest snapshot this repository's journal on that machine knows, asked of the machine itself: for a config that has not
   * recorded the machine's code yet, as every config of rdc 4.0.1.
   */
  askMachine?: () => Promise<string | undefined>;
}

interface Snapshot {
  snapshotId: string;
  createdAt: string;
  streamId?: string;
}

/** Every line of the family that holds a snapshot, and those of the repository itself in another lineage. */
export async function linesOfFamily(lineage: string, guid: string): Promise<BackupLine[]> {
  const { streams } = await accountServerFetch<{ streams: StreamRow[] }>(STATUS_ROUTE);
  const [names, machines] = await Promise.all([
    configService.getRepositoryGuidMap(),
    machineNamesByCode(),
  ]);
  const roots = rootsOf(streams);
  const lines = new Map<string, BackupLine>();
  for (const row of streams) {
    if (row.newestSnapshotId === null) continue;
    if (row.lineageGuid !== lineage && row.repositoryGuid !== guid) continue;
    const id = `${row.repositoryGuid}@${row.machineId}@${row.lineageGuid}`;
    const line = lines.get(id) ?? (await describe(row, names, machines, roots));
    line.anchors[row.storeId ?? HOME_STORE] = row.newestSnapshotId;
    line.streamIds.push(row.streamId);
    lines.set(id, line);
  }
  return [...lines.values()];
}

/** The time of the newest cloud backup of each repository that has one, by its GUID, from whatever machine. */
export async function newestBackups(): Promise<Map<string, string>> {
  const { streams } = await accountServerFetch<{ streams: StreamRow[] }>(STATUS_ROUTE);
  const newest = new Map<string, string>();
  for (const { repositoryGuid: guid, newestSnapshotAt: at } of streams) {
    if (guid === null || at === null) continue;
    const known = newest.get(guid);
    if (known === undefined || Date.parse(at) > Date.parse(known)) newest.set(guid, at);
  }
  return newest;
}

/** Repositories that have a lineage of their own. */
const rootsOf = (streams: StreamRow[]): Set<string | null> =>
  new Set(
    streams
      .filter(({ repositoryGuid, lineageGuid }) => repositoryGuid === lineageGuid)
      .map(({ repositoryGuid }) => repositoryGuid)
  );

const notInConfig = (id: string): string => `that is not in this config (${id})`;

/** What the config calls the repository, the machine and its place. */
async function placeOf(
  { repositoryGuid, machineId }: StreamRow,
  names: Record<string, string>,
  machines: Map<string, string>
) {
  const code = String(machineId);
  const key = names[String(repositoryGuid)] as string | undefined;
  const machine = machines.get(code);
  const placement = await placementOf(key ?? '');
  // By its code: a machine may have two names in the config. Without a known code nobody can say that it is another one.
  const codes = await machineCodesOf(placement ?? '');
  const isHere = codes.includes(code);
  const isKnown = codes.length > 0 || machine !== undefined;
  const isOldPlace = placement !== undefined && isKnown && !isHere;
  return {
    key,
    machineName: isHere ? placement : machine,
    isOldPlace,
    isUnknownMachine: !isKnown || (machine === undefined && !isHere),
  };
}

async function describe(
  row: StreamRow,
  names: Record<string, string>,
  machines: Map<string, string>,
  roots: Set<string | null>
): Promise<BackupLine> {
  const { repositoryGuid, machineId, lineageGuid } = row;
  const place = await placeOf(row, names, machines);
  const { key, machineName } = place;
  const isReplaced = row.replaced === true;
  // A restored app that has stored nothing in its own lineage yet is no fork either: the config has it under a name of its own.
  const isApp =
    isReplaced || roots.has(repositoryGuid) || (key !== undefined && isOriginalKey(key));
  return {
    ...{ repositoryGuid, machineId, ...place, anchors: {}, streamIds: [] },
    ...{ lineage: lineageGuid, isReplaced },
    repository:
      (key && sayable(shortName(key))) ?? `a repository ${notInConfig(String(repositoryGuid))}`,
    machine:
      (machineName && sayable(machineName)) ??
      `a machine ${notInConfig(shortCode(String(machineId)))}`,
    isFork: repositoryGuid !== lineageGuid && !isApp,
  };
}

export async function placementOf(key: string): Promise<string | undefined> {
  return machineOf((await configService.getRepository(key))?.placement);
}

/** The machine of a place in the config: a named datastore is on the one it is attached to. */
export async function machineOf(
  placement: { machine: string } | { datastore: string } | undefined
): Promise<string | undefined> {
  if (!placement) return undefined;
  if ('machine' in placement) return placement.machine;
  const state = await listDatastoreState();
  return at(state, placement.datastore)?.attachedTo;
}

/** Whose each stream is, for a listing of snapshots; undefined when the account server does not say. */
export async function ownersByStream(): Promise<
  Map<string, Omit<BackupLine, 'anchors' | 'streamIds'>> | undefined
> {
  try {
    const { streams } = await accountServerFetch<{ streams: StreamRow[] }>(STATUS_ROUTE);
    const [names, machines] = await Promise.all([
      configService.getRepositoryGuidMap(),
      machineNamesByCode(),
    ]);
    const roots = rootsOf(streams);
    const owners = await Promise.all(
      streams.map(
        async (row) => [row.streamId, await describe(row, names, machines, roots)] as const
      )
    );
    return new Map(owners);
  } catch {
    return undefined;
  }
}

const taken = ({ createdAt }: Snapshot): number => Date.parse(createdAt);

/** The newest snapshot of a line at or before a time in each store that has one, the latest first. */
async function newestIn(line: BackupLine, at: string, store?: string): Promise<InStore[]> {
  const { lineage } = line;
  const stores = store === undefined ? Object.keys(line.anchors) : [store];
  const found: InStore[] = [];
  for (const storeId of stores) {
    const anchorSnapshotId = line.anchors[storeId];
    if (anchorSnapshotId === undefined) continue;
    const query = new URLSearchParams({ lineage, anchorSnapshotId, at, storeId });
    const row = await resolved(`${RESOLVE_ROUTE}?${query.toString()}`);
    if (row) found.push({ store: storeId, snapshot: row });
  }
  return found.sort((a, b) => taken(b.snapshot) - taken(a.snapshot));
}

async function resolved(path: string): Promise<Snapshot | undefined> {
  try {
    return await accountServerFetch<Snapshot>(path);
  } catch (error) {
    if ((error as { status?: unknown } | null)?.status === 404) return undefined;
    throw error;
  }
}

/** The family's lines, with the machine of the command known by name. */
async function linesFor(named: NamedRepository): Promise<BackupLine[]> {
  const lines = await linesOfFamily(named.lineage, named.guid);
  const machine = named.machine ?? (await placementOf(named.key));
  if (!machine) return lines;
  const codes = await codesFor(machine, named, lines);
  if (codes.length > 0) return linesByCode(lines, machine, codes);
  if (!lines.some((line) => isNamed(line, named))) await nameByTheMachine(named, lines, machine);
  return lines;
}

/** Those of the config. A machine that is not in it can be named by its code, as the list prints it. */
async function codesFor(
  machine: string,
  { guid }: NamedRepository,
  lines: BackupLine[]
): Promise<string[]> {
  const known = await machineCodesOf(machine);
  if (known.length > 0) return known;
  const meant = lines.flatMap(({ repositoryGuid, machineId }) =>
    repositoryGuid === guid && machineId && shortCode(machineId) === machine ? [machineId] : []
  );
  return new Set(meant).size === 1 ? [meant[0]] : [];
}

/** Without a code, the machine itself says which backup is its own; the earlier ones of that repository are from it as well. */
async function nameByTheMachine(
  named: NamedRepository,
  lines: BackupLine[],
  machine: string
): Promise<BackupLine | undefined> {
  const anchor = await named.askMachine?.();
  if (!anchor) return undefined;
  const row = await snapshotRow(lineagesOf(named, lines), anchor);
  const line = lines.find((l) => l.streamIds.includes(row?.streamId ?? ''));
  if (!line) return undefined;
  const { repositoryGuid, machineId } = line;
  for (const same of lines) {
    if (same.repositoryGuid !== repositoryGuid || same.machineId !== machineId) continue;
    Object.assign(same, { machine, machineName: machine, isUnknownMachine: false });
  }
  return line;
}

/**
 * The machine of the command is the one with its code, whatever other name that has in the config. After a reinstall it has a new
 * code: what it stored before is a line of its own, which counts only where there is none from now.
 */
function linesByCode(lines: BackupLine[], machine: string, codes: string[]): BackupLine[] {
  const [current] = codes;
  const renewed = new Set(
    lines.filter((line) => line.machineId === current).map((line) => line.repositoryGuid)
  );
  for (const line of lines) {
    if (!codes.includes(line.machineId ?? '')) continue;
    const earlier = line.machineId !== current && renewed.has(line.repositoryGuid);
    line.machine = earlier ? `${machine}, before it was installed anew` : machine;
    line.isOldPlace ||= earlier;
    line.machineName = earlier ? undefined : machine;
    line.isUnknownMachine = false;
  }
  return lines;
}

/** Where a snapshot of the family, or an earlier one of the repository itself, can be. */
const lineagesOf = (
  { lineage, guid }: Pick<NamedRepository, 'lineage' | 'guid'>,
  lines: BackupLine[]
): string[] => [
  ...new Set([
    lineage,
    ...lines.filter((line) => line.repositoryGuid === guid).map((line) => line.lineage),
  ]),
];

/** The account finds an id only in the lineage it is asked about. */
async function snapshotRow(
  lineages: string[],
  anchorSnapshotId: string,
  { withDeleted = true }: { withDeleted?: boolean } = {}
): Promise<(Snapshot & { lineage: string }) | undefined> {
  for (const lineage of lineages) {
    const query = new URLSearchParams({ lineage, anchorSnapshotId });
    if (withDeleted) query.set('includeDeleted', '1');
    const row = await resolved(`${RESOLVE_ROUTE}?${query.toString()}`);
    if (row) return { ...row, lineage };
  }
  return undefined;
}

const isNamed = (line: BackupLine, { guid, machine }: NamedRepository): boolean =>
  line.repositoryGuid === guid && (machine === undefined || line.machine === machine);

interface InStore {
  store: string;
  snapshot: Snapshot;
}

export interface Choice {
  line: BackupLine;
  /** The newest of the line at that time. */
  snapshot: Snapshot;
  /** Every store that has one of this line, the one with the newest first. */
  stores: string[];
}

/**
 * The line a time is looked up in. `anyLine` (`--any-stream`) offers those of the whole family; it does not choose either. `at` is
 * an instant.
 */
export async function chooseLine(
  named: NamedRepository,
  at: string,
  { anyLine = false, store }: { anyLine?: boolean; store?: string } = {}
): Promise<Choice> {
  const lines = await linesFor(named);
  const own = lines.filter((line) => line.repositoryGuid === named.guid);
  // Without a machine in the command, the one the config has it on: an image kept elsewhere is backed up as well, and is older.
  const fits = own.filter(
    (line) => isNamed(line, named) && (named.machine !== undefined || !line.isOldPlace)
  );
  // One repository on one machine is one history, also where its earlier backups are in another lineage.
  const places = new Set(fits.map(({ machineId }) => machineId)).size;
  const isSettled = places === 1 && (!anyLine || lines.length === fits.length);
  const newest = isSettled ? await latestOf(fits, at, store) : undefined;
  if (newest) {
    const known = await unlessInstalledAnew(newest, named, lines, at, store);
    return known ?? ask(whyInDoubt(named), named, await newestOf(own, at, store));
  }
  const offered = anyLine || own.length === 0 ? lines : own;
  const unknown = offered === own ? await machineIsUnknown(named, lines) : undefined;
  const reason = unknown ?? why(named, own, anyLine, places);
  return ask(reason, named, await newestOf(offered, at, store));
}

const latestOf = async (
  lines: BackupLine[],
  at: string,
  store?: string
): Promise<Choice | undefined> =>
  (await newestOf(lines, at, store)).sort((a, b) => taken(b.snapshot) - taken(a.snapshot)).at(0);

/**
 * The choice, unless the app has a newer backup from a machine that this config has never seen. After a reinstall a machine has a new
 * code, and another workstation may have been the one to license it: then the known line ends with the old installation. A machine that
 * runs says itself which line is its own. Undefined when nobody can tell.
 */
async function unlessInstalledAnew(
  choice: Choice,
  named: NamedRepository,
  lines: BackupLine[],
  at: string,
  store?: string
): Promise<Choice | undefined> {
  const machine = named.machine ?? (await placementOf(named.key)) ?? '';
  // Named by its code, or by its own word, a machine is certain.
  if ((await machineCodesOf(machine)).length === 0) return choice;
  const strangers = lines.filter(
    (line) => line.repositoryGuid === named.guid && line.isUnknownMachine
  );
  const later = await latestOf(strangers, at, store);
  if (!later || taken(later.snapshot) <= taken(choice.snapshot)) return choice;
  const said = await nameByTheMachine(named, lines, machine);
  if (!said) return undefined;
  if (said.machineId === choice.line.machineId) return choice;
  return latestOf(
    strangers.filter((line) => line.machineId === said.machineId),
    at,
    store
  );
}

/** The newest snapshot of each line at that time. In a list the latest is not put first: it is often the wrong one. */
async function newestOf(lines: BackupLine[], at: string, store?: string): Promise<Choice[]> {
  const found = await Promise.all(
    lines.map(async (line) => ({ line, found: await newestIn(line, at, store) }))
  );
  return found.flatMap(({ line, found: inStores }) =>
    inStores.length > 0
      ? [{ line, snapshot: inStores[0].snapshot, stores: inStores.map((one) => one.store) }]
      : []
  );
}

/** The refusal when the config cannot tell the machine's backups from another one's. */
async function machineIsUnknown(
  { key, machine }: NamedRepository,
  lines: BackupLine[]
): Promise<string | undefined> {
  if (machine === undefined || lines.some((line) => line.machine === machine)) return undefined;
  if ((await machineCodesOf(machine)).length > 0) return undefined;
  return `The config does not know the machine code of "${machine}" yet, so nobody can say which backups of "${key}" are from it`;
}

/**
 * Say whose snapshot is about to be read, and whether it may be. A typed id is a choice already:
 *
 *   of the named repository, from whichever machine   it is said and read. The machine may be dead, or not in the config any more.
 *                                                     A person is asked when it is known to be another one than they have named.
 *   of another repository, a fork above all           a person is asked, and a script says it with `anyLine`
 *   not the named repository and machine, for an      refused, `anyLine` or not
 *   AI agent
 *
 * It answers the lineage the snapshot is in.
 */
export async function sayWhose(
  named: NamedRepository,
  snapshotId: string,
  { anyLine = false, chosen = false }: { anyLine?: boolean; chosen?: boolean } = {}
): Promise<string> {
  const lines = await linesFor(named);
  const row = await snapshotRow(lineagesOf(named, lines), snapshotId);
  if (!row)
    throw new ValidationError(
      `The account has no snapshot ${snapshotId} of "${named.key}" or a relative of it.`
    );
  const line = lines.find((l) => l.streamIds.includes(row.streamId ?? ''));
  const owner = line ? ownerText(line) : 'the account does not say of which repository and machine';
  outputService.info(`Snapshot ${snapshotId}: ${owner}, taken ${row.createdAt}.`);
  // `chosen` was taken from the list a moment ago, by a person.
  if (!chosen && !(line && isNamed(line, named))) {
    await assertMayRead(named, line, anyLine, snapshotId);
  }
  assertItsLicenceReads(named, lines, row);
  return row.lineage;
}

/**
 * The licence of the repository on its machine opens one lineage: the one its backups go to now. With it the earlier ones cannot be
 * read there, and asking renet for them could get the app a licence for the other lineage again.
 */
function assertItsLicenceReads(
  named: NamedRepository,
  lines: BackupLine[],
  { snapshotId, lineage }: Snapshot & { lineage: string }
): void {
  const { command, guid, key } = named;
  if (command !== 'browse' && command !== 'check' && !named.withItsLicence) return;
  const own = lines.filter((line) => line.repositoryGuid === guid);
  const earlier = own.some((line) => line.isReplaced && line.lineage === lineage);
  if (!earlier) return;
  throw new ValidationError(notOpened(named, shortName(key), snapshotId));
}

const notOpened = (named: NamedRepository, name: string, snapshotId: string): string =>
  `Snapshot ${snapshotId} is one of the ${EARLIER}, and the licence of "${name}" on its machine does not open them. ` +
  `Nothing was read. ${waysToEarlier(named, snapshotId)}`;

async function assertMayRead(
  named: NamedRepository,
  line: BackupLine | undefined,
  anyLine: boolean,
  snapshotId: string
): Promise<void> {
  const { key, guid, machine } = named;
  const isOwn = line?.repositoryGuid === guid;
  const what = isOwn ? `a backup of "${key}" from "${machine}"` : `a backup of "${key}"`;
  if (isAgentEnvironment()) {
    throw new ValidationError(
      `This is not known to be ${what}. Nothing was read. ${runByThePerson(named, line, snapshotId)}`
    );
  }
  if (anyLine || (isOwn && !personIsHere())) return;
  // Without the machine's code nobody can say that this is another one, and the id was typed on purpose.
  if (isOwn && !(await isElsewhere(line, machine))) return;
  const answer = await personConfirms(`This is not ${what}. Use it all the same?`);
  if (answer) return;
  throw new ValidationError(
    `This is not ${what}. Nothing was read.${answer === undefined ? consentOf(named, line) : ''}`
  );
}

const isElsewhere = async (line: BackupLine, machine: string | undefined): Promise<boolean> =>
  line.machineName !== undefined || (await machineCodesOf(machine ?? '')).length > 0;

/** How a script says that it means another repository's snapshot. */
function consentOf({ command }: NamedRepository, line: BackupLine | undefined): string {
  if (command === 'restore') return ' If it is meant: add --any-stream';
  return line?.key ? ` If it is meant, name that repository: ${shortName(line.key)}` : '';
}

/** Finds the snapshot in one store, and says in which lineage: every read after it, and the licence for it, must name that one. */
export type SnapshotFinder = ((store: string) => Promise<string>) & {
  lineage?: string;
  /**
   * The stores that hold this very line, in the order to try them. The account ranks them for the whole lineage, which also has the
   * forks. Absent when one store was named, or when it is not known.
   */
  pick?: StorePick;
};

const pickOf = (stores: string[]): { pick?: StorePick } =>
  stores.length > 0 ? { pick: { stores, explicit: false } } : {};

/** A snapshot id as renet's MintSnapshotID writes it: UTC time and 16 hex digits. */
export const SNAPSHOT_ID = /^\d{8}T\d{6}Z-[0-9a-f]{16}$/;

/**
 * What a command reads: `at` is a snapshot id, or an instant that is looked up in the line that was chosen, in each store it
 * tries. The line is chosen once, before any store is tried, and `lookUp` finds the snapshot of it in one store.
 */
export async function snapshotsOf(
  named: NamedRepository,
  at: string,
  options: { anyLine?: boolean; store?: string },
  lookUp: (anchorSnapshotId: string, store: string, lineage: string) => Promise<string>
): Promise<SnapshotFinder> {
  if (SNAPSHOT_ID.test(at)) {
    const lineage = await sayWhose(named, at, options);
    const stores = options.store === undefined ? await storesWith(at, lineage, named) : [];
    return Object.assign(() => Promise.resolve(at), { lineage, ...pickOf(stores) });
  }
  const { line, snapshot, stores } = await chooseLine(named, at, options);
  const { lineage } = line;
  const said = new Set<string>();
  const find = async (store: string) => {
    const anchor = line.anchors[store];
    if (anchor === undefined) {
      throw new ValidationError(`The store "${store}" has no backup of ${ownerText(line)}.`);
    }
    const snapshotId = await lookUp(anchor, store, lineage);
    if (!said.has(snapshotId)) await sayWhose(named, snapshotId, { chosen: true });
    said.add(snapshotId);
    return snapshotId;
  };
  const tried = options.store === undefined ? await inOrder(stores, line, snapshot) : [];
  return Object.assign(find, { lineage, ...pickOf(tried) });
}

/** Stores with the same snapshot are tried in the order of the account, which knows where it was verified. */
async function inOrder(stores: string[], line: BackupLine, newest: Snapshot): Promise<string[]> {
  if (stores.length < 2) return stores;
  const ranked = (await pickStores(line.lineage)).stores;
  const place = (store: string) => (ranked.includes(store) ? ranked.indexOf(store) : ranked.length);
  const has = await Promise.all(
    stores.map((store) => holds(store, line.lineage, newest.snapshotId))
  );
  const same = stores.filter((_, i) => has[i]).sort((a, b) => place(a) - place(b));
  return [...same, ...stores.filter((store) => !same.includes(store))];
}

/** Every store that has this snapshot: an id says nothing about where it is. */
async function storesWith(
  snapshotId: string,
  lineage: string,
  named: Pick<NamedRepository, 'lineage' | 'guid'>
): Promise<string[]> {
  const lines = await linesOfFamily(named.lineage, named.guid);
  const all = [...new Set(lines.flatMap(({ anchors }) => Object.keys(anchors)))];
  if (all.length < 2) return all;
  const has = await Promise.all(all.map((store) => holds(store, lineage, snapshotId)));
  const ranked = (await pickStores(lineage)).stores;
  return all.filter((_, i) => has[i]).sort((a, b) => ranked.indexOf(a) - ranked.indexOf(b));
}

async function holds(storeId: string, lineage: string, anchorSnapshotId: string): Promise<boolean> {
  const query = new URLSearchParams({ lineage, anchorSnapshotId, storeId, includeDeleted: '1' });
  return (await resolved(`${RESOLVE_ROUTE}?${query.toString()}`)) !== undefined;
}

/**
 * Whose snapshot an id is, before it is deleted: `none` when the account has none in the lineages of this repository, `own` when it is
 * this one's, else the owner. Without a `text` the account does not say whose it is, and that is no yes.
 */
export async function ownerOfSnapshot(
  named: Pick<NamedRepository, 'lineage' | 'guid'>,
  snapshotId: string
): Promise<'none' | 'own' | { text?: string; key?: string }> {
  const lineages = lineagesOf(named, await linesOfFamily(named.lineage, named.guid));
  // One that is deleted already, and is only kept for a time, is not deleted a second time.
  const row = await snapshotRow(lineages, snapshotId, { withDeleted: false });
  if (!row) return 'none';
  // Those of the lineage it lies in: an early backup of a restored app is among those of the app it came from.
  const lines = await linesOfFamily(row.lineage, named.guid);
  const line = lines.find((l) => l.streamIds.includes(row.streamId ?? ''));
  if (!line) return {};
  if (line.repositoryGuid === named.guid) return 'own';
  return { text: ownerText(line), key: line.key && shortName(line.key) };
}

/** The stores that have this snapshot, in the order to try them. Empty when nobody can tell. */
export const storesHolding = (
  named: Pick<NamedRepository, 'lineage' | 'guid'>,
  lineage: string,
  snapshotId: string
): Promise<string[]> => storesWith(snapshotId, lineage, named).catch((): string[] => []);

/** The lineage a snapshot of this repository is in, where it is not the one of the config; undefined when nobody knows it. */
export async function otherLineageOf(
  { lineage, guid }: Pick<NamedRepository, 'lineage' | 'guid'>,
  snapshotId: string
): Promise<string | undefined> {
  const lines = await linesOfFamily(lineage, guid).catch((): BackupLine[] => []);
  const own = lines.filter((line) => line.repositoryGuid === guid && line.lineage !== lineage);
  const others = [...new Set(own.map((line) => line.lineage))];
  return (await snapshotRow(others, snapshotId))?.lineage;
}

/** What a listing of one lineage does not have of the repository, each with its newest snapshot. Empty when nobody can tell. */
export async function backupsElsewhere(
  lineage: string,
  guid: string
): Promise<(Pick<BackupLine, 'machine' | 'machineName'> & { newest: string; isEarly: boolean })[]> {
  const lines = await linesOfFamily(lineage, guid).catch((): BackupLine[] => []);
  return lines
    .filter((line) => line.repositoryGuid === guid && line.lineage !== lineage)
    .map(({ machine, machineName, lineage: at, anchors }) => ({
      // In a lineage that is not its own they are from before its licence was, whether or not the account calls them at rest.
      ...{ machine, machineName, isEarly: at !== guid },
      // An id begins with its time.
      newest: Object.values(anchors).sort().at(-1) ?? '',
    }));
}
