/**
 * Every reader of a family's stored grand pointer reads a commit's GUID as the commit.
 *
 * A config written before the grand rule may point a commit family at a checkout of it (`c1`)
 * although `latest`, the commit object, is there. Until that config is written once, each reader
 * below would act on the checkout if it took `family.grand` as it stands.
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULTS } from '@rediacc/shared/config';
import type { RdcConfig, RepoFamily } from '@rediacc/shared/config-schema';
import { getConfigDir } from '@rediacc/shared/paths';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { completeNames } from '../../../commands/completion.js';
import { assertFamilyMigratable } from '../../../commands/repo-migrate.js';
import { RESERVED_GRAND_TAG } from '../../../utils/config-schema.js';
import { type PlacementView, resolveRefLocal } from '../../addressing/resolve-machine.js';
import { scheduleDatastoresFor, strategyUnitSpecs } from '../../backup/backup-schedule-targets.js';
import { planFamilyMigration } from '../../repo/repo-family-migrate.js';
import { reposInDatastore } from '../config-datastores.js';
import { findOrphanRepos } from '../config-prune.js';
import { reconcileState } from '../config-reconcile.js';
import { configService } from '../config-resources.js';
import { findGoneMachineRepos } from '../machine-gone-repos.js';

const byText = (a: string, b: string): number => Number(a > b) - Number(a < b);

const GRAND = '11111111-1111-4111-8111-111111111111';
const COMMIT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const FORK = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const APP = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TRIAL = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

/** A commit family whose stored pointer names the checkout `c1`. */
const stale = (placement?: RepoFamily['placement']): RepoFamily => ({
  grand: 'c1',
  ...(placement && { placement }),
  tags: {
    latest: { repositoryGuid: COMMIT, grandGuid: GRAND, parentGuid: GRAND, immutable: true },
    c1: { repositoryGuid: FORK, grandGuid: GRAND, parentGuid: COMMIT },
  },
});

/** An ordinary repository whose stored pointer is not `latest`: it stays as stored. */
const ordinary = (placement?: RepoFamily['placement']): RepoFamily => ({
  grand: 'main',
  ...(placement && { placement }),
  tags: {
    latest: { repositoryGuid: TRIAL, grandGuid: APP, parentGuid: APP },
    main: { repositoryGuid: APP },
  },
});

const configWith = (repositories: Record<string, RepoFamily>): RdcConfig =>
  ({
    resources: { machines: { m1: { ip: '192.0.2.1', user: 'root' } }, repositories },
  }) as unknown as RdcConfig;

afterEach(() => {
  vi.restoreAllMocks();
});

// grand-tag.ts takes the reserved tag from the shared defaults and every writer of a record from
// config-schema.ts, so the two must stay one value.
describe('the reserved tag', () => {
  it('is the same for the grand rule and the config schema', () => {
    expect(DEFAULTS.REPOSITORY.TAG).toBe(RESERVED_GRAND_TAG);
  });
});

describe('addressing', () => {
  const view = {
    families: { [COMMIT]: stale(), app: ordinary() },
    datastores: {},
    stateDatastores: {},
    machines: {},
  } as PlacementView;

  it('takes the bare GUID of a commit as the commit', () => {
    expect(resolveRefLocal(COMMIT, view).tag).toBe('latest');
  });

  it('keeps the stored pointer of an ordinary repository', () => {
    expect(resolveRefLocal('app', view).tag).toBe('main');
  });
});

describe('a per-repository backup target', () => {
  const config = configWith({
    [COMMIT]: stale({ machine: 'm1' }),
    app: ordinary({ machine: 'm1' }),
  });
  const targeted = (name: string): (string | undefined)[] => {
    const [ds] = scheduleDatastoresFor(config, 'm1');
    const strategy = { schedule: '0 0 * * *', repoTargets: { [name]: { rpo: '1h' } } };
    return strategyUnitSpecs('s', strategy as never, config, 'm1', ds)
      .map((spec) => spec.repoRef)
      .filter(Boolean);
  };

  it('names the commit', () => {
    expect(targeted(COMMIT)).toEqual([`${COMMIT}:latest`]);
  });

  it('names the stored grand of an ordinary repository', () => {
    expect(targeted('app')).toEqual(['app:main']);
  });
});

describe('config maintenance', () => {
  it('reports the commit GUID for a commit on a machine that is gone', () => {
    const config = configWith({
      [COMMIT]: stale({ machine: 'gone' }),
      app: ordinary({ machine: 'gone' }),
    });
    expect(findGoneMachineRepos(config).map((r) => r.guid)).toEqual([COMMIT, APP]);
  });

  it('prune judges an unplaced commit by the commit', () => {
    const config = configWith({ [COMMIT]: stale(), app: ordinary() });
    expect(findOrphanRepos(config).map((r) => r.guid)).toEqual([COMMIT, APP]);
  });

  it('reconcile looks for the commit on the machines', async () => {
    const config = configWith({ [COMMIT]: stale(), app: ordinary() });
    const report = await reconcileState({
      loadConfig: () => Promise.resolve(config),
      fetchStatus: () =>
        Promise.resolve({ repositories: [{ name: COMMIT }, { name: APP }] } as never),
      fetchDeleted: () => Promise.resolve({ deleted: [], error: null }),
      writeState: () => Promise.resolve(),
      writeResources: () => Promise.resolve(),
    });
    expect(report.placementsFilled.map((f) => f.repository)).toEqual([COMMIT, 'app']);
  });

  it('lists the commit by its bare GUID in a datastore', async () => {
    vi.spyOn(configService, 'getCurrent').mockResolvedValue(
      configWith({
        [COMMIT]: stale({ datastore: 'ds1' }),
        app: ordinary({ datastore: 'ds1' }),
      })
    );
    expect(await reposInDatastore('ds1')).toEqual(
      ['app', 'app:latest', COMMIT, `${COMMIT}:c1`].sort(byText)
    );
  });
});

describe('family migrate', () => {
  it('plans the commit as the grand', () => {
    const plan = planFamilyMigration(COMMIT, stale());
    expect(plan.members.map((m) => [m.repoKey, m.depth])).toEqual([
      [COMMIT, 0],
      [`${COMMIT}:c1`, 1],
    ]);
    expect(plan.members[0].seeds).toEqual([]);
  });

  it('plans the stored grand of an ordinary repository first', () => {
    expect(planFamilyMigration('app', ordinary()).members.map((m) => m.repoKey)).toEqual([
      'app',
      'app:latest',
    ]);
  });

  it('moves a commit by its bare GUID and refuses its checkout', () => {
    expect(() => assertFamilyMigratable(COMMIT, 'latest', stale())).not.toThrow();
    expect(() => assertFamilyMigratable(COMMIT, 'c1', stale())).toThrow(/c1/);
    expect(() => assertFamilyMigratable('app', 'main', ordinary())).not.toThrow();
    expect(() => assertFamilyMigratable('app', 'latest', ordinary())).toThrow(/latest/);
  });
});

describe('completion', () => {
  it('offers the bare GUID for the commit and a tagged ref for its checkout', () => {
    mkdirSync(getConfigDir(), { recursive: true });
    writeFileSync(
      join(getConfigDir(), 'grand-readers.json'),
      JSON.stringify(configWith({ [COMMIT]: stale(), app: ordinary() }))
    );
    expect(completeNames({ kind: 'repo', config: 'grand-readers' }).sort(byText)).toEqual(
      [COMMIT, `${COMMIT}:c1`, 'app', 'app:latest'].sort(byText)
    );
  });
});
