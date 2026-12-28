/**
 * What an entry of the settings IS, and how one writer's change to the repositories goes into settings that others have
 * written since. A run that answers late (late-result.ts) and rdc's own writes both go through {@link mergeEntries}.
 *
 * THE GUID IS THE REPOSITORY, never its name. A name can be deleted, given to another one, or changed, between a read and
 * a write. So the three documents (`read`, `mine` as the writer ended, `newest`) are compared repository by repository: a
 * note follows its repository to the name it has now, a removal takes only the one that was read, one that is gone does not
 * come back, and no two end under one name, nor one under two.
 *
 * A DISK KEY IS THE LAST THING THAT MAY GO. Whatever was merged, a key of the newest settings goes only when the writer
 * read it and its own document holds it nowhere ({@link assertKeysKept}). So two writers that each remove one of two holders
 * do not end the key between them.
 *
 * WHAT CANNOT BE MERGED IS REFUSED, in words that name the entry ({@link LateResultRefusedError}). Only a note about the
 * runtime of a repository (a network ID, the last push) is left out alone and named (`leftOut`), so that one repository that
 * changed does not cost the notes of all the others.
 */

import { leafPointer } from '../config-crypto/leaf-keys.js';
import { type Merge3Result, merge3, resolve } from '../config-schema/merge3.js';
import type { ArchivedRepository } from '../config-schema/schemas.js';
import { grandTagFor } from '../policy/grand-tag.js';
import {
  archivedRecordOf,
  archiveKeyOf,
  asideFieldsOf,
  boundArchive,
  liveKeyHolders,
} from './archive.js';

export interface Json {
  [key: string]: unknown;
}

/** Three states of the settings, as wire sections. None of them is mutated. */
export interface Versions {
  /** What the writer read. */
  read: Json;
  /** What the writer ended with. */
  mine: Json;
  /** The newest settings. */
  newest: Json;
}

/**
 * What happens where the writer and somebody else changed one field in different ways: a run that answers late is refused
 * (`refuse`), a person's own command keeps its value and says so (`mine`).
 */
export type OnConflict = 'refuse' | 'mine';

/** The settings moved on in a way a change cannot be merged into. Nothing of the change was saved. */
export class LateResultRefusedError extends Error {
  constructor(
    /** What the settings call it: an app (`mail:latest`) or a part of the config. */
    readonly subject: string,
    /** The fields the writer wanted to write there. */
    readonly fields: readonly string[] = [],
    /** Everything the change wanted to note, in words: names and places, never a key or a secret. */
    readonly wanted: readonly string[] = [],
    /** The whole sentence, where it is not that the settings were changed. */
    readonly sentence?: string
  ) {
    super(
      sentence ??
        `The settings of "${subject}" were changed while this command ran, so its result was not saved${
          fields.length > 0 ? `: ${fields.join(', ')}` : ''
        }.${wanted.length > 0 ? ` The settings do not say this: ${wanted.join('; ')}.` : ''} Look at "${subject}" in the settings, and run the command again if the note is still needed.`
    );
    this.name = 'LateResultRefusedError';
  }
}

export const refuse = (subject: string, fields?: readonly string[]): never => {
  throw new LateResultRefusedError(subject, fields);
};

// ---------------------------------------------------------------------------------------------------------------------
// Values

export function isPlainObject(value: unknown): value is Json {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export const objectOr = (value: unknown): Json => (isPlainObject(value) ? value : {});

/** A value's JSON with sorted object keys: a document rebuilt in another key order is no change. */
export const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, inner: unknown) =>
    isPlainObject(inner)
      ? Object.fromEntries(
          Object.keys(inner)
            .sort((a, b) => (a < b ? -1 : 1))
            .map((key) => [key, inner[key]])
        )
      : inner
  );

export const isSame = (a: unknown, b: unknown): boolean => canonical(a) === canonical(b);

const union = <T>(...lists: Iterable<T>[]): T[] => [...new Set(lists.flatMap((list) => [...list]))];

/** The keys of `after` that differ from `before`, for a sentence. */
export const changedKeys = (before: unknown, after: unknown): string[] => {
  const [a, b] = [objectOr(before), objectOr(after)];
  return union(Object.keys(a), Object.keys(b)).filter((key) => !isSame(a[key], b[key]));
};

/** A merge with the writer's own value wherever two values contradict each other. */
export const withMine = (result: Merge3Result): unknown =>
  resolve(result, Object.fromEntries(result.conflicts.map(({ pointer }) => [pointer, 'local'])));

