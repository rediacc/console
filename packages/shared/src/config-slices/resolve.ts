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
import { splitAbsent } from '../config-crypto/run-slice.js';
import { parseRef } from '../ref/index.js';
import { KIND_SECTIONS, RESOURCE_SECTIONS, type SliceRule, sliceRuleFor } from './slice-map.js';
import { writtenLeaves } from './written-leaves.js';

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
  /**
   * Leaf pointers, sorted: the leaves present in the document the run reads (every leaf when
   * `whole`), plus every resource the request names, present or not. A named resource's key is cut
   * even when it is absent (its leaf opens to nothing), so the executor tells a resource the config
   * does not have from one its slice does not carry (`missingSlicePointers`), and a run that creates
   * it writes inside its slice. A section the rule requires is named the same way when the document
   * holds nothing of it.
   */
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

/** Whether the request sets an option. A flag that is off can arrive as false. */
function isSet({ params }: Pick<SliceRequest, 'params'>, long: string): boolean {
  const value = params[long] ?? params[camelCase(long)];
  return value !== undefined && value !== null && value !== false && value !== 'false';
}

/** The sections a rule requires for this request: always, and with the options that it sets. */
function requiredBy(rule: SliceRule, request: Pick<SliceRequest, 'params'>): readonly string[] {
  if (rule.kind === 'whole') return rule.required ?? [];
  const withOptions = Object.entries(rule.requiredWith ?? {})
    .filter(([long]) => isSet(request, long))
    .flatMap(([, sections]) => sections);
  return [...(rule.required ?? []), ...withOptions];
}

/** The sections this request judges by what they do NOT hold, or needs whole. */
export function requiredSectionsOf(
  entry: Pick<SlicedCommand, 'pathKey' | 'plane'>,
  request: Pick<SliceRequest, 'params'>
): readonly string[] {
  return requiredBy(sliceRuleFor(entry), request);
}

/** The required sections of a rule that no leaf of `leaves` belongs to. */
function uncovered(required: readonly string[], leaves: readonly string[]): string[] {
  return required.filter((section) => leavesUnder(section, leaves).length === 0);
}

function asNames(value: unknown): string[] {
  if (typeof value === 'string' && value !== '') return [value];
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  return [];
}

/** The kinds whose value is a repository ref (`name[:tag][@place]`). */
const REF_KINDS: ReadonlySet<string> = new Set(['repo', 'repo-ref', 'artifact-ref']);

/**
 * The (section, name) pairs one value of `kind` names. A repository ref names its family and, with
 * `@place`, a machine or a cluster (the grammar allows either, so both are named; the absent one
 * opens to nothing). A `target` names a machine, a cluster or a repository ref.
 */
function seedsOf(kind: string, value: string): [string, string][] {
  const place = (at: string | null): [string, string][] =>
    at
      ? [
          ['machines', at],
          ['clusters', at],
        ]
      : [];
  if (kind === 'target') {
    const ref = refOf(value);
    return [
      ['machines', value],
      ['clusters', value],
      ...(ref ? ([['repositories', ref.name], ...place(ref.place)] as [string, string][]) : []),
    ];
  }
  if (REF_KINDS.has(kind)) {
    const ref = refOf(value);
    return ref ? [['repositories', ref.name], ...place(ref.place)] : [];
  }
  const section = KIND_SECTIONS[kind];
  return section ? [[section, value]] : [];
}

