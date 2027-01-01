/**
 * Schema-driven config walker (structural half).
 *
 * Consumes SENSITIVITY_REGISTRY (populated by schema construction) to:
 *   - enumerate every sensitive leaf in a live config (walkSensitive)
 *   - read and write values by JSON Pointer (getByPointer / setByPointer)
 *   - list concrete pointers that need field-commitment hashes (pathsToCommit)
 *   - canonicalize a value for hashing (canonicalJson)
 *
 * Everything here is dependency-free and runs unchanged on Node, Cloudflare
 * Workers, and browsers, so the CLI, the executor, and the web console share
 * one implementation.
 *
 * The SHA-256 fingerprint helpers (shortFingerprint, digestForPointer,
 * redactClone) deliberately stay in packages/cli/src/schema/fingerprint.ts:
 * they need a SYNCHRONOUS hash and Web Crypto only offers an async one. Both
 * of their consumers, CLI redaction output and the MutationGate knowledge
 * check, run host-side. The browser never needs them because it holds the CEK
 * and edits real values.
 *
 * The server-side FCK-keyed HMAC commitments live in
 * `packages/shared/src/config-crypto/commitments.ts`; do not conflate.
 */

import type { PointerTemplate, SensitivityMeta } from './sensitivity.js';
import { SENSITIVITY_REGISTRY } from './sensitivity.js';

/** RFC 6901 escape for a single JSON Pointer segment. */
function escapePointerSegment(segment: string): string {
  return segment.replaceAll('~', '~0').replaceAll('/', '~1');
}

export function buildPointer(segments: string[]): string {
  if (segments.length === 0) return '';
  return `/${segments.map(escapePointerSegment).join('/')}`;
}

/** One segment of the templates with a `*`, by the segment that follows it. */
interface TemplateNode {
  next: Map<string, TemplateNode>;
  /** The template that ends here, and its place in the registry. */
  ends?: { template: PointerTemplate; order: number };
}

const newNode = (): TemplateNode => ({ next: new Map() });

/**
 * The templates with a `*` as a tree of their segments, so a pointer walks down its own segments and is not held against
 * every template: a walk asks for each value of a config, and an answer of the assistant walks the config several times.
 */
let templates: { root: TemplateNode; size: number } | undefined;

function templateTree(): TemplateNode {
  if (templates?.size === SENSITIVITY_REGISTRY.size) return templates.root;
  const root = newNode();
  let order = 0;
  for (const template of SENSITIVITY_REGISTRY.keys()) {
    order += 1;
    if (!template.includes('*')) continue;
    let node = root;
    for (const segment of template.split('/').slice(1)) {
      const child = node.next.get(segment) ?? newNode();
      node.next.set(segment, child);
      node = child;
    }
    node.ends = { template, order };
  }
  templates = { root, size: SENSITIVITY_REGISTRY.size };
  return root;
}

/**
 * The template that matches `segments` from `at` on, the one registered first where several do. A segment `*` of a template
 * matches any single segment; every other one matches exactly.
 */
function endOf(node: TemplateNode, segments: readonly string[], at: number): TemplateNode['ends'] {
  if (at === segments.length) return node.ends;
  const ways = new Set([node.next.get(segments[at]), node.next.get('*')]);
  let first: TemplateNode['ends'];
  for (const way of ways) {
    const end = way && endOf(way, segments, at + 1);
    if (end && (!first || end.order < first.order)) first = end;
  }
  return first;
}

/**
 * Find the matching registry meta for a concrete pointer.
 * Returns undefined if the pointer is not registered (treat as public/unknown).
 */
export function metaForPointer(pointer: string): SensitivityMeta | undefined {
  const direct = SENSITIVITY_REGISTRY.get(pointer);
  if (direct) return direct;
  const end = endOf(templateTree(), pointer.split('/').slice(1), 0);
  return end && SENSITIVITY_REGISTRY.get(end.template);
}

export interface WalkEntry {
  pointer: string;
  value: unknown;
  meta: SensitivityMeta;
}

