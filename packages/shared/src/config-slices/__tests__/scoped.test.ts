/**
 * The leaves of an approved scope (PLAN-config-unlock-security Design E6-E7): the base a machine
 * command reads, the approved machines and repositories, nothing they reference.
 */
import { describe, expect, it } from 'vitest';
import { missingScopeNames, scopedPointers } from '../scoped.js';

const SECTIONS: Record<string, unknown> = {
  account: { server: 'https://example' },
  defaults: { machine: 'prod' },
  ssh: { privateKey: 'k', publicKey: 'p' },
  machines: { prod: { ip: '10.0.0.1' }, staging: { ip: '10.0.0.2' }, db: { ip: '10.0.0.3' } },
  repositories: {
    shop: { placement: { machine: 'db' } },
    blog: { placement: { machine: 'staging' } },
  },
  datastores: { main: { machine: 'prod' } },
  cfDnsApiToken: 'cf-secret',
};

describe('scopedPointers', () => {
  it('takes the base, the approved machines and repositories, and follows no reference', () => {
    expect(scopedPointers(SECTIONS, { machines: ['prod'], repos: ['shop'] })).toEqual([
      '/account/server',
      '/defaults/machine',
      '/machines/prod',
      '/repositories/shop',
      '/ssh/privateKey',
      '/ssh/publicKey',
    ]);
  });

  it('never takes an unapproved family or secret (the Cloudflare token, datastores)', () => {
    const pointers = scopedPointers(SECTIONS, { machines: ['prod', 'staging'], repos: [] });
    expect(pointers).not.toContain('/cfDnsApiToken');
    expect(pointers.some((p) => p.startsWith('/datastores/'))).toBe(false);
    expect(pointers.some((p) => p.startsWith('/repositories/'))).toBe(false);
    expect(pointers).not.toContain('/machines/db');
  });

  it('takes a whole family for an undefined list and none for an empty one', () => {
    const all = scopedPointers(SECTIONS, {});
    expect(all.filter((p) => p.startsWith('/machines/'))).toHaveLength(3);
    expect(all.filter((p) => p.startsWith('/repositories/'))).toHaveLength(2);
    const none = scopedPointers(SECTIONS, { machines: [], repos: [] });
    expect(none.some((p) => p.startsWith('/machines/') || p.startsWith('/repositories/'))).toBe(
      false
    );
  });

  it('skips a name the document does not hold, which missingScopeNames reports', () => {
    expect(scopedPointers(SECTIONS, { machines: ['gone'], repos: [] })).not.toContain(
      '/machines/gone'
    );
    expect(
      missingScopeNames(SECTIONS, { machines: ['gone', 'prod'], repos: ['shop', 'x'] })
    ).toEqual({ machines: ['gone'], repos: ['x'] });
  });
});