/** The first segment of a pointer into an entry: the field it lies in. */
const fieldOf = (pointer: string): string => pointer.split('/')[1] ?? '';

// ---------------------------------------------------------------------------------------------------------------------
// One document, by repository

const REPOSITORIES = 'repositories';
const ARCHIVE = 'deletedRepositories';
const STATE = 'state';
const RUNTIMES = 'repos';

const guidOf = (entry: unknown): unknown => objectOr(entry).repositoryGuid;

/** A disk key as something to compare, or undefined where there is none. */
const keyOf = (entry: unknown): string | undefined => {
  const key = objectOr(entry).credential;
  return key === undefined || key === null || key === '' ? undefined : canonical(key);
};

/** A live repository: its name, its record, its runtime and where its family lies. */
interface Live {
  name: string;
  tag: string;
  entry: Json;
  runtime: unknown;
  placement: unknown;
}

/** A runtime under a name that no repository has. */
interface Loose {
  name: string;
  tag: string;
  runtime: unknown;
}

interface View {
  families: Json;
  live: Map<string, Live>;
  loose: Map<string, Loose>;
  records: Map<string, Json>;
}

const placeOf = ({ name, tag }: { name: string; tag: string }): string => `${name}:${tag}`;

const familiesOf = (sections: Json): Json => objectOr(sections[REPOSITORIES]);
const runtimesOf = (sections: Json): Json => objectOr(objectOr(sections[STATE])[RUNTIMES]);
const tagsOf = (family: unknown): Json => objectOr(objectOr(family).tags);
const recordsOf = (sections: Json): Json[] => {
  const records = sections[ARCHIVE];
  return Array.isArray(records) ? records.filter(isPlainObject) : [];
};
const recordKey = (record: Json): string =>
  archiveKeyOf({
    repositoryGuid: String(record.repositoryGuid),
    deletedAt: String(record.deletedAt),
  });

/** The GUIDs that stand under two names in one of these documents. An older rdc could leave such a pair. */
function doubledGuids(...documents: readonly Json[]): ReadonlySet<string> {
  return new Set(
    documents.flatMap((sections) => {
      const guids = Object.values(familiesOf(sections)).flatMap((family) =>
        Object.values(tagsOf(family)).map((entry) => String(guidOf(entry)))
      );
      return guids.filter((guid, i) => guids.indexOf(guid) !== i);
    })
  );
}

/** What a live repository goes by: its GUID, and for a doubled one its name as well, in every document alike. */
const idOf = (guid: string, place: string, doubled: ReadonlySet<string>): string =>
  doubled.has(guid) ? `${guid} ${place}` : guid;

function viewOf(sections: Json, doubled: ReadonlySet<string>): View {
  const runtimes = runtimesOf(sections);
  const live = new Map<string, Live>();
  const loose = new Map<string, Loose>();
  for (const [name, tags] of Object.entries(runtimes)) {
    for (const [tag, runtime] of Object.entries(objectOr(tags))) {
      loose.set(placeOf({ name, tag }), { name, tag, runtime });
    }
  }
  for (const [name, family] of Object.entries(familiesOf(sections))) {
    const { placement } = objectOr(family);
    for (const [tag, entry] of Object.entries(tagsOf(family))) {
      const place = placeOf({ name, tag });
      const runtime = loose.get(place)?.runtime;
      live.set(idOf(String(guidOf(entry)), place, doubled), {
        ...{ name, tag, entry: objectOr(entry), runtime, placement },
      });
      loose.delete(place);
    }
  }
  const records = new Map(recordsOf(sections).map((record) => [recordKey(record), record]));
  return { families: familiesOf(sections), live, loose, records };
}

/** The merge under way. */
interface Merge {
  read: View;
  mine: View;
  newest: View;
  onConflict: OnConflict;
  doubled: ReadonlySet<string>;
  leftOut: Set<string>;
  stayed: { from: string; to: string }[];
  kept: string[];
}

/** One value both sides may have changed, field by field. `at` is its pointer in the settings. */
function mergeFields(
  merge: Merge,
  subject: string,
  at: string,
  [read, mine, newest]: readonly [unknown, unknown, unknown]
): unknown {
  const result = merge3(read, mine, newest);
  if (result.conflicts.length > 0 && merge.onConflict === 'refuse') {
    refuse(subject, union(result.conflicts.map(({ pointer }) => fieldOf(pointer))));
  }
  merge.kept.push(...result.conflicts.map(({ pointer }) => `${at}${pointer}`));
  return withMine(result);
}

