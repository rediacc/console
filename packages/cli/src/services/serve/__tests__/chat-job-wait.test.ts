/** `job_wait` in the chat waits, and no answer about a job is taken from an earlier look at it. */
import { getCommand } from '@rediacc/shared/cli-contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isMemoRead } from '../../ai/tool-results.js';
import { readUntilOver } from '../chat-job-wait.js';
import { JOB_WAIT_CEILING_MS, JOB_WAIT_INTERVAL_MS } from '../job-wait-limits.js';
import type { envelopeOf } from '../mcp-call-result.js';

const command = 'job status';

const status = (state: string, success = true) =>
  ({
    result: { success, exitCode: success ? 0 : 1, durationMs: 1 },
    stdout: JSON.stringify({
      success,
      command: 'job status',
      data: { job_id: 'job-1', state },
      errors: success ? null : [{ code: 'NOT_FOUND', message: 'no job' }],
      warnings: [],
    }),
    stderr: '',
  }) as unknown as Parameters<typeof envelopeOf>[0];

/** A read that answers the given states one after the other, the last one again and again. */
const reads = (...states: ReturnType<typeof status>[]) => {
  let at = 0;
  return vi.fn(() => Promise.resolve(states[Math.min(at++, states.length - 1)]));
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('job_wait in the chat', () => {
  const wait = async (read: ReturnType<typeof reads>, signal?: AbortSignal) => {
    const answer = readUntilOver(read, {
      tool: 'job_wait',
      command,
      ...(signal ? { signal } : {}),
    });
    await vi.advanceTimersByTimeAsync(JOB_WAIT_CEILING_MS);
    return await answer;
  };

  it('answers when the job is over, and not before', async () => {
    const done = status('succeeded');
    const read = reads(status('running'), status('running'), done);
    expect(await wait(read)).toBe(done);
    expect(read).toHaveBeenCalledTimes(3);
  });

  it('ends at the longest wait with the latest state', async () => {
    const running = status('running');
    const read = reads(running);
    expect(await wait(read)).toBe(running);
    expect(read).toHaveBeenCalledTimes(JOB_WAIT_CEILING_MS / JOB_WAIT_INTERVAL_MS);
  });

  it('ends at a read that fails, and when the turn is stopped', async () => {
    const failed = reads(status('running', false));
    await wait(failed);
    expect(failed).toHaveBeenCalledTimes(1);

    const stop = new AbortController();
    const read = reads(status('running'));
    const answer = readUntilOver(read, { tool: 'job_wait', command, signal: stop.signal });
    await vi.advanceTimersByTimeAsync(1);
    stop.abort();
    await answer;
    expect(read.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('reads once for every other tool', async () => {
    const read = reads(status('running'));
    await readUntilOver(read, { tool: 'job_status', command });
    expect(read).toHaveBeenCalledTimes(1);
  });
});

describe('a repeat in one turn', () => {
  it('is answered from the first call for a read, and never for a job', () => {
    expect(isMemoRead(getCommand('machine list'))).toBe(true);
    for (const path of ['job status', 'job logs', 'job list']) {
      expect(isMemoRead(getCommand(path))).toBe(false);
    }
    expect(isMemoRead(getCommand('repo delete'))).toBe(false);
    expect(isMemoRead(undefined)).toBe(false);
  });
});
