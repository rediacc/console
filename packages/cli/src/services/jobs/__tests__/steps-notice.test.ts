/**
 * The finished-while-away notice and steps (section 18): interactive text runs
 * run owed steps; `-o json`, `-q` and MCP print the pending line and run nothing.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  finishNotice,
  type NoticeDeps,
  noticeMode,
  printFinishedNotices,
  shouldRunNotice,
  startNoticeCheck,
} from '../finished-notice.js';
import { type ClaimExec, JobGoneError, runTicketSteps, type StepRunnerDeps } from '../run-job.js';
import { planStep, toTicketSteps } from '../steps.js';
import { TicketStore } from '../ticket-store.js';

const JOB_ID = 'j1a2b-0123abcd';
/** The pending line names both ways out: run the steps, or drop them. */
const PENDING = `steps pending: rdc job wait ${JOB_ID} (drop them: rdc job dismiss ${JOB_ID})`;
let base: string;
let store: TicketStore;

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'rdc-steps-notice-'));
  store = new TicketStore('rediacc', base);
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

function addFinished(state: 'succeeded' | 'failed' = 'succeeded'): void {
  store.append('starting', 'r1', {
    machine: 'm1',
    verb: 'repo up',
    repo: 'web',
    startedAt: new Date(Date.now() - 3_600_000).toISOString(),
    steps: toTicketSteps([planStep('postRepoUpTasks', { repo: 'web', machine: 'm1' })]),
  });
  store.append('started', 'r1', { jobId: JOB_ID, via: { kind: 'ssh' } });
  store.append('finished', 'r1', { state, exitCode: state === 'succeeded' ? 0 : 1 });
}

function spyRunner(): { deps: StepRunnerDeps; claim: ReturnType<typeof vi.fn>; ran: string[] } {
  const ran: string[] = [];
  const claim = vi.fn<ClaimExec>(async ({ steps, done }) =>
    steps.map((name) => ({ name, result: done ? ('done' as const) : ('claimed' as const) }))
  );
  return {
    ran,
    claim,
    deps: {
      claim,
      observer: { configName: 'rediacc' },
      warn: vi.fn(),
      judge: () => Promise.resolve({}),
      resolve: (name) =>
        Promise.resolve(() => {
          ran.push(name);
          return Promise.resolve();
        }),
    },
  };
}

describe('notice mode', () => {
  const base = { commandPath: 'repo up', quiet: false, format: 'table', inExecutorRequest: false };

  it('is full for a text run, pending-only under -o json or -q, off for job and executor requests', () => {
    expect(noticeMode(base)).toBe('full');
    expect(noticeMode({ ...base, format: 'json' })).toBe('pending-only');
    expect(noticeMode({ ...base, quiet: true })).toBe('pending-only');
    expect(noticeMode({ ...base, commandPath: 'job list' })).toBe('off');
    expect(noticeMode({ ...base, inExecutorRequest: true })).toBe('off');
  });
});