// ---------------------------------------------------------------------------------------------------------------------
// One live repository

const entryPointer = ({ name, tag }: Live): string =>
  `${leafPointer(REPOSITORIES, name)}/tags/${tag}`;

/** Everything a sentence can say of a live repository, side by side. */
const fieldsOfLive = ({ name, tag, entry, runtime, placement }: Live): Json => ({
  ...entry,
  ...objectOr(runtime),
  name: placeOf({ name, tag }),
  placement,
});

/** Whether the writer changed the runtime of a repository and nothing else of it. */
const isNoteOnly = (read: Live, mine: Live): boolean =>
  isSame({ ...read, runtime: null }, { ...mine, runtime: null });

/** Whether a person's own command gave the name of a repository to another one, and never removed the repository itself. */
function isNameTaken({ mine, onConflict }: Merge, read: Live): boolean {
  const isArchived = [...mine.records.values()].some(
    (record) => guidOf(record) === guidOf(read.entry)
  );
  if (onConflict === 'refuse' || isArchived) return false;
  return [...mine.live.values()].some((other) => placeOf(other) === placeOf(read));
}

/** Whether the writer took away one name of a doubled GUID and gave it a new one. */
function isPutElsewhere({ read, mine, doubled }: Merge, gone: Live): boolean {
  const guid = String(guidOf(gone.entry));
  if (!doubled.has(guid)) return false;
  return [...mine.live].some(([id, { entry }]) => guidOf(entry) === guid && !read.live.has(id));
}

/** The writer removed it: gone from the newest settings too, as long as it is still what and where it was. */
function removeLive(merge: Merge, read: Live, newest: Live | undefined): Live | undefined {
  if (!newest) return undefined;
  const isRenamed = placeOf(read) !== placeOf(newest);
  if (isRenamed && isNameTaken(merge, read)) {
    merge.stayed.push({ from: placeOf(read), to: placeOf(newest) });
    return newest;
  }
  const isMoved =
    keyOf(read.entry) !== keyOf(newest.entry) || !isSame(read.placement, newest.placement);
  // Of a doubled GUID nobody can say that it was renamed, so a note of others on it is not dropped on the way.
  const isLost = isPutElsewhere(merge, read) && !isSame(read.entry, newest.entry);
  if (isMoved || isRenamed || isLost) {
    refuse(placeOf(read), changedKeys(fieldsOfLive(read), fieldsOfLive(newest)));
  }
  return undefined;
}

/** The writer made it, or brought it back. */
function addLive(merge: Merge, mine: Live, newest: Live | undefined): Live {
  if (!newest) return mine;
  const subject = placeOf(mine);
  const isIt = placeOf(newest) === subject && keyOf(newest.entry) === keyOf(mine.entry);
  if (!isIt || !isSame(newest.placement, mine.placement)) return refuse(subject);
  const at = entryPointer(mine);
  return {
    ...newest,
    entry: objectOr(mergeFields(merge, subject, at, [undefined, mine.entry, newest.entry])),
    runtime: withMine(merge3(undefined, mine.runtime, newest.runtime)),
  };
}

/** Which of two values the merge leaves where only one may count: the one the writer changed, on what it read. */
function moved<T>(subject: string, field: string, [read, mine, newest]: readonly [T, T, T]): T {
  if (isSame(read, mine)) return newest;
  if (isSame(newest, read) || isSame(newest, mine)) return mine;
  return refuse(subject, [field]);
}

function mergeRuntime(
  merge: Merge,
  [read, mine, newest]: readonly [Live, Live, Live],
  subject: string
): unknown {
  const result = merge3(read.runtime, mine.runtime, newest.runtime);
  if (result.conflicts.length === 0) return result.merged;
  if (merge.onConflict === 'mine') {
    const at = `${leafPointer(STATE, RUNTIMES)}/${mine.name}/${mine.tag}`;
    merge.kept.push(...result.conflicts.map(({ pointer }) => `${at}${pointer}`));
    return withMine(result);
  }
  const isNetwork = result.conflicts.some(
    ({ pointer }) => pointer === '' || fieldOf(pointer) === 'networkId'
  );
  if (isNetwork && !isNoteOnly(read, mine)) refuse(subject, ['networkId']);
  // What others noted there stays, and the app is named: nobody can say which of the two notes is the newer one.
  merge.leftOut.add(subject);
  return isNetwork ? newest.runtime : result.merged;
}

