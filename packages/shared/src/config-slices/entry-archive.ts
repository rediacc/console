/**
 * The archive in a merge of two writers, and the last word on the disk keys (entries.ts has the rules).
 */

import { merge3 } from '../config-schema/merge3.js';
import { type ArchivedRepository } from '../config-schema/schemas.js';
import { archivedRecordOf, asideFieldsOf, boundArchive, liveKeyHolders } from './archive.js';
import {
  ARCHIVE,
  familiesOf,
  guidOf,
  idOf,
  isSame,
  type Json,
  keyOf,
  LateResultRefusedError,
  type Live,
  type Merge,
  type OnConflict,
  objectOr,
  recordKey,
  recordsOf,
  refuse,
  tagsOf,
  union,
  type Versions,
  withMine,
} from './entry-view.js';

export const nameOfRecord = (record: Json): string =>
  `${String(record.name)}:${String(record.tag)}`;

/** The record a delete makes of a live repository, with the name, the time and the kept disk that `like` says. */
export function recordOf(live: Live, like: Json): Json {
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
export function archivedNow(merge: Merge, guid: string, mine: Json): Json | undefined {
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
export function changedRecord(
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
export function droppedByAge({ read, mine }: Merge): ReadonlySet<string> {
  const added = [...mine.records].filter(([key]) => !read.records.has(key));
  if (added.length === 0) return new Set();
  const all = [...read.records.values(), ...added.map(([, record]) => record)];
  const kept = new Set(boundRecords(all, mine.families).map(recordKey));
  return new Set([...read.records.keys()].filter((key) => !kept.has(key)));
}

export const boundRecords = (records: readonly Json[], families: Json): Json[] =>
  boundArchive(
    records as unknown as ArchivedRepository[],
    liveKeyHolders(families)
  ) as unknown as Json[];

/**
 * The archive bounded, once and last: a record stays as long as nothing that is live in the end holds its key. A late
 * result that archived something has it done here, since no run on a slice sees the whole archive. A person's own command
 * has bounded it itself or left it alone on purpose (`config prune`), so its choice stands.
 */
export function withBoundArchive(
  { read, mine }: Versions,
  merged: Json,
  onConflict: OnConflict
): Json {
  const [before, after] = [read, mine].map((doc) => new Set(recordsOf(doc).map(recordKey)));
  const isAdded = [...after].some((key) => !before.has(key));
  const isBounded = onConflict === 'refuse' || [...before].some((key) => !after.has(key));
  if (!isAdded || !isBounded) return merged;
  return { ...merged, [ARCHIVE]: boundRecords(recordsOf(merged), familiesOf(merged)) };
}

export function mergeRecord(
  merge: Merge,
  key: string,
  byAge: ReadonlySet<string>
): Json | undefined {
  const [read, mine, newest] = [merge.read, merge.mine, merge.newest].map(({ records }) =>
    records.get(key)
  );
  if (isSame(read, mine) || (!mine && byAge.has(key))) return newest;
  if (read) return changedRecord(merge, read, mine, newest);
  const added = mine as Json;
  if (newest && keyOf(newest) !== keyOf(added)) return refuse(nameOfRecord(added), ['credential']);
  return newest ?? archivedNow(merge, String(guidOf(added)), added);
}

export function mergeArchive(merge: Merge): Json[] {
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

export interface KeyHolder {
  subject: string;
  guid: unknown;
  key: string;
}

/** Every disk key a document holds, live or in the archive. */
export function keyHolders(sections: Json): KeyHolder[] {
  const live = Object.entries(familiesOf(sections)).flatMap(([name, family]) =>
    Object.entries(tagsOf(family)).map(([tag, entry]) => ({ subject: `${name}:${tag}`, entry }))
  );
  const archived = recordsOf(sections).map((entry) => ({ subject: nameOfRecord(entry), entry }));
  return [...live, ...archived].flatMap(({ subject, entry }) => {
    const key = keyOf(entry);
    return key === undefined ? [] : [{ subject, guid: guidOf(entry), key }];
  });
}

export const keysOfGuid = (sections: Json, guid: unknown): string[] =>
  keyHolders(sections).flatMap((holder) => (holder.guid === guid ? [holder.key] : []));

/** A result that comes from a server or the portal gives no app another disk key, also when nobody else wrote. */
export function refuseNewKey(subject: string, isOwnChange: boolean): never {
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
