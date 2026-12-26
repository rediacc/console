/** `config prune --purge-archived` destroys every archived disk key, so it asks a person first and refuses an agent. */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  agent: false,
  answer: true,
  questions: [] as string[],
  applied: 0,
  analyzed: 0,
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

vi.mock('../../services/config/config-prune.js', () => ({
  analyzeConfigPrune: () => {
    mocks.analyzed += 1;
    return Promise.resolve(analysis);
  },
  applyConfigPrune: () => {
    mocks.applied += 1;
    return Promise.resolve(analysis);
  },
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { listArchivedRepositories: () => Promise.resolve([{}, {}]) },
}));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => mocks.agent }));
vi.mock('../../utils/prompt.js', () => ({
  askConfirm: (question: string) => {
    mocks.questions.push(question);
    return Promise.resolve(mocks.answer);
  },
}));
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
  Object.assign(mocks, { agent: false, answer: true, questions: [], applied: 0, analyzed: 0 });
});

describe('config prune --purge-archived', () => {
  it('asks with the number of records and what is lost, then prunes', async () => {
    await prune('--purge-archived');
    expect(mocks.questions).toHaveLength(1);
    expect(mocks.questions[0]).toContain('2');
    expect(mocks.questions[0]).toMatch(/can then no longer be opened/);
    expect(mocks.applied).toBe(1);
  });

  it('a no prunes nothing', async () => {
    mocks.answer = false;
    await prune('--purge-archived');
    expect(mocks.applied).toBe(0);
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
});