/**
 * Walk the config value tree, yielding an entry for every leaf whose pointer
 * is registered in SENSITIVITY_REGISTRY. Non-registered leaves are skipped.
 *
 * "Leaf" = primitive, array of primitives, or explicitly registered object
 * (if a template matches a container path, the container is treated as a leaf).
 */
export function* walkSensitive(root: unknown): Generator<WalkEntry> {
  yield* walkInternal(root, []);
}

function* walkInternal(value: unknown, path: string[]): Generator<WalkEntry> {
  const pointer = buildPointer(path);
  const meta = pointer === '' ? undefined : metaForPointer(pointer);
  if (meta) {
    yield { pointer, value, meta };
    return;
  }
  if (value === null || value === undefined) return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      yield* walkInternal(value[i], [...path, String(i)]);
    }
    return;
  }
  if (typeof value === 'object') {
    for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
      yield* walkInternal(child, [...path, key]);
    }
  }
}

/**
 * Advance a cursor by one segment. Returns `undefined` to signal the path
 * does not exist (either the cursor is not traversable or the index is out of
 * range). Used by `getByPointer` to keep its loop body flat.
 */
function advanceCursorRead(cursor: unknown, segment: string): { next: unknown } | undefined {
  if (cursor === null || cursor === undefined) return undefined;
  if (Array.isArray(cursor)) {
    const idx = Number.parseInt(segment, 10);
    if (!Number.isFinite(idx)) return undefined;
    return { next: cursor[idx] };
  }
  if (typeof cursor === 'object') {
    return {
      next: Object.hasOwn(cursor, segment)
        ? (cursor as Record<string, unknown>)[segment]
        : undefined,
    };
  }
  return undefined;
}

/**
 * Resolve a JSON Pointer against a value tree. Returns undefined for missing paths.
 * Handles RFC 6901 escapes (`~0` → `~`, `~1` → `/`).
 */
export function getByPointer(root: unknown, pointer: string): unknown {
  if (pointer === '') return root;
  const segments = pointer
    .split('/')
    .slice(1)
    .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
  let cursor: unknown = root;
  for (const segment of segments) {
    const result = advanceCursorRead(cursor, segment);
    if (result === undefined) return undefined;
    cursor = result.next;
  }
  return cursor;
}

function isContainer(value: unknown): value is Record<string, unknown> | unknown[] {
  return value !== null && typeof value === 'object';
}

/** A segment that is a plain array index, so a missing parent it descends into is an array. */
function isIndexSegment(segment: string | undefined): boolean {
  return segment !== undefined && /^(0|[1-9]\d*)$/.test(segment);
}

/** `__proto__` is never a member: reading or writing it would reach Object.prototype. */
function isForbiddenSegment(segment: string): boolean {
  return segment === '__proto__';
}

/**
 * Advance a mutable cursor (Record or Array) by one intermediate segment.
 * Returns the child container, or `undefined` if traversal should abort
 * (invalid array index, an index past the end of an array, a primitive on the
 * path, or the `__proto__` segment). With `create` set, a missing member is
 * created: an array when the segment after it (`nextSegment`) is an array index
 * and an object otherwise; an array grows only by appending at its end.
 */
function advanceCursorWrite(
  cursor: Record<string, unknown> | unknown[],
  segment: string,
  nextSegment: string | undefined,
  create: boolean
): Record<string, unknown> | unknown[] | undefined {
  if (isForbiddenSegment(segment)) return undefined;
  const fresh = (): Record<string, unknown> | unknown[] => (isIndexSegment(nextSegment) ? [] : {});
  if (Array.isArray(cursor)) return advanceArrayWrite(cursor, segment, fresh, create);
  const child = Object.hasOwn(cursor, segment) ? cursor[segment] : undefined;
  if (isContainer(child)) return child;
  if (child !== undefined || !create) return undefined;
  const created = fresh();
  cursor[segment] = created;
  return created;
}

