/**
 * Resolve a command's slice against the document it is cut from (Design E4).
 *
 * `resolveSlice` turns a request (path key, params, positionals) and the wire sections of the
 * unlocked config into the set of leaf pointers the run is sealed with. It runs where the whole
 * plaintext is, in the browser (or the CLI), and never on the executor.
 *
 * REFERENCES. A resource leaf references another when one of its string values, anywhere inside it,
 * is the name of an entry of a resource family (`placement.machine: "prod"`, `controlNode`,
 * `backend.machine`). The closure follows those, so `repo up shop` reads `/repositories/shop`, the
 * machine its placement names and the datastore it lives on. A string that merely equals a name
 * pulls that entry in too: over-inclusion costs exposure, never correctness.
 */

import { leafPointer, leafSegments, splitLeaves } from '../config-crypto/leaf-keys.js';
import { parseRef } from '../ref/index.js';
import { KIND_SECTIONS, RESOURCE_SECTIONS, type SliceRule, sliceRuleFor } from './slice-map.js';

/** The contract fields the resolver reads. */
export interface SlicedCommand {
  pathKey: string;
  plane: 'config' | 'machine' | 'other';
  positionals: readonly { name: string; kind: string }[];
  options: readonly { long: string; kinds?: readonly string[] }[];
}

export interface SliceRequest {
  pathKey: string;
  params: Record<string, unknown>;
  positionals?: Record<string, unknown>;
}

/** The leaves of one run, and whether it reads the whole document. */
export interface ResolvedSlice {
  whole: boolean;
  /** Leaf pointers present in the document, sorted. Every leaf when `whole`. */
  pointers: string[];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function byCodeUnit(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/** Every leaf pointer of the sections: the split of config-crypto/leaf-keys.ts `splitLeaves`. */
export function leafPointersOf(sections: Record<string, unknown>): string[] {
  return splitLeaves(sections)
    .map((leaf) => leaf.pointer)
    .sort(byCodeUnit);
}

/** The leaves under one fixed pointer of a rule: a section pointer covers each child. */
function leavesUnder(pointer: string, all: readonly string[]): string[] {
  return all.filter((leaf) => leaf === pointer || leaf.startsWith(`${pointer}/`));
}

function asNames(value: unknown): string[] {
  if (typeof value === 'string' && value !== '') return [value];
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  return [];
}

/** The entry name a value of a kind addresses: a repo ref's family, or the value itself. */
function entryName(kind: string, value: string): string | null {
  if (KIND_SECTIONS[kind] !== 'repositories') return value;
  try {
    return parseRef(value).name;
  } catch {
    return null;
  }
}

/** The machine a repo ref names with `@place`, when it names one. */
function placeOf(kind: string, value: string): string | null {
  if (KIND_SECTIONS[kind] !== 'repositories') return null;
  try {
    return parseRef(value).place ?? null;
  } catch {
    return null;
  }
}

function camelCase(long: string): string {
  return long.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

/** The (section, name) pairs the request names through its resource-kind positionals and options. */
export function requestSeeds(entry: SlicedCommand, request: SliceRequest): [string, string][] {
  const seeds: [string, string][] = [];
  const add = (kind: string, raw: unknown) => {
    const section = KIND_SECTIONS[kind];
    if (!section) return;
    for (const value of asNames(raw)) {
      const name = entryName(kind, value);
      if (name) seeds.push([section, name]);
      const place = placeOf(kind, value);
      if (place) seeds.push(['machines', place]);
    }
  };
  for (const positional of entry.positionals) {
    add(positional.kind, request.positionals?.[positional.name]);
  }
  for (const option of entry.options) {
    const raw = request.params[option.long] ?? request.params[camelCase(option.long)];
    for (const kind of option.kinds ?? []) add(kind, raw);
  }
  return seeds;
}

/** Every string inside a JSON value. */
function* stringsIn(value: unknown): Generator<string> {
  if (typeof value === 'string') {
    yield value;
  } else if (Array.isArray(value)) {
    for (const item of value) yield* stringsIn(item);
  } else if (isPlainObject(value)) {
    for (const item of Object.values(value)) yield* stringsIn(item);
  }
}

/** Each resource entry name, with the pointers of the entries that carry it. */
function nameIndex(sections: Record<string, unknown>): Map<string, string[]> {
  const byName = new Map<string, string[]>();
  for (const section of RESOURCE_SECTIONS) {
    const family = sections[section];
    if (!isPlainObject(family)) continue;
    for (const name of Object.keys(family)) {
      byName.set(name, [...(byName.get(name) ?? []), leafPointer(section, name)]);
    }
  }
  return byName;
}

/** The value of a leaf pointer in the sections. */
function valueAt(sections: Record<string, unknown>, pointer: string): unknown {
  const segments = leafSegments(pointer);
  if (!segments) return undefined;
  const [section, child] = segments;
  const parent = sections[section];
  if (child === undefined) return parent;
  return isPlainObject(parent) ? parent[child] : undefined;
}

/** The entries the strings inside `value` name. */
function referencesIn(value: unknown, byName: Map<string, string[]>): string[] {
  return [...stringsIn(value)].flatMap((text) => byName.get(text) ?? []);
}

/**
 * The closure of `start` over references (see the header): every resource entry a reached leaf
 * names, transitively. `scan` are further leaves whose strings count as references without being
 * resources themselves (the defaults, which name the default machine).
 */
function referenceClosure(
  sections: Record<string, unknown>,
  start: Iterable<string>,
  scan: Iterable<string>
): Set<string> {
  const byName = nameIndex(sections);
  const queue = [...start, ...[...scan].flatMap((p) => referencesIn(valueAt(sections, p), byName))];
  const reached = new Set<string>();
  while (queue.length > 0) {
    const pointer = queue.pop() as string;
    const value = valueAt(sections, pointer);
    if (reached.has(pointer) || value === undefined) continue;
    reached.add(pointer);
    queue.push(...referencesIn(value, byName).filter((target) => !reached.has(target)));
  }
  return reached;
}

/** Resolve a rule against the document (see the module header). */
export function resolveRule(
  rule: SliceRule,
  entry: SlicedCommand,
  request: SliceRequest,
  sections: Record<string, unknown>
): ResolvedSlice {
  const all = leafPointersOf(sections);
  if (rule.kind === 'whole') return { whole: true, pointers: all };
  const fixed = new Set(rule.leaves.flatMap((pointer) => leavesUnder(pointer, all)));
  if (!rule.resources) return { whole: false, pointers: [...fixed].sort(byCodeUnit) };

  const seeds = requestSeeds(entry, request).map(([section, name]) => leafPointer(section, name));
  const start =
    seeds.length > 0
      ? seeds
      : RESOURCE_SECTIONS.flatMap((section) => leavesUnder(`/${section}`, all));
  const scan = [...fixed].filter((pointer) => pointer.startsWith('/defaults'));
  const reached = referenceClosure(sections, start, scan);
  const present = new Set(all);
  for (const pointer of reached) if (present.has(pointer)) fixed.add(pointer);
  return { whole: false, pointers: [...fixed].sort(byCodeUnit) };
}

/** The slice of one run: the command's rule resolved against the document's wire sections. */
export function resolveSlice(
  entry: SlicedCommand,
  request: SliceRequest,
  sections: Record<string, unknown>
): ResolvedSlice {
  return resolveRule(sliceRuleFor(entry), entry, request, sections);
}
