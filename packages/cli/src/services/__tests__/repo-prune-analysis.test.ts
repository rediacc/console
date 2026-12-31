import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  current: 'dev',
  config: {} as object,
  currentRepos: [] as { name: string; config: { repositoryGuid?: string } }[],
  archived: [] as object[],
  others: {} as Record<string, unknown>,
  inRequest: false,
  loaded: [] as string[],
}));

vi.mock('../config/config-resources.js', () => ({
  configService: {
    getCurrent: async () => mocks.config,
    getCurrentName: () => mocks.current,
    listRepositories: async () => mocks.currentRepos,
    listArchivedRepositories: async () => mocks.archived,
  },
}));

vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    list: async () => [mocks.current, ...Object.keys(mocks.others)],
    load: (name: string) => {
      mocks.loaded.push(name);
      return Promise.resolve(mocks.others[name] ?? {});
    },
  },
}));

vi.mock('../core/request-context.js', async (original) => ({
  ...(await original<typeof import('../core/request-context.js')>()),
  currentRequestContext: () => (mocks.inRequest ? {} : undefined),
  currentRequestConfig: () => undefined,
}));

vi.mock('../core/output.js', () => ({
  outputService: { info: vi.fn(), warn: vi.fn(), success: vi.fn(), print: vi.fn() },
}));

import { analyzePrune, buildPruneReport, configsThatKnow } from '../repo/prune.js';

const ORPHAN = '260f0a05-1111-4222-8333-444455556666';
const KNOWN = 'b9521afd-0cbd-4481-92ed-f798268a69dd';
const DAY = 86400000;
/** Where the images of these tests lie, and where they were deleted. */
const ON_M1 = { placement: { machine: 'm1' } };
const judge = (guids: string[], options: object = {}) =>
  analyzePrune(guids, { machine: 'm1', ...options });

beforeEach(() => {
  mocks.currentRepos = [{ name: 'vmcheck-base', config: { repositoryGuid: KNOWN } }];
  mocks.archived = [];
  mocks.config = {};
  mocks.others = {};
  mocks.inRequest = false;
  mocks.loaded = [];
});

describe('configsThatKnow', () => {
  it('names each config that has the GUID, live or archived, and nothing of its contents', async () => {
    const live = { repositories: { app: { tags: { latest: { repositoryGuid: ORPHAN } } } } };
    const record = { repositoryGuid: ORPHAN.toUpperCase(), deletedAt: '2026-01-01T00:00:00Z' };
    mocks.others = {
      work: { resources: live },
      old: { resources: { deletedRepositories: [record] } },
      other: { resources: { repositories: {} } },
    };
    expect(new Set(await configsThatKnow(ORPHAN))).toEqual(new Set(['old', 'work']));
    expect(await configsThatKnow(KNOWN)).toEqual(['dev']);
    mocks.archived = [record];
    expect(new Set(await configsThatKnow(ORPHAN))).toEqual(new Set(['dev', 'old', 'work']));
  });

  it('says so when one of them cannot be read', async () => {
    mocks.others = { locked: { encryption: { mode: 'master-password' } } };
    await expect(configsThatKnow(ORPHAN)).rejects.toThrow(/locked/);
  });
});

describe('analyzePrune', () => {
  it('flags a GUID with no config entry anywhere as orphaned', async () => {
    const result = await judge([KNOWN, ORPHAN]);
    expect(result.orphaned).toEqual([{ guid: ORPHAN, reason: 'not in any config' }]);
    expect(result.protected.map((p) => p.guid)).toEqual([KNOWN]);
  });

  it('protects a GUID archived inside the grace period, and flags it once past it', async () => {
    mocks.archived = [{ ...ON_M1, repositoryGuid: ORPHAN, deletedAt: new Date().toISOString() }];
    expect((await judge([ORPHAN])).protected[0]?.reason).toMatch(/^archived 0d ago/);

    mocks.archived = [
      {
        ...ON_M1,
        repositoryGuid: ORPHAN,
        deletedAt: new Date(Date.now() - 30 * DAY).toISOString(),
      },
    ];
    expect((await judge([ORPHAN])).orphaned.map((o) => o.guid)).toEqual([ORPHAN]);
  });

  it('protects a GUID named by another config, forced or not', async () => {
    mocks.others = {
      rediacc: {
        resources: { repositories: { app: { tags: { latest: { repositoryGuid: ORPHAN } } } } },
      },
    };
    expect((await judge([ORPHAN])).protected[0]?.reason).toContain('exists in rediacc');
    const forced = await judge([ORPHAN], { force: true });
    expect(forced.orphaned).toEqual([]);
    expect(forced.protected[0]?.reason).toContain('exists in rediacc');
  });

  it('names no --force in reasons when the caller has no such option', async () => {
    mocks.others = {
      'eu-bench': {
        resources: { repositories: { app: { tags: { latest: { repositoryGuid: ORPHAN } } } } },
      },
    };
    // No caller can force a named image, so the reason never offers it.
    expect((await judge([ORPHAN])).protected[0]?.reason).not.toContain('--force');
    const without = (await judge([ORPHAN], { forceAvailable: false })).protected[0]?.reason;
    expect(without).toContain('exists in eu-bench');
    expect(without).not.toContain('--force');

    mocks.others = {};
    mocks.archived = [{ ...ON_M1, repositoryGuid: ORPHAN, deletedAt: new Date().toISOString() }];
    expect((await judge([ORPHAN])).protected[0]?.reason).toContain('--force');
    const archived = (await judge([ORPHAN], { forceAvailable: false })).protected[0]?.reason;
    expect(archived).toMatch(/^archived 0d ago/);
    expect(archived).not.toContain('--force');
  });

  it('refuses to judge anything while a config is unreadable', async () => {
    mocks.others = { locked: { encryption: { mode: 'master-password' } } };
    for (const options of [{}, { force: true }]) {
      await expect(judge([ORPHAN], options)).rejects.toThrow(/locked/);
    }
  });
});

