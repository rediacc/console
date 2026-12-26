import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { lazySchema } from '../lazy-schema.js';

const eagerRow = () =>
  z.object({ id: z.string(), tags: z.array(z.string()).max(2), note: z.string().nullable() });

describe('lazySchema', () => {
  it('builds nothing until first use, then builds exactly once', () => {
    let builds = 0;
    const schema = lazySchema(() => {
      builds++;
      return eagerRow();
    });
    expect(builds).toBe(0);
    schema.parse({ id: 'a', tags: [], note: null });
    schema.safeParse({});
    expect(schema.shape.id).toBeDefined();
    expect(builds).toBe(1);
  });

  it('parses, fails and reports issues exactly as the eager schema', () => {
    const lazy = lazySchema(eagerRow);
    const eager = eagerRow();
    for (const input of [
      { id: 'a', tags: ['x'], note: null },
      { id: 1, tags: ['x', 'y', 'z'] },
      'not an object',
    ]) {
      expect(lazy.safeParse(input)).toEqual(eager.safeParse(input));
    }
    expect(() => lazy.parse({})).toThrow(z.ZodError);
  });

  it('is a zod schema to instanceof, nesting, derivation and JSON Schema', () => {
    const member = lazySchema(() => z.object({ userId: z.string() }));
    expect(member instanceof z.ZodType).toBe(true);
    expect(member instanceof z.ZodObject).toBe(true);

    const row = lazySchema(() => z.object({ claimedBy: member.nullable(), all: z.array(member) }));
    expect(row.parse({ claimedBy: null, all: [{ userId: 'u', extra: 1 }] })).toEqual({
      claimedBy: null,
      all: [{ userId: 'u' }],
    });
    expect(row.safeParse({ claimedBy: { userId: 2 }, all: [] }).success).toBe(false);

    const detail = row.extend({ reason: z.string() });
    expect(Object.keys(detail.shape)).toEqual(['claimedBy', 'all', 'reason']);
    expect(Object.keys(row.pick({ all: true }).shape)).toEqual(['all']);
    expect(Object.keys(row.omit({ all: true }).shape)).toEqual(['claimedBy']);

    const eagerMember = z.object({ userId: z.string() });
    const eagerRowSchema = z.object({
      claimedBy: eagerMember.nullable(),
      all: z.array(eagerMember),
    });
    expect(z.toJSONSchema(row)).toEqual(z.toJSONSchema(eagerRowSchema));
  });

  it('answers reflection without breaking the Proxy invariants', () => {
    const schema = lazySchema(eagerRow);
    expect(Reflect.ownKeys(schema)).toEqual(Reflect.ownKeys(eagerRow()));
    for (const key of Reflect.ownKeys(schema)) {
      expect(() => Object.getOwnPropertyDescriptor(schema, key)).not.toThrow();
    }
    expect('parse' in schema).toBe(true);
  });

  it('forwards a non-configurable defineProperty without a Proxy invariant TypeError', () => {
    const schema = lazySchema(eagerRow) as unknown as Record<string, unknown>;
    expect(() =>
      Object.defineProperty(schema, 'pinned', { value: 1, configurable: false, writable: false })
    ).not.toThrow();
    expect(schema.pinned).toBe(1);
    expect(Object.getOwnPropertyDescriptor(schema, 'pinned')?.configurable).toBe(false);
  });

  it('refreshes the mirrored copy when a non-configurable key is redefined', () => {
    const schema = lazySchema(eagerRow) as unknown as Record<string, unknown>;
    Object.defineProperty(schema, 'pinned', { value: 1, configurable: false, writable: true });
    expect(Object.getOwnPropertyDescriptor(schema, 'pinned')?.writable).toBe(true);
    // Narrowing a writable key to read-only is legal; the shell copy must follow it.
    expect(() =>
      Object.defineProperty(schema, 'pinned', { value: 2, configurable: false, writable: false })
    ).not.toThrow();
    const desc = Object.getOwnPropertyDescriptor(schema, 'pinned');
    expect(desc?.value).toBe(2);
    expect(desc?.writable).toBe(false);
  });
});
