/**
 * The leaves of an approved scope (PLAN-config-unlock-security Design E6-E7): the base a machine
 * command reads, the approved machines and repositories, nothing they reference.
 */
import { describe, expect, it } from 'vitest';
import { mergeScopeTrees, missingScopeNames, scopedPointers, scopeTreeOf } from '../scoped.js';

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

describe('a limit on machines without a list of repositories', () => {
  const ESTATE: Record<string, unknown> = {
    machines: { 'prod-1': {}, 'prod-2': {}, dev: {} },
    datastores: { pool: { backend: { kind: 'rbd' } }, spare: { backend: { kind: 'rbd' } } },
    state: { datastores: { pool: { attachedTo: 'prod-2' } }, repos: { hidden: {} } },
    repositories: {
      shop: { placement: { machine: 'prod-1' }, tags: { latest: {}, test: {} } },
      wiki: { placement: { datastore: 'pool' } },
      lab: { placement: { machine: 'dev' } },
      loose: { placement: { datastore: 'spare' } },
      bare: {},
    },
  };
  const taken = (scope: Parameters<typeof scopedPointers>[1]) =>
    scopedPointers(ESTATE, scope).filter((p) => /^\/(machines|repositories)\//.test(p));

  it.each([
    [['prod-1'], ['/machines/prod-1', '/repositories/shop']],
    // On a shared datastore the home is the machine that it is attached to.
    [['prod-2'], ['/machines/prod-2', '/repositories/wiki']],
    [
      ['prod-*'],
      ['/machines/prod-1', '/machines/prod-2', '/repositories/shop', '/repositories/wiki'],
    ],
    [[], []],
  ])('machines %j take the repositories that live there, and no other', (machines, pointers) => {
    expect(taken({ machines })).toEqual(pointers);
  });

  it('a list of repositories stands for itself, by pattern too', () => {
    expect(taken({ machines: ['dev'], repos: ['sh*'] })).toEqual([
      '/machines/dev',
      '/repositories/shop',
    ]);
    expect(taken({ repos: ['l*'] }).filter((p) => p.startsWith('/repositories/'))).toEqual([
      '/repositories/lab',
      '/repositories/loose',
    ]);
  });
});

describe('scopeTreeOf', () => {
  it('groups each repository under the machine its placement or local datastore names', () => {
    const tree = scopeTreeOf({
      machines: { prod: {}, db: {}, idle: {} },
      repositories: {
        shop: { placement: { machine: 'db' } },
        blog: { placement: { datastore: 'fast' } },
        ceph: { placement: { datastore: 'pool' } },
        stray: { placement: { machine: 'gone' } },
        bare: {},
      },
      datastores: {
        fast: { backend: { kind: 'local', machine: 'prod', path: '/mnt/fast' } },
        pool: { backend: { kind: 'rbd', pool: 'p', image: 'i' } },
      },
    });
    expect(tree).toEqual({
      machines: [
        { name: 'db', repos: ['shop'] },
        { name: 'idle', repos: [] },
        { name: 'prod', repos: ['blog'] },
      ],
      unplaced: ['bare', 'ceph', 'stray'],
    });
  });

  it('leaves a repository unplaced when its local datastore anchors on a machine the document does not hold', () => {
    const sections = (anchor: string) => ({
      machines: { prod: {} },
      repositories: { blog: { placement: { datastore: 'fast' } } },
      datastores: { fast: { backend: { kind: 'local', machine: anchor, path: '/mnt/fast' } } },
    });
    // Control: the same document with the anchor present places the repository.
    expect(scopeTreeOf(sections('prod'))).toEqual({
      machines: [{ name: 'prod', repos: ['blog'] }],
      unplaced: [],
    });
    expect(scopeTreeOf(sections('absent'))).toEqual({
      machines: [{ name: 'prod', repos: [] }],
      unplaced: ['blog'],
    });
  });

  it('merges documents: one row per machine, a repository placed in either leaves the unplaced list', () => {
    const merged = mergeScopeTrees([
      { machines: [{ name: 'a', repos: ['x'] }], unplaced: ['y'] },
      {
        machines: [
          { name: 'a', repos: ['y'] },
          { name: 'b', repos: [] },
        ],
        unplaced: ['z'],
      },
    ]);
    expect(merged).toEqual({
      machines: [
        { name: 'a', repos: ['x', 'y'] },
        { name: 'b', repos: [] },
      ],
      unplaced: ['z'],
    });
  });
});
