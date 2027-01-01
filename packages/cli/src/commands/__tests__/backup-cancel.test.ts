/** What `backup cancel` says while the machine stops the backups and starts the apps again, and who gets the words of an app. */
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ExecuteOptions, ExecuteResult } from '../../services/executor/types.js';

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getLocalConfig: () =>
      Promise.resolve({
        machines: { m1: { ip: '10.0.0.1', user: 'root', backupStrategies: ['nightly', 'weekly'] } },
      }),
  },
}));
vi.mock('../../services/backup/backup-schedule.js', () => ({
  expectedScheduleUnits: () => Promise.resolve([]),
}));
const caller = vi.hoisted(() => ({ agent: false }));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => caller.agent }));

type Ended = { kind: 'finished' | 'pending'; result: ExecuteResult };
const jobs = vi.hoisted(() => ({
  run: undefined as unknown as (options: ExecuteOptions) => Ended,
  options: [] as ExecuteOptions[],
}));
vi.mock('../../services/jobs/command-job.js', () => ({
  runCommandJob: (_verb: string, options: ExecuteOptions) => {
    jobs.options.push(options);
    return Promise.resolve(jobs.run(options));
  },
  pendingExitCode: ({ result }: Ended) => (result.success ? undefined : result.exitCode),
}));

const { createOutputState, runInRequestContext } = await import(
  '../../services/core/request-context.js'
);
const { setCurrentOutputFormat } = await import('../../services/core/output-format.js');
const { DispatchExit } = await import('../../services/core/request-context.js');
const { registerBackupOpsCommands } = await import('../backup-ops.js');

/** What an engine prints that tells of the apps: nightly has shop and blog down, and shop does not start. */
const LINES = [
  'The backup was told to stop. An app that it has stopped is started again first, and this waits for it.',
  '| shop is being started again',
  '| cancelled rediacc-backup-weekly.service',
  '| a line of \u001B[31mshop\u001B[0m itself',
  '| shop DID NOT START AGAIN: no space left. To start it: rdc repo up shop',
  '| blog runs again',
  'This backup has ended with an error, which its lines above name: rediacc-backup-nightly.service',
  'cancelled rediacc-backup-nightly.service',
  'cancelled rediacc-backup-weekly.service',
] as const;

/** The job prints `lines`, one event each, and ends. */
const ends =
  (lines: readonly string[], exitCode = 0) =>
  (options: ExecuteOptions): Ended => {
    for (const msg of lines) options.onEvent?.({ type: 'output', msg });
    const stdout = `${lines.join('\n')}\n`;
    const result = { success: exitCode === 0, exitCode, durationMs: 1, jobId: 'j1-00000001' };
    const error = `exit status ${exitCode}: ${lines[3] ?? ''}`;
    return { kind: 'finished', result: { ...result, stdout, ...(exitCode !== 0 && { error }) } };
  };

const said = { out: '', err: '' };

async function cancel(...more: string[]): Promise<void> {
  const backup = new Command('backup').exitOverride();
  registerBackupOpsCommands(backup);
  await backup.parseAsync(['cancel', '-m', 'm1', ...more], { from: 'user' });
}

/** As a request that is served, from a connection that sees one app. */
async function requested(): Promise<string> {
  const context = {
    ...{ output: createOutputState(), stdout: [] as string[], stderr: [] as string[] },
    limits: { repos: ['blog'] },
  };
  await runInRequestContext(context, () => cancel()).catch((error: unknown) => {
    if (!(error instanceof DispatchExit)) throw error;
  });
  return [...context.stdout, ...context.stderr].join('\n');
}

beforeEach(() => {
  said.out = '';
  said.err = '';
  caller.agent = false;
  jobs.options.length = 0;
  vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
    said.out += String(chunk);
    return true;
  });
  vi.spyOn(process.stderr, 'write').mockImplementation((chunk) => {
    said.err += String(chunk);
    return true;
  });
  vi.spyOn(console, 'log').mockImplementation((line) => {
    said.out += `${String(line)}\n`;
  });
  vi.spyOn(console, 'error').mockImplementation((line) => {
    said.err += `${String(line)}\n`;
  });
});
afterEach(() => {
  vi.restoreAllMocks();
  setCurrentOutputFormat('table');
  process.exitCode = undefined;
});

const flat = (text: string): string => text.replaceAll(/\s+/g, ' ');

