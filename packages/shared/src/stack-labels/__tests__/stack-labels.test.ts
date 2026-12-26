import { describe, expect, it } from 'vitest';
import { componentIdSchema } from '../../advisory/probe.js';
import {
  isStackComponent,
  STACK_COMPONENT_IDS,
  STACK_COMPONENTS,
  stackComponentName,
  stackLabelsPutSchema,
  stackProposalSchema,
} from '../index.js';

describe('STACK_COMPONENTS', () => {
  it('lists each advisory component once, as a valid component slug with a name and an ecosystem', () => {
    expect(new Set(STACK_COMPONENT_IDS).size).toBe(STACK_COMPONENTS.length);
    for (const c of STACK_COMPONENTS) {
      expect(componentIdSchema.safeParse(c.id).success, c.id).toBe(true);
      expect(c.name.length).toBeGreaterThan(0);
      expect(c.ecosystems.length).toBeGreaterThan(0);
    }
  });

  it('answers membership and display names', () => {
    expect(isStackComponent('nginx')).toBe(true);
    expect(isStackComponent('wordpress')).toBe(false);
    expect(stackComponentName('postgres')).toBe('PostgreSQL');
    expect(stackComponentName('unknown-thing')).toBe('unknown-thing');
  });
});

describe('stackLabelsPutSchema', () => {
  it('admits labels of the list', () => {
    const ok = stackLabelsPutSchema.safeParse({
      teamId: 't1',
      labels: [
        { component: 'nginx', source: 'ai' },
        { component: 'redis', source: 'manual' },
      ],
    });
    expect(ok.success).toBe(true);
  });

  it('refuses a label outside the list, a duplicate, an unknown source and an extra field', () => {
    for (const labels of [
      [{ component: 'wordpress', source: 'manual' }],
      [
        { component: 'nginx', source: 'ai' },
        { component: 'nginx', source: 'manual' },
      ],
      [{ component: 'nginx', source: 'guess' }],
      [{ component: 'nginx', source: 'ai', note: 'x' }],
    ]) {
      expect(
        stackLabelsPutSchema.safeParse({ teamId: 't1', labels }).success,
        JSON.stringify(labels)
      ).toBe(false);
    }
  });
});

describe('stackProposalSchema', () => {
  it('needs one evidence line of a process, an image or a package', () => {
    expect(
      stackProposalSchema.safeParse({
        component: 'nginx',
        evidence: { kind: 'process', container: 'web', line: 'nginx: master process' },
      }).success
    ).toBe(true);
    expect(
      stackProposalSchema.safeParse({
        component: 'postgres',
        evidence: { kind: 'document', line: 'README mentions postgres' },
      }).success
    ).toBe(false);
  });
});
