/**
 * `by: person` in what rdc expects of a repository is only its own word, so it may stand there after a yes at a terminal and
 * nowhere else. This runs the real promote with the real test for a person.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  agent: false,
  yes: false,
  served: undefined as { agent?: boolean } | undefined,
  execute: vi.fn(),
  askConfirm: vi.fn(),
}));
vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => m.agent }));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: m.askConfirm, askChoice: vi.fn() }));
vi.mock('../../services/core/request-context.js', async (actual) => ({
  ...(await actual<typeof import('../../services/core/request-context.js')>()),
  currentRequestContext: () => m.served,
  yesGiven: () => m.yes,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () => Promise.resolve({ machineName: 'm1', repoKey: 'shop:x' }),
}));
vi.mock('../../utils/repo-executor.js', () => ({ recordedDatastoreMount: () => undefined }));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: vi.fn(),
  CMD: { REPO_PROMOTE: 'repo promote' },
}));
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: vi.fn(),
}));
vi.mock('../../services/backup/repo-change-hook.js', () => ({ reconcileBackupSchedules: vi.fn() }));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: m.execute }),
}));
// Whether both disks are there is asked before the promote. Here nobody can say it, and the job itself decides.
vi.mock('../../services/repo/repo-mount-check.js', () => ({
  listRepoGuids: () => Promise.reject(new Error('no answer')),
}));
vi.mock('../../services/config/pre-promote-entry.js', () => ({
  choosePrePromoteKey: () => Promise.resolve('shop:pre-promote-2'),
  keepReplacedData: () => Promise.resolve('shop:pre-promote-2'),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: () => Promise.resolve({ repositoryGuid: 'f' }),
    resolveDestructiveTarget: (key: string) =>
      Promise.resolve({ key, config: { repositoryGuid: 'f', parentGuid: 'a', grandGuid: 'a' } }),
    listRepositories: () => Promise.resolve([{ name: 'shop', config: { repositoryGuid: 'a' } }]),
  },
}));

const { setCommandJobDeps } = await import('../../services/jobs/command-job.js');
const { TicketStore } = await import('../../services/jobs/ticket-store.js');
const { registerRepoPromoteCommand } = await import('../repo-promote.js');

const REFUSED = {
  success: false,
  exitCode: 1,
  stderr: JSON.stringify({ code: 'kept_as_another_name', app: 'a', kept_as: 'shop:pre-promote-1' }),
};
const tty = process.stdin.isTTY;
let dir: string;

const promote = async (...more: string[]) => {
  const repo = new Command().exitOverride();
  registerRepoPromoteCommand(repo);
  await repo.parseAsync(['promote', 'shop:x', ...more], { from: 'user' });
};
/** Who the promotes say has ordered them; the confirmation afterwards carries nothing of the kind. */
const saidBy = () =>
  m.execute.mock.calls.flatMap(([{ params }]) =>
    params.expect ? [(JSON.parse(params.expect) as { by?: string }).by] : []
  );

beforeEach(() => {
  vi.resetAllMocks();
  Object.assign(m, { agent: false, yes: false, served: undefined });
  process.stdin.isTTY = true;
  dir = mkdtempSync(join(tmpdir(), 'repo-expected-'));
  const store = new TicketStore('test', dir);
  setCommandJobDeps({
    executor: () => ({ execute: m.execute }) as never,
    store: () => store,
    stepDeps: () =>
      Promise.resolve({
        observer: { configName: 'test' },
        warn: () => undefined,
        claim: ({ steps }: { steps: string[] }) =>
          Promise.resolve(steps.map((name) => ({ name, result: 'claimed' as const }))),
      }) as never,
  });
  m.execute.mockResolvedValue({ success: true, stdout: '', exitCode: 0 });
  m.execute.mockResolvedValueOnce(REFUSED);
  m.askConfirm.mockResolvedValue(true);
});
afterEach(() => {
  setCommandJobDeps();
  rmSync(dir, { recursive: true, force: true });
  process.stdin.isTTY = tty;
  process.exitCode = 0;
});

describe('the word of a person about replaced data', () => {
  it('is sent after a yes at a terminal, and with the second call only', async () => {
    await promote();
    expect(saidBy()).toEqual([undefined, 'person']);
  });

  it('is not sent after a no', async () => {
    m.askConfirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    await promote();
    expect(saidBy()).toEqual([undefined]);
  });

  it.each([
    ['an AI agent', () => (m.agent = true)],
    ['a script that says yes beforehand', () => (m.yes = true)],
    ['a script without a terminal', () => (process.stdin.isTTY = false)],
    ['the chat of the web console', () => (m.served = { agent: true })],
    ['a click in the web console', () => (m.served = { agent: false })],
  ])('is never sent for %s', async (_who, become) => {
    become();
    await promote('--yes');
    expect(saidBy()).toEqual([undefined]);
    expect(m.askConfirm).not.toHaveBeenCalled();
  });
});