describe('backup cancel at a terminal', () => {
  it('says before the wait that apps are started again first', async () => {
    let before = '';
    jobs.run = (options) => {
      before = flat(said.err);
      return ends([])(options);
    };
    await cancel();
    expect(before).toContain('An app that a cold backup has stopped is started again first');
  });

  it('shows each line of the machine as it comes', async () => {
    let meanwhile = '';
    jobs.run = (options) => {
      options.onEvent?.({ type: 'output', msg: '| shop is being started again' });
      meanwhile = said.err;
      return ends([])(options);
    };
    await cancel();
    expect(meanwhile).toContain('| shop is being started again\n');
    expect(said.out).toBe('');
  });

  it('shows no answer twice, not its own sentence a second time, and no colour of an app', async () => {
    jobs.run = ends(LINES.filter((line) => !line.startsWith('This backup')));
    await cancel();
    expect(said.err).not.toContain('The backup was told to stop');
    expect(said.err.match(/^cancelled /gm)).toBeNull();
    expect(said.err).toContain('| a line of shop itself\n');
    expect(flat(said.err)).toContain('Cancelled rediacc-backup-nightly.service');
  });

  it('has its answer alone on stdout under --output json', async () => {
    setCurrentOutputFormat('json');
    jobs.run = ends([...LINES.slice(1, 3), 'cancelled rediacc-backup-weekly.service']);
    await cancel();
    expect(JSON.parse(said.out)).toMatchObject({
      data: {
        machine: 'm1',
        cancelled: ['rediacc-backup-weekly.service'],
        notRunning: ['nightly'],
        changed: true,
      },
    });
    expect(said.err).toContain('| shop is being started again');
  });

  it('takes no line of an app for an answer', async () => {
    jobs.run = ends(['| cancelled rediacc-backup-weekly.service']);
    await cancel();
    expect(flat(said.err)).toContain('No backup running for strategy "weekly"');
  });

  it('names what was cancelled first, then the backup with an error, then the app that is down', async () => {
    jobs.run = ends(LINES, 1);
    await cancel();
    const text = flat(said.err);
    const order = [
      'rediacc-backup-nightly.service has ended with an error',
      'Cancelled rediacc-backup-weekly.service',
      'shop does not run again. To start it: rdc repo up shop',
      'Not every backup on m1 has ended as it should (exit code 1)',
    ].map((part) => text.indexOf(part));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(text).not.toContain('Cancelled rediacc-backup-nightly');
    expect(text).not.toContain('No backup running');
    expect(process.exitCode).toBe(1);
  });

  it.each([
    ['began to stop one and named none that has ended', LINES.slice(0, 2)],
    ['gave no output', undefined],
  ])('says that the end is unclear when the machine %s, and is no success', async (_, lines) => {
    jobs.run = (options) => {
      const ended = ends(lines ?? [])(options);
      return lines ? ended : { ...ended, result: { ...ended.result, stdout: undefined } };
    };
    await cancel();
    const text = flat(said.err);
    expect(text).toContain('m1 did not say whether the backups have ended');
    expect(text).not.toContain('No backup running');
    expect(process.exitCode).toBe(1);
  });

  it('says of a follow that ended early that the end is not known, whatever ended it', async () => {
    const pending = (exitCode: number) => (): Ended => ({
      kind: 'pending',
      result: { success: false, exitCode, durationMs: 1, state: 'running' },
    });
    jobs.run = pending(16);
    await cancel();
    expect(flat(said.err)).toContain('It is not known yet what became of the backups');
    expect(process.exitCode).toBe(16);
    said.err = '';
    jobs.run = pending(130);
    await cancel();
    expect(flat(said.err)).toContain('m1 goes on stopping them and starts the apps again');
    expect(process.exitCode).toBe(130);
  });

  it('keeps the reason of a cancel that never became a job', async () => {
    jobs.run = () => ({
      kind: 'finished',
      result: { success: false, exitCode: 1, durationMs: 1, error: 'm1 does not answer' },
    });
    await cancel();
    expect(said.err).toContain('m1 does not answer');
    expect(said.err).not.toContain('Not every backup');
  });
});

describe('backup cancel for an AI agent and for a request', () => {
  it('asks for the answer alone, and for no live line', async () => {
    jobs.run = ends([]);
    caller.agent = true;
    await cancel();
    caller.agent = false;
    await requested();
    expect(jobs.options).toHaveLength(2);
    for (const { onEvent, answerLines } of jobs.options) {
      expect(onEvent).toBeUndefined();
      const answers = new RegExp(answerLines ?? '');
      expect(LINES.filter((line) => answers.test(line))).toEqual([LINES[0], ...LINES.slice(-3)]);
    }
  });

  it('an agent at a terminal hears no word of an app, also when the cancel fails', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    caller.agent = true;
    jobs.run = ends(LINES, 1);
    await cancel();
    expect(said.err + said.out).not.toContain('shop');
    expect(flat(said.err)).toContain('rediacc-backup-nightly.service has ended with an error');
    expect(flat(said.err)).toContain('rdc machine status m1 --containers');
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('a request hears no word of an app, also when the cancel fails', async () => {
    jobs.run = ends(LINES, 1);
    const text = await requested();
    expect(text).not.toContain('shop');
    expect(flat(text)).toContain('An app that a cold backup has stopped is started again first');
    expect(flat(text)).toContain('Not every backup on m1 has ended as it should');
  });
});