/** A repository ref's family and place, or null when the value is not a ref. */
function refOf(value: string): { name: string; place: string | null } | null {
  try {
    const ref = parseRef(value);
    return { name: ref.name, place: ref.place ?? null };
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
    for (const value of asNames(raw)) seeds.push(...seedsOf(kind, value));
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

/** The (section, name) pairs of the entries a rule says the request creates. */
function createdSeeds(rule: SliceRule, request: SliceRequest): [string, string][] {
  if (rule.kind !== 'leaves') return [];
  return Object.entries(rule.creates ?? {}).flatMap(([field, section]) =>
    asNames(request.positionals?.[field] ?? request.params[field]).flatMap(
      (value): [string, string][] => {
        // A repository is created as `name` or `name:tag`; its leaf is the family's.
        const name = section === 'repositories' ? refOf(value)?.name : value;
        return name === undefined ? [] : [[section, name]];
      }
    )
  );
}

/** The names of a request: every value that its slice is resolved from, and no other one. */
export type RequestNames = Pick<SliceRequest, 'params'> & { positionals: Record<string, unknown> };

/** Whether a positional or an option takes the name of a resource. */
function takesName({
  kind = '',
  kinds = [kind],
}: {
  kind?: string;
  kinds?: readonly string[];
}): boolean {
  return kinds.some((one) => one === 'target' || REF_KINDS.has(one) || one in KIND_SECTIONS);
}

/** What is kept of an option: the value that names something, or that a switch is set which needs a section. */
function keptOf(
  option: SlicedCommand['options'][number],
  { creates = {}, requiredWith = {} }: Exclude<SliceRule, { kind: 'whole' }>,
  params: SliceRequest['params']
): unknown {
  const { long } = option;
  if (takesName(option) || long in creates) return params[long] ?? params[camelCase(long)];
  return long in requiredWith && isSet({ params }, long) ? true : undefined;
}

/**
 * What of a request `resolveSlice` reads, for a caller that keeps it and cuts the slice again later: the resources that it
 * names, the entries that it creates, and the switches that need a section. A rule for the whole document reads none.
 */
export function requestNames(
  entry: SlicedCommand,
  { params, positionals = {} }: SliceRequest
): RequestNames {
  const rule = sliceRuleFor(entry);
  if (rule.kind === 'whole') return { params: {}, positionals: {} };
  const creates = (field: string) => field in (rule.creates ?? {});
  const kept: RequestNames = { params: {}, positionals: {} };
  for (const positional of entry.positionals) {
    const { name } = positional;
    if (positionals[name] === undefined || !(takesName(positional) || creates(name))) continue;
    kept.positionals[name] = positionals[name];
  }
  for (const option of entry.options) {
    const value = keptOf(option, rule, params);
    if (value !== undefined) kept.params[option.long] = value;
  }
  return kept;
}

/** The leaves of the entries a rule says the request creates (`creates`), present or not. */
function createdPointers(rule: SliceRule, request: SliceRequest): string[] {
  return createdSeeds(rule, request).map(([section, name]) => leafPointer(section, name));
}

/**
 * The leaf pointers a request seeds its slice with: the resources it names (`requestSeeds`) and the
 * entries the rule says it creates (`creates`, by positional or option name).
 */
function seedPointers(rule: SliceRule, entry: SlicedCommand, request: SliceRequest): string[] {
  const named = requestSeeds(entry, request).map(([section, name]) => leafPointer(section, name));
  return [...named, ...createdPointers(rule, request)];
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
  if (rule.kind === 'whole') {
    const added = writtenLeaves(request.params, sections, new Set(all));
    return { whole: true, pointers: [...all, ...added].sort(byCodeUnit) };
  }
  const required = requiredBy(rule, request);
  const fixed = new Set(
    [...rule.leaves, ...required].flatMap((pointer) => leavesUnder(pointer, all))
  );
  for (const pointer of uncovered(required, all)) fixed.add(pointer);
  if (!rule.resources) {
    for (const pointer of createdPointers(rule, request)) fixed.add(pointer);
    return { whole: false, pointers: [...fixed].sort(byCodeUnit) };
  }

  const seeds = seedPointers(rule, entry, request);
  const start =
    seeds.length > 0
      ? seeds
      : RESOURCE_SECTIONS.flatMap((section) => leavesUnder(`/${section}`, all));
  const scan = [...fixed].filter((pointer) => pointer.startsWith('/defaults'));
  const reached = referenceClosure(sections, start, scan);
  const present = new Set(all);
  for (const pointer of reached) if (present.has(pointer)) fixed.add(pointer);
  for (const pointer of seeds) fixed.add(pointer);
  return { whole: false, pointers: [...fixed].sort(byCodeUnit) };
}

/**
 * The resources a run names, and the sections its rule requires, that its slice does not carry, checked where only the slice is open
 * (the executor). A slice carries every resource its request names, present or not (see
 * ResolvedSlice), so a named resource missing from it means the slice was cut for another request
 * or by a client that skipped it: the run is refused before it starts, naming the pointers, instead
 * of failing deep inside the command with a resource it cannot find. Empty for a whole-document or
 * seedless run. The references of the named resources are the cutter's closure (`resolveRule`); the
 * executor cannot follow them, because a name absent from the slice is not a name it knows.
 */
export function missingSlicePointers(
  entry: SlicedCommand,
  request: SliceRequest,
  slicePointers: Iterable<string>
): string[] {
  const rule = sliceRuleFor(entry);
  if (rule.kind === 'whole') return [];
  const carried = new Set(slicePointers);
  const seeds = rule.resources
    ? seedPointers(rule, entry, request)
    : createdPointers(rule, request);
  const missing = [
    ...seeds.filter((pointer) => !carried.has(pointer)),
    ...uncovered(requiredBy(rule, request), [...carried]),
  ];
  return [...new Set(missing)].sort(byCodeUnit);
}

/** The slice of one run: the command's rule resolved against the document's wire sections. */
export function resolveSlice(
  entry: SlicedCommand,
  request: SliceRequest,
  sections: Record<string, unknown>
): ResolvedSlice {
  return resolveRule(sliceRuleFor(entry), entry, request, sections);
}

/**
 * Split a slice's pointers into the leaves to cut keys for and the resources to name absent, against
 * the wire sections of the document the slice is cut from.
 *
 * An empty section (`/repositories` as `{}`) is structure, not data (write-intents.ts), and is named
 * absent: the document a pull rebuilds carries `machines: {}` and `repositories: {}` whether
 * the blob holds those leaves or not (config-schema/payload.ts `fromFullConfig`), and a key cut for
 * a leaf the blob lacks fails the executor's integrity check. Not cutting it loses nothing, since the
 * executor's rebuild restores the same empty family, and naming it says the slice did not skip it.
 */
export function cuttableLeaves(
  pointers: Iterable<string>,
  sections: Record<string, unknown>
): { leaves: string[]; absent: string[] } {
  const empty = new Set(
    Object.entries(sections)
      .filter(([, value]) => isPlainObject(value) && Object.keys(value).length === 0)
      .map(([section]) => leafPointer(section))
  );
  return splitAbsent(
    pointers,
    leafPointersOf(sections).filter((pointer) => !empty.has(pointer))
  );
}
