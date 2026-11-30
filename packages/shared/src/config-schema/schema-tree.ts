/**
 * Schema tree: a typed, renderer-facing description of a Zod config schema.
 *
 * `describeSchema` walks the schema's TYPE tree once and returns every node as
 * one of a closed set of kinds (object, record, array, union, string, number,
 * boolean, enum, literal, never, unknown), with the facts a generic editor
 * needs: optional fields, record key schemas, union variants and how to tell
 * them apart, refinement names, string formats, numeric bounds and `.meta()`
 * annotations such as `{ ref: 'machines' }`.
 *
 * Anything the closed set cannot express is reported as a GAP naming the schema
 * path and the reason (a `z.tuple`, `z.map`, `z.lazy`, `z.intersection`, a
 * union whose variants cannot be told apart, a record keyed by something other
 * than a string, a nullable, a transform). The web config editor renders the
 * tree with one generic walker and its coverage test fails on any gap, so a
 * schema change the editor cannot render fails CI instead of surprising an
 * operator at runtime.
 *
 * Paths are JSON Pointer TEMPLATES: a record key or array index is `*`, the
 * convention SENSITIVITY_REGISTRY and coverage.ts use.
 */

import { z } from 'zod';
import { buildPointer, getByPointer } from './walker.js';

interface DefLike {
  type: string;
  [key: string]: unknown;
}

function defOf(schema: unknown): DefLike {
  return (schema as { _zod: { def: DefLike } })._zod.def;
}

/**
 * Collections a `ref` meta may name, and the pointer of the record each one is.
 * A reference field carries `.meta({ ref: '<collection>' })`; its value is a key
 * of the record at that pointer.
 */
export const CONFIG_REF_COLLECTIONS = {
  machines: '/resources/machines',
  datastores: '/resources/datastores',
  repositories: '/resources/repositories',
  backupStrategies: '/resources/backupStrategies',
  cloudProviders: '/resources/cloudProviders',
  clusters: '/resources/clusters',
  accessKeys: '/access/keys',
  aiProviders: '/ai/providers',
} as const;

export type ConfigRefCollection = keyof typeof CONFIG_REF_COLLECTIONS;

export function isConfigRefCollection(value: unknown): value is ConfigRefCollection {
  return typeof value === 'string' && Object.hasOwn(CONFIG_REF_COLLECTIONS, value);
}

interface NodeBase {
  /** JSON Pointer template of the node (`*` for a record key or array index). */
  path: string;
  /** The unwrapped schema at this node (wrappers such as optional removed), for validation. */
  schema: z.ZodType;
  /** The field may be absent (an optional or defaulted wrapper). */
  optional: boolean;
  /** The default a `.default()` wrapper supplies, when present. */
  defaultValue?: unknown;
  /** Merged `.meta()` annotations from every wrapper level. */
  meta: Record<string, unknown>;
  /** The `ref` meta, when the node references an entry of a collection. */
  ref?: string;
  /** Refinement names on the node, as `check` or `check:format` (`min_length`, `string_format:regex`, `custom`). */
  checks: string[];
}

export interface ObjectNode extends NodeBase {
  kind: 'object';
  fields: Record<string, SchemaNode>;
  /** How keys outside `fields` are treated: dropped, kept as-is, or refused. */
  extra: 'strip' | 'loose' | 'strict';
}

export interface RecordNode extends NodeBase {
  kind: 'record';
  key: StringNode;
  value: SchemaNode;
}

export interface ArrayNode extends NodeBase {
  kind: 'array';
  element: SchemaNode;
  minItems?: number;
  maxItems?: number;
}

/** How the variant a value belongs to is read off the value. */
export type UnionShape = 'discriminated' | 'keyed' | 'kinds';

export interface UnionVariant {
  node: SchemaNode;
  /** The discriminator value, the unique key, or the JSON kind (see UnionShape). */
  label: string;
}

export interface UnionNode extends NodeBase {
  kind: 'union';
  shape: UnionShape;
  /** The literal field every variant carries, for a `discriminated` union. */
  discriminator?: string;
  variants: UnionVariant[];
}

