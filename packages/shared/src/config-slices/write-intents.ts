/**
 * Write intents: how a run on a slice changes the config without writing it (Design E4).
 *
 * An executor that ran a command on a slice holds no content key and cannot push. Every change the
 * command makes to its document becomes a list of leaf-level intents (`set` a leaf to a value,
 * `delete` a leaf), returned sealed to the session; the browser checks them against the slice it cut,
 * applies them to its own newest copy and pushes with compare-and-swap.
 *
 * WHAT A RUN MAY WRITE. An intent may touch a leaf of its slice, or create a leaf the document did
 * not hold when the slice was cut (`repo create` adds `/repositories/<new>`). An empty section leaf
 * (`/repositories` as `{}`) is structure, not data, and may be replaced by its first child or come
 * back when the last child goes. Any other leaf is out of reach, and the browser refuses the whole
 * set: a compromised executor cannot rewrite a machine or a credential the run never read.
 */

import { leafPointersOf } from './resolve.js';

export type WriteIntent =
  | { op: 'set'; pointer: string; value: unknown }
  | { op: 'delete'; pointer: string };

/** The intents of one run, bound to the config and the version its slice was cut from. */
export interface WriteIntents {
  v: 1;
  storeId: string;
  configId: string;
  teamId: string | null;
  /** The config version the slice was cut from. */
  baseVersion: number;
  intents: WriteIntent[];
}

/** An intent set that reaches outside what its run may write. */
export class WriteIntentRefusedError extends Error {
  constructor(readonly pointer: string) {
    super(
      `The executor returned a config change for "${pointer}", a leaf outside the slice of its run. The change was refused and nothing was saved.`
    );
    this.name = 'WriteIntentRefusedError';
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function unescapeSegment(segment: string): string {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~');
}

function segmentsOf(pointer: string): [string, string | undefined] {
  const parts = pointer.slice(1).split('/');
  if (!pointer.startsWith('/') || parts.length > 2 || parts[0] === '') {
    throw new WriteIntentRefusedError(pointer);
  }
  return [
    unescapeSegment(parts[0]),
    parts[1] === undefined ? undefined : unescapeSegment(parts[1]),
  ];
}

function valueAt(sections: Record<string, unknown>, pointer: string): unknown {
  const [section, child] = segmentsOf(pointer);
  const parent = sections[section];
  if (child === undefined) return parent;
  return isPlainObject(parent) ? parent[child] : undefined;
}

const canonical = (value: unknown): string => JSON.stringify(value);

/** Sections without the empty-object ones: an empty section and an absent one mean the same document. */
function withoutEmptySections(sections: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(sections).filter(
      ([, value]) => !(isPlainObject(value) && Object.keys(value).length === 0)
    )
  );
}

/**
 * The leaf-level change from `before` to `after` (both wire sections). Deletes come first. An
 * empty section appearing or vanishing is no change (a command's normalization adds `state: {}` or
 * drops `repositories: {}`), so it yields no intent.
 */
export function diffSections(
  beforeSections: Record<string, unknown>,
  afterSections: Record<string, unknown>
): WriteIntent[] {
  const before = withoutEmptySections(beforeSections);
  const after = withoutEmptySections(afterSections);
  const was = new Set(leafPointersOf(before));
  const now = new Set(leafPointersOf(after));
  const deletes: WriteIntent[] = [...was]
    .filter((pointer) => !now.has(pointer))
    .map((pointer) => ({ op: 'delete', pointer }));
  const sets: WriteIntent[] = [];
  for (const pointer of now) {
    const value = valueAt(after, pointer);
    if (!was.has(pointer) || canonical(valueAt(before, pointer)) !== canonical(value)) {
      sets.push({ op: 'set', pointer, value });
    }
  }
  return [...deletes, ...sets];
}

const isEmptyObject = (value: unknown): boolean =>
  isPlainObject(value) && Object.keys(value).length === 0;

/**
 * Refuse intents that reach outside the run (see the header). `slice` is the set of pointers the
 * run was sealed with; `cut` the document's sections when the slice was cut.
 */
export function checkWriteIntents(
  intents: readonly WriteIntent[],
  slice: ReadonlySet<string>,
  cut: Record<string, unknown>
): void {
  const present = new Set(leafPointersOf(cut));
  for (const intent of intents) {
    const { pointer } = intent;
    if (slice.has(pointer) || !present.has(pointer)) continue;
    const [, child] = segmentsOf(pointer);
    const structural =
      child === undefined &&
      isEmptyObject(valueAt(cut, pointer)) &&
      (intent.op === 'delete' || isEmptyObject(intent.value));
    if (!structural) throw new WriteIntentRefusedError(pointer);
  }
}

/** Apply intents to sections, deletes first; the input is not mutated. */
export function applyWriteIntents(
  sections: Record<string, unknown>,
  intents: readonly WriteIntent[]
): Record<string, unknown> {
  const out: Record<string, unknown> = structuredClone(sections);
  const ordered = [
    ...intents.filter((intent) => intent.op === 'delete'),
    ...intents.filter((intent) => intent.op === 'set'),
  ];
  for (const intent of ordered) applyOne(out, intent);
  return out;
}

/** Apply one intent in place. A child delete that empties its section removes the section. */
function applyOne(out: Record<string, unknown>, intent: WriteIntent): void {
  const [section, child] = segmentsOf(intent.pointer);
  if (child === undefined) {
    if (intent.op === 'delete') delete out[section];
    else out[section] = structuredClone(intent.value);
    return;
  }
  const current = out[section];
  const parent: Record<string, unknown> = isPlainObject(current) ? { ...current } : {};
  if (intent.op === 'set') {
    parent[child] = structuredClone(intent.value);
    out[section] = parent;
    return;
  }
  delete parent[child];
  if (Object.keys(parent).length === 0) delete out[section];
  else out[section] = parent;
}

/** Parse intents from JSON input, or throw naming what is wrong. */
export function parseWriteIntents(raw: unknown): WriteIntents {
  if (!isPlainObject(raw) || raw.v !== 1) throw new Error('Write intents must be a v1 object.');
  const { storeId, configId, teamId, baseVersion, intents } = raw;
  const named = typeof storeId === 'string' && typeof configId === 'string';
  if (!named || (teamId !== null && typeof teamId !== 'string')) {
    throw new Error('Write intents must name their store, config and team (or null).');
  }
  if (typeof baseVersion !== 'number' || !Number.isInteger(baseVersion)) {
    throw new Error('Write intents must name the version their slice was cut from.');
  }
  if (!Array.isArray(intents)) throw new Error('Write intents must list their intents.');
  return {
    v: 1,
    storeId,
    configId,
    teamId,
    baseVersion,
    intents: (intents as unknown[]).map(parseIntent),
  };
}

function parseIntent(intent: unknown): WriteIntent {
  if (!isPlainObject(intent) || typeof intent.pointer !== 'string') {
    throw new Error('A write intent names a pointer.');
  }
  if (intent.op === 'delete') return { op: 'delete', pointer: intent.pointer };
  if (intent.op === 'set' && 'value' in intent) {
    return { op: 'set', pointer: intent.pointer, value: intent.value };
  }
  throw new Error('A write intent is a set with a value or a delete.');
}
