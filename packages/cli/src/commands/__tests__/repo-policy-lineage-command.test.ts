/**
 * `rdc repo policy set --lineage` as a person runs it: the real command, the real step registry, and an answer from the
 * machine. Only the job's transport is a stand-in, and it hands the planned step on as the registry stored it.
 */

import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  record: {} as Record<string, unknown>,
  answer: {} as Record<string, unknown>,
  add: vi.fn(),
  askConfirm: vi.fn(),
  agent: false,
  yes: false,
  served: false,
  sent: [] as Record<string, unknown>[],
}));

vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../utils/errors.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/errors.js')>()),
  getOutputFormat: () => 'table',
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../_validate.js', () => ({ assertMachineExists: async () => undefined }));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: async (ref: string) => ({
    name: ref,
    repoKey: `${ref}:latest`,
    machineName: 'm1',
  }),
  resolveRepoTarget: async () => ({ machineName: 'm1' }),
}));
vi.mock('../../utils/repo-executor.js', () => ({
  executeRepoFunction: vi.fn(),
  recordedDatastoreMount: async () => undefined,
}));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => m.agent }));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: m.askConfirm }));
vi.mock('../../services/core/request-context.js', async (actual) => ({
  ...(await actual<typeof import('../../services/core/request-context.js')>()),
  yesGiven: () => m.yes,
  currentRequestContext: () => (m.served ? {} : undefined),
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { print: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: async () => m.record,
    listRepositories: async () => [],
    addRepository: m.add,
  },
}));
vi.mock('../../services/jobs/command-job.js', async () => {
  const { resolveStepHandler } = await import('../../services/jobs/steps.js');
  return {
    pendingExitCode: () => undefined,
    runCommandJob: async (
      _verb: string,
      call: { params: Record<string, unknown> },
      steps: { name: string; params: Record<string, unknown> }[]
    ) => {
      m.sent.push(call.params);
      for (const step of steps) {
        const handler = await resolveStepHandler(step.name);
        await handler({
          machine: 'm1',
          output: JSON.stringify(m.answer),
          params: step.params,
        } as never);
      }
      return { kind: 'finished', result: { success: true } };
    },
  };
});

const { outputService } = await import('../../services/core/output.js');
const { VERSION } = await import('../../version.js');
const { registerRepoPolicyCommand } = await import('../repo-policy.js');

const say = (lineage: string) => set('--lineage', lineage);
const set = async (...options: string[]) => {
  const program = new Command();
  program.exitOverride();
  registerRepoPolicyCommand(program.command('repo'));
  await program.parseAsync(['repo', 'policy', 'set', 'back', ...options], {
    from: 'user',
  });
};
const RESTORED = { repositoryGuid: 'r', grandGuid: 'g' };
const tty = process.stdin.isTTY;

beforeEach(() => {
  vi.clearAllMocks();
  Object.assign(m, { record: RESTORED, agent: false, yes: false, served: false, sent: [] });
  process.stdin.isTTY = true;
});
afterEach(() => {
  process.stdin.isTTY = tty;
});

