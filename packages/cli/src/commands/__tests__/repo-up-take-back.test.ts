import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  person: true,
  repos: {} as Record<string, Record<string, unknown>>,
  serving: undefined as Record<string, unknown> | undefined,
  execute: vi.fn(),
  askConfirm: vi.fn(),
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
    shop: { repositoryGuid: 'app' },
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
  });

  it('is refused to an agent before the machine is asked', async () => {
    m.person = false;
    await expect(takeBackParams('shop', 'm1', 'shop:old')).rejects.toThrow('takeBackByPerson');
    expect(m.execute).not.toHaveBeenCalled();
    expect(m.askConfirm).not.toHaveBeenCalled();
  });

  it.each(['other:x', 'shop', 'nobody'])('refuses %s, which is no copy of the app', async (ref) => {
    await expect(takeBackParams('shop', 'm1', ref)).rejects.toThrow('notItsCopy');
    expect(m.askConfirm).not.toHaveBeenCalled();
  });

  it.each([[undefined], [{ guid: 'x' }]])('refuses a copy that does not run there', async (now) => {
    m.serving = now;
    await expect(takeBackParams('shop', 'm1', 'shop:old')).rejects.toThrow('copyDoesNotServe');
    expect(m.askConfirm).not.toHaveBeenCalled();
  });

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
