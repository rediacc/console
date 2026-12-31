/**
 * `machine deprovision` asks before it destroys anything. A caller nobody can ask (an AI's shell, a served
 * request) is refused at the question at once: nothing is destroyed and nothing waits for input.
 */
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { outputService } from '../../../services/core/output.js';
import {
  type CommandRequestContext,
  createOutputState,
  runInRequestContext,
} from '../../../services/core/request-context.js';

const h = vi.hoisted(() => ({
  destroy: vi.fn(),
  asked: [] as string[],
  answer: false,
  /** The names of the repositories on the machine, by its own list. */
  holds: [] as string[],
  /** What came back from each run: false when nothing was destroyed. */
  gone: [] as boolean[],
  repos: [] as object[],
  ip: '203.0.113.9',
  isAi: false,
  backups: vi.fn(),
  /** The machines whose code the settings hold. */
  codes: {} as Record<string, { machineCode: string; earlierCodes?: string[] }>,
}));

vi.mock('inquirer', () => ({
  createPromptModule: () => (questions: { message: string }[]) => {
    h.asked.push(...questions.map((q) => q.message));
    return Promise.resolve({ answer: h.answer });
  },
}));
// The real one also looks at the processes above this one, and keeps its answer.
vi.mock('../../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<object>()),
  isAgentEnvironment: () => h.isAi,
}));
vi.mock('../../../services/tofu/index.js', () => ({
  createCloudMachine: vi.fn(),
  destroyCloudMachine: h.destroy,
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () =>
      Promise.resolve({
        resources: { machines: { 'old-1': { ip: h.ip } } },
        state: { machines: h.codes },
      }),
    listRepositories: () => Promise.resolve(h.repos),
  },
}));
vi.mock('../../../services/account/account-client.js', () => ({ accountServerFetch: h.backups }));

const { registerCloudCommands } = await import('../provision.js');

const tty = process.stdin.isTTY;
const onTerminal = (value: boolean): void => {
  Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true });
};

class Exited extends Error {}

async function deprovision(...flags: string[]): Promise<void> {
  const program = new Command().exitOverride();
  const machine = program.command('machine');
  registerCloudCommands(machine, program);
  await program.parseAsync(['machine', 'deprovision', 'old-1', ...flags], { from: 'user' });
}

beforeEach(() => {
  // The real one asks after it has found nothing that speaks against the destroy.
  h.destroy.mockReset().mockImplementation(async (_name, { mayGoOn }) => {
    const isGone = await mayGoOn(h.holds);
    h.gone.push(isGone);
    return isGone;
  });
  Object.assign(h, { holds: [], gone: [], repos: [], ip: '203.0.113.9', isAi: false, codes: {} });
  h.backups.mockReset().mockResolvedValue({ streams: [] });
  h.asked = [];
  h.answer = false;
  vi.stubEnv('REDIACC_YES', undefined);
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Exited();
  });
});