/** The writer changed it. */
function changeLive(
  merge: Merge,
  read: Live,
  mine: Live,
  newest: Live | undefined
): Live | undefined {
  const subject = placeOf(mine);
  const isKnown =
    newest !== undefined && [read, mine].some(({ entry }) => keyOf(entry) === keyOf(newest.entry));
  if (!isKnown) {
    if (!isNoteOnly(read, mine)) {
      refuse(subject, changedKeys(fieldsOfLive(read), fieldsOfLive(mine)));
    }
    merge.leftOut.add(subject);
    return newest;
  }
  const three = [read, mine, newest] as const;
  const names = three.map(({ name, tag }) => ({ name, tag }));
  const entries = [read.entry, mine.entry, newest.entry] as const;
  return {
    ...moved(subject, 'name', names as unknown as readonly [Live, Live, Live]),
    entry: objectOr(mergeFields(merge, subject, entryPointer(mine), entries)),
    runtime: mergeRuntime(merge, three, subject),
    placement: moved(subject, 'placement', [read.placement, mine.placement, newest.placement]),
  };
}

function mergeLive(merge: Merge, id: string): Live | undefined {
  const [read, mine, newest] = [merge.read, merge.mine, merge.newest].map(({ live }) =>
    live.get(id)
  );
  if (isSame(read, mine)) return newest;
  if (!mine) return removeLive(merge, read as Live, newest);
  return read ? changeLive(merge, read, mine, newest) : addLive(merge, mine, newest);
}

