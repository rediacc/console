/** `config prune --purge-archived` destroys every archived disk key, so it asks a person first and refuses an agent. */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  agent: false,
  typed: '2',
  questions: [] as string[],
  applied: 0,
  analyzed: 0,
  /** The GUIDs whose record may go. */
  goes: [] as string[],
  said: [] as string[],
  asked: 0,
  list: undefined as object | undefined,
}));
const analysis = {
  staleCerts: [],
  expiredArchives: [],
  lastKeyArchives: [],
  graceArchives: [],
  droppedRefs: [],
  followedRefs: [],
  keptRefs: [],
  orphanRepos: [],
  orphanStateRepos: [],
  goneMachineRepos: [],
  goneMachineState: [],
  warnings: [],
};

const RECORDS = [
  {
    repositoryGuid: 'g-shop',
    name: 'shop',
    tag: 'latest',
    credential: 'k-shop',
    deletedAt: '2026-12-25T00:00:00Z',
  },
  {
    repositoryGuid: 'g-blog',
    name: 'blog',
    tag: 'latest',
    credential: 'k-blog',
    deletedAt: '2026-12-25T00:00:00Z',
  },
];
// Nothing of them lives on a machine.
vi.mock('../../services/repo/repo-mount-check.js', () => ({
  listRepoGuids: () => Promise.resolve(new Set()),
}));
vi.mock('../../services/repo/deleted-week.js', async (orig) => ({
  ...(await orig<object>()),
  listDeleted: () => {
    mocks.asked += 1;
    return mocks.list ? Promise.resolve(mocks.list) : Promise.reject(new Error('no route'));
  },
}));
vi.mock('../../services/config/config-prune.js', () => ({
  analyzeConfigPrune: (options: { mayGo?: ReadonlySet<string> }) => {
    mocks.goes = [...(options.mayGo ?? [])].map((key) => key.split('\u0000')[0]);
    mocks.analyzed += 1;
    return Promise.resolve(analysis);
  },
  applyConfigPrune: (options: { mayGo?: ReadonlySet<string> }) => {
    mocks.goes = [...(options.mayGo ?? [])].map((key) => key.split('\u0000')[0]);
    mocks.applied += 1;
    return Promise.resolve(analysis);
  },
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    listArchivedRepositories: () => Promise.resolve(RECORDS),
    expiredArchives: () => Promise.resolve({ expired: [], lastKeys: [] }),
    listRepositories: () => Promise.resolve([{ name: 'x', config: { credential: 'k-blog' } }]),
    getCurrent: () => Promise.resolve({ resources: { machines: { m1: {} } } }),
    setArchivedAside: () => Promise.resolve(),
  },
}));
vi.mock('../repo-archive-backups.js', () => ({
  storedBackupsOf: () => Promise.resolve({ is: 'none' }),
}));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => mocks.agent }));
vi.mock('../../utils/prompt.js', () => ({
  askTyped: (question: string) => {
    mocks.questions.push(question);
    return Promise.resolve(mocks.typed);
  },
}));
vi.mock('../../services/core/output.js', () => {
  const say = (text: string) => void mocks.said.push(text);
  return { outputService: { info: say, warn: say, success: say, report: say } };
});
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));

const { registerPruneCommand } = await import('../config-prune-cmd.js');
const { createOutputState, runInRequestContext } = await import(
  '../../services/core/request-context.js'
);

async function prune(...args: string[]): Promise<void> {
  const config = new Command('config').exitOverride();
  registerPruneCommand(config);
  await config.parseAsync(['prune', ...args], { from: 'user' });
}

beforeEach(() => {
  Object.assign(mocks, {
    agent: false,
    typed: '2',
    said: [],
    questions: [],
    applied: 0,
    analyzed: 0,
    goes: [],
    asked: 0,
    list: { deleted: [], error: null },
  });
});

