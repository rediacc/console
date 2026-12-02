/**
 * The schema tree is what the web config editor renders; a gap here is a schema
 * shape the editor would meet for the first time at runtime. The real schema
 * must describe gap-free, and each planted unsupported shape must surface as a
 * gap naming its path (the controls: a walker that cannot fail proves nothing).
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CONFIG_REF_COLLECTIONS, describeSchema, type SchemaNode } from '../schema-tree.js';
import {
  emptyValueFor,
  schemaNodeAt,
  unionVariantOf,
  walkSchemaTree,
} from '../schema-tree-values.js';
import { RdcConfigSchema } from '../schemas.js';

function realTree(): SchemaNode {
  const { root, gaps } = describeSchema(RdcConfigSchema);
  expect(gaps).toEqual([]);
  if (!root) throw new Error('no root');
  return root;
}

function plant(field: z.ZodType) {
  return describeSchema(RdcConfigSchema.extend({ planted: field }));
}

describe('describeSchema on RdcConfigSchema', () => {
  it('describes the whole config schema with no gaps', () => {
    const root = realTree();
    expect(root.kind).toBe('object');
  });

  it('every ref meta names a collection that is a record in the schema', () => {
    const root = realTree();
    const refs = [...walkSchemaTree(root)].filter((n) => n.ref !== undefined);
    expect(refs.length).toBeGreaterThan(5);
    for (const node of refs) {
      const pointer = CONFIG_REF_COLLECTIONS[node.ref as keyof typeof CONFIG_REF_COLLECTIONS];
      expect(pointer, `${node.path} ref ${node.ref}`).toBeDefined();
      expect(schemaNodeAt(root, {}, pointer)?.kind, `${node.path} -> ${pointer}`).toBe('record');
    }
  });

  it('annotates ai.default as an aiProviders reference', () => {
    const node = schemaNodeAt(realTree(), {}, '/ai/default');
    expect(node?.ref).toBe('aiProviders');
  });

  it('every collection pointer is a record node', () => {
    const root = realTree();
    for (const [name, pointer] of Object.entries(CONFIG_REF_COLLECTIONS)) {
      expect(schemaNodeAt(root, {}, pointer)?.kind, name).toBe('record');
    }
  });

  it('tells union variants apart by discriminator, unique key and JSON kind', () => {
    const root = realTree();
    const backend = schemaNodeAt(root, {}, '/resources/datastores/x/backend');
    const placement = schemaNodeAt(root, {}, '/resources/repositories/x/placement');
    const binding = schemaNodeAt(root, {}, '/access/keys/k/machines/m');
    if (backend?.kind !== 'union' || placement?.kind !== 'union' || binding?.kind !== 'union') {
      throw new Error('expected three unions');
    }
    expect(backend.shape).toBe('discriminated');
    expect(unionVariantOf(backend, { kind: 'rbd', pool: 'p', image: 'i' })?.label).toBe('rbd');
    expect(placement.shape).toBe('keyed');
    expect(unionVariantOf(placement, { machine: 'm' })?.label).toBe('machine');
    expect(binding.shape).toBe('kinds');
    expect(unionVariantOf(binding, true)?.label).toBe('true');
    expect(unionVariantOf(binding, { sourceRanges: {} })?.label).toBe('object');
  });

  it('resolves a concrete pointer through a union by the value', () => {
    const root = realTree();
    const doc = { resources: { datastores: { d: { backend: { kind: 'local' } } } } };
    expect(schemaNodeAt(root, doc, '/resources/datastores/d/backend/path')?.kind).toBe('string');
    expect(schemaNodeAt(root, doc, '/resources/datastores/d/backend/pool')).toBeUndefined();
  });

  it('builds an empty machine entry that names what is missing', () => {
    const root = realTree();
    const machine = schemaNodeAt(root, {}, '/resources/machines/x');
    if (!machine) throw new Error('no machine node');
    expect(emptyValueFor(machine)).toEqual({ ip: '', user: '' });
  });
});

describe('describeSchema controls: each unsupported shape is a gap at its path', () => {
  const cases: [string, z.ZodType, string][] = [
    ['tuple', z.tuple([z.string(), z.number()]), 'unsupported-type'],
    ['map', z.map(z.string(), z.string()), 'unsupported-type'],
    ['set', z.set(z.string()), 'unsupported-type'],
    ['lazy', z.lazy(() => z.string()), 'unsupported-type'],
    [
      'intersection',
      z.intersection(z.object({ a: z.string() }), z.object({ b: z.string() })),
      'unsupported-type',
    ],
    ['nullable', z.string().nullable(), 'unsupported-type'],
    ['transform', z.string().transform((v) => v.length), 'unsupported-type'],
    ['date', z.date(), 'unsupported-type'],
    ['bare unknown', z.unknown(), 'unsupported-type'],
    [
      'ambiguous union',
      z.union([z.object({ a: z.string() }), z.object({ a: z.string(), b: z.string().optional() })]),
      'union-shape',
    ],
    ['union of two strings', z.union([z.string().email(), z.string().url()]), 'union-shape'],
    ['enum-keyed record', z.record(z.enum(['a', 'b']), z.string()), 'record-key'],
    ['typed catchall', z.object({}).catchall(z.string()), 'catchall'],
    ['unknown ref', z.string().meta({ ref: 'nowhere' }), 'bad-ref'],
  ];

  for (const [name, field, reason] of cases) {
    it(`${name} -> ${reason}`, () => {
      const { gaps } = plant(field);
      expect(gaps.length, JSON.stringify(gaps)).toBeGreaterThan(0);
      expect(gaps[0].path.startsWith('/planted')).toBe(true);
      expect(gaps.map((g) => g.reason)).toContain(reason);
    });
  }

  it('a new discriminator variant still classifies (no false gap)', () => {
    const { gaps } = plant(
      z.discriminatedUnion('kind', [
        z.object({ kind: z.literal('a'), x: z.string() }),
        z.object({ kind: z.literal('b'), y: z.number() }),
        z.object({ kind: z.literal('c') }),
      ])
    );
    expect(gaps).toEqual([]);
  });
});

describe('schema tree review fixes (5ff74cd0)', () => {
  it('steps an exclusive bound inward for an integer whatever order the checks came in', () => {
    const before = describeSchema(z.object({ n: z.number().gt(0).int().lt(10) })).root;
    const after = describeSchema(z.object({ n: z.number().int().gt(0).lt(10) })).root;
    for (const root of [before, after]) {
      const n = (root as { fields: Record<string, { min?: number; max?: number }> }).fields.n;
      expect(n).toMatchObject({ min: 1, max: 9 });
    }
    // Control: a non-integer exclusive bound stays put.
    const real = describeSchema(z.object({ n: z.number().gt(0) })).root as {
      fields: Record<string, { min?: number }>;
    };
    expect(real.fields.n.min).toBe(0);
  });

  it('mints a uuid without crypto.randomUUID (a non-secure origin)', () => {
    const node = describeSchema(z.object({ id: z.uuid() })).root as {
      fields: Record<string, Parameters<typeof emptyValueFor>[0]>;
    };
    // randomUUID may be inherited from the prototype: restore the own descriptor only if one existed.
    const own = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID');
    Object.defineProperty(globalThis.crypto, 'randomUUID', {
      value: undefined,
      configurable: true,
    });
    try {
      expect(emptyValueFor(node.fields.id)).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
      );
    } finally {
      if (own) Object.defineProperty(globalThis.crypto, 'randomUUID', own);
      else Reflect.deleteProperty(globalThis.crypto, 'randomUUID');
    }
    expect(Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID')).toEqual(own);
    expect(typeof globalThis.crypto.randomUUID).toBe('function');
  });

  it('answers undefined for a pointer naming an inherited Object member', () => {
    const { root } = describeSchema(z.object({ a: z.string() }));
    if (!root) throw new Error('no root');
    expect(schemaNodeAt(root, {}, '/constructor')).toBeUndefined();
    expect(schemaNodeAt(root, {}, '/toString')).toBeUndefined();
    expect(schemaNodeAt(root, {}, '/a')).toBeDefined();
  });
});
