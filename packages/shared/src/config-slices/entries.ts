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
import { merge3 } from '../config-schema/merge3.js';
import { grandTagFor } from '../policy/grand-tag.js';
import { omitKey } from '../utils/omit-key.js';
import { assertKeysKept, mergeArchive, withBoundArchive } from './entry-archive.js';
import {
  ARCHIVE,
  changedKeys,
  doubledGuids,
  fieldOf,
  guidOf,
  isPlainObject,
  isSame,
  type Json,
  keyOf,
  type Live,
  type Loose,
  type Merge,
  mergeFields,
  type OnConflict,
  objectOr,
  placeOf,
  REPOSITORIES,
  RUNTIMES,
  refuse,
  STATE,
  tagsOf,
  union,
  type Versions,
  type View,
  viewOf,
  withMine,
} from './entry-view.js';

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
  return omitKey(omitKey(family, 'tags'), 'placement');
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
    const rest = omitKey(target, name);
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