afterEach(() => {
  Object.defineProperty(process.stdin, 'isTTY', { value: tty, configurable: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('machine deprovision: the question', () => {
  it('refuses an AI in a shell whatever it passes, asks no machine and never reads its input', async () => {
    onTerminal(false);
    h.isAi = true;
    const said = vi.spyOn(outputService, 'error').mockImplementation(() => undefined);
    const read = vi.spyOn(process.stdin, 'resume');
    await expect(deprovision()).rejects.toBeInstanceOf(Exited);
    await expect(deprovision('--force')).rejects.toBeInstanceOf(Exited);
    vi.stubEnv('REDIACC_YES', '1');
    await expect(deprovision('--force')).rejects.toBeInstanceOf(Exited);
    expect(said).toHaveBeenCalledWith(expect.stringContaining('Only a person may destroy machine'));
    expect(read).not.toHaveBeenCalled();
    expect(h.asked).toEqual([]);
    expect(h.destroy).not.toHaveBeenCalled();
  });

  it('control: a test VM of the ops fleet is for an AI too', async () => {
    h.isAi = true;
    h.ip = '192.168.111.11';
    await deprovision('--force');
    expect(h.gone).toEqual([true]);
  });

  it('refuses a served request nobody confirmed, on a terminal too, and hands its caller the question', async () => {
    onTerminal(true);
    const context: CommandRequestContext = { output: createOutputState(), stdout: [], stderr: [] };
    await expect(runInRequestContext(context, () => deprovision())).rejects.toThrow();
    expect(context.confirmQuestion).toContain('permanently destroy machine "old-1"');
    expect(h.asked).toEqual([]);
    expect(h.gone).toEqual([]);
  });

  it('runs a served request its caller confirmed, without --force', async () => {
    onTerminal(false);
    const context: CommandRequestContext = {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      confirmed: true,
    };
    await runInRequestContext(context, () => deprovision());
    expect(h.destroy).toHaveBeenCalledWith(
      'old-1',
      expect.objectContaining({ force: undefined, debug: undefined })
    );
    expect(h.gone).toEqual([true]);
  });

  it('takes --yes as the answer, and only --force goes on past a failed destroy', async () => {
    onTerminal(false);
    vi.stubEnv('REDIACC_YES', '1');
    await deprovision();
    vi.stubEnv('REDIACC_YES', undefined);
    await deprovision('--force');
    expect(h.destroy.mock.calls.map(([, options]) => options.force)).toEqual([undefined, true]);
    expect(h.asked).toEqual([]);
  });

  it.each([[true], [false]])(
    'asks a person at a terminal, and takes the answer %s',
    async (answer) => {
      onTerminal(true);
      h.answer = answer;
      await deprovision();
      expect(h.asked).toEqual([expect.stringContaining('No app lies on it.')]);
      expect(h.gone).toEqual([answer]);
    }
  );
});

describe('machine deprovision: the apps in the question', () => {
  const stream = (
    repositoryGuid: string,
    newestSnapshotAt: string | null,
    machineId: string | null = 'code-old-1'
  ) => ({ repositoryGuid, newestSnapshotAt, machineId });
  const ask = async (): Promise<string> => {
    onTerminal(true);
    await deprovision();
    return h.asked.join('\n');
  };
  const APPS = ['shop:latest', 'blog:latest', 'mail:test'] as const;
  beforeEach(() => {
    h.holds = [...APPS];
    h.repos = APPS.map((name) => ({ name, config: { repositoryGuid: `guid of ${name}` } }));
    h.codes = {
      'old-1': { machineCode: 'code-old-1', earlierCodes: ['code-before'] },
      'new-1': { machineCode: 'code-new-1' },
    };
  });

  it('names each one with its newest cloud backup, and those without one first', async () => {
    h.backups.mockResolvedValue({
      streams: [
        stream('guid of shop:latest', '2026-12-20T10:00:00Z'),
        stream('guid of shop:latest', '2026-12-24T10:00:00Z'),
        stream('guid of blog:latest', null),
      ],
    });
    expect(await ask()).toContain(
      'Apps on it (3): blog (no cloud backup), mail:test (no cloud backup), shop (newest cloud backup from old-1: 2026-12-24).'
    );
  });

  it('takes only a backup from this machine for the app on it, also when another machine has a newer one', async () => {
    h.holds = ['shop:latest'];
    h.backups.mockResolvedValue({
      streams: [
        stream('guid of shop:latest', '2026-12-20T10:00:00Z'),
        stream('guid of shop:latest', '2026-12-24T10:00:00Z', 'code-new-1'),
        stream('guid of shop:latest', '2026-12-25T10:00:00Z', 'a code nobody knows'),
      ],
    });
    expect(await ask()).toContain('shop (newest cloud backup from old-1: 2026-12-20).');
  });

  it('takes one from before the machine was installed anew', async () => {
    h.holds = ['shop:latest'];
    h.backups.mockResolvedValue({
      streams: [stream('guid of shop:latest', '2026-11-02T10:00:00Z', 'code-before')],
    });
    expect(await ask()).toContain('shop (newest cloud backup from old-1: 2026-11-02).');
  });

  it('says when only another machine has one, and from which, before the apps that have their own', async () => {
    h.holds = ['shop:latest', 'blog:latest'];
    h.backups.mockResolvedValue({
      streams: [
        stream('guid of shop:latest', '2026-12-20T10:00:00Z'),
        stream('guid of blog:latest', '2026-12-24T10:00:00Z', 'code-new-1'),
      ],
    });
    expect(await ask()).toContain(
      'Apps on it (2): blog (no cloud backup from old-1, the newest one is from new-1: 2026-12-24), shop (newest'
    );
  });

  it.each([
    ['the code of the backup', { 'old-1': { machineCode: 'code-old-1' } }, 'a code nobody knows'],
    ['the machine of the backup', { 'old-1': { machineCode: 'code-old-1' } }, null],
    ['the code of this machine', { 'new-1': { machineCode: 'code-new-1' } }, 'code-new-1'],
  ])('does not say whose it is when nobody knows %s', async (_, codes, machineId) => {
    h.holds = ['shop:latest'];
    h.codes = codes;
    h.backups.mockResolvedValue({
      streams: [stream('guid of shop:latest', '2026-12-24T10:00:00Z', machineId)],
    });
    expect(await ask()).toContain(
      'shop (newest cloud backup: 2026-12-24, and it is not known whether it is from old-1).'
    );
  });

  it('counts those after the fifth, and says how many of them have no backup', async () => {
    h.holds = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => `${name}:latest`);
    h.repos = h.holds.map((name) => ({ name, config: { repositoryGuid: `guid of ${name}` } }));
    h.backups.mockResolvedValue({ streams: [stream('guid of g:latest', '2026-12-24T10:00:00Z')] });
    const question = await ask();
    expect(question).toContain('Apps on it (7): a (no cloud backup)');
    expect(question).toContain('and 2 more, 1 of those without a known cloud backup from old-1.');
  });

  it('says that nobody knows about the backups when the account server is silent', async () => {
    h.backups.mockRejectedValue(new Error('no answer'));
    const question = await ask();
    expect(question).toContain('Apps on it (3): shop, blog, mail:test.');
    expect(question).toContain('could not be read: no answer.');
    expect(question).not.toContain('no cloud backup');
  });

  it('--force of a person says the same and asks nothing', async () => {
    onTerminal(false);
    const info = vi.spyOn(outputService, 'info').mockImplementation(() => undefined);
    await deprovision('--force');
    expect(info).toHaveBeenCalledWith(expect.stringContaining('Apps on it (3): shop'));
    expect(h.gone).toEqual([true]);
    expect(h.asked).toEqual([]);
  });
});