export interface StringNode extends NodeBase {
  kind: 'string';
  format?: string;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
}

export interface NumberNode extends NodeBase {
  kind: 'number';
  integer: boolean;
  min?: number;
  max?: number;
}

export interface BooleanNode extends NodeBase {
  kind: 'boolean';
}

export interface EnumNode extends NodeBase {
  kind: 'enum';
  values: string[];
}

export interface LiteralNode extends NodeBase {
  kind: 'literal';
  values: (string | number | boolean)[];
}

/** A removed field the schema refuses; `message` is its refusal. */
export interface NeverNode extends NodeBase {
  kind: 'never';
  message?: string;
}

/** Kept in the node union for completeness: describeSchema never emits it (a loose catchall becomes `ObjectNode.extra = 'loose'`, a bare unknown is a gap). */
export interface UnknownNode extends NodeBase {
  kind: 'unknown';
}

export type SchemaNode =
  | ObjectNode
  | RecordNode
  | ArrayNode
  | UnionNode
  | StringNode
  | NumberNode
  | BooleanNode
  | EnumNode
  | LiteralNode
  | NeverNode
  | UnknownNode;

export type SchemaNodeKind = SchemaNode['kind'];

/** Every kind `describeSchema` can produce; a renderer registry keyed by this list is exhaustive. */
export const SCHEMA_NODE_KINDS = [
  'object',
  'record',
  'array',
  'union',
  'string',
  'number',
  'boolean',
  'enum',
  'literal',
  'never',
  'unknown',
] as const satisfies readonly SchemaNodeKind[];

export type SchemaGapReason =
  | 'unsupported-type'
  | 'union-shape'
  | 'record-key'
  | 'catchall'
  | 'bad-ref';

export interface SchemaGap {
  path: string;
  /** The Zod def type at the gap. */
  type: string;
  reason: SchemaGapReason;
  detail: string;
}

export interface SchemaTree {
  root: SchemaNode;
  gaps: SchemaGap[];
}

/** Wrapper def types that add no shape of their own. */
const WRAPPERS = new Set(['optional', 'default', 'readonly']);

interface Unwrapped {
  inner: unknown;
  optional: boolean;
  defaultValue?: unknown;
  meta: Record<string, unknown>;
}

function metaOf(schema: unknown): Record<string, unknown> {
  return (z.globalRegistry.get(schema as z.ZodType) as Record<string, unknown> | undefined) ?? {};
}

function unwrap(schema: unknown): Unwrapped {
  let cursor = schema;
  let optional = false;
  let defaultValue: unknown;
  let meta: Record<string, unknown> = {};
  for (;;) {
    meta = { ...metaOf(cursor), ...meta };
    const def = defOf(cursor);
    if (!WRAPPERS.has(def.type)) break;
    if (def.type === 'optional') optional = true;
    if (def.type === 'default') {
      optional = true;
      const raw = def.defaultValue;
      defaultValue = typeof raw === 'function' ? (raw as () => unknown)() : raw;
    }
    cursor = def.innerType;
  }
  return { inner: cursor, optional, defaultValue, meta };
}

function checkNames(def: DefLike): string[] {
  const checks = (def.checks as { _zod: { def: DefLike } }[] | undefined) ?? [];
  return checks.map((c) => {
    const cd = c._zod.def;
    return typeof cd.format === 'string' ? `${String(cd.check)}:${cd.format}` : String(cd.check);
  });
}

function checkDefs(def: DefLike): DefLike[] {
  const checks = (def.checks as { _zod: { def: DefLike } }[] | undefined) ?? [];
  return checks.map((c) => c._zod.def);
}

interface Ctx {
  gaps: SchemaGap[];
}

function gap(ctx: Ctx, path: string[], type: string, reason: SchemaGapReason, detail: string) {
  ctx.gaps.push({ path: buildPointer(path), type, reason, detail });
}

