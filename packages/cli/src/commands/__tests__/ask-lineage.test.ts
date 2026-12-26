import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VERSION } from '../../version.js';

const m = vi.hoisted(() => ({
  getRepository: vi.fn(),
  executeRepoFunction: vi.fn(),
  askChoice: vi.fn(),
  isAgentEnvironment: vi.fn(),
  addRepository: vi.fn(),
}));
vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getRepository: m.getRepository, addRepository: m.addRepository },
}));
vi.mock('../../utils/repo-executor.js', () => ({ executeRepoFunction: m.executeRepoFunction }));
vi.mock('../../utils/prompt.js', () => ({ askChoice: m.askChoice, askConfirm: vi.fn() }));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: m.isAgentEnvironment }));
vi.mock('../../utils/errors.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/errors.js')>()),
  getOutputFormat: () => 'table',
}));

const context = vi.hoisted(() => ({ served: false, yes: false }));
vi.mock('../../services/core/request-context.js', async (actual) => ({
  ...(await actual<typeof import('../../services/core/request-context.js')>()),
  currentRequestContext: () => (context.served ? {} : undefined),
  yesGiven: () => context.yes,
}));

const { askLineageBeforeStart } = await import('../ask-lineage.js');
const { withLineage } = await import('../../services/renet/renet-vault-sections.js');

const restored = { repositoryGuid: 'r', grandGuid: 'g' };
const answers = (...docs: object[]) => {
  for (const doc of docs) {
    m.executeRepoFunction.mockResolvedValueOnce({ success: true, stdout: JSON.stringify(doc) });
  }
};
const tty = process.stdin.isTTY;

beforeEach(() => {
  vi.resetAllMocks();
  process.stdin.isTTY = true;
  Object.assign(context, { served: false, yes: false });
  m.getRepository.mockResolvedValue(restored);
});
afterEach(() => {
  process.stdin.isTTY = tty;
});

describe('the question before a start', () => {
  it('asks about a marked repository that nothing proves, and states the answer as a person', async () => {
    answers({ egress: { lineage: 'unproven' } }, { lineage: 'original' });
    m.askChoice.mockResolvedValue('original');
    await askLineageBeforeStart('back', 'm1');
    expect(m.executeRepoFunction.mock.calls[1][0]).toBe('repository_policy_set');
    expect(m.executeRepoFunction.mock.calls[1][3]).toEqual({
      name: 'r',
      grand: 'r',
      lineage_by: 'person',
      by: 'person',
      through: `rdc ${VERSION}`,
    });
    expect(m.addRepository).toHaveBeenCalledWith('back', { ...restored, lineage: 'original' });
  });

  describe('about a fork of this config that the machine calls an app', () => {
    beforeEach(() => m.getRepository.mockResolvedValue({ ...restored, parentGuid: 'g' }));

    it('names both, and states the answer on the machine alone', async () => {
      answers({ egress: { lineage: 'original' } }, { lineage: 'fork' });
      m.askChoice.mockResolvedValue('fork');
      await askLineageBeforeStart('shop:test', 'm1');
      expect(m.askChoice.mock.calls[0][0]).toBe('commands.repo.up.askLostMark');
      expect(m.executeRepoFunction.mock.calls[1][3]).toMatchObject({
        grand: 'g',
        lineage_by: 'person',
      });
      expect(m.addRepository).not.toHaveBeenCalled();
    });

    it('states nothing after "later", and asks nothing where the machine knows it', async () => {
      answers({ egress: { lineage: 'original' } });
      m.askChoice.mockResolvedValue('later');
      await askLineageBeforeStart('shop:test', 'm1');
      expect(m.executeRepoFunction).toHaveBeenCalledTimes(1);
      answers({ egress: { lineage: 'fork' } });
      await askLineageBeforeStart('shop:test', 'm1');
      answers({ egress: { lineage: 'original' }, lineage_said: { at: 'T' } });
      await askLineageBeforeStart('shop:test', 'm1');
      expect(m.askChoice).toHaveBeenCalledTimes(1);
    });
  });

  it('refuses the start when the machine did not take the answer', async () => {
    answers({ egress: { lineage: 'unproven' } }, {});
    m.askChoice.mockResolvedValue('fork');
    await expect(askLineageBeforeStart('back', 'm1')).rejects.toThrow('lineageNotTaken');
  });

  it('asks nothing when it is settled, proven, or nobody is there', async () => {
    answers({ egress: { lineage: 'original' } });
    await askLineageBeforeStart('back', 'm1');
    expect(m.executeRepoFunction).toHaveBeenCalledTimes(1);
    m.isAgentEnvironment.mockReturnValue(true);
    await askLineageBeforeStart('back', 'm1');
    process.stdin.isTTY = false;
    m.isAgentEnvironment.mockReturnValue(false);
    await askLineageBeforeStart('back', 'm1');
    expect(m.executeRepoFunction).toHaveBeenCalledTimes(1);
    expect(m.askChoice).not.toHaveBeenCalled();
  });

  // A real app is never limited on suspicion: with nobody to ask it starts as it is, and renet says so in the start.
  it.each([
    ['a schedule, which has no terminal', () => (process.stdin.isTTY = false)],
    ['a script that said yes beforehand', () => (context.yes = true)],
    ['the web console', () => (context.served = true)],
    ['an AI agent', () => m.isAgentEnvironment.mockReturnValue(true)],
  ])('starts an unproven copy as it is for %s', async (_who, become) => {
    become();
    await expect(askLineageBeforeStart('back', 'm1')).resolves.toBeUndefined();
    expect(m.askChoice).not.toHaveBeenCalled();
    expect(m.executeRepoFunction).not.toHaveBeenCalled();
    expect(m.addRepository).not.toHaveBeenCalled();
    const params = { repository: 'back:old' };
    const configs = { 'back:old': { guid: 'r', name: 'back', grandGuid: 'g', tag: 'old' } };
    expect(withLineage('repository_up', params, configs)).toEqual(params);
  });
});
