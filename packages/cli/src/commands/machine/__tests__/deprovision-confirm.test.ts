/**
 * `machine deprovision` asks before it destroys anything. A caller nobody can ask (an AI's shell, a served
 * request) is refused at the question at once: nothing is destroyed and nothing waits for input.
 */
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CommandRequestContext,
  createOutputState,
  runInRequestContext,
} from '../../../services/core/request-context.js';

const h = vi.hoisted(() => ({ destroy: vi.fn(), asked: [] as string[], answer: false }));

vi.mock('inquirer', () => ({
  createPromptModule: () => (questions: { message: string }[]) => {
    h.asked.push(...questions.map((q) => q.message));
    return Promise.resolve({ answer: h.answer });
  },
}));
vi.mock('../../../services/tofu/index.js', () => ({
  createCloudMachine: vi.fn(),
  destroyCloudMachine: h.destroy,
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: { getCurrent: () => Promise.resolve(null) },
}));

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

let stderr: string;

beforeEach(() => {
  h.destroy.mockReset().mockResolvedValue(undefined);
  h.asked = [];
  h.answer = false;
  stderr = '';
  vi.stubEnv('REDIACC_YES', undefined);
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    stderr += String(chunk);
    return true;
  });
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
  it('refuses an AI without a yes, destroys nothing and never reads its input', async () => {
    onTerminal(false);
    vi.stubEnv('REDIACC_AGENT', '1');
    const read = vi.spyOn(process.stdin, 'resume');
    await expect(deprovision()).rejects.toBeInstanceOf(Exited);
    expect(stderr).toContain('Confirmation required but stdin is not a TTY');
    expect(read).not.toHaveBeenCalled();
    expect(h.asked).toEqual([]);
    expect(h.destroy).not.toHaveBeenCalled();
  });

  it('refuses a served request nobody confirmed, on a terminal too, and hands its caller the question', async () => {
    onTerminal(true);
    const context: CommandRequestContext = { output: createOutputState(), stdout: [], stderr: [] };
    await expect(runInRequestContext(context, () => deprovision())).rejects.toThrow();
    expect(context.confirmQuestion).toContain('permanently destroy machine "old-1"');
    expect(h.asked).toEqual([]);
    expect(h.destroy).not.toHaveBeenCalled();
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
    expect(h.destroy).toHaveBeenCalledWith('old-1', { force: undefined, debug: undefined });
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

  it.each([
    [true, 1],
    [false, 0],
  ])('asks a person at a terminal, and the answer %s destroys %i machine(s)', async (answer, n) => {
    onTerminal(true);
    h.answer = answer;
    await deprovision();
    expect(h.asked).toHaveLength(1);
    expect(h.destroy).toHaveBeenCalledTimes(n);
  });
});
