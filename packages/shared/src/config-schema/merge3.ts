/**
 * One leaf-level 3-way merge of config documents (PLAN-config-change-awareness.md D1).
 *
 * `merge3(base, local, remote)` merges the edits two writers made to the same `base`. Plain objects
 * recurse by key; arrays and primitives are leaves, except a list named in `keyedLists`, which merges
 * entry by entry under an identity function (an entry one side appended is added, one it removed is
 * dropped unless the other side changed it; an entry both sides changed differently, or one side
 * changed and the other removed, is a conflict at `<list pointer>/<index>`). The leaf rule: a side that left a leaf equal to base takes the other side; both sides
 * equal take either; otherwise the leaf is a conflict and `merged` holds the remote value until
 * `resolve` picks a side.
 *
 * A key that does not exist is "absent", spelled `undefined` in a conflict's sides. Absence takes part
 * in the leaf rule like any value: a key deleted on one side and unchanged on the other is deleted;
 * deleted on one side and changed on the other is a conflict. Because the rule is applied before
 * recursion, a subtree deleted on one side while the other changed a leaf inside it is ONE conflict
 * at the subtree's pointer, never a half-deleted subtree. An object both sides kept stays an object,
 * so a section emptied by merged deletions stays `{}`.
 *
 * Pointers are RFC 6901, the form `diffDocs` and the walker use. The schema check is the caller's,
 * after `resolve`.
 */

import { buildPointer } from './walker.js';

/** Identity of one entry of a keyed list. */
export type KeyedListIdentity = (entry: unknown) => string;

export interface Merge3Options {
  /**
   * Lists merged entry by entry, by pointer template (a template segment `*` matches any single
   * segment). Defaults to `CONFIG_KEYED_LISTS`.
   */
  keyedLists?: Readonly<Record<string, KeyedListIdentity>>;
}

/** One leaf the two sides changed differently. `undefined` on a side means the key is absent there. */
export interface Merge3Conflict {
  pointer: string;
  base: unknown;
  local: unknown;
  remote: unknown;
}

export interface Merge3Result {
  /** The merged document, holding the remote value at every conflict. */
  merged: unknown;
  conflicts: Merge3Conflict[];
}

/** Which side `resolve` keeps at a conflict's pointer. */
export type Merge3Choice = 'local' | 'remote';

/**
 * The config schema's keyed lists. The repository archive (`resources.deletedRepositories`) is the one
 * list whose entries are records with an identity: a GUID plus the deletion time, since one GUID can be
 * archived, restored and archived again. Every other array in the schema is a value list (ports, CIDRs,
 * include globs, pool disks) and merges as one leaf.
 */
export const CONFIG_KEYED_LISTS: Readonly<Record<string, KeyedListIdentity>> = {
  '/resources/deletedRepositories': (entry) => {
    const record = entry as { repositoryGuid?: unknown; deletedAt?: unknown };
    return `${String(record.repositoryGuid)}\u0000${String(record.deletedAt)}`;
  },
};

type Plain = Record<string, unknown>;

function isPlainObject(value: unknown): value is Plain {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value) as unknown;
  return proto === Object.prototype || proto === null;
}

/** An own key holding `undefined` is absent, as it is in JSON. */
function present(obj: Plain, key: string): boolean {
  return Object.hasOwn(obj, key) && obj[key] !== undefined;
}

function jsonEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    return a.every((item, i) => jsonEqual(item, b[i]));
  }
  if (isPlainObject(a)) {
    if (!isPlainObject(b)) return false;
    const aKeys = Object.keys(a).filter((k) => present(a, k));
    const bKeys = Object.keys(b).filter((k) => present(b, k));
    if (aKeys.length !== bKeys.length) return false;
    return aKeys.every((k) => present(b, k) && jsonEqual(a[k], b[k]));
  }
  return false;
}

