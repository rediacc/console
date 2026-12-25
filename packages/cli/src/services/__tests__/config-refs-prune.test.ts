import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it } from 'vitest';
import { pruneDanglingRefs } from '../config/config-refs-prune.js';

function baseConfig(): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-0000-0000-000000000000',
    version: 1,
    resources: {
      machines: {
        m1: { ip: '1.2.3.4', user: 'root' },
      },
      repositories: {
        gitlab: {
          grand: 'latest',
          tags: { latest: { repositoryGuid: '11111111-1111-1111-1111-111111111111' } },
        },
        mail: {
          grand: 'latest',
          tags: { latest: { repositoryGuid: '22222222-2222-2222-2222-222222222222' } },
        },
      },
      backupStrategies: {
        hourly: {
          destinations: [{ kind: 'hosted-service', name: 'd1' }],
          schedule: '0 * * * *',
        },
        daily: {
          destinations: [{ kind: 'hosted-service', name: 'd1' }],
          schedule: '0 0 * * *',
        },
      },
    },
  };
}

describe('pruneDanglingRefs', () => {
  it('drops machine→strategy refs that name an unknown strategy', () => {
    const cfg = baseConfig();
    cfg.resources!.machines!.m1.backupStrategies = ['hourly', 'NONE', 'daily'];
    const r = pruneDanglingRefs(cfg);
    expect(cfg.resources!.machines!.m1.backupStrategies).toEqual(['hourly', 'daily']);
    expect(r.dropped.map((d) => d.value)).toEqual(['NONE']);
    expect(r.dropped[0].path).toContain('resources.machines.m1.backupStrategies');
  });

  it('drops strategy→repo excludes that name an unknown repo', () => {
    const cfg = baseConfig();
    cfg.resources!.backupStrategies!.daily.exclude = ['mail', 'GHOST', 'gitlab'];
    const r = pruneDanglingRefs(cfg);
    expect(cfg.resources!.backupStrategies!.daily.exclude).toEqual(['mail', 'gitlab']);
    expect(r.dropped.map((d) => d.value)).toEqual(['GHOST']);
  });

  it('keeps live refs untouched', () => {
    const cfg = baseConfig();
    cfg.resources!.machines!.m1.backupStrategies = ['hourly', 'daily'];
    cfg.resources!.backupStrategies!.daily.exclude = ['mail'];
    const r = pruneDanglingRefs(cfg);
    expect(r.dropped).toHaveLength(0);
    expect(cfg.resources!.machines!.m1.backupStrategies).toEqual(['hourly', 'daily']);
    expect(cfg.resources!.backupStrategies!.daily.exclude).toEqual(['mail']);
  });

  it('removes the field entirely when the kept list goes empty', () => {
    const cfg = baseConfig();
    cfg.resources!.machines!.m1.backupStrategies = ['NONE'];
    pruneDanglingRefs(cfg);
    expect(cfg.resources!.machines!.m1.backupStrategies).toBeUndefined();
  });
});

