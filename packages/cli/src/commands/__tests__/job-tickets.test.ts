/**
 * `rdc job list` without -m prints this config's tickets, and the optional -m on
 * status, logs and cancel takes the machine from the ticket.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setCurrentOutputFormat } from '../../services/core/output-format.js';
import { planStep, toTicketSteps } from '../../services/jobs/steps.js';
import { TicketStore } from '../../services/jobs/ticket-store.js';

const remote = vi.hoisted(() => ({
  connectForJobs: vi.fn(),
  readJobStatus: vi.fn(),
  followJobLogs: vi.fn(),
  replayJobLogs: vi.fn(),
  listJobs: vi.fn(),
  cancelJob: vi.fn(),
  gcJobs: vi.fn(),
  renderJobEvent: vi.fn(),
}));
const out = vi.hoisted(() => ({
  print: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
}));
const holder = vi.hoisted(() => ({ store: undefined as unknown }));

vi.mock('../../services/executor/job-remote.js', () => remote);
vi.mock('../../services/core/output.js', () => ({ outputService: out }));
vi.mock('../../services/jobs/remote-deps.js', () => ({
  openTicketStore: () => holder.store,
  sshWaitDeps: () => ({}),
}));

const { registerJobCommands } = await import('../job.js');

const JOB_ID = 'j1a2b-0123abcd';
let base: string;
let store: TicketStore;

async function run(...args: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  program.option('-o, --output <format>', 'output format', 'table');
  registerJobCommands(program);
  await program.parseAsync(['node', 'rdc', 'job', ...args]);
}

beforeEach(() => {
  vi.clearAllMocks();
  base = mkdtempSync(join(tmpdir(), 'rdc-job-tickets-'));
  store = new TicketStore('rediacc', base);
  holder.store = store;
  remote.connectForJobs.mockResolvedValue({
    lease: { sftp: {}, release: vi.fn() },
    remoteRenetPath: '/usr/bin/renet',
    machineName: 'm1',
  });
  remote.readJobStatus.mockResolvedValue({ job_id: JOB_ID, state: 'running', function: 'repo_up' });
  remote.listJobs.mockResolvedValue([]);
});
afterEach(() => {
  rmSync(base, { recursive: true, force: true });
});

function addTicket(): void {
  store.append('starting', 'req-1', {
    machine: 'box-7',
    verb: 'repo up',
    repo: 'web',
    startedAt: new Date().toISOString(),
  });
  store.append('started', 'req-1', { jobId: JOB_ID, via: { kind: 'ssh' } });
}

describe('job list without a machine flag', () => {
  it('prints this config tickets and makes no machine call', async () => {
    addTicket();
    await run('list');

    expect(remote.connectForJobs).not.toHaveBeenCalled();
    expect(out.print).toHaveBeenCalledTimes(1);
    const [rows] = out.print.mock.calls[0];
    expect(rows).toEqual([
      expect.objectContaining({
        id: JOB_ID,
        verb: 'repo up',
        repo: 'web',
        machine: 'box-7',
        state: 'running',
      }),
    ]);
  });

  it('says so when the config has no pending tickets', async () => {
    await run('list');
    expect(out.info).toHaveBeenCalledWith('No pending jobs for this config.');
    expect(out.print).not.toHaveBeenCalled();
  });

  it('hides acknowledged tickets', async () => {
    addTicket();
    store.append('acknowledged', 'req-1');
    await run('list');
    expect(out.print).not.toHaveBeenCalled();
  });

  it('with -m still lists the machine jobs as before', async () => {
    addTicket();
    await run('list', '-m', 'm1');
    expect(remote.listJobs).toHaveBeenCalled();
    expect(remote.connectForJobs).toHaveBeenCalledWith('m1', 'read-only');
  });
});

describe('the optional -m takes the machine from the ticket', () => {
  it('job status uses the ticket machine', async () => {
    addTicket();
    await run('status', JOB_ID);
    expect(remote.connectForJobs).toHaveBeenCalledWith('box-7', 'read-only');
  });

  it('job status says of a move that failed that this is not the whole answer', async () => {
    store.append('starting', 'req-2', {
      ...{ machine: 'box-7', verb: 'repo migrate', function: 'repository_migrate' },
      steps: toTicketSteps([planStep('moveComplete', { repo: 'shop', target: 'box2' })]),
      startedAt: new Date().toISOString(),
    });
    store.append('started', 'req-2', { jobId: JOB_ID, via: { kind: 'ssh' } });
    const status = { job_id: JOB_ID, state: 'failed', function: 'repository_migrate' };
    remote.readJobStatus.mockResolvedValue(status);
    await run('status', JOB_ID);
    expect(String(out.warn.mock.calls[0]?.[0])).toContain('rdc repo migrate shop --to box2');
    // Before the answer, so that the JSON form carries it.
    const [warned, printed] = [out.warn, out.print].map((fn) => fn.mock.invocationCallOrder[0]);
    expect(warned).toBeLessThan(printed);
  });

  it('an explicit -m wins over the ticket', async () => {
    addTicket();
    await run('status', JOB_ID, '-m', 'other');
    expect(remote.connectForJobs).toHaveBeenCalledWith('other', 'read-only');
  });

  it('job cancel uses the ticket machine', async () => {
    addTicket();
    remote.cancelJob.mockResolvedValue({ job_id: JOB_ID, state: 'cancelled' });
    await run('cancel', JOB_ID, '-y');
    expect(remote.connectForJobs).toHaveBeenCalledWith('box-7', 'provision');
  });

  it('with no ticket and no -m the command fails and names -m', async () => {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    await run('status', JOB_ID);
    expect(remote.connectForJobs).not.toHaveBeenCalled();
    expect(JSON.stringify(out.error.mock.calls)).toContain('-m');
    exit.mockRestore();
    err.mockRestore();
  });
});

describe('a ticket whose start never confirmed a job id', () => {
  // `rdc job list` prints such a ticket under its request id; the job commands used to send that id to the machine, which refused it as "The machine returned a job id that renet could not have produced".
  const REQUEST_ID = '6f1c2b8e-0d4a-4c1e-9a77-1b2c3d4e5f60:hostinger:1';

  function addStarting(): void {
    store.append('starting', REQUEST_ID, {
      machine: 'hostinger',
      verb: 'repo up',
      startedAt: new Date(Date.now() - 8 * 3_600_000).toISOString(),
    });
  }

  function quietly<T>(fn: () => Promise<T>): Promise<T> {
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    return fn().finally(() => {
      exit.mockRestore();
      err.mockRestore();
    });
  }

  it('job status answers from the ticket and makes no machine call', async () => {
    addStarting();
    await run('status', REQUEST_ID);
    expect(remote.connectForJobs).not.toHaveBeenCalled();
    expect(remote.readJobStatus).not.toHaveBeenCalled();
    expect(out.print).toHaveBeenCalledWith(
      expect.objectContaining({ id: REQUEST_ID, state: 'starting', machine: 'hostinger' }),
      'table'
    );
    const warned = String(out.warn.mock.calls[0]?.[0]);
    expect(warned).toContain('has no job id');
    expect(warned).toContain(`rdc job dismiss ${REQUEST_ID}`);
    expect(warned).not.toContain('The machine returned');
  });

  it('job status shows an expired ticket with its reason', async () => {
    addStarting();
    store.append('expired', REQUEST_ID, { reason: 'never-started' });
    await run('status', REQUEST_ID);
    expect(remote.connectForJobs).not.toHaveBeenCalled();
    expect(out.print).toHaveBeenCalledWith(
      expect.objectContaining({ state: 'expired:never-started' }),
      'table'
    );
  });

  it('job logs and job cancel refuse with the ticket message and make no machine call', async () => {
    addStarting();
    await quietly(() => run('logs', REQUEST_ID));
    await quietly(() => run('cancel', REQUEST_ID, '-y'));
    expect(remote.connectForJobs).not.toHaveBeenCalled();
    const messages = out.error.mock.calls.map((c) => String(c[0]));
    expect(messages).toHaveLength(2);
    for (const m of messages) {
      expect(m).toContain('has no job id');
      expect(m).not.toContain('The machine returned');
    }
  });

  it('a request id with -m and no ticket is named as not a job id before any machine call', async () => {
    await quietly(() => run('status', REQUEST_ID, '-m', 'hostinger'));
    expect(remote.connectForJobs).not.toHaveBeenCalled();
    expect(String(out.error.mock.calls[0]?.[0])).toContain('is not a job id');
  });
});

describe('job dismiss', () => {
  it('dismisses a ticket by job id locally and hides it from list until --all', async () => {
    addTicket();
    await run('dismiss', JOB_ID);

    expect(remote.connectForJobs).not.toHaveBeenCalled();
    expect(store.find(JOB_ID)?.expiredReason).toBe('dismissed');
    expect(out.success).toHaveBeenCalledWith('Dismissed 1 ticket(s).');

    await run('list');
    expect(out.print).not.toHaveBeenCalled();

    await run('list', '--all');
    const [rows] = out.print.mock.calls[0];
    expect(rows).toEqual([expect.objectContaining({ id: JOB_ID, state: 'expired:dismissed' })]);
  });

  it('a script reads which tickets were dismissed, and that nothing was changed the second time', async () => {
    addTicket();
    setCurrentOutputFormat('json');
    try {
      await run('dismiss', JOB_ID);
      await run('dismiss', JOB_ID);
    } finally {
      setCurrentOutputFormat('table');
    }
    expect(out.print.mock.calls).toEqual([
      [{ dismissed: [JOB_ID], changed: true }, 'json'],
      [{ dismissed: [], changed: false }, 'json'],
    ]);
  });

  it('keeps the reason of a ticket that was already given up on', async () => {
    addTicket();
    store.append('expired', 'req-1', { reason: 'gone' });
    await run('dismiss', JOB_ID);

    expect(store.find(JOB_ID)?.expiredReason).toBe('gone');
    expect(out.success).not.toHaveBeenCalled();
    expect(out.info).toHaveBeenCalledWith('No matching tickets.');
  });

  it('refuses job ids with --stale, and --older-than without it, instead of ignoring them', async () => {
    addTicket();
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    await run('dismiss', JOB_ID, '--stale', '--yes');
    await run('dismiss', JOB_ID, '--older-than', '1h');
    exit.mockRestore();
    const messages = out.error.mock.calls.map((c) => String(c[0]));
    expect(messages.some((m) => /not both/.test(m))).toBe(true);
    expect(messages).toHaveLength(2);
    expect(store.find(JOB_ID)?.expiredReason).toBeUndefined();
  });

  it('a running job of a machine that does not answer: the list says for how long, and the ticket goes without a call', async () => {
    addTicket();
    vi.useFakeTimers({ now: Date.now() + 3 * 86_400_000, toFake: ['Date'] });
    try {
      store.append('unreached', 'req-1', { unreached: 'no-answer' });
      await run('list');
      expect(out.print.mock.calls[0][0]).toEqual([
        expect.objectContaining({ id: JOB_ID, state: 'running', noAnswerFor: '3d' }),
      ]);
      await run('dismiss', JOB_ID);
      expect(store.pending()).toEqual([]);
      expect(remote.connectForJobs).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('--stale dismisses only tickets older than --older-than', async () => {
    store.append('starting', 'old', {
      machine: 'm',
      startedAt: new Date(Date.now() - 3 * 86_400_000).toISOString(),
    });
    addTicket();
    await run('dismiss', '--stale', '--yes');

    expect(store.find('old')?.expiredReason).toBe('dismissed');
    expect(store.find(JOB_ID)?.expiredReason).toBeUndefined();

    await run('dismiss', '--stale', '--older-than', '0s', '--yes');
    expect(store.find(JOB_ID)?.expiredReason).toBe('dismissed');
  });
});
