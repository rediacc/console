import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  person: true,
  format: 'table',
  askChoice: vi.fn(),
  execute: vi.fn(),
  dead: false,
}));

vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getRepository: async () => ({ repositoryGuid: 'new' }) },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: m.execute }),
}));
vi.mock('../../utils/errors.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/errors.js')>()),
  getOutputFormat: () => m.format,
}));
vi.mock('../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../utils/repo-executor.js', () => ({ recordedDatastoreMount: async () => '/data' }));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () =>
    m.dead ? Promise.reject(new Error('no answer')) : Promise.resolve({ machineName: 'home' }),
}));
vi.mock('../../utils/prompt.js', () => ({ askChoice: m.askChoice }));
vi.mock('../repo-policy-lineage.js', () => ({
  isPersonAtTerminal: () => m.person,
  whoSays: () => ({ through: 'rdc' }),
}));

const { isRestoredCopy, markRestoredCopy } = await import('../backup-restore-lineage.js');

const APP = { repositoryGuid: 'a' };

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(m, { person: true, format: 'table', dead: false });
  m.execute.mockResolvedValue({ success: true, stdout: '[]' });
});

describe('a copy or the app itself', () => {
  it('asks nobody about the backup of a fork', async () => {
    expect(
      await isRestoredCopy({ repositoryGuid: 'f', grandGuid: 'a', parentGuid: 'a' }, 'x', 'shop')
    ).toBe(true);
    expect(m.askChoice).not.toHaveBeenCalled();
  });

  it.each([
    ['copy', true],
    ['app', false],
  ])('takes the word of a person: %s', async (answer, copy) => {
    m.askChoice.mockResolvedValue(answer);
    expect(await isRestoredCopy(APP, 'x', 'shop')).toBe(copy);
  });

  it.each([
    ['is still on its machine', '[{"name":"a"}]', false, 'copy', 'askCopyBeside'],
    ['is gone from it', '[{"name":"b"}]', false, 'app', 'askCopy'],
    ['was on a machine that is dead', '', true, 'app', 'askCopy'],
  ])('proposes what is likely when the app %s', async (_how, stdout, dead, proposed, question) => {
    m.dead = dead;
    m.execute.mockResolvedValue({ success: true, stdout });
    m.askChoice.mockResolvedValue(proposed);
    expect(await isRestoredCopy(APP, 'x', 'shop')).toBe(proposed === 'copy');
    const [asked, , enter] = m.askChoice.mock.calls[0];
    expect([asked, enter]).toEqual([`commands.backup.restore.${question}`, proposed]);
    if (!dead) {
      expect(m.execute.mock.calls[0][0]).toMatchObject({ machineName: 'home', datastore: '/data' });
    }
  });

  it.each([
    ['nobody at a terminal', { person: false }],
    ['an output that a program reads', { format: 'json' }],
  ])('takes it for the app with %s', async (_who, set) => {
    Object.assign(m, set);
    expect(await isRestoredCopy(APP, 'x', 'shop')).toBe(false);
    expect(m.askChoice).not.toHaveBeenCalled();
  });
});

describe('the mark of a copy that a pull has brought', () => {
  it('is set on the machine, and one that was not taken lets nothing start', async () => {
    m.execute.mockResolvedValueOnce({ success: true });
    await markRestoredCopy('x', 'm1', 'a', '/data');
    expect(m.execute.mock.calls[0][0]).toMatchObject({
      functionName: 'repository_policy_set',
      machineName: 'm1',
      datastore: '/data',
      params: { name: 'new', grand: 'a', lineage_by: 'proven', through: 'rdc' },
    });
    m.execute.mockResolvedValueOnce({ success: false, error: 'gone' });
    await expect(markRestoredCopy('x', 'm1', 'a', undefined)).rejects.toThrow('copyNotMarked');
  });
});
