import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  person: true,
  repos: {} as Record<string, Record<string, unknown>>,
  serving: undefined as Record<string, unknown> | undefined,
  execute: vi.fn(),
  askConfirm: vi.fn(),
  add: vi.fn(),
  dropNetworkId: vi.fn(),
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: async (key: string) => m.repos[key],
    listRepositories: async () =>
      Object.entries(m.repos).map(([name, config]) => ({ name, config })),
  },
}));
vi.mock('../../services/config/pre-promote-entry.js', () => ({
  addReplacedData: m.add,
  dropNetworkId: m.dropNetworkId,
}));
vi.mock('../../utils/repo-executor.js', () => ({ executeRepoFunction: m.execute }));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: m.askConfirm }));
vi.mock('../repo-policy-lineage.js', async (actual) => ({
  ...(await actual<typeof import('../repo-policy-lineage.js')>()),
  isPersonAtTerminal: () => m.person,
}));

const OLD = '11111111-1111-4111-8111-111111111111';
const { takeBackParams } = await import('../repo-up-take-back.js');

beforeEach(() => {
  vi.resetAllMocks();
  m.person = true;
  m.repos = {
    shop: { repositoryGuid: 'app', grandGuid: 'app', networkId: 2816 },
    'shop:old': { repositoryGuid: OLD, grandGuid: 'app', parentGuid: 'app' },
    'other:x': { repositoryGuid: 'x', grandGuid: 'other', parentGuid: 'other' },
  };
  m.serving = { guid: OLD, since: 'S', app_written: 'A', copy_written: 'C' };
  m.execute.mockImplementation(async () => ({
    success: true,
    stdout: JSON.stringify({ serving: m.serving }),
  }));
  m.askConfirm.mockResolvedValue(true);
});

describe('repo up --take-network-back', () => {
  it.each(['shop:old', OLD])('names the copy, by name or GUID (%s), after a yes', async (ref) => {
    expect(await takeBackParams('shop', 'm1', ref)).toEqual({ take_network_back: OLD });
    const [question] = m.askConfirm.mock.calls[0];
    for (const shown of ['"since":"S"', '"appWritten":"A"', '"copyWritten":"C"']) {
      expect(question).toContain(shown);
    }
    expect(question).not.toContain('copyWithoutEntry');
    expect(m.execute.mock.calls[0][3]).toEqual({ name: 'app' });
    // Its entry can have the network of the app from a command in the meantime.
    expect(m.dropNetworkId).toHaveBeenCalledWith('shop:old', 2816);
    expect(m.add).not.toHaveBeenCalled();
  });

  it('takes a copy of a restored app, which names the app as its parent only', async () => {
    m.repos.shop = { repositoryGuid: 'app', grandGuid: 'gone' };
    m.repos['shop:old'] = { repositoryGuid: OLD, grandGuid: 'gone', parentGuid: 'app' };
    expect(await takeBackParams('shop', 'm1', 'shop:old')).toEqual({ take_network_back: OLD });
  });

  it('is refused to an agent before the machine is asked', async () => {
    m.person = false;
    await expect(takeBackParams('shop', 'm1', 'shop:old')).rejects.toThrow('takeBackByPerson');
    expect(m.execute).not.toHaveBeenCalled();
    expect(m.askConfirm).not.toHaveBeenCalled();
  });

  it.each(['other:x', 'shop'])('refuses %s, also when the machine names it', async (ref) => {
    m.serving = { guid: m.repos[ref].repositoryGuid, key_opens: true };
    await expect(takeBackParams('shop', 'm1', ref)).rejects.toThrow('notItsCopy');
    expect(m.askConfirm).not.toHaveBeenCalled();
  });

  it('refuses when no copy runs there', async () => {
    m.serving = undefined;
    await expect(takeBackParams('shop', 'm1', 'shop:old')).rejects.toThrow('copyDoesNotServe');
    expect(m.askConfirm).not.toHaveBeenCalled();
  });

  it.each(['shop:old', 'shop:lost', '22222222-2222-4222-8222-222222222222'])(
    'refuses %s when another one runs there, and names that one',
    async (ref) => {
      m.serving = { guid: 'unknown-copy', key_opens: true };
      const refused = expect(takeBackParams('shop', 'm1', ref)).rejects;
      await refused.toThrow(/otherCopyServes.*"serving":"unknown-copy"/);
      expect(m.askConfirm).not.toHaveBeenCalled();
      expect(m.add).not.toHaveBeenCalled();
    }
  );

  it('stops nothing after a no', async () => {
    m.askConfirm.mockResolvedValue(false);
    await expect(takeBackParams('shop', 'm1', 'shop:old')).rejects.toThrow('takeBackDeclined');
  });
});

describe('a plain start', () => {
  it('states nothing, whoever orders it', async () => {
    expect(await takeBackParams('shop:old', 'm1', undefined)).toEqual({});
    expect(m.execute).not.toHaveBeenCalled();
  });
});