describe('config prune --orphan-repos', () => {
  it('an AI at a terminal is refused, and hears who can do it', async () => {
    mocks.agent = true;
    for (const more of [[], ['--gone-machine-repos']]) {
      await expect(prune('--orphan-repos', ...more)).rejects.toMatchObject({
        code: 'PERMISSION_DENIED',
        message: expect.stringMatching(/A person runs this, or approves it with a click/),
      });
    }
    expect(mocks.applied).toBe(0);
    // Looking is free.
    await prune('--orphan-repos', '--dry-run');
    expect([mocks.analyzed, mocks.applied]).toEqual([1, 0]);
  });

  it('a person runs it, and so does a request that a person has approved', async () => {
    await prune('--orphan-repos');
    mocks.agent = true;
    const context = { output: createOutputState(), stdout: [], stderr: [], agent: true };
    await runInRequestContext(context, () => prune('--orphan-repos'));
    expect(mocks.applied).toBe(2);
  });
});

describe('config prune --purge-archived', () => {
  it('asks with the number of records and what is lost, then prunes', async () => {
    await prune('--purge-archived');
    expect(mocks.questions).toHaveLength(1);
    expect(mocks.questions[0]).toContain('2');
    expect(mocks.questions[0]).toMatch(/can then no longer be opened/);
    expect(mocks.applied).toBe(1);
  });

  it('any other answer than the number prunes nothing', async () => {
    for (const typed of ['', 'yes', '1', '22']) {
      mocks.typed = typed;
      await prune('--purge-archived');
    }
    expect(mocks.questions).toHaveLength(4);
    expect(mocks.applied).toBe(0);
  });

  it('lists every record by name and GUID, and marks the last holder of a key', async () => {
    await prune('--purge-archived');
    const line = (guid: string) => mocks.said.find((text) => text.includes(guid));
    expect(line('g-shop')).toMatch(/shop .*ONLY COPY/);
    expect(line('g-blog')).toMatch(/^blog /);
    expect(line('g-blog')).not.toContain('ONLY COPY');
  });

  it('refuses an agent', async () => {
    mocks.agent = true;
    await expect(prune('--purge-archived')).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(mocks.applied).toBe(0);
  });

  it('is refused inside an executor request, where it would take a click only, and names the purge command', async () => {
    const context = { output: createOutputState(), stdout: [], stderr: [] };
    await expect(
      runInRequestContext(context, () => prune('--purge-archived'))
    ).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
      message: expect.stringContaining('rdc repo admin archive purge --all'),
    });
    expect(mocks.applied).toBe(0);
    await runInRequestContext(context, () => prune());
    expect(mocks.applied).toBe(1);
  });

  it('a dry run and a prune without the flag ask nothing, for an agent too', async () => {
    mocks.agent = true;
    await prune('--purge-archived', '--dry-run');
    await prune();
    expect(mocks.questions).toEqual([]);
    expect([mocks.analyzed, mocks.applied]).toEqual([1, 1]);
  });

  const SHOP_KEPT = { deleted: [{ guid: 'g-shop', until: null, earliestEnd: null }], error: null };

  it('leaves the key of a disk that a machine keeps, and counts only the others', async () => {
    mocks.list = SHOP_KEPT;
    mocks.typed = '1';
    await prune('--purge-archived');
    expect(mocks.goes).toEqual(['g-blog']);
    expect(mocks.questions[0]).toContain('1');
    await prune('--purge-archived', '--dry-run');
    expect(mocks.goes).toEqual(['g-blog']);
  });

  it('leaves every key that a machine could not be asked about', async () => {
    mocks.list = undefined;
    await prune('--purge-archived');
    expect(mocks.goes).toEqual([]);
    expect(mocks.questions).toEqual([]);
  });

  it('--kept-disks is the word that lets them go, and goes only with --purge-archived', async () => {
    mocks.list = SHOP_KEPT;
    await prune('--purge-archived', '--kept-disks');
    expect(mocks.goes).toEqual(['g-shop', 'g-blog']);
    expect(mocks.asked).toBe(0);
    expect(mocks.questions[0]).toMatch(/can then never be opened again/);
  });

  it('control: without --purge-archived no machine is asked, nor for one who is refused anyway', async () => {
    await prune();
    mocks.agent = true;
    await expect(prune('--purge-archived')).rejects.toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(mocks.asked).toBe(0);
  });
});
