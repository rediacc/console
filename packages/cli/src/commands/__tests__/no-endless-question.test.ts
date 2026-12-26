/**
 * `repo down --all` and `repo sync upload|download --confirm` ask before they act. Where nobody can answer they are
 * refused at once, and they never open the input of the process themselves, which waits for ever there.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CommandRequestContext,
  createOutputState,
  runInRequestContext,
} from '../../services/core/request-context.js';

const h = vi.hoisted(() => ({
  execute: vi.fn(),
  preview: vi.fn(),
  opened: vi.fn(),
  asked: [] as string[],
  answer: false,
  typed: 'y',
}));

const createInterface = (): { question: unknown; close: () => void } => {
  h.opened();
  // A terminal types the answer; anything else would wait here for ever.
  if (process.stdin.isTTY !== true) throw new Error('waits for input nobody gives');
  return {
    question: (_text: string, answer: (line: string) => void) => answer(h.typed),
    close: () => undefined,
  };
};
vi.mock('node:readline', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:readline')>()),
  default: { createInterface: () => createInterface() },
  createInterface: () => createInterface(),
}));
vi.mock('inquirer', () => ({
  createPromptModule: () => (questions: { message: string }[]) => {
    h.asked.push(...questions.map((q) => q.message));
    return Promise.resolve({ answer: h.answer });
  },
}));
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: h.execute }),
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoTarget: () => Promise.resolve({ machineName: 'm1' }),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { listRepositories: () => Promise.resolve([{}, {}]) },
}));
vi.mock('../../remote/sync/index.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../remote/sync/index.js')>()),
  getRsyncPreview: h.preview,
}));

const { handleDownAll } = await import('../repo-batch-utils.js');
const { handleConfirmMode } = await import('../repo-sync-helpers.js');

const tty = process.stdin.isTTY;
const onTerminal = (value: boolean): void => {
  Object.defineProperty(process.stdin, 'isTTY', { value, configurable: true });
};
const served = (confirmed: boolean): CommandRequestContext => ({
  output: createOutputState(),
  stdout: [],
  stderr: [],
  ...(confirmed ? { confirmed } : {}),
});

const NO_CHANGES = { newFiles: [], modifiedFiles: [], deletedFiles: [], newDirs: [], other: [] };
class Exited extends Error {}

beforeEach(() => {
  h.execute.mockReset().mockResolvedValue({ success: true, exitCode: 0, durationMs: 1 });
  h.preview.mockReset().mockResolvedValue({ ...NO_CHANGES, newFiles: ['a.txt'] });
  h.opened.mockReset();
  h.asked = [];
  h.answer = false;
  h.typed = 'y';
  vi.stubEnv('REDIACC_YES', undefined);
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  vi.spyOn(process, 'exit').mockImplementation(() => {
    throw new Exited();
  });
});

afterEach(() => {
  Object.defineProperty(process.stdin, 'isTTY', { value: tty, configurable: true });
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('repo down --all', () => {
  it('is refused without a terminal and without --yes, and stops nothing', async () => {
    onTerminal(false);
    await expect(handleDownAll({ machine: 'm1' })).rejects.toBeInstanceOf(Exited);
    expect(h.opened).not.toHaveBeenCalled();
    expect(h.execute).not.toHaveBeenCalled();
  });

  it('is refused in a served request nobody confirmed, which hands its caller the question', async () => {
    onTerminal(true);
    const context = served(false);
    await expect(
      runInRequestContext(context, () => handleDownAll({ machine: 'm1' }))
    ).rejects.toThrow('Confirmation required');
    expect(context.confirmQuestion).toContain('all 2 repos on "m1"');
    expect(h.execute).not.toHaveBeenCalled();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])('asks a person at a terminal, and the answer %s runs it %i time(s)', async (answer, n) => {
    onTerminal(true);
    h.answer = answer;
    await handleDownAll({ machine: 'm1' });
    expect(h.asked).toHaveLength(1);
    expect(h.execute).toHaveBeenCalledTimes(n);
  });
});

describe('repo sync --confirm', () => {
  const run = () =>
    handleConfirmMode({} as Parameters<typeof handleConfirmMode>[0], { confirm: true });

  it.each([undefined, '1'])(
    'is refused without a terminal (REDIACC_YES=%s), before it compares',
    async (yes) => {
      onTerminal(false);
      vi.stubEnv('REDIACC_YES', yes);
      await expect(run()).rejects.toThrow(/needs a person/);
      expect(h.opened).not.toHaveBeenCalled();
      expect(h.preview).not.toHaveBeenCalled();
    }
  );

  it('is refused in a served request, a confirmed one too', async () => {
    onTerminal(true);
    await expect(runInRequestContext(served(true), run)).rejects.toThrow(/needs a person/);
    expect(h.opened).not.toHaveBeenCalled();
  });

  it.each([
    ['y', true],
    ['n', false],
  ])(
    'takes the answer %s of a person at a terminal, with --yes given too',
    async (typed, goesOn) => {
      onTerminal(true);
      vi.stubEnv('REDIACC_YES', '1');
      h.typed = typed;
      await expect(run()).resolves.toBe(goesOn);
      expect(h.opened).toHaveBeenCalledTimes(1);
    }
  );

  it('control: a run without --confirm, and a dry run, ask nothing', async () => {
    onTerminal(false);
    const options = {} as Parameters<typeof handleConfirmMode>[0];
    await expect(handleConfirmMode(options, {})).resolves.toBe(true);
    await expect(handleConfirmMode(options, { confirm: true, dryRun: true })).resolves.toBe(true);
  });
});
