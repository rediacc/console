/** `repo list` names what promotes have replaced, once it is old enough to be forgotten. */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  print: vi.fn(),
  info: vi.fn(),
  format: 'table',
  names: {} as Record<string, string>,
  records: [] as object[],
  state: {},
  mounted: undefined as boolean | undefined,
  /** The other configs of this computer. */
  others: {} as Record<string, unknown>,
}));
vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: m.info, warn: vi.fn(), success: vi.fn(), print: m.print },
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listRepositories: () => Promise.resolve(m.records),
    getCurrent: () => Promise.resolve({ state: m.state }),
    getRepositoryGuidMap: () => Promise.resolve(m.names),
    getCurrentName: () => 'main',
    listArchivedRepositories: () => Promise.resolve([]),
  },
}));
vi.mock('../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    list: () => Promise.resolve(['main', ...Object.keys(m.others)]),
    load: (name: string) =>
      m.others[name] === 'broken'
        ? Promise.reject(new Error('not JSON'))
        : Promise.resolve(m.others[name] ?? { state: m.state }),
  },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: () => {
      const rows = [...Object.keys(m.names), 'g-foreign'].map((name) => ({
        ...{ name, size_human: '12G', mounted: m.mounted },
        ...(name === 'g-foreign' && { repo_name: 'other:pre-promote-20250101' }),
      }));
      return Promise.resolve({ success: true, stdout: JSON.stringify(rows) });
    },
  }),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoTarget: () => Promise.resolve({ machineName: 'm1' }),
}));
vi.mock('../../utils/errors.js', async (actual) => ({
  ...(await actual<object>()),
  getOutputFormat: () => m.format,
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { handleRepoList } = await import('../repo-batch-utils.js');

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ now: new Date('2027-01-31T12:00:00Z'), toFake: ['Date'] });
  Object.assign(m, { format: 'table', records: [], mounted: false, others: {} });
  m.names = {
    g1: 'shop:latest',
    g2: 'shop:pre-promote-20261225',
    g3: 'shop:pre-promote-20261225-2',
    g4: 'shop:pre-promote-20270101',
    g5: 'mail:pre-promote-20270102',
    g6: 'mail:pre-promote-by-hand',
    g7: 'mail:pre-promote-20261131',
    g8: 'mail:pre-promote-20270301',
  };
});
afterEach(() => void vi.useRealTimers());

const line = () => m.info.mock.calls.map(([l]) => String(l)).find((l) => l.includes('repo delete'));

describe('repo list and the base copies of pushes', () => {
  beforeEach(() => {
    const pushState = { m2: { verifiedBase: 'g-foreign' } };
    Object.assign(m, { format: 'json', names: { g1: 'shop:latest' } });
    m.records = [{ name: 'shop:latest', config: { repositoryGuid: 'g1', pushState } }];
    m.state = { repos: { shop: { latest: { pushState } } } };
  });
  const guids = () =>
    (m.print.mock.calls[0][0] as Record<string, unknown>[]).map(({ guid }) => guid);

  it('does not list what a push record names, and says how many there are', async () => {
    await handleRepoList({});
    expect(guids()).toEqual(['g1']);
    expect(m.info).toHaveBeenCalledWith('commands.repo.list.baseCopies');
  });

  it.each([
    [
      'has as an app',
      {
        resources: {
          repositories: { mail: { tags: { latest: { repositoryGuid: 'g-foreign' } } } },
        },
      },
    ],
    [
      'has as a deleted app',
      { resources: { deletedRepositories: [{ repositoryGuid: 'g-foreign', deletedAt: 'then' }] } },
    ],
    ['may have, since it cannot be read', 'broken'],
  ])('lists one that another config of this computer %s', async (_what, other) => {
    m.others = { other };
    await handleRepoList({});
    expect(guids()).toEqual(['g1', 'g-foreign']);
    expect(m.info).not.toHaveBeenCalledWith('commands.repo.list.baseCopies');
  });

  it('lists one that is mounted, and every disk that no push record names', async () => {
    m.mounted = true;
    await handleRepoList({});
    expect(guids()).toEqual(['g1', 'g-foreign']);
    m.print.mockClear();
    Object.assign(m, { mounted: false, records: [], state: {} });
    await handleRepoList({});
    expect(guids()).toEqual(['g1', 'g-foreign']);
  });
});

describe('repo list and the data that promotes have replaced', () => {
  it('names what is older than 30 days with its command, and what has no date without an age', async () => {
    await handleRepoList({});
    expect(line()?.split('\n').slice(1)).toEqual([
      '  rdc repo delete shop:pre-promote-20261225  (37 days, 12G)',
      '  rdc repo delete shop:pre-promote-20261225-2  (37 days, 12G)',
      '  rdc repo delete mail:pre-promote-by-hand  (12G)',
      '  rdc repo delete mail:pre-promote-20261131  (12G)',
      '  rdc repo delete mail:pre-promote-20270301  (12G)',
    ]);
  });

  it('says nothing while all of them are young', async () => {
    m.names = { g1: 'shop:latest', g4: 'shop:pre-promote-20270101' };
    await handleRepoList({});
    expect(line()).toBeUndefined();
  });

  it('JSON has it as fields of each such entry, whatever its age, and no line', async () => {
    m.format = 'json';
    await handleRepoList({});
    const rows = m.print.mock.calls[0][0] as Record<string, unknown>[];
    const by = (guid: string) => rows.find((r) => r.guid === guid) ?? {};
    expect(by('g3')).toMatchObject({
      pre_promote_age_days: 37,
      delete_command: 'rdc repo delete shop:pre-promote-20261225-2',
    });
    expect(by('g4')).toMatchObject({ pre_promote_age_days: 30 });
    for (const guid of ['g6', 'g7', 'g8']) {
      expect(by(guid)).toMatchObject({ pre_promote_age_days: null });
    }
    for (const guid of ['g1', 'g-foreign']) expect(by(guid)).not.toHaveProperty('delete_command');
    expect(line()).toBeUndefined();
  });
});