/** The JSON kind a value of `node` has; used to tell union variants apart. */
function jsonKindOfNode(node: SchemaNode): string | undefined {
  switch (node.kind) {
    case 'string':
    case 'enum':
      return 'string';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    case 'literal': {
      const kinds = new Set(node.values.map((v) => typeof v));
      return kinds.size === 1 ? [...kinds][0] : undefined;
    }
    case 'array':
      return 'array';
    case 'object':
    case 'record':
      return 'object';
    default:
      return undefined;
  }
}

/** The JSON kind of a live value, in the vocabulary of jsonKindOfNode. */
export function jsonKindOfValue(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function singleLiteral(node: SchemaNode | undefined): string | undefined {
  if (node?.kind !== 'literal' || node.optional || node.values.length !== 1) return undefined;
  return String(node.values[0]);
}

function discriminatorOf(objects: ObjectNode[], hinted: unknown): string | undefined {
  const candidates = typeof hinted === 'string' ? [hinted] : Object.keys(objects[0]?.fields ?? {});
  return candidates.find((key) => {
    const values = objects.map((o) => singleLiteral(o.fields[key]));
    return values.every((v) => v !== undefined) && new Set(values).size === values.length;
  });
}

function uniqueRequiredKeys(objects: ObjectNode[]): string[] | undefined {
  const labels = objects.map((o, i) =>
    Object.entries(o.fields).find(
      ([key, field]) =>
        !field.optional && objects.every((other, j) => j === i || !(key in other.fields))
    )
  );
  return labels.every((l) => l !== undefined) ? labels.map((l) => l![0]) : undefined;
}

function kindLabel(node: SchemaNode, kind: string): string {
  if (node.kind === 'literal' && node.values.length === 1) return String(node.values[0]);
  if (kind === 'array') return 'list';
  return kind;
}

function classifyUnion(
  variants: SchemaNode[],
  def: DefLike,
  path: string[],
  ctx: Ctx
): Pick<UnionNode, 'shape' | 'discriminator' | 'variants'> | undefined {
  const objects = variants.filter((v): v is ObjectNode => v.kind === 'object');
  if (objects.length === variants.length) {
    const discriminator = discriminatorOf(objects, def.discriminator);
    if (discriminator !== undefined) {
      return {
        shape: 'discriminated',
        discriminator,
        variants: objects.map((o) => ({ node: o, label: singleLiteral(o.fields[discriminator])! })),
      };
    }
    const keys = uniqueRequiredKeys(objects);
    if (keys !== undefined) {
      return { shape: 'keyed', variants: objects.map((o, i) => ({ node: o, label: keys[i] })) };
    }
  }
  const kinds = variants.map(jsonKindOfNode);
  if (kinds.every((k) => k !== undefined) && new Set(kinds).size === kinds.length) {
    return {
      shape: 'kinds',
      variants: variants.map((node, i) => ({ node, label: kindLabel(node, kinds[i]!) })),
    };
  }
  gap(
    ctx,
    path,
    'union',
    'union-shape',
    'no shared literal discriminator, no unique required key per object variant, and two variants share a JSON kind'
  );
  return undefined;
}

type CheckHandler<N> = (node: N, cd: DefLike) => void;

function applyChecks<N>(node: N, def: DefLike, handlers: Record<string, CheckHandler<N>>): N {
  for (const cd of checkDefs(def)) handlers[String(cd.check)]?.(node, cd);
  return node;
}

const STRING_CHECKS: Record<string, CheckHandler<StringNode>> = {
  min_length: (node, cd) => {
    node.minLength = cd.minimum as number;
  },
  max_length: (node, cd) => {
    node.maxLength = cd.maximum as number;
  },
  string_format: (node, cd) => {
    if (cd.format === 'regex' && cd.pattern instanceof RegExp) node.pattern = cd.pattern.source;
    else node.format ??= cd.format as string;
  },
};

function describeString(base: NodeBase, def: DefLike): StringNode {
  const node: StringNode = { ...base, kind: 'string' };
  if (typeof def.format === 'string') node.format = def.format;
  return applyChecks(node, def, STRING_CHECKS);
}

/** Which bounds of a number node were exclusive; the integer step is applied after every check. */
const exclusiveBounds = new WeakMap<NumberNode, { min?: boolean; max?: boolean }>();

function markExclusive(node: NumberNode, side: 'min' | 'max', cd: DefLike): void {
  const marks = exclusiveBounds.get(node) ?? {};
  marks[side] = !cd.inclusive;
  exclusiveBounds.set(node, marks);
}

const NUMBER_CHECKS: Record<string, CheckHandler<NumberNode>> = {
  number_format: (node, cd) => {
    if (/int/.test(String(cd.format))) node.integer = true;
  },
  greater_than: (node, cd) => {
    node.min = cd.value as number;
    markExclusive(node, 'min', cd);
  },
  less_than: (node, cd) => {
    node.max = cd.value as number;
    markExclusive(node, 'max', cd);
  },
};

function describeNumber(base: NodeBase, def: DefLike): NumberNode {
  const node = applyChecks<NumberNode>(
    { ...base, kind: 'number', integer: false },
    def,
    NUMBER_CHECKS
  );
  // An exclusive bound steps inward only once the node is known to be an integer, whatever
  // order the checks came in (`z.number().gt(0).int()` lists the bound before the format).
  const exclusive = exclusiveBounds.get(node);
  if (exclusive && node.integer) {
    if (exclusive.min && node.min !== undefined) node.min += 1;
    if (exclusive.max && node.max !== undefined) node.max -= 1;
  }
  exclusiveBounds.delete(node);
  return node;
}

/** Zod's own handling of unknown keys on an object with no catchall. */
const ZOD_DEFAULT_EXTRA: ObjectNode['extra'] = 'strip';

const CATCHALL_EXTRA: Record<string, ObjectNode['extra']> = {
  unknown: 'loose',
  any: 'loose',
  never: 'strict',
};

function objectExtra(def: DefLike, path: string[], ctx: Ctx): ObjectNode['extra'] {
  if (def.catchall === undefined) return ZOD_DEFAULT_EXTRA;
  const catchType = defOf(unwrap(def.catchall).inner).type;
  const extra = CATCHALL_EXTRA[catchType];
  if (extra === undefined) gap(ctx, path, 'object', 'catchall', `catchall of type ${catchType}`);
  return extra ?? ZOD_DEFAULT_EXTRA;
}

function describeObject(base: NodeBase, def: DefLike, path: string[], ctx: Ctx): ObjectNode {
  const rawShape = def.shape;
  const shape = (typeof rawShape === 'function' ? rawShape() : rawShape) as Record<string, unknown>;
  const fields: Record<string, SchemaNode> = {};
  for (const [key, child] of Object.entries(shape)) {
    const described = walk(child, [...path, key], ctx);
    if (described) fields[key] = described;
  }
  return { ...base, kind: 'object', fields, extra: objectExtra(def, path, ctx) };
}

function describeRecord(
  base: NodeBase,
  def: DefLike,
  path: string[],
  ctx: Ctx
): RecordNode | undefined {
  const keyPath = [...path, '*'];
  const key = walk(def.keyType, keyPath, ctx);
  const value = walk(def.valueType, keyPath, ctx);
  if (key && key.kind !== 'string') {
    gap(ctx, path, 'record', 'record-key', `record keyed by ${key.kind}, not a string`);
    return undefined;
  }
  if (!key || !value) return undefined;
  return { ...base, kind: 'record', key, value };
}

const ARRAY_CHECKS: Record<string, CheckHandler<ArrayNode>> = {
  min_length: (node, cd) => {
    node.minItems = cd.minimum as number;
  },
  max_length: (node, cd) => {
    node.maxItems = cd.maximum as number;
  },
};

function describeArray(
  base: NodeBase,
  def: DefLike,
  path: string[],
  ctx: Ctx
): ArrayNode | undefined {
  const element = walk(def.element, [...path, '*'], ctx);
  if (!element) return undefined;
  return applyChecks<ArrayNode>({ ...base, kind: 'array', element }, def, ARRAY_CHECKS);
}

function describeUnion(
  base: NodeBase,
  def: DefLike,
  path: string[],
  ctx: Ctx
): UnionNode | undefined {
  const variants = (def.options as unknown[]).map((option) => walk(option, path, ctx));
  if (variants.some((v) => v === undefined)) return undefined;
  const nodes = variants as SchemaNode[];
  if (nodes.some((v) => v.optional)) {
    gap(ctx, path, 'union', 'union-shape', 'an optional union variant');
    return undefined;
  }
  const classified = classifyUnion(nodes, def, path, ctx);
  return classified ? { ...base, kind: 'union', ...classified } : undefined;
}

type Describer = (base: NodeBase, def: DefLike, path: string[], ctx: Ctx) => SchemaNode | undefined;

function neverMessage(def: DefLike): string | undefined {
  const error = def.error;
  if (typeof error !== 'function') return undefined;
  const message = (error as (issue: unknown) => unknown)({});
  return typeof message === 'string' && message !== '' ? message : undefined;
}

/** One describer per supported Zod def type; a def type missing here is a gap. */
const DESCRIBERS: Record<string, Describer> = {
  object: describeObject,
  record: describeRecord,
  array: describeArray,
  union: describeUnion,
  string: (base, def) => describeString(base, def),
  number: (base, def) => describeNumber(base, def),
  boolean: (base) => ({ ...base, kind: 'boolean' }),
  enum: (base, def) => ({
    ...base,
    kind: 'enum',
    values: Object.values(def.entries as Record<string, string>).map(String),
  }),
  literal: (base, def) => ({
    ...base,
    kind: 'literal',
    values: def.values as LiteralNode['values'],
  }),
  never: (base, def) => {
    const message = neverMessage(def);
    return message ? { ...base, kind: 'never', message } : { ...base, kind: 'never' };
  },
};

function refOf(meta: Record<string, unknown>, path: string[], type: string, ctx: Ctx) {
  if (meta.ref === undefined) return undefined;
  if (isConfigRefCollection(meta.ref)) return meta.ref;
  gap(ctx, path, type, 'bad-ref', `ref ${String(meta.ref)} names no CONFIG_REF_COLLECTIONS entry`);
  return undefined;
}

function walk(schema: unknown, path: string[], ctx: Ctx): SchemaNode | undefined {
  const { inner, optional, defaultValue, meta } = unwrap(schema);
  const def = defOf(inner);
  const base: NodeBase = {
    path: buildPointer(path),
    schema: inner as z.ZodType,
    optional,
    meta,
    checks: checkNames(def),
  };
  if (defaultValue !== undefined) base.defaultValue = defaultValue;
  const ref = refOf(meta, path, def.type, ctx);
  if (ref !== undefined) base.ref = ref;
  const describer = DESCRIBERS[def.type];
  if (describer) return describer(base, def, path, ctx);
  const detail =
    def.type === 'unknown' || def.type === 'any'
      ? `${def.type} outside a loose object's catchall`
      : `no renderer kind for z.${def.type}`;
  gap(ctx, path, def.type, 'unsupported-type', detail);
  return undefined;
}

/**
 * Describe a Zod schema as a {@link SchemaTree}. The root of a gap-free tree is
 * defined; with gaps, the root is still returned when it could be built, so a
 * caller can render what is renderable while CI reports the rest.
 */
export function describeSchema(schema: z.ZodType): {
  root: SchemaNode | undefined;
  gaps: SchemaGap[];
} {
  const ctx: Ctx = { gaps: [] };
  const root = walk(schema, [], ctx);
  return { root, gaps: ctx.gaps };
}

/** Every node of a tree, depth first, with union variants and record keys included. */
export function* walkSchemaTree(node: SchemaNode): Generator<SchemaNode> {
  yield node;
  switch (node.kind) {
    case 'object':
      for (const child of Object.values(node.fields)) yield* walkSchemaTree(child);
      break;
    case 'record':
      yield* walkSchemaTree(node.key);
      yield* walkSchemaTree(node.value);
      break;
    case 'array':
      yield* walkSchemaTree(node.element);
      break;
    case 'union':
      for (const variant of node.variants) yield* walkSchemaTree(variant.node);
      break;
    default:
      break;
  }
}

/** The variant of `union` that `value` belongs to, or undefined when none matches. */
export function unionVariantOf(union: UnionNode, value: unknown): UnionVariant | undefined {
  if (union.shape === 'discriminated') {
    const tag =
      value !== null && typeof value === 'object'
        ? (value as Record<string, unknown>)[union.discriminator!]
        : undefined;
    return union.variants.find((v) => v.label === String(tag));
  }
  if (union.shape === 'keyed') {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
    return union.variants.find((v) => Object.hasOwn(value, v.label));
  }
  const kind = jsonKindOfValue(value);
  return union.variants.find((v) => {
    if (v.node.kind === 'literal') return v.node.values.includes(value as string);
    return jsonKindOfNode(v.node) === kind;
  });
}

/** Resolve a union to the variant its value selects; any other node is returned as-is. */
export function resolveNode(node: SchemaNode, value: unknown): SchemaNode {
  let cursor = node;
  while (cursor.kind === 'union') {
    const variant = unionVariantOf(cursor, value);
    if (!variant) return cursor;
    cursor = variant.node;
  }
  return cursor;
}

function decodeSegment(segment: string): string {
  return segment.replaceAll('~1', '/').replaceAll('~0', '~');
}

/**
 * The schema node at a CONCRETE pointer of `doc`, resolving unions by the value
 * on the way. Returns undefined when the pointer leaves the schema.
 */
export function schemaNodeAt(
  root: SchemaNode,
  doc: unknown,
  pointer: string
): SchemaNode | undefined {
  const segments = pointer === '' ? [] : pointer.split('/').slice(1).map(decodeSegment);
  let node: SchemaNode | undefined = root;
  const walked: string[] = [];
  for (const segment of segments) {
    node = childNode(resolveNode(node, getByPointer(doc, buildPointer(walked))), segment);
    if (!node) return undefined;
    walked.push(segment);
  }
  return node;
}

/** The child of a resolved container node under one pointer segment; undefined for a leaf or an absent field. */
function childNode(resolved: SchemaNode, segment: string): SchemaNode | undefined {
  if (resolved.kind === 'object')
    return Object.hasOwn(resolved.fields, segment) ? resolved.fields[segment] : undefined;
  if (resolved.kind === 'record') return resolved.value;
  if (resolved.kind === 'array') return resolved.element;
  return undefined;
}

/**
 * A v4 UUID: `crypto.randomUUID` where the context offers it, else built from
 * `crypto.getRandomValues`, which a non-secure origin (plain http on a LAN host) still has.
 */
function uuidV4(): string {
  const c = globalThis.crypto;
  if (typeof c.randomUUID === 'function') return c.randomUUID();
  const b = c.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * A minimal value of `node`: required object fields filled in, empty
 * containers, the first enum or literal value, the first union variant. Used
 * when an editor adds an entry or switches a union variant; the schema parse
 * then names whatever the operator still has to fill.
 */
const EMPTY_VALUES: { [K in SchemaNodeKind]: (node: Extract<SchemaNode, { kind: K }>) => unknown } =
  {
    object: (node) => {
      const out: Record<string, unknown> = {};
      for (const [key, field] of Object.entries(node.fields)) {
        const value = field.optional ? undefined : emptyValueFor(field);
        if (value !== undefined) out[key] = value;
      }
      return out;
    },
    record: () => ({}),
    array: () => [],
    union: (node) => emptyValueFor(node.variants[0].node),
    string: (node) => (node.format === 'uuid' ? uuidV4() : ''),
    number: (node) => node.min ?? 0,
    boolean: () => false,
    enum: (node) => node.values[0],
    literal: (node) => node.values[0],
    never: () => undefined,
    unknown: () => undefined,
  };

export function emptyValueFor(node: SchemaNode): unknown {
  if (node.defaultValue !== undefined) return structuredClone(node.defaultValue);
  return (EMPTY_VALUES[node.kind] as (n: SchemaNode) => unknown)(node);
}