/** Set an own key, so a `__proto__` key stays data and never reaches a prototype. */
function setOwn(obj: Plain, key: string, value: unknown): void {
  Object.defineProperty(obj, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function clone<T>(value: T): T {
  return value === undefined ? value : structuredClone(value);
}

function matchesTemplate(segments: readonly string[], template: string): boolean {
  if (template === '') return segments.length === 0;
  const parts = template
    .split('/')
    .slice(1)
    .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
  if (parts.length !== segments.length) return false;
  return parts.every((part, i) => part === '*' || part === segments[i]);
}

interface MergeContext {
  keyedLists: Readonly<Record<string, KeyedListIdentity>>;
  conflicts: Merge3Conflict[];
}

function keyedIdentity(
  segments: readonly string[],
  keyedLists: MergeContext['keyedLists']
): KeyedListIdentity | undefined {
  for (const [template, identity] of Object.entries(keyedLists)) {
    if (matchesTemplate(segments, template)) return identity;
  }
  return undefined;
}

function isListOrAbsent(value: unknown): value is unknown[] | undefined {
  return value === undefined || Array.isArray(value);
}

/** What `mergeKeyedList` builds: the merged entries by id, and the conflicts waiting for their index. */
interface KeyedMergeState {
  out: Map<string, unknown>;
  conflictAt: Map<string, Merge3Conflict>;
  absent: Merge3Conflict[];
}

function keyedConflict(
  baseEntry: unknown,
  localEntry: unknown,
  remoteEntry: unknown
): Merge3Conflict {
  return {
    pointer: '',
    base: clone(baseEntry),
    local: clone(localEntry),
    remote: clone(remoteEntry),
  };
}

/** One remote entry: kept as remote has it unless only local changed it (then local's, or dropped). */
function mergeRemoteEntry(
  id: string,
  entry: unknown,
  baseEntry: unknown,
  localEntry: unknown,
  state: KeyedMergeState
): void {
  const localChanged = !jsonEqual(localEntry, baseEntry);
  if (jsonEqual(localEntry, entry) || !localChanged) {
    state.out.set(id, clone(entry));
  } else if (!jsonEqual(entry, baseEntry)) {
    state.out.set(id, clone(entry));
    state.conflictAt.set(id, keyedConflict(baseEntry, localEntry, entry));
  } else if (localEntry !== undefined) {
    state.out.set(id, clone(localEntry));
  }
}

/** One local entry the remote list lacks: an append is kept, a change to a remote-removed entry conflicts. */
function mergeLocalOnlyEntry(
  id: string,
  entry: unknown,
  baseEntry: unknown,
  state: KeyedMergeState
): void {
  if (baseEntry === undefined) state.out.set(id, clone(entry));
  else if (!jsonEqual(entry, baseEntry))
    state.absent.push(keyedConflict(baseEntry, entry, undefined));
}

function reportKeyedConflicts(
  state: KeyedMergeState,
  segments: readonly string[],
  ctx: MergeContext
): void {
  const ids = [...state.out.keys()];
  for (const [id, c] of state.conflictAt) {
    ctx.conflicts.push({ ...c, pointer: buildPointer([...segments, String(ids.indexOf(id))]) });
  }
  state.absent.forEach((c, k) => {
    ctx.conflicts.push({ ...c, pointer: buildPointer([...segments, String(ids.length + k)]) });
  });
}

/**
 * Merge a keyed list: the remote list, minus the entries local removed, plus the entries local
 * appended (one copy of an entry both sides appended). An entry the two sides disagree on is a
 * conflict at `<list pointer>/<index>`, the index in the merged list; an entry the remote removed and
 * local changed is absent from `merged`, so its index is past the end (in the order found). `resolve`
 * applies a `local` choice there by inserting the entry, or by removing it when local deleted it.
 */
function mergeKeyedList(
  segments: readonly string[],
  base: unknown[],
  local: unknown[],
  remote: unknown[],
  identity: KeyedListIdentity,
  ctx: MergeContext
): unknown[] {
  const baseById = new Map(base.map((entry) => [identity(entry), entry]));
  const localById = new Map(local.map((entry) => [identity(entry), entry]));
  const remoteIds = new Set(remote.map((entry) => identity(entry)));
  const state: KeyedMergeState = { out: new Map(), conflictAt: new Map(), absent: [] };
  for (const entry of remote) {
    const id = identity(entry);
    if (!state.out.has(id)) {
      mergeRemoteEntry(id, entry, baseById.get(id), localById.get(id), state);
    }
  }
  for (const entry of local) {
    const id = identity(entry);
    if (!(state.out.has(id) || remoteIds.has(id))) {
      mergeLocalOnlyEntry(id, entry, baseById.get(id), state);
    }
  }
  reportKeyedConflicts(state, segments, ctx);
  return [...state.out.values()];
}

function childOf(obj: Plain, key: string): unknown {
  return present(obj, key) ? obj[key] : undefined;
}

function mergeObject(
  segments: string[],
  base: Plain,
  local: Plain,
  remote: Plain,
  ctx: MergeContext
): Plain {
  const out: Plain = {};
  const keys = [
    ...Object.keys(remote),
    ...Object.keys(local).filter((k) => !Object.hasOwn(remote, k)),
  ];
  for (const key of keys) {
    const value = mergeNode(
      [...segments, key],
      childOf(base, key),
      childOf(local, key),
      childOf(remote, key),
      ctx
    );
    if (value !== undefined) setOwn(out, key, value);
  }
  return out;
}

function mergeAsKeyedList(
  segments: readonly string[],
  base: unknown,
  local: unknown,
  remote: unknown,
  ctx: MergeContext
): unknown[] | undefined {
  const identity = keyedIdentity(segments, ctx.keyedLists);
  if (!identity || !isListOrAbsent(base) || !isListOrAbsent(local) || !isListOrAbsent(remote)) {
    return undefined;
  }
  return mergeKeyedList(segments, base ?? [], local ?? [], remote ?? [], identity, ctx);
}

function mergeNode(
  segments: string[],
  base: unknown,
  local: unknown,
  remote: unknown,
  ctx: MergeContext
): unknown {
  if (jsonEqual(local, remote) || jsonEqual(remote, base)) return clone(local);
  if (jsonEqual(local, base)) return clone(remote);

  const keyed = mergeAsKeyedList(segments, base, local, remote, ctx);
  if (keyed) return keyed;
  const baseObj = base === undefined ? {} : base;
  if (isPlainObject(local) && isPlainObject(remote) && isPlainObject(baseObj)) {
    return mergeObject(segments, baseObj, local, remote, ctx);
  }

  ctx.conflicts.push({
    pointer: buildPointer(segments),
    base: clone(base),
    local: clone(local),
    remote: clone(remote),
  });
  return clone(remote);
}

/** Leaf-level 3-way merge of two edits of `base`. Inputs are not mutated; `merged` shares nothing with them. */
export function merge3(
  base: unknown,
  local: unknown,
  remote: unknown,
  options: Merge3Options = {}
): Merge3Result {
  const conflicts: Merge3Conflict[] = [];
  const merged = mergeNode([], base, local, remote, {
    keyedLists: options.keyedLists ?? CONFIG_KEYED_LISTS,
    conflicts,
  });
  return { merged, conflicts };
}

function parsePointer(pointer: string): string[] {
  if (pointer === '') return [];
  return pointer
    .split('/')
    .slice(1)
    .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
}

function arrayIndex(segment: string): number {
  if (!/^(0|[1-9]\d*)$/u.test(segment)) {
    throw new Error(`merge3 resolve: ${segment} is not a list index`);
  }
  return Number(segment);
}

/** One step down the path of a `placeAt`: the child of an array or plain object, else a refusal. */
function stepInto(node: unknown, segment: string, pointer: string): unknown {
  if (Array.isArray(node)) return node[arrayIndex(segment)];
  if (isPlainObject(node)) return Object.hasOwn(node, segment) ? node[segment] : undefined;
  throw new Error(`merge3 resolve: no object at the parent of ${pointer}`);
}

function setInArray(node: unknown[], last: string, value: unknown): void {
  const index = arrayIndex(last);
  if (value === undefined) node.splice(index, 1);
  else if (index >= node.length) node.push(clone(value));
  else node[index] = clone(value);
}

function setInObject(node: Plain, last: string, value: unknown): void {
  if (value === undefined) delete node[last];
  else setOwn(node, last, clone(value));
}

/** Put `value` at `pointer` in `root` (in place), deleting the key when `value` is absent. */
function placeAt(root: unknown, pointer: string, value: unknown): unknown {
  const segments = parsePointer(pointer);
  if (segments.length === 0) return clone(value);
  let node: unknown = root;
  for (const segment of segments.slice(0, -1)) node = stepInto(node, segment, pointer);
  const last = segments.at(-1) as string;
  if (Array.isArray(node)) setInArray(node, last, value);
  else if (isPlainObject(node)) setInObject(node, last, value);
  else throw new Error(`merge3 resolve: no object at the parent of ${pointer}`);
  return root;
}

/** A list-entry pointer whose entry is absent from `merged` (index past the end): removing it is a no-op. */
function isAbsentListEntry(merged: unknown, pointer: string): boolean {
  if (!isListEntryPointer(merged, pointer)) return false;
  const parent = pointer.slice(0, pointer.lastIndexOf('/'));
  let node: unknown = merged;
  for (const segment of parsePointer(parent)) {
    node = Array.isArray(node) ? node[Number(segment)] : (node as Record<string, unknown>)[segment];
  }
  return lastIndex(pointer) >= (node as unknown[]).length;
}

function lastIndex(pointer: string): number {
  return Number(pointer.slice(pointer.lastIndexOf('/') + 1));
}

/** A conflict pointer names a list entry when its parent resolves to an array in `merged`. */
function isListEntryPointer(merged: unknown, pointer: string): boolean {
  const parent = pointer.slice(0, pointer.lastIndexOf('/'));
  let node: unknown = merged;
  for (const segment of parsePointer(parent)) {
    if (Array.isArray(node)) node = node[Number(segment)];
    else if (isPlainObject(node)) node = Object.hasOwn(node, segment) ? node[segment] : undefined;
    else return false;
  }
  return Array.isArray(node);
}

/**
 * Apply a side per conflict and return the document. A conflict with no choice keeps the remote value
 * (what `merged` already holds); a choice whose side is absent deletes the key. A choice for a pointer
 * that is not one of the result's conflicts is refused. `result` is not mutated.
 */
export function resolve(
  result: Merge3Result,
  choices: Readonly<Record<string, Merge3Choice>>
): unknown {
  const byPointer = new Map(result.conflicts.map((c) => [c.pointer, c]));
  for (const pointer of Object.keys(choices)) {
    if (!byPointer.has(pointer))
      throw new Error(`merge3 resolve: ${JSON.stringify(pointer)} is not a conflict`);
  }
  let doc = clone(result.merged);
  // A removed list entry shifts the entries after it, so removals run last, highest index first.
  const ops = Object.entries(choices).map(([pointer, choice]) => {
    const conflict = byPointer.get(pointer) as Merge3Conflict;
    return {
      pointer,
      value: choice === 'local' ? conflict.local : conflict.remote,
    };
  });
  const isRemoval = (op: { pointer: string; value: unknown }): boolean =>
    op.value === undefined && isListEntryPointer(result.merged, op.pointer);
  // Keeping the remote side of an entry the remote removed leaves it absent: nothing to remove.
  // Sets into one list run lowest index first: an entry past the end is pushed, so a later index placed first would take a lower slot and be overwritten (review 026b8e8a.2).
  // The order is a total one: each list's entries form a group placed where its first entry appeared, sorted by index inside the group, and every other set keeps its own position.
  const parentOf = (pointer: string): string => pointer.slice(0, pointer.lastIndexOf('/'));
  const keptSets = ops.filter(
    (op) =>
      !isRemoval(op) && !(op.value === undefined && isAbsentListEntry(result.merged, op.pointer))
  );
  const groupFirst = new Map<string, number>();
  const keyed = keptSets.map((op, pos) => {
    const inList = isListEntryPointer(result.merged, op.pointer);
    const group = inList ? `l:${parentOf(op.pointer)}` : `o:${pos}`;
    if (!groupFirst.has(group)) groupFirst.set(group, pos);
    return { op, pos, group, idx: inList ? lastIndex(op.pointer) : 0 };
  });
  const sets = keyed
    .sort(
      (x, y) =>
        (groupFirst.get(x.group) as number) - (groupFirst.get(y.group) as number) ||
        x.idx - y.idx ||
        x.pos - y.pos
    )
    .map((k) => k.op);
  const removals = ops
    .filter((op) => isRemoval(op) && !isAbsentListEntry(result.merged, op.pointer))
    .sort((x, y) => lastIndex(y.pointer) - lastIndex(x.pointer));
  for (const op of [...sets, ...removals]) doc = placeAt(doc, op.pointer, op.value);
  return doc;
}