describe('archive records of other configs', () => {
  const archivedIn = (deletedAt: Date) => ({
    resources: {
      deletedRepositories: [
        { ...ON_M1, repositoryGuid: ORPHAN, deletedAt: deletedAt.toISOString() },
      ],
    },
  });

  it('apply their grace period', async () => {
    mocks.others = { rediacc: archivedIn(new Date()) };
    const result = await judge([ORPHAN]);
    expect(result.orphaned).toEqual([]);
    expect(result.protected[0]?.reason).toMatch(/^archived 0d ago/);
  });

  it('expire like the current config does', async () => {
    mocks.others = { rediacc: archivedIn(new Date(Date.now() - 30 * DAY)) };
    expect((await judge([ORPHAN])).orphaned.map((o) => o.guid)).toEqual([ORPHAN]);
  });

  it('keep the most recent record when several configs name the GUID', async () => {
    mocks.archived = [
      {
        ...ON_M1,
        repositoryGuid: ORPHAN,
        deletedAt: new Date(Date.now() - 30 * DAY).toISOString(),
      },
    ];
    mocks.others = { rediacc: archivedIn(new Date()) };
    expect((await judge([ORPHAN])).protected[0]?.reason).toMatch(/^archived/);
  });

  it('never let an unparseable deletedAt shadow a valid one, whatever the scan order', async () => {
    mocks.archived = [{ ...ON_M1, repositoryGuid: ORPHAN, deletedAt: 'not-a-date' }];
    mocks.others = { rediacc: archivedIn(new Date()) };
    expect((await judge([ORPHAN])).protected[0]?.reason).toMatch(/^archived 0d ago/);
  });

  it('keep an image whose every deletedAt is unparseable, until --force', async () => {
    mocks.archived = [{ ...ON_M1, repositoryGuid: ORPHAN, deletedAt: 'not-a-date' }];
    mocks.others = {
      rediacc: {
        resources: { deletedRepositories: [{ ...ON_M1, repositoryGuid: ORPHAN, deletedAt: 'x' }] },
      },
    };
    expect((await judge([ORPHAN])).protected[0]?.reason).toBe('archived without a readable date');
    expect((await judge([ORPHAN], { force: true })).orphaned).toHaveLength(1);
  });

  it('are bypassed by --force', async () => {
    mocks.others = { rediacc: archivedIn(new Date()) };
    expect((await judge([ORPHAN], { force: true })).orphaned.map((o) => o.guid)).toEqual([ORPHAN]);
  });
});

