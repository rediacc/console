/**
 * What a prune may delete (finding #dc29a962): a hosted run sees one config of a machine that may hold images of
 * others, so it deletes only what this config archived itself, past its grace time. A config part that cannot be
 * read stops the prune, hosted or on a computer.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  repos: () => Promise.resolve([] as unknown[]),
  archived: () => Promise.resolve([] as unknown[]),
  others: {} as Record<string, unknown>,
  defaults: {} as { pruneGraceDays?: number },
  warn: vi.fn(),
  pull: vi.fn(),
}));

vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve({ defaults: mocks.defaults }),
    getCurrentName: () => 'dev',
    listRepositories: () => mocks.repos(),
    listArchivedRepositories: () => mocks.archived(),
  },
}));
vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    list: () => Promise.resolve(['dev', ...Object.keys(mocks.others)]),
    load: (name: string) => Promise.resolve(mocks.others[name] ?? {}),
  },
}));
vi.mock('../../../adapters/remote-config-adapter.js', () => ({
  RemoteConfigAdapter: class {
    constructor(
      _remote: unknown,
      private readonly name: string
    ) {}
    pull = () => mocks.pull(this.name);
  },
}));
vi.mock('../../../adapters/remote-token-storage.js', () => ({ remoteTokenStorage: {} }));
vi.mock('../../../utils/secure-storage.js', () => ({ getSecureStorage: () => ({}) }));
vi.mock('../../core/output.js', () => ({
  outputService: { info: vi.fn(), warn: mocks.warn, success: vi.fn() },
}));

import { createOutputState, runInRequestContext } from '../../core/request-context.js';
import { analyzePrune } from '../prune.js';

const LIVE = 'live';
const EXPIRED = 'archived-long-ago';
const RECENT = 'archived-now';
const FOREIGN = 'of-another-team';
const ALL = [LIVE, EXPIRED, RECENT, FOREIGN];
const daysAgo = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
const guids = (items: { guid: string }[]) => items.map((item) => item.guid);
/** Where the images of these tests lie, and where they were deleted. */
const ON_M1 = { placement: { machine: 'm1' } };
const judge = (images: string[], options: object = {}) =>
  analyzePrune(images, { machine: 'm1', ...options });

const hosted = <T>(fn: () => Promise<T>) =>
  runInRequestContext({ output: createOutputState(), stdout: [], stderr: [] }, fn);

beforeEach(() => {
  mocks.warn.mockClear();
  mocks.repos = () => Promise.resolve([{ name: 'app', config: { repositoryGuid: LIVE } }]);
  mocks.archived = () =>
    Promise.resolve([
      { ...ON_M1, repositoryGuid: EXPIRED, deletedAt: daysAgo(30) },
      { ...ON_M1, repositoryGuid: RECENT, deletedAt: daysAgo(1) },
    ]);
  mocks.others = {};
  mocks.defaults = {};
});

describe('a hosted prune', () => {
  it('deletes only what this config archived, past its grace time, and names the rest', async () => {
    const result = await hosted(() => judge(ALL));
    expect(guids(result.orphaned)).toEqual([EXPIRED]);
    expect(result.protected.find((item) => item.guid === FOREIGN)?.reason).toBe(
      'not known to this config'
    );
    expect(mocks.warn).toHaveBeenCalledTimes(1);
    expect(mocks.warn.mock.calls[0][0]).toContain('on a computer with rdc');
  });

  it('no flag widens that', async () => {
    const result = await hosted(() => judge(ALL, { force: true, graceDays: 0 }));
    expect(guids(result.orphaned)).toEqual([EXPIRED]);
    expect(JSON.stringify(result.protected)).not.toContain('--force');
  });

  it('control: a longer grace time asked for is kept, and nothing unknown means no sentence', async () => {
    const result = await hosted(() => judge([LIVE, EXPIRED], { graceDays: 60 }));
    expect(result.orphaned).toEqual([]);
    expect(mocks.warn).not.toHaveBeenCalled();
  });
});

describe('a config that cannot be read', () => {
  const broken = () => Promise.reject(new Error('bad archive'));

  it.each(['archived', 'repos'] as const)('stops the prune: %s', async (part) => {
    mocks[part] = broken;
    await expect(judge(ALL)).rejects.toThrow(/no image can be judged: bad archive/);
    await expect(hosted(() => judge(ALL))).rejects.toThrow(/bad archive/);
  });
});

