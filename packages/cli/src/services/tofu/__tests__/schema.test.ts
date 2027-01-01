import { describe, expect, it } from 'vitest';
import {
  declaredPaths,
  type ProvidersSchema,
  pathExists,
  pinnedEntries,
  type RegistryEntry,
  schemaProblems,
  VALIDATE_EXCEPTIONS,
  validateProblems,
} from '../../../../../../scripts/gates/check-tofu-schema.js';
import { PROVIDER_LOCK_HOST } from '../provider-pins.generated.js';
import providerRegistry from '../provider-registry.json' with { type: 'json' };

/**
 * The offline half of check:ci-tofu-schema (scripts/gates/check-tofu-schema.ts): the registry's
 * `untested` flag and the gate's known-exception list stay coherent, and the schema walk is red on
 * an attribute the schema lacks. The init, validate and `providers schema` runs are the gate's own
 * (they need the network and the pinned tofu).
 */
const registry = providerRegistry as unknown as Record<string, RegistryEntry>;

const block = {
  attributes: {
    name: { type: 'string' as const },
    zone: { type: 'string' as const },
    ips: { type: ['list', ['object', { address: 'string' }]] as [string, ...unknown[]] },
  },
  block_types: { memory: { block: { attributes: { dedicated: { type: 'number' as const } } } } },
};
const entry = {
  version: '1.0.0',
  tokenAttr: 'token',
  resource: 'x_server',
  labelAttr: 'name',
  regionAttr: 'zone',
  sizeAttr: 'memory.0.dedicated',
  imageAttr: 'name',
  ipv4Output: 'ips.0.address',
  sshKey: { attr: 'name', format: 'inline_list' },
  defaults: { zone: 'a' },
} as unknown as RegistryEntry;
const schema: ProvidersSchema = {
  provider_schemas: {
    [`${PROVIDER_LOCK_HOST}/ns/x`]: { resource_schemas: { x_server: { block } } },
  },
};

describe('the registry untested flag', () => {
  it('is only ever the boolean true', () => {
    for (const [source, e] of Object.entries(registry)) {
      if (e.untested !== undefined) expect(e.untested, source).toBe(true);
    }
  });

  it('marks every provider the gate exempts from validate, so the form warns about it', () => {
    for (const source of Object.keys(VALIDATE_EXCEPTIONS)) {
      expect(registry[source], source).toBeDefined();
      expect(registry[source].untested, source).toBe(true);
      expect(VALIDATE_EXCEPTIONS[source].length, source).toBeGreaterThan(20);
    }
  });

  it('leaves a tested provider in the registry, so the flag is not a blanket', () => {
    const { pinned } = pinnedEntries(registry);
    expect(pinned.length).toBeGreaterThan(0);
    expect(pinned.some(([, e]) => e.untested !== true)).toBe(true);
  });

  it('names every registry entry without a pin instead of dropping it', () => {
    expect(pinnedEntries(registry).unpinned).toContain('kvm');
  });
});

describe('the schema walk', () => {
  it('passes an entry whose every named attribute exists', () => {
    expect(schemaProblems('ns/x', entry, schema)).toEqual([]);
  });

  it('fails an attribute missing from the schema, naming the field (the red-first control)', () => {
    const problems = schemaProblems('ns/x', { ...entry, regionAttr: 'region' }, schema);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('regionAttr = region');
  });

  it('fails a defaults key, an output path and a resource the schema lacks', () => {
    expect(schemaProblems('ns/x', { ...entry, defaults: { gone: '1' } }, schema)[0]).toContain(
      'defaults.gone'
    );
    expect(schemaProblems('ns/x', { ...entry, ipv4Output: 'ips.0.nope' }, schema)).toHaveLength(1);
    expect(schemaProblems('ns/x', { ...entry, resource: 'x_gone' }, schema)).toHaveLength(1);
  });

  it('walks a dotted path through a nested block and a list of objects', () => {
    expect(pathExists(block, 'memory.0.dedicated')).toBe(true);
    expect(pathExists(block, 'ips.0.address')).toBe(true);
    expect(pathExists(block, 'memory.0.nope')).toBe(false);
  });

  it('declares every registry field the gate must find, per entry', () => {
    for (const [source, e] of Object.entries(registry)) {
      const fields = declaredPaths(e).map((d) => d.field);
      for (const f of ['sshKey.attr', 'regionAttr', 'sizeAttr', 'imageAttr'])
        expect(fields, source).toContain(f);
      for (const key of Object.keys(e.defaults ?? {}))
        expect(fields, source).toContain(`defaults.${key}`);
    }
  });
});

describe('the validate verdict', () => {
  it('is red on an unexplained failure and silent on a named exception or an untested entry', () => {
    expect(validateProblems('ns/x', 1, 'boom', undefined, false)).toHaveLength(1);
    expect(validateProblems('ns/x', 1, 'boom', 'needs creds', false)).toEqual([]);
    expect(validateProblems('ns/x', 1, 'boom', undefined, true)).toEqual([]);
  });

  it('is red on an untested flag or an exception whose provider now validates', () => {
    expect(validateProblems('ns/x', 0, '', undefined, true)).toEqual([
      'ns/x: now validates; remove "untested" from its registry entry',
    ]);
    expect(validateProblems('ns/x', 0, '', 'needs creds', false)).toHaveLength(1);
  });

  it('is silent for a clean validate', () => {
    expect(validateProblems('ns/x', 0, '', undefined, false)).toEqual([]);
  });
});