describe('the notice under -o json', () => {
  it('prints the pending line on stderr and runs nothing', async () => {
    addFinished();
    const runner = spyRunner();
    const stdout = vi.spyOn(process.stdout, 'write');
    const write = vi.fn();

    // MCP runs `rdc ... --output json --quiet`: the full check never starts.
    const full = shouldRunNotice({
      commandPath: 'repo up',
      quiet: true,
      format: 'json',
      inExecutorRequest: false,
    });
    expect(full).toBe(false);
    await finishNotice(() => ({ store, write }));

    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(PENDING);
    expect(runner.claim).not.toHaveBeenCalled();
    expect(runner.ran).toEqual([]);
    expect(stdout).not.toHaveBeenCalled();
    stdout.mockRestore();
    // Still owed, so `rdc job list` keeps showing it.
    expect(store.pending()).toHaveLength(1);
  });

  it('prints the pending line once, not on every later command (three stale lines all session, 2026-11-20)', async () => {
    addFinished();
    const write = vi.fn();
    for (let run = 0; run < 3; run++) {
      shouldRunNotice({
        commandPath: 'repo list',
        quiet: true,
        format: 'json',
        inExecutorRequest: false,
      });
      await finishNotice(() => ({ store, write }));
    }
    expect(write.mock.calls.map((c) => c[0])).toEqual([PENDING]);
    // Shown once, still owed: `rdc job list` shows it and `rdc job wait` or dismiss settles it.
    expect(store.pending()).toHaveLength(1);
  });

  it('a newer ticket is not hidden behind tickets already shown', async () => {
    for (let i = 0; i < 6; i++) {
      store.append('starting', `r${i}`, {
        machine: 'm1',
        verb: 'repo up',
        repo: 'web',
        startedAt: new Date(Date.now() - 3_600_000).toISOString(),
        steps: toTicketSteps([planStep('postRepoUpTasks', { repo: 'web', machine: 'm1' })]),
      });
      store.append('started', `r${i}`, { jobId: `j${i}-0123abcd`, via: { kind: 'ssh' } });
      store.append('finished', `r${i}`, { state: 'succeeded', exitCode: 0 });
      if (i < 5) store.append('announced', `r${i}`);
    }
    const write = vi.fn();
    shouldRunNotice({
      commandPath: 'repo list',
      quiet: true,
      format: 'json',
      inExecutorRequest: false,
    });
    await finishNotice(() => ({ store, write }));
    expect(write.mock.calls.map((c) => c[0])).toEqual([
      'steps pending: rdc job wait j5-0123abcd (drop them: rdc job dismiss j5-0123abcd)',
    ]);
  });

  it('prints nothing for a ticket that owes no step', async () => {
    addFinished('failed'); // postRepoUpTasks is a success step
    const write = vi.fn();
    shouldRunNotice({
      commandPath: 'repo up',
      quiet: false,
      format: 'json',
      inExecutorRequest: false,
    });
    await finishNotice(() => ({ store, write }));
    expect(write).not.toHaveBeenCalled();
  });

  it('drops a ticket whose repository left the config, instead of nagging on every command', async () => {
    addFinished();
    const write = vi.fn();
    const repoExists = vi.fn(async () => false);
    shouldRunNotice({
      commandPath: 'repo list',
      quiet: false,
      format: 'json',
      inExecutorRequest: false,
    });
    await finishNotice(() => ({ store, write, repoExists }));

    expect(repoExists).toHaveBeenCalledWith('web');
    expect(write).not.toHaveBeenCalled();
    expect(store.pending()).toEqual([]);
  });

  it('keeps a ticket whose repository is still there, or could not be checked', async () => {
    for (const answer of [true, undefined]) {
      rmSync(base, { recursive: true, force: true });
      store = new TicketStore('rediacc', base);
      addFinished();
      const write = vi.fn();
      shouldRunNotice({
        commandPath: 'repo list',
        quiet: false,
        format: 'json',
        inExecutorRequest: false,
      });
      await finishNotice(() => ({ store, write, repoExists: async () => answer }));
      expect(write).toHaveBeenCalledWith(PENDING);
      expect(store.pending()).toHaveLength(1);
    }
  });

  it('a job command prints nothing', async () => {
    addFinished();
    const write = vi.fn();
    shouldRunNotice({
      commandPath: 'job list',
      quiet: false,
      format: 'json',
      inExecutorRequest: false,
    });
    await finishNotice(() => ({ store, write }));
    expect(write).not.toHaveBeenCalled();
  });
});

describe('the notice in a text run', () => {
  function noticeDeps(runner: StepRunnerDeps, interactive: boolean, write = vi.fn()): NoticeDeps {
    return { store, observe: async () => undefined, write, steps: runner, interactive };
  }

  it('runs the owed steps when interactive, then announces and acknowledges', async () => {
    addFinished();
    const runner = spyRunner();
    const write = vi.fn();
    shouldRunNotice({
      commandPath: 'repo up',
      quiet: false,
      format: 'table',
      inExecutorRequest: false,
    });
    startNoticeCheck(noticeDeps(runner.deps, true, write));
    await finishNotice();

    expect(runner.ran).toEqual(['postRepoUpTasks']);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0][0]).toContain('succeeded');
    expect(store.find(JOB_ID)?.stepsDone).toEqual(['postRepoUpTasks']);
    expect(store.pending()).toEqual([]);
  });

  it('a non-interactive text run runs nothing and prints the pending line', async () => {
    addFinished();
    const runner = spyRunner();
    const write = vi.fn();
    shouldRunNotice({
      commandPath: 'repo up',
      quiet: false,
      format: 'table',
      inExecutorRequest: false,
    });
    startNoticeCheck(noticeDeps(runner.deps, false, write));
    await finishNotice();

    expect(runner.claim).not.toHaveBeenCalled();
    expect(write.mock.calls.map((c) => c[0])).toEqual([
      expect.stringContaining('succeeded'),
      PENDING,
    ]);
    expect(store.pending()).toHaveLength(1);
  });

  it('a text run drops a ticket whose repository left the config before announcing it', async () => {
    addFinished();
    const runner = spyRunner();
    const write = vi.fn();
    shouldRunNotice({
      commandPath: 'repo list',
      quiet: false,
      format: 'table',
      inExecutorRequest: false,
    });
    startNoticeCheck({ ...noticeDeps(runner.deps, true, write), repoExists: async () => false });
    await finishNotice();

    expect(runner.claim).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
    expect(store.pending()).toEqual([]);
  });

  it('announces a ticket that still owes a step once, pending line included, then stays quiet', () => {
    addFinished();
    const write = vi.fn();
    printFinishedNotices({ store, write });
    printFinishedNotices({ store, write });

    const lines = write.mock.calls.map((c) => c[0] as string);
    expect(lines).toEqual([expect.stringContaining('succeeded'), PENDING]);
    expect(store.pending()).toHaveLength(1);
  });

  it('an interactive run still runs the steps of a ticket already shown, and clears it', async () => {
    addFinished();
    printFinishedNotices({ store, write: vi.fn() });
    expect(store.find(JOB_ID)?.announced).toBe(true);

    const runner = spyRunner();
    const write = vi.fn();
    shouldRunNotice({
      commandPath: 'repo up',
      quiet: false,
      format: 'table',
      inExecutorRequest: false,
    });
    startNoticeCheck(noticeDeps(runner.deps, true, write));
    await finishNotice();

    expect(runner.ran).toEqual(['postRepoUpTasks']);
    expect(write).not.toHaveBeenCalled();
    expect(store.pending()).toEqual([]);
  });

  it('starts no step once the budget is spent', async () => {
    addFinished();
    const runner = spyRunner();
    let clock = 0;
    const deps: NoticeDeps = {
      ...noticeDeps(runner.deps, true),
      now: () => {
        clock += 30_000;
        return clock;
      },
    };
    const { runNoticeSteps } = await import('../finished-notice.js');
    await runNoticeSteps(deps, 20_000);
    expect(runner.claim).not.toHaveBeenCalled();
    printFinishedNotices(deps);
    expect(store.pending()).toHaveLength(1);
  });
});