/** The array half of `advanceCursorWrite`: an index within the array, or exactly one past its end when creating. */
function advanceArrayWrite(
  cursor: unknown[],
  segment: string,
  fresh: () => Record<string, unknown> | unknown[],
  create: boolean
): Record<string, unknown> | unknown[] | undefined {
  const idx = Number.parseInt(segment, 10);
  if (!Number.isFinite(idx) || idx < 0 || idx > cursor.length) return undefined;
  if (idx < cursor.length) {
    const item = cursor[idx];
    return isContainer(item) ? item : undefined;
  }
  if (!create) return undefined;
  const created = fresh();
  cursor.push(created);
  return created;
}

/**
 * Write `newValue` at `pointer` within a mutable cursor (Record or Array).
 */
function writeAtLeaf(
  cursor: Record<string, unknown> | unknown[],
  segment: string,
  newValue: unknown
): void {
  if (Array.isArray(cursor)) {
    const idx = Number.parseInt(segment, 10);
    if (Number.isFinite(idx)) cursor[idx] = newValue;
  } else if (!isForbiddenSegment(segment)) {
    cursor[segment] = newValue;
  }
}

/**
 * Set a value at a JSON Pointer within a deep-cloned tree. Returns the cloned root.
 * Missing intermediate members are created (an array when the next segment is an array index,
 * an object otherwise), except when `newValue` is undefined (removing a leaf under a missing parent
 * creates nothing). A path through a primitive, through the `__proto__` segment, or through an
 * array index more than one past the array's end is a no-op on the clone. The final segment is
 * written as given: a leaf index past the end of an array extends it, leaving holes.
 */
export function setByPointer(root: unknown, pointer: string, newValue: unknown): unknown {
  if (pointer === '') return newValue;
  const segments = pointer
    .split('/')
    .slice(1)
    .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
  const clone = deepClone(root);
  let cursor: Record<string, unknown> | unknown[] = clone as Record<string, unknown>;
  for (let i = 0; i < segments.length - 1; i++) {
    const next = advanceCursorWrite(cursor, segments[i], segments[i + 1], newValue !== undefined);
    if (next === undefined) return clone;
    cursor = next;
  }
  writeAtLeaf(cursor, segments[segments.length - 1], newValue);
  return clone;
}

/**
 * List concrete pointers whose values should be included in the field-commitment
 * envelope (server-side precondition enforcement). Excludes `public` fields.
 */
export function pathsToCommit(config: unknown): string[] {
  const out: string[] = [];
  for (const { pointer, meta } of walkSensitive(config)) {
    if (meta.commit !== false && meta.kind !== 'public') out.push(pointer);
  }
  return out.sort((a, b) => Number(a > b) - Number(a < b));
}

/** Stable comparator for string keys used in canonical JSON sorting. */
function compareStrings(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Canonical JSON for hashing.
 *
 * Sort keys; no whitespace; use reserved string-literal type markers to
 * distinguish `null` / `undefined`-or-missing from empty-string and empty-array.
 * Kept simple (plain-text markers, no binary bytes) so call sites can
 * recompute the same hash with a trivial JS/shell one-liner.
 *
 * The server-side commitment canonicalization in
 * packages/shared/src/config-crypto/canonical.ts uses typed prefix bytes for
 * stronger collision resistance. The two canonical forms are NOT
 * interchangeable; this one is only used for in-process UX fingerprints.
 */
export function canonicalJson(value: unknown): string {
  if (value === null) return '@null';
  if (value === undefined) return '@undef';
  if (typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => compareStrings(a, b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`);
    return `{${entries.join(',')}}`;
  }
  return String(value);
}

/**
 * Structural deep clone (plain JSON values only). Exported because the CLI's
 * fingerprint module builds redacted clones on top of it.
 */
export function deepClone<T>(v: T): T {
  if (v === null || typeof v !== 'object') return v;
  if (Array.isArray(v)) return v.map(deepClone) as unknown as T;
  const out: Record<string, unknown> = {};
  for (const [k, child] of Object.entries(v as Record<string, unknown>)) {
    out[k] = deepClone(child);
  }
  return out as T;
}
