/**
 * The executor's own read of a job it handed back (request-config.ts followHandedBackJob over
 * job-routes.ts pollJobStatus): the session and config checks, the poll through the job-remote seam
 * (mocked: no machine is touched), and the mapping of the polled state onto the run index's follow
 * answer. The run index's own tests drive a fake follow; this is the real one.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const { spool, runJobCommand } = vi.hoisted(() => ({
  spool: { stdout: '' },
  runJobCommand: vi.fn(),
}));
vi.mock('../../executor/job-remote.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  connectForJobs: vi.fn((machine: string) =>
    Promise.resolve({
      machineName: machine,
      remoteRenetPath: '/usr/bin/renet',
      lease: { release: vi.fn(), ensure: vi.fn() },
    })
  ),
  runJobCommand,
}));

import type { ServeDeps } from '../deps.js';
import { pollJobStatus } from '../job-routes.js';
import { followHandedBackJob } from '../request-config.js';
import type { SessionPrincipal } from '../sessions.js';

const ID = 'j18c1c04dd251ce26-0ccf9fe5';
const PRINCIPAL = { orgId: 'o', teamId: 't', userId: 'u' } as unknown as SessionPrincipal;

const trailer = (extra: Record<string, unknown>) =>
  `${JSON.stringify({
    type: 'job_status',
    state: 'running',
    function: 'repository_up',
    exit_code: null,
    ...extra,
  })}\n`;

function depsWith(overrides: Partial<ServeDeps> = {}, sessionOk = true): ServeDeps {
  return {
    mode: 'daemon',
    sessions: {
      sessionForExec: () => {
        if (!sessionOk) throw new Error('no such session');
        return {};
      },
    },
    loadConfig: () => Promise.resolve({ schemaVersion: 3 }),
    ...overrides,
  } as unknown as ServeDeps;
}

describe('followHandedBackJob', () => {
  beforeEach(() => {
    spool.stdout = trailer({});
    runJobCommand.mockReset();
    runJobCommand.mockImplementation(() => Promise.resolve(spool.stdout));
  });

  it.each([
    ['succeeded', 0, { state: 'succeeded', exitCode: 0 }],
    ['failed', 3, { state: 'failed', exitCode: 3 }],
    ['cancelled', 130, { state: 'cancelled', exitCode: 130 }],
  ])('maps a polled %s job to its terminal follow answer', async (state, code, answer) => {
    spool.stdout = trailer({ state, exit_code: code });
    expect(await followHandedBackJob(depsWith(), PRINCIPAL, undefined, ID, 'hostinger')).toEqual(
      answer
    );
  });

  it('keeps following a job that still runs', async () => {
    expect(await followHandedBackJob(depsWith(), PRINCIPAL, undefined, ID, 'hostinger')).toEqual({
      state: 'running',
    });
  });

  it('cannot follow without a machine, with a closed session, or without a config', async () => {
    expect(await followHandedBackJob(depsWith(), PRINCIPAL, undefined, ID, undefined)).toBe(
      'unfollowable'
    );
    expect(await followHandedBackJob(depsWith({}, false), PRINCIPAL, 'sess-1', ID, 'm')).toBe(
      'unfollowable'
    );
    const noConfig = depsWith({ loadConfig: () => Promise.reject(new Error('locked')) });
    expect(await followHandedBackJob(noConfig, PRINCIPAL, undefined, ID, 'm')).toBe('unfollowable');
  });
});

describe('pollJobStatus', () => {
  beforeEach(() => {
    runJobCommand.mockReset();
    runJobCommand.mockImplementation(() => Promise.resolve(spool.stdout));
  });

  it('reads the state and exit code of one status-only poll', async () => {
    spool.stdout = trailer({ state: 'succeeded', exit_code: 0 });
    expect(await pollJobStatus('hostinger', ID)).toEqual({ state: 'succeeded', exitCode: 0 });
    spool.stdout = trailer({});
    expect(await pollJobStatus('hostinger', ID)).toEqual({ state: 'running' });
  });

  it('rejects a poll whose body does not parse, instead of inventing a state', async () => {
    spool.stdout = 'not a job status line\n';
    await expect(pollJobStatus('hostinger', ID)).rejects.toThrow();
  });

  it('rejects a malformed job id before any poll runs', async () => {
    // The spool parses, so only the id check can reject it, and nothing ran on the machine.
    spool.stdout = trailer({ state: 'succeeded', exit_code: 0 });
    await expect(pollJobStatus('hostinger', '../x')).rejects.toThrow();
    expect(runJobCommand).not.toHaveBeenCalled();
  });
});
