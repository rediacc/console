/**
 * The value side of the schema tree that schema-tree.ts describes: walking a tree, picking the
 * union variant a value selects, the node at a concrete JSON Pointer of a document, and the
 * minimal value an editor seeds a new entry with.
 */
import {
  jsonKindOfNode,
  jsonKindOfValue,
  type SchemaNode,
  type SchemaNodeKind,
  type UnionNode,
  type UnionVariant,
} from './schema-tree.js';
import { buildPointer, getByPointer } from './walker.js';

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