describe('control: a prune on a computer with several configs', () => {
  it('deletes what no config names, and keeps what another one does', async () => {
    mocks.others = {
      other: {
        resources: { repositories: { x: { tags: { latest: { repositoryGuid: FOREIGN } } } } },
      },
    };
    expect(guids((await judge(ALL)).orphaned)).toEqual([EXPIRED]);
    mocks.others = {};
    expect(guids((await judge(ALL)).orphaned)).toEqual([EXPIRED, FOREIGN]);
    // --force ends the grace time.
    expect(guids((await judge(ALL, { force: true })).orphaned)).toEqual([EXPIRED, RECENT, FOREIGN]);
  });
});

describe('what the configs of a computer say', () => {
  const naming = (guid: string, extra = {}) => ({
    resources: { repositories: { x: { tags: { latest: { repositoryGuid: guid, ...extra } } } } },
  });
  const remote = { remote: { apiUrl: 'https://eu.example', storeId: 's', configId: 'c' } };
  const reasonOf = async (guid: string, options = {}) =>
    (await judge([guid], options)).protected.at(0)?.reason;

  it('an image only the local file of a remote config names, not uploaded yet, is kept', async () => {
    mocks.others = { team: { ...remote, ...naming(FOREIGN) } };
    mocks.pull.mockResolvedValue({ config: {} });
    expect(await reasonOf(FOREIGN, { force: true })).toContain('exists in team');
    // Control: neither copy names this one.
    expect(guids((await judge([EXPIRED])).orphaned)).toEqual([EXPIRED]);
  });

  it('a remote config is pulled: its cached file, or a bare pointer, does not decide', async () => {
    mocks.others = { team: { ...remote, resources: { repositories: {} } }, bare: remote };
    mocks.pull.mockImplementation((name: string) =>
      Promise.resolve({ config: name === 'team' ? naming(FOREIGN) : {} })
    );
    expect(await reasonOf(FOREIGN)).toContain('exists in team');
    mocks.pull.mockRejectedValue(new Error('offline'));
    await expect(judge([FOREIGN], { force: true })).rejects.toThrow(/team \(offline\)/);
  });

  it('compares GUIDs without case, and keeps the grand of a configured fork', async () => {
    mocks.others = { other: naming('AB-CD', { grandGuid: 'GRAND-1' }) };
    expect(await reasonOf('ab-cd')).toContain('exists in other');
    // The reason names the fork that holds it, and what to do.
    expect(await reasonOf('grand-1', { force: true })).toBe(
      "grand lineage of a configured fork: x:latest in other (delete each with 'rdc repo delete' under its config, then retry)"
    );
  });

  it('a fast clock on this computer does not end the grace time: the clock of the machine counts', async () => {
    const day = 86400000;
    // A minute more, so that a tick between the two readings of the clock does not make it a day less.
    const minute = 60000;
    const archivedAgo = (days: number) => {
      // Read once, before the clocks below: a later reading makes the archive some milliseconds younger than its day.
      const deletedAt = daysAgo(days);
      mocks.archived = () => Promise.resolve([{ ...ON_M1, repositoryGuid: EXPIRED, deletedAt }]);
    };
    archivedAgo(30);
    expect(await reasonOf(EXPIRED, { machineNow: Date.now() - 29 * day + minute })).toContain(
      'archived 1d'
    );
    // Controls: clocks that agree, and a machine clock that is fast itself.
    expect(await reasonOf(EXPIRED, { machineNow: Date.now() })).toBeUndefined();
    archivedAgo(1);
    expect(await reasonOf(EXPIRED, { machineNow: Date.now() + 29 * day + minute })).toContain(
      'archived 1d'
    );
  });

  it('a delete date in the future is not expired', async () => {
    mocks.archived = () =>
      Promise.resolve([{ ...ON_M1, repositoryGuid: EXPIRED, deletedAt: daysAgo(-3) }]);
    expect(await reasonOf(EXPIRED, { graceDays: 0 })).toContain('archived 0d ago');
  });

  it.each([-1, Number.NaN])('refuses a grace time of %s, configured or asked for', async (days) => {
    await expect(judge(ALL, { graceDays: days })).rejects.toThrow('--grace-days');
    mocks.defaults = { pruneGraceDays: days };
    await expect(judge(ALL)).rejects.toThrow('--grace-days');
  });

  it('a sealed config that lists no sealed repository holds none; any other stops the run', async () => {
    const sealed = (fields?: Record<string, unknown>) => ({
      other: { encryption: { mode: 'keyring', encryptedFields: fields } },
    });
    mocks.others = sealed({ '/credentials/ssh/privateKey': {} });
    expect(guids((await judge([FOREIGN])).orphaned)).toEqual([FOREIGN]);
    for (const fields of [undefined, { '/resources/repositories/x/tags/latest/credential': {} }]) {
      mocks.others = sealed(fields);
      await expect(judge([FOREIGN])).rejects.toThrow(/sealed/);
    }
  });
});