describe('an archived image on another machine than the one of its delete', () => {
  const LONG_AGO = '2020-01-01T00:00:00Z';
  const COMMAND = `rdc repo admin orphan delete ${ORPHAN}@m2`;
  const server = (ip: string) => ({ ip, user: 'u' });
  const reasonOn = async (machine: string, options: object = {}) =>
    (await judge([ORPHAN], { machine, ...options })).protected.at(0)?.reason;
  beforeEach(() => {
    mocks.archived = [{ ...ON_M1, repositoryGuid: ORPHAN, deletedAt: LONG_AGO }];
  });

  it('stays whatever its age and the flags are, with the place of the delete and the command', async () => {
    for (const options of [{}, { force: true }, { graceDays: 0 }]) {
      const reason = await reasonOn('m2', options);
      expect(reason).toContain('deleted on "m1"');
      expect(reason).toContain(COMMAND);
    }
    // Control: where it was deleted, it goes.
    expect((await judge([ORPHAN])).orphaned).toHaveLength(1);
  });

  it('also after the week in which the machine of the delete kept the disk', async () => {
    const week = { asideOn: 'm1', asideUntil: '2020-01-08T00:00:00Z' };
    mocks.archived = [{ ...ON_M1, ...week, repositoryGuid: ORPHAN, deletedAt: LONG_AGO }];
    expect(await reasonOn('m2')).toContain(COMMAND);
    expect((await judge([ORPHAN])).orphaned).toHaveLength(1);
  });

  it('goes when the caller names it there', async () => {
    expect(await reasonOn('m2', { isNamed: true })).toBeUndefined();
    // Control: a name does not end the time after a delete here.
    mocks.archived = [{ ...ON_M1, repositoryGuid: ORPHAN, deletedAt: new Date().toISOString() }];
    expect(await reasonOn('m1', { isNamed: true })).toMatch(/^archived 0d ago/);
  });

  it('stays when no record says where it was deleted, until it is named', async () => {
    mocks.archived = [{ repositoryGuid: ORPHAN, deletedAt: LONG_AGO }];
    const reason = await reasonOn('m2', { force: true });
    expect(reason).toContain('does not say where');
    expect(reason).toContain(COMMAND);
    expect(await reasonOn('m2', { isNamed: true })).toBeUndefined();
  });

  it('is on the same machine under another name with the same address', async () => {
    mocks.config = { resources: { machines: { m1: server('10.0.0.1'), m2: server('10.0.0.1') } } };
    expect(await reasonOn('m2')).toBeUndefined();
  });

  it('a machine of another config with the same name and another address is another one', async () => {
    mocks.archived = [];
    mocks.config = { resources: { machines: { m1: server('10.0.0.1') } } };
    const other = (ip: string) => ({
      resources: {
        machines: { m1: server(ip) },
        deletedRepositories: [{ ...ON_M1, repositoryGuid: ORPHAN, deletedAt: LONG_AGO }],
      },
    });
    mocks.others = { work: other('10.0.0.9') };
    expect(await reasonOn('m1')).toContain('deleted on');
    mocks.others = { work: other('10.0.0.1') };
    expect(await reasonOn('m1')).toBeUndefined();
  });

  it('finds the machine of a datastore by where that is attached', async () => {
    const placement = { datastore: 'pg' };
    mocks.archived = [{ placement, repositoryGuid: ORPHAN, deletedAt: LONG_AGO }];
    mocks.config = { state: { datastores: { pg: { attachedTo: 'm2' } } } };
    expect(await reasonOn('m2')).toBeUndefined();
    expect(await reasonOn('m1')).toContain('deleted on "m2"');
  });
});

describe('inside an executor request (review 219d0972.4)', () => {
  const otherConfig = {
    rediacc: {
      resources: {
        repositories: { app: { tags: { latest: { repositoryGuid: ORPHAN } } } },
        deletedRepositories: [
          { ...ON_M1, repositoryGuid: ORPHAN, deletedAt: new Date().toISOString() },
        ],
      },
    },
  };

  it('control: outside a request another config protects the GUID', async () => {
    mocks.others = otherConfig;
    expect((await judge([ORPHAN])).protected[0]?.reason).toContain('exists in rediacc');
  });

  it('never loads the other config files on disk, and leaves an image it does not know', async () => {
    mocks.inRequest = true;
    mocks.others = otherConfig;
    const result = await judge([ORPHAN]);
    expect(result.orphaned).toEqual([]);
    expect(result.protected).toEqual([{ guid: ORPHAN, reason: 'not known to this config' }]);
    expect(mocks.loaded).toEqual([mocks.current]);
  });

  it('still scans the session config', async () => {
    mocks.inRequest = true;
    mocks.others = otherConfig;
    const result = await judge([KNOWN, ORPHAN]);
    expect(result.protected).toEqual([
      { guid: KNOWN, reason: 'active in dev' },
      { guid: ORPHAN, reason: 'not known to this config' },
    ]);
  });
});

describe('buildPruneReport', () => {
  it('carries the orphan verdict as data for the json and yaml formats', async () => {
    const analysis = await judge([KNOWN, ORPHAN]);
    expect(buildPruneReport(analysis, true)).toEqual({
      dry_run: true,
      orphaned_repos: [{ guid: ORPHAN, reason: 'not in any config' }],
      protected_repos: [{ guid: KNOWN, reason: 'active in dev' }],
      deleted_repos: [],
      set_aside_repos: [],
      skipped_repos: [],
    });
  });
});