describe('an app that a strategy names is not lost from its backup without a word', () => {
  const daily = (cfg: RdcConfig) => cfg.resources!.backupStrategies!.daily;
  const record = (repositoryGuid: string, more = {}) => ({
    ...{ grand: 'latest', tags: { latest: { repositoryGuid, ...more } } },
  });
  const run = (cfg: RdcConfig, options?: { dropIncludes?: boolean }) => {
    const r = pruneDanglingRefs(cfg, options);
    return { ...r, said: r.warnings.join('\n'), include: daily(cfg).include };
  };
  /** `shop` was given the name `store` by hand. Its runtime record still has the old name. */
  function renamed(): RdcConfig {
    const cfg = baseConfig();
    cfg.resources!.repositories!.store = record('33333333-3333-3333-3333-333333333333');
    cfg.state = {
      repos: { shop: { latest: { networkId: 4096 } }, store: { latest: { networkId: 4096 } } },
    };
    return cfg;
  }
  const deleted = (name: string, repositoryGuid: string) => ({
    ...{ name, tag: 'latest', repositoryGuid, deletedAt: '2026-12-20T00:00:00Z' },
  });
  const SHOP = '44444444-4444-4444-4444-444444444444';

  it('renamed, and the network id proves it: every list and target follows', () => {
    const cfg = renamed();
    Object.assign(daily(cfg), {
      include: ['mail', 'shop', 'shop:latest', 'shop:*'],
      repoTargets: { 'shop:latest': { rpo: '1h' }, mail: { rpo: '2h' } },
    });
    cfg.resources!.backupStrategies!.hourly.exclude = ['shop'];
    const r = run(cfg);
    expect(r.include).toEqual(['mail', 'store', 'store:latest', 'store:*']);
    expect(daily(cfg).repoTargets).toEqual({ 'store:latest': { rpo: '1h' }, mail: { rpo: '2h' } });
    expect(cfg.resources!.backupStrategies!.hourly.exclude).toEqual(['store']);
    expect(r.dropped).toEqual([]);
    expect(r.followed).toContainEqual({
      ...{ path: 'resources.backupStrategies.daily.include', from: 'shop', to: 'store' },
    });
  });

  it('two apps could be meant: neither is taken, and the name stays', () => {
    const cfg = renamed();
    cfg.state!.repos!.mail = { latest: { networkId: 4096 } };
    daily(cfg).include = ['gitlab', 'shop'];
    expect(run(cfg)).toMatchObject({ include: ['gitlab', 'shop'], followed: [], dropped: [] });
  });

  it('nobody can say where it went: it stays in the list, and the command that settles it is named', () => {
    const cfg = baseConfig();
    daily(cfg).include = ['mail', 'shop'];
    const r = run(cfg);
    expect(r).toMatchObject({ include: ['mail', 'shop'], dropped: [] });
    expect(r.kept).toEqual([{ strategy: 'daily', value: 'shop' }]);
    expect(r.said).toContain('"shop"');
    expect(r.said).toMatch(/rdc backup strategy set daily --include mail,<name>/);
  });

  it('a person has said that it goes: then it is dropped, and reported', () => {
    const cfg = baseConfig();
    daily(cfg).include = ['mail', 'shop'];
    const r = run(cfg, { dropIncludes: true });
    expect(r).toMatchObject({ include: ['mail'], kept: [] });
    expect(r.dropped.map((d) => d.value)).toEqual(['shop']);
  });

  it('it was deleted here, and is in the archive: it is dropped, as before', () => {
    const cfg = baseConfig();
    cfg.resources!.deletedRepositories = [deleted('shop', SHOP)];
    daily(cfg).include = ['mail', 'shop'];
    expect(run(cfg)).toMatchObject({ include: ['mail'], kept: [] });
  });

  it.each(['restored', 'restoredFrom'])(
    'it was deleted, and goes on under a new name (%s): said, and not dropped',
    (field) => {
      const cfg = baseConfig();
      cfg.resources!.deletedRepositories = [deleted('shop', SHOP)];
      const from =
        field === 'restored' ? { restored: { from: SHOP, at: 'x' } } : { restoredFrom: SHOP };
      cfg.resources!.repositories!.shop2 = record('55555555-5555-5555-5555-555555555555', from);
      daily(cfg).include = ['mail', 'shop'];
      const r = run(cfg);
      expect(r.include).toEqual(['mail', 'shop']);
      expect(r.said).toMatch(/"shop2" was restored from it.*--include mail,shop2/s);
    }
  );

  it.each([{}, { dropIncludes: true }])(
    'the last name never goes (%j): an empty list is every repository',
    (options) => {
      const cfg = baseConfig();
      cfg.resources!.deletedRepositories = [deleted('old', SHOP)];
      daily(cfg).include = ['shop', 'old'];
      const r = run(cfg, options);
      expect(r).toMatchObject({ include: ['shop', 'old'], dropped: [] });
      expect(r.said).toMatch(/empty list.*every repository/);
      expect(r.said).toContain('rdc backup strategy remove daily --unbind');
    }
  );
});