describe('a claim that fails', () => {
  async function runWith(failure: Error) {
    addFinished();
    const runner = spyRunner();
    runner.claim.mockRejectedValue(failure);
    const ticket = store.find(JOB_ID);
    if (!ticket) throw new Error('no ticket');
    await runTicketSteps(
      store,
      ticket,
      { state: 'succeeded', exitCode: 0, finishedAt: ticket.finishedAt },
      runner.deps
    );
    return runner;
  }

  it('exiting 16 (job gone) expires the ticket as gone and prints one line', async () => {
    const runner = await runWith(new JobGoneError(JOB_ID));
    expect(store.find(JOB_ID)?.expiredReason).toBe('gone');
    expect(store.pending()).toEqual([]);
    expect(runner.deps.warn).toHaveBeenCalledTimes(1);
    expect(runner.deps.warn).toHaveBeenCalledWith(expect.stringContaining('steps abandoned'));
  });

  it('any other error leaves the step pending', async () => {
    await runWith(new Error('ssh dropped'));
    expect(store.find(JOB_ID)?.expiredReason).toBeUndefined();
    expect(store.pending()).toHaveLength(1);
  });
});

describe('a step that is not decided', () => {
  /** An interactive command, `minutes` after the first one. */
  async function command(
    open: 'nobody' | 'silent' | undefined,
    minutes: number
  ): Promise<string[]> {
    const said: string[] = [];
    const { deps } = spyRunner();
    const verdict = open ? { refusal: `why: ${open}`, open } : {};
    vi.useFakeTimers({ now: START + minutes * 60_000, toFake: ['Date'] });
    try {
      startNoticeCheck({
        store,
        observe: () => Promise.resolve(undefined),
        write: (line) => void said.push(line),
        interactive: true,
        commandMachine: () => Promise.resolve('m1'),
        steps: {
          ...deps,
          warn: (line) => void said.push(line),
          judge: () => Promise.resolve(verdict),
        },
      });
      await finishNotice();
    } finally {
      vi.useRealTimers();
    }
    return said;
  }
  const START = Date.now();
  const owed = () => store.tickets()[0].steps.length - store.tickets()[0].stepsDone.length;

  it('a silent machine is tried again after an hour, and the reason is said in full once', async () => {
    addFinished();
    expect(await command('silent', 0)).toEqual(['why: silent', expect.any(String), PENDING]);
    expect(await command('silent', 15)).toEqual([]);
    expect(await command('silent', 61)).toEqual([PENDING]);
    expect(owed()).toBe(1);
    await command(undefined, 130);
    expect(owed()).toBe(0);
  });

  it('where nobody could be asked, later commands without a person leave it alone', async () => {
    addFinished();
    await command('nobody', 0);
    expect(await command('nobody', 600)).toEqual([]);
    expect(owed()).toBe(1);
  });
});
