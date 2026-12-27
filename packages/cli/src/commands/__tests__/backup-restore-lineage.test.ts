import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  person: true,
  agent: false,
  served: undefined as { agent?: boolean } | undefined,
  opsVm: false,
  format: 'table',
  askChoice: vi.fn(),
  execute: vi.fn(),
  dead: false,
  said: [] as string[],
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
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (line: string) => m.said.push(line),
    warn: (line: string) => m.said.push(line),
  },
}));
vi.mock('../../services/core/request-context.js', async (actual) => ({
  ...(await actual<typeof import('../../services/core/request-context.js')>()),
  currentRequestContext: () => m.served,
}));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => m.agent }));
vi.mock('../../utils/ops-vm.js', () => ({ isOpsVmMachine: async () => m.opsVm }));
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

const { forkParam, isRestoredCopy, markRestoredCopy } = await import(
  '../backup-restore-lineage.js'
);

const APP = { repositoryGuid: 'a' };

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(m, { person: true, format: 'table', dead: false, said: [] });
  Object.assign(m, { agent: false, served: undefined, opsVm: false });
  m.execute.mockResolvedValue({ success: true, stdout: '[]' });
});

const T = 'commands.backup.restore';
const restored = (more: Partial<Parameters<typeof isRestoredCopy>[0]> = {}) =>
  isRestoredCopy({ source: APP, name: 'x', machine: 'm2', sourceKey: 'shop', ...more });
/** What the machine of the app answers; undefined for no answer at all. */
const machineHas = (stdout: string | undefined) => {
  m.dead = stdout === undefined;
  m.execute.mockResolvedValue({ success: true, stdout });
};
const THERE = '[{"name":"a"}]';
const GONE = '[{"name":"b"}]';

describe('what the machine is told of it', () => {
  const FORK_OF_A = { repositoryGuid: 'f', grandGuid: 'a', parentGuid: 'a' };
  it.each([
    ['a known fork', FORK_OF_A, true, { fork: 'true' }],
    [
      'an app that is restored as a copy',
      { ...APP, lineage: 'original' as const },
      true,
      { fork: 'true' },
    ],
    [
      'an app that a person has called an original',
      { repositoryGuid: 'r', grandGuid: 'a', lineage: 'original' as const },
      false,
      { fork: 'false' },
    ],
    ['an app of which no fork is known', APP, false, {}],
    [
      'one with the tag latest and the lineage of another',
      { repositoryGuid: 'r', grandGuid: 'a', tag: 'latest' },
      false,
      {},
    ],
    [
      'one of which nobody knows it',
      { repositoryGuid: 'r', grandGuid: 'a', tag: 'old' },
      false,
      {},
    ],
    [
      'a fork that somebody has called an original',
      { ...FORK_OF_A, lineage: 'original' as const },
      false,
      {},
    ],
  ])('%s', (_what, source, isCopy, told) => {
    expect(forkParam(source, isCopy)).toEqual(told);
  });
});

describe('a copy or the app itself', () => {
  it('looks for nothing and asks nobody about the backup of a fork', async () => {
    const source = { repositoryGuid: 'f', grandGuid: 'a', parentGuid: 'a' };
    expect(await restored({ source })).toBe(true);
    expect(m.askChoice).not.toHaveBeenCalled();
    expect(m.execute).not.toHaveBeenCalled();
  });

  it.each([
    ['fork', true],
    ['original', false],
  ])('takes the word of a person: %s', async (answer, copy) => {
    m.askChoice.mockResolvedValue(answer);
    for (const found of [THERE, GONE, undefined]) {
      machineHas(found);
      expect(await restored()).toBe(copy);
    }
  });

  it.each([
    ['is still on its machine', THERE, 'fork', 'askCopyBeside'],
    ['is gone from it', GONE, 'original', 'askCopyGone'],
    ['was on a machine that does not answer', undefined, 'original', 'askCopyUnseen'],
    ['was on a datastore that shows nothing', '[]', 'original', 'askCopyUnseen'],
  ])(
    'proposes to a person what is likely when the app %s',
    async (_how, found, enter, question) => {
      machineHas(found);
      m.askChoice.mockResolvedValue(enter);
      await restored();
      const [asked, , proposed] = m.askChoice.mock.calls[0];
      expect([asked, proposed]).toEqual([`${T}.${question}`, enter]);
      if (found) {
        expect(m.execute.mock.calls[0][0]).toMatchObject({
          machineName: 'home',
          datastore: '/data',
        });
      }
    }
  );

  describe.each([
    ['a script', { person: false }],
    ['a person whose output a program reads', { format: 'json' }],
    ['an AI agent', { person: false, agent: true }],
    ['a person in the web console', { person: false, served: { agent: false } }],
    ['an AI in the web console', { person: false, served: { agent: true } }],
  ])('%s is not asked', (_who, set) => {
    beforeEach(() => Object.assign(m, set));

    it.each([
      ['there', THERE, true, 'takenAsCopy'],
      ['gone', GONE, false, 'takenAsApp'],
    ])('gets what is likely, and it is said: %s', async (_how, found, copy, line) => {
      machineHas(found);
      expect(await restored()).toBe(copy);
      expect(m.said.at(-1)).toBe(`${T}.${line}`);
      expect(m.askChoice).not.toHaveBeenCalled();
    });
  });

  it('takes a list that failed for no answer, whatever it holds', async () => {
    m.person = false;
    m.execute.mockResolvedValue({ success: false, stdout: GONE });
    await restored();
    expect(m.said.at(-1)).toBe(`${T}.takenAsAppUnseen`);
  });

  it('gives a script the app when the machine does not answer, with a warning', async () => {
    m.person = false;
    machineHas(undefined);
    expect(await restored()).toBe(false);
    expect(m.said.at(-1)).toBe(`${T}.takenAsAppUnseen`);
  });

  it.each([
    ['an AI agent', { person: false, agent: true }],
    ['an AI in the web console', { person: false, served: { agent: true } }],
    ['a request that nobody calls a person’s', { person: false, served: {} }],
  ])('refuses %s then, and the word that it is the app always', async (_who, set) => {
    Object.assign(m, set);
    for (const nothing of [undefined, '[]', 'no list']) {
      machineHas(nothing);
      await expect(restored()).rejects.toThrow('restoreUnseen');
    }
    for (const found of [THERE, GONE]) {
      machineHas(found);
      await expect(restored({ as: 'original' })).rejects.toThrow('restoreAsApp');
    }
    expect(await restored({ as: 'fork' })).toBe(true);
    // A throwaway VM is no place where somebody could be harmed.
    m.opsVm = true;
    machineHas(undefined);
    expect(await restored()).toBe(false);
    expect(await restored({ as: 'original' })).toBe(false);
  });

  it('lets a person in the web console choose, since nothing else may be left in a disaster', async () => {
    Object.assign(m, { person: false, served: { agent: false } });
    machineHas(undefined);
    await expect(restored()).rejects.toThrow('chooseUnseen');
    expect(await restored({ as: 'original' })).toBe(false);
    expect(await restored({ as: 'fork' })).toBe(true);
  });

  it('looks for nothing when it is said beforehand', async () => {
    expect(await restored({ as: 'original' })).toBe(false);
    expect(await restored({ as: 'fork' })).toBe(true);
    expect(m.execute).not.toHaveBeenCalled();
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