/** Every live repository after the merge, the newest settings' own first. No two have one name. */
function mergeAllLive(merge: Merge): Map<string, Live> {
  const { read, mine, newest } = merge;
  const out = new Map<string, Live>();
  const places = new Set<string>();
  for (const id of union(newest.live.keys(), mine.live.keys(), read.live.keys())) {
    const live = mergeLive(merge, id);
    if (!live) continue;
    const place = placeOf(live);
    if (places.has(place)) refuse(place, ['repositoryGuid']);
    places.add(place);
    out.set(id, live);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// Network IDs

const networkIdOf = (live: Live | undefined): unknown => objectOr(live?.runtime).networkId;

/** Whether two families lie on two machines for certain. A named datastore can lie on any of them. */
const isElsewhere = (a: Live, b: Live): boolean => {
  const [one, other] = [a, b].map(({ placement }) => objectOr(placement).machine);
  return typeof one === 'string' && typeof other === 'string' && one !== other;
};

/** Whether two repositories have one network ID and may lie on one machine. */
function isClash(live: ReadonlyMap<string, Live>, a: string, b: string): boolean {
  const [one, other] = [live.get(a), live.get(b)];
  if (!one || !other || networkIdOf(one) === undefined) return false;
  return networkIdOf(one) === networkIdOf(other) && !isElsewhere(one, other);
}

/** The repositories that share a network ID, by the ID. */
function sharedNetworkIds(live: ReadonlyMap<string, Live>): string[][] {
  const groups = new Map<unknown, string[]>();
  for (const [id, one] of live) {
    const networkId = networkIdOf(one);
    if (networkId !== undefined) groups.set(networkId, [...(groups.get(networkId) ?? []), id]);
  }
  return [...groups.values()].filter((ids) => ids.length > 1);
}

/** Two repositories that a merge would put on one machine with one network ID. What was so before, or is the writer's own, stays. */
function newClash({ mine, newest }: Merge, live: ReadonlyMap<string, Live>) {
  const isNew = (a: string, b: string): boolean =>
    isClash(live, a, b) && !isClash(newest.live, a, b) && !isClash(mine.live, a, b);
  return sharedNetworkIds(live)
    .flatMap((ids) => ids.flatMap((a, i) => ids.slice(i + 1).map((b) => [a, b] as const)))
    .find(([a, b]) => isNew(a, b));
}

/** No merge brings such a clash. Where the writer noted a network ID and nothing else, the note is left out; else it is refused. */
function assertNetworkIds(merge: Merge, live: Map<string, Live>): void {
  const { read, mine, newest } = merge;
  const isSetByWriter = (id: string): boolean => {
    const [before, after] = [read.live.get(id), mine.live.get(id)];
    return !isSame(
      [networkIdOf(before), before?.placement],
      [networkIdOf(after), after?.placement]
    );
  };
  for (let clash = newClash(merge, live); clash; clash = newClash(merge, live)) {
    const id = clash.find(isSetByWriter) ?? clash[0];
    const [one, before, after, theirs] = [live, read.live, mine.live, newest.live].map((all) =>
      all.get(id)
    );
    const subject = placeOf(one as Live);
    const isNote = before && after && theirs && isNoteOnly(before, after);
    if (!isNote || isSame(one?.runtime, theirs.runtime)) return refuse(subject, ['networkId']);
    merge.leftOut.add(subject);
    live.set(id, { ...(one as Live), runtime: theirs.runtime });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Families

const withoutOwn = (family: unknown): Json | undefined => {
  if (!isPlainObject(family)) return undefined;
  const { tags: _tags, placement: _placement, ...rest } = family;
  return rest;
};

/** The family in one document that became `name`: the one with that name, else the one its first repository was in. */
const familyIn = (view: View, name: string, id: string): unknown =>
  view.families[name] ?? view.families[view.live.get(id)?.name ?? ''];

/** Where a family lies: every repository in it says the same, or the change is refused. */
function placementOf(merge: Merge, name: string, members: readonly (readonly [string, Live])[]) {
  const [[, first]] = members;
  const other = members.find(([, live]) => !isSame(live.placement, first.placement));
  if (!other) return first.placement;
  const stranger = members.find(([id]) => !merge.read.live.has(id) || !merge.mine.live.has(id));
  return refuse(stranger ? placeOf(stranger[1]) : name, ['placement']);
}

const isDangling = (family: unknown): boolean => {
  const { grand } = objectOr(family);
  return typeof grand === 'string' && !(grand in tagsOf(family));
};

/** One family with its repositories. When its main tag has left it, another one is the main tag. */
function familyOf(merge: Merge, name: string, members: readonly (readonly [string, Live])[]): Json {
  const [[id]] = members;
  const [read, mine, newest] = [merge.read, merge.mine, merge.newest].map((view) =>
    withoutOwn(familyIn(view, name, id))
  );
  const placement = placementOf(merge, name, members);
  const tags = Object.fromEntries(members.map(([, { tag, entry }]) => [tag, entry]));
  const fields = objectOr(withMine(merge3(read, mine ?? newest, newest ?? mine)));
  const family: Json = { ...(placement === undefined ? {} : { placement }), ...fields, tags };
  const wasSo = [merge.mine, merge.newest].some((view) => isDangling(view.families[name]));
  if (!isDangling(family) || wasSo) return family;
  return { ...family, grand: grandTagFor(name, tags as never) };
}

/** Families without a tag: the newest settings' own that the writer left alone, and those it wrote so. */
function emptyFamilies({ read, mine, newest }: Merge): [string, unknown][] {
  const isEmpty = (family: unknown): boolean =>
    isPlainObject(family) && Object.keys(tagsOf(family)).length === 0;
  const names = union(Object.keys(newest.families), Object.keys(mine.families));
  return names.flatMap((name): [string, unknown][] => {
    const [r, m, n] = [read, mine, newest].map(({ families }) => families[name]);
    if (isEmpty(m) && (r === undefined || n !== undefined)) return [[name, m]];
    return isEmpty(n) && isSame(r, m) ? [[name, n]] : [];
  });
}

function mergeFamilies(merge: Merge, live: ReadonlyMap<string, Live>): Json {
  const members = new Map<string, [string, Live][]>();
  for (const one of live) members.set(one[1].name, [...(members.get(one[1].name) ?? []), one]);
  const out: Json = Object.fromEntries(emptyFamilies(merge));
  for (const [name, list] of members) out[name] = familyOf(merge, name, list);
  return out;
}

/** The runtimes under a name that no repository has after the merge. */
function looseRuntimes(merge: Merge, places: ReadonlySet<string>): Loose[] {
  const { read, mine, newest } = merge;
  const placesOf = (all: ReadonlyMap<string, Live | Loose>) => [...all.values()].map(placeOf);
  // What a removed repository left under its name goes with it, though somebody else has removed its entry first.
  const held = new Set([...placesOf(mine.live), ...placesOf(mine.loose)]);
  const removed = new Set(placesOf(read.live).filter((place) => !held.has(place)));
  const all = union(newest.loose.keys(), mine.loose.keys(), read.loose.keys());
  return all.flatMap((place): Loose[] => {
    const [r, m, n] = [read, mine, newest].map(({ loose }) => loose.get(place));
    if (!isSame(r, m) && places.has(place)) merge.leftOut.add(place);
    if (places.has(place) || removed.has(place)) return [];
    const runtime = withMine(merge3(r?.runtime, m?.runtime, n?.runtime));
    return runtime === undefined ? [] : [{ ...((r ?? m ?? n) as Loose), runtime }];
  });
}

/** The runtimes: of every live repository its own, and beside them the loose ones. */
function mergeRuntimes(merge: Merge, live: ReadonlyMap<string, Live>): Json {
  const own = [...live.values()].filter(({ runtime }) => runtime !== undefined);
  const loose = looseRuntimes(merge, new Set([...live.values()].map(placeOf)));
  const out: Record<string, Json> = {};
  for (const { name, tag, runtime } of [...own, ...loose]) {
    out[name] = { ...out[name], [tag]: runtime };
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------------
// The archive

const nameOfRecord = (record: Json): string => `${String(record.name)}:${String(record.tag)}`;

/** The record a delete makes of a live repository, with the name, the time and the kept disk that `like` says. */
function recordOf(live: Live, like: Json): Json {
  const flat = {
    ...live.entry,
    ...(live.placement === undefined ? {} : { placement: live.placement }),
    ...objectOr(live.runtime),
  } as unknown as ArchivedRepository;
  return archivedRecordOf(flat, String(like.name), String(like.tag), String(like.deletedAt), {
    aside: asideFieldsOf(like),
    isDeleted: like.secrets === undefined,
  }) as unknown as Json;
}

/** The record of a repository the writer archived, built from what the newest settings say of it. */
function archivedNow(merge: Merge, guid: string, mine: Json): Json | undefined {
  const id = idOf(guid, nameOfRecord(mine), merge.doubled);
  const [read, newest] = [merge.read.live.get(id), merge.newest.live.get(id)];
  if (!read || merge.mine.live.has(id)) return mine;
  if (newest) {
    return objectOr(withMine(merge3(recordOf(read, mine), mine, recordOf(newest, mine))));
  }
  // Somebody else has removed it first. Their record of it stands, if it holds this key; without one this keeps the key.
  const theirs = [...merge.newest.records.values()].filter((record) => guidOf(record) === guid);
  if (theirs.some((record) => keyOf(record) !== keyOf(mine))) {
    refuse(nameOfRecord(mine), ['credential']);
  }
  return theirs.length > 0 ? undefined : mine;
}

/** A record the writer changed or dropped. */
function changedRecord(
  merge: Merge,
  read: Json,
  mine: Json | undefined,
  newest: Json | undefined
): Json | undefined {
  const isKeyMoved = [mine ?? read, newest ?? read].some((other) => keyOf(other) !== keyOf(read));
  if (isKeyMoved) refuse(nameOfRecord(read), ['credential']);
  if (!mine) return undefined;
  if (!newest) {
    merge.leftOut.add(nameOfRecord(read));
    return undefined;
  }
  return objectOr(withMine(merge3(read, mine, newest)));
}

/** The records a delete drops by age beside the one it adds. That is decided again on the newest settings. */
function droppedByAge({ read, mine }: Merge): ReadonlySet<string> {
  const added = [...mine.records].filter(([key]) => !read.records.has(key));
  if (added.length === 0) return new Set();
  const all = [...read.records.values(), ...added.map(([, record]) => record)];
  const kept = new Set(boundRecords(all, mine.families).map(recordKey));
  return new Set([...read.records.keys()].filter((key) => !kept.has(key)));
}

const boundRecords = (records: readonly Json[], families: Json): Json[] =>
  boundArchive(
    records as unknown as ArchivedRepository[],
    liveKeyHolders(families)
  ) as unknown as Json[];

/**
 * The archive bounded, once and last: a record stays as long as nothing that is live in the end holds its key. A late
 * result that archived something has it done here, since no run on a slice sees the whole archive. A person's own command
 * has bounded it itself or left it alone on purpose (`config prune`), so its choice stands.
 */
function withBoundArchive({ read, mine }: Versions, merged: Json, onConflict: OnConflict): Json {
  const [before, after] = [read, mine].map((doc) => new Set(recordsOf(doc).map(recordKey)));
  const isAdded = [...after].some((key) => !before.has(key));
  const isBounded = onConflict === 'refuse' || [...before].some((key) => !after.has(key));
  if (!isAdded || !isBounded) return merged;
  return { ...merged, [ARCHIVE]: boundRecords(recordsOf(merged), familiesOf(merged)) };
}

function mergeRecord(merge: Merge, key: string, byAge: ReadonlySet<string>): Json | undefined {
  const [read, mine, newest] = [merge.read, merge.mine, merge.newest].map(({ records }) =>
    records.get(key)
  );
  if (isSame(read, mine) || (!mine && byAge.has(key))) return newest;
  if (read) return changedRecord(merge, read, mine, newest);
  const added = mine as Json;
  if (newest && keyOf(newest) !== keyOf(added)) return refuse(nameOfRecord(added), ['credential']);
  return newest ?? archivedNow(merge, String(guidOf(added)), added);
}

function mergeArchive(merge: Merge): Json[] {
  const { read, mine, newest } = merge;
  const byAge = droppedByAge(merge);
  return union(newest.records.keys(), mine.records.keys(), read.records.keys()).flatMap(
    (key): Json[] => {
      const record = mergeRecord(merge, key, byAge);
      return record ? [record] : [];
    }
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// The disk keys

interface KeyHolder {
  subject: string;
  guid: unknown;
  key: string;
}

/** Every disk key a document holds, live or in the archive. */
function keyHolders(sections: Json): KeyHolder[] {
  const live = Object.entries(familiesOf(sections)).flatMap(([name, family]) =>
    Object.entries(tagsOf(family)).map(([tag, entry]) => ({ subject: `${name}:${tag}`, entry }))
  );
  const archived = recordsOf(sections).map((entry) => ({ subject: nameOfRecord(entry), entry }));
  return [...live, ...archived].flatMap(({ subject, entry }) => {
    const key = keyOf(entry);
    return key === undefined ? [] : [{ subject, guid: guidOf(entry), key }];
  });
}

const keysOfGuid = (sections: Json, guid: unknown): string[] =>
  keyHolders(sections).flatMap((holder) => (holder.guid === guid ? [holder.key] : []));

/** A result that comes from a server or the portal gives no app another disk key, also when nobody else wrote. */
function refuseNewKey(subject: string, isOwnChange: boolean): never {
  if (!isOwnChange) return refuse(subject, ['credential']);
  throw new LateResultRefusedError(
    ...[subject, ['credential'], []],
    `This command would give "${subject}" another disk key, which only a computer that has the config may do, so its result was not saved. Run \`rdc config edit\` there.`
  );
}

/**
 * The last word, whatever was merged. A key of the newest settings is still there, unless the writer read it and its own
 * document holds it nowhere: only a removal that itself saw the last holder ends a key. A repository that is still there
 * has the key it had; a person's own command may give it a new one (`mine`), a late result may not.
 */
export function assertKeysKept(
  { read, mine, newest }: Versions,
  merged: Json,
  onConflict: OnConflict
): void {
  const [before, ended, after] = [read, mine, merged].map(keyHolders);
  const [keysBefore, keysEnded, keysAfter] = [before, ended, after].map(
    (holders) => new Set(holders.map(({ key }) => key))
  );
  for (const { subject, guid, key } of keyHolders(newest)) {
    const own = after.filter((holder) => holder.guid === guid);
    const isReplaced = own.length > 0 && !own.some((holder) => holder.key === key);
    if (isReplaced && onConflict === 'refuse')
      refuseNewKey(subject, isSame(keysOfGuid(newest, guid), keysOfGuid(read, guid)));
    const isEndedByWriter = keysBefore.has(key) && !keysEnded.has(key);
    if (!keysAfter.has(key) && !isEndedByWriter) refuse(subject);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The whole

/** The parts of the settings that say what repositories there are. */
const partsOf = (sections: Json): Json => ({
  [REPOSITORIES]: sections[REPOSITORIES],
  [ARCHIVE]: sections[ARCHIVE],
  [RUNTIMES]: objectOr(sections[STATE])[RUNTIMES],
});

/** `newest` with these parts. An empty one stays only where the writer left it so. */
function withParts(newest: Json, mine: Json, parts: Json): Json {
  const own = partsOf(mine);
  const isHeld = (value: unknown): boolean => Object.keys((value ?? {}) as object).length > 0;
  const keep = (name: string): unknown =>
    isHeld(parts[name]) || (own[name] !== undefined && !isHeld(own[name]))
      ? parts[name]
      : undefined;
  const set = (target: Json, name: string, value: unknown): Json => {
    const { [name]: _old, ...rest } = target;
    return value === undefined ? rest : { ...rest, [name]: value };
  };
  const state = set(objectOr(newest[STATE]), RUNTIMES, keep(RUNTIMES));
  const isStateHeld = isHeld(state) || isSame(mine[STATE], {});
  const withLists = set(set(newest, REPOSITORIES, keep(REPOSITORIES)), ARCHIVE, keep(ARCHIVE));
  return set(withLists, STATE, isStateHeld ? state : undefined);
}

/** The settings after a merge of the repositories. */
export interface MergedEntries {
  sections: Json;
  /** The apps whose notes were left out, since they changed meanwhile. Everything else is in `sections`. */
  leftOut: string[];
  /** The apps whose name this change gave to another one: they stay, under the name others gave them (`mine` only). */
  stayed: { from: string; to: string }[];
  /** The pointers where the writer's own value won over another one (`mine` only). */
  kept: string[];
}

const NOTHING_TO_SAY = { leftOut: [], stayed: [], kept: [] };

function mergedParts(versions: Versions, onConflict: OnConflict): MergedEntries {
  const { read, mine, newest } = versions;
  const doubled = doubledGuids(read, mine, newest);
  const merge: Merge = {
    ...{
      read: viewOf(read, doubled),
      mine: viewOf(mine, doubled),
      newest: viewOf(newest, doubled),
    },
    ...{ onConflict, doubled, leftOut: new Set<string>(), stayed: [], kept: [] },
  };
  const live = mergeAllLive(merge);
  assertNetworkIds(merge, live);
  const parts = {
    [REPOSITORIES]: mergeFamilies(merge, live),
    [ARCHIVE]: mergeArchive(merge),
    [RUNTIMES]: mergeRuntimes(merge, live),
  };
  const sections = withParts(versions.newest, versions.mine, parts);
  const { leftOut, stayed, kept } = merge;
  return { sections, leftOut: [...leftOut], stayed, kept };
}

/**
 * `newest` with one writer's change to the repositories, their runtime and the archive; every other part is as in `newest`.
 * Throws {@link LateResultRefusedError}, and then nothing is to be saved.
 */
export function mergeEntries(versions: Versions, onConflict: OnConflict): MergedEntries {
  const [read, mine, newest] = [versions.read, versions.mine, versions.newest].map(partsOf);
  if (isSame(read, mine)) {
    return { sections: structuredClone(versions.newest), ...NOTHING_TO_SAY };
  }
  const merged = isSame(read, newest)
    ? { sections: withParts(versions.newest, versions.mine, mine), ...NOTHING_TO_SAY }
    : mergedParts(versions, onConflict);
  const sections = withBoundArchive(versions, merged.sections, onConflict);
  assertKeysKept(versions, sections, onConflict);
  return { ...merged, sections: structuredClone(sections) };
}

// ---------------------------------------------------------------------------------------------------------------------
// A change in words

const lyingAt = (placement: unknown): string => {
  const { machine, datastore } = objectOr(placement);
  if (typeof machine === 'string') return ` on machine ${machine}`;
  return typeof datastore === 'string' ? ` in datastore ${datastore}` : '';
};

const networkWords = (live: Live): string => {
  const id = networkIdOf(live);
  return typeof id === 'number' ? `, network ID ${id}` : '';
};

function liveInWords(read: Live | undefined, mine: Live | undefined): string {
  if (!mine) return `"${placeOf(read as Live)}" was removed`;
  const name = `"${placeOf(mine)}"`;
  if (!read)
    return `${name} is new${lyingAt(mine.placement)} (GUID ${String(guidOf(mine.entry))}${networkWords(mine)})`;
  const said: string[] = [];
  if (placeOf(read) !== placeOf(mine)) said.push(`was called "${placeOf(read)}"`);
  if (!isSame(read.placement, mine.placement)) said.push(`lies${lyingAt(mine.placement)} now`);
  const fields = changedKeys(
    { ...read.entry, ...objectOr(read.runtime) },
    { ...mine.entry, ...objectOr(mine.runtime) }
  );
  if (fields.length > 0) said.push(`has another ${fields.join(', ')}${networkWords(mine)}`);
  return `${name} ${said.join(', ')}`;
}

/** What a change says of the repositories, in words: names, places and network IDs, never a key or the value of a secret. */
export function entriesInWords(read: Json, mine: Json): string[] {
  const doubled = doubledGuids(read, mine);
  const [before, after] = [viewOf(read, doubled), viewOf(mine, doubled)];
  return union(before.live.keys(), after.live.keys())
    .filter((id) => !isSame(before.live.get(id), after.live.get(id)))
    .map((id) => liveInWords(before.live.get(id), after.live.get(id)));
}