describe('repo policy set --lineage, the whole command', () => {
  it('fails when the machine did not take the statement, and keeps nothing', async () => {
    m.answer = { egress: 'open' };
    await expect(say('original')).rejects.toThrow('lineageNotTaken');
    expect(m.add).not.toHaveBeenCalled();
  });

  it('keeps "original" in the config once the machine took it', async () => {
    m.answer = { egress: 'open', lineage: 'original' };
    await say('original');
    expect(m.sent).toEqual([
      { name: 'r', grand: 'r', lineage_by: 'person', by: 'person', through: `rdc ${VERSION}` },
    ]);
    expect(m.add).toHaveBeenCalledWith('back:latest', { ...RESTORED, lineage: 'original' });
    expect(m.askConfirm).not.toHaveBeenCalled();
  });

  it('keeps "fork" after a person said yes to what agents may do then', async () => {
    m.answer = { egress: 'registry', lineage: 'fork' };
    m.askConfirm.mockResolvedValue(true);
    await say('fork');
    expect(m.askConfirm).toHaveBeenCalledWith('commands.repo.policy.confirmFork');
    expect(m.add).toHaveBeenCalledWith('back:latest', { ...RESTORED, lineage: 'fork' });
  });

  it('a no changes nothing, on the machine either', async () => {
    m.askConfirm.mockResolvedValue(false);
    await expect(say('fork')).rejects.toThrow('forkDeclined');
    expect(m.sent).toEqual([]);
    expect(m.add).not.toHaveBeenCalled();
  });

  describe.each([
    ['an agent', { agent: true }],
    ['a served request', { served: true }],
    ['a --yes given in advance', { yes: true }],
  ])('%s', (_who, set) => {
    it.each(['fork', 'original'])('is refused "%s" before the machine is reached', async (word) => {
      Object.assign(m, set);
      await expect(say(word)).rejects.toThrow('errors.agent.lineageByPerson');
      expect(m.sent).toEqual([]);
      expect(m.askConfirm).not.toHaveBeenCalled();
      expect(m.add).not.toHaveBeenCalled();
    });
  });

  it('a script without a terminal is refused as well', async () => {
    process.stdin.isTTY = false;
    await expect(say('fork')).rejects.toThrow('errors.agent.lineageByPerson');
    expect(m.sent).toEqual([]);
  });

  it('takes what repo fork proves from an agent, and adds no word to the record', async () => {
    m.agent = true;
    m.record = { ...RESTORED, parentGuid: 'g' };
    m.answer = { egress: 'registry', lineage: 'fork' };
    await say('fork');
    expect(m.sent).toEqual([
      { name: 'r', grand: 'g', lineage_by: 'proven', through: `rdc ${VERSION}` },
    ]);
    expect(m.add).not.toHaveBeenCalled();
  });

  it('lets an agent say of an app under latest what its record says, and keeps nothing', async () => {
    m.agent = true;
    m.record = { ...RESTORED, tag: 'latest' };
    m.answer = { egress: 'open', lineage: 'original' };
    await say('original');
    expect(m.sent).toEqual([{ name: 'r', grand: 'r', through: `rdc ${VERSION}` }]);
    expect(m.add).not.toHaveBeenCalled();
    await expect(say('fork')).rejects.toThrow('errors.agent.lineageByPerson');
  });
});

describe('repo policy set --workers and --egress on a fork', () => {
  const FORK = { ...RESTORED, parentGuid: 'g' };
  const said = () => vi.mocked(outputService.warn).mock.calls.map(([line]) => line);

  it('sends who orders it, so that the machine can let the workers run', async () => {
    m.record = FORK;
    m.answer = { repo: 'r', workers: { run: true }, egress: 'registry' };
    await set('--workers', 'run', '--egress', 'open');
    expect(m.sent).toMatchObject([
      { workers: 'run', egress: 'open', by: 'person', through: `rdc ${VERSION}` },
    ]);
    const shown = vi.mocked(outputService.info).mock.calls.join('\n');
    expect(shown).toContain('commands.repo.policy.workersRun');
  });

  it.each([
    ['an agent', { agent: true }],
    ['a served request', { served: true }],
    ['a --yes given in advance', { yes: true }],
  ])('%s cannot let them run, but holds them back, and is no person', async (_who, who) => {
    Object.assign(m, who, { record: FORK, answer: { workers: { run: false }, egress: 'none' } });
    await expect(set('--workers', 'run')).rejects.toThrow('errors.agent.workersByPerson');
    expect(m.sent).toEqual([]);
    await set('--workers', 'held', '--egress', 'none');
    expect(m.sent).toHaveLength(1);
    expect(m.sent[0]).toMatchObject({ workers: 'held', egress: 'none' });
    expect(m.sent[0]).not.toHaveProperty('by');
  });

  it('is refused for an app, whose workers always run', async () => {
    m.record = { repositoryGuid: 'r' };
    await expect(set('--workers', 'held')).rejects.toThrow('workersGrand');
    expect(m.sent).toEqual([]);
  });

  it('says what did not take effect', async () => {
    m.record = FORK;
    m.answer = {
      egress: 'a.example',
      egress_result: { not_taken: { 'a.example': 'why' }, unresolved: ['b.example'] },
      left_suspended: 'kubectl one\nkubectl two',
      contradicts: 'it is an app',
      carried_held: 'held here',
    };
    await set('--egress', 'a.example,b.example');
    expect(said()).toEqual([
      'it is an app',
      'commands.repo.policy.egress.notTaken',
      'commands.repo.policy.egress.unresolved',
      'kubectl one\nkubectl two',
      'held here',
    ]);
  });
});
