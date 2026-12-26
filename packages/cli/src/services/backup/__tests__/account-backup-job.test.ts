/**
 * PLAN-account-deadline-jobs: a backup request the account server answers with a job. The CLI starts
 * it, polls it, says how long a slow one has been running, and prints a failed one's own error.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${JSON.stringify(params)}` : key,
}));
const fetchMock = vi.hoisted(() => vi.fn());
const info = vi.hoisted(() => vi.fn());
vi.mock('../../account/account-client.js', () => ({ accountServerFetch: fetchMock }));
vi.mock('../../core/output.js', () => ({ outputService: { info } }));

import { runAccountBackupJob } from '../account-backup-job.js';

const START = '/account/api/v1/backups/retention/preview';
const job = (status: string, extra: Record<string, unknown> = {}) => ({
  job: { id: 'job-1', status, error: null, ...extra },
});
const refusal = (status: number) => Object.assign(new Error(`HTTP ${status}`), { status });

/** Run the wait to its end on fake time. */
async function settle<T>(work: Promise<T>): Promise<T> {
  const outcome = work.then(
    (value) => () => value,
    (error: unknown) => () => {
      throw error;
    }
  );
  await vi.runAllTimersAsync();
  return (await outcome)();
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  info.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('runAccountBackupJob', () => {
  it('starts the job, polls it by id and returns the finished one', async () => {
    fetchMock
      .mockResolvedValueOnce(job('queued'))
      .mockResolvedValueOnce(job('running'))
      .mockResolvedValueOnce(job('done', { preview: { keptSnapshots: 4 } }));
    const done = await settle(runAccountBackupJob(START, { lineageGuid: 'lin-1' }));
    expect(done).toMatchObject({ preview: { keptSnapshots: 4 } });
    expect(fetchMock.mock.calls).toEqual([
      [START, { method: 'POST', body: { lineageGuid: 'lin-1' } }],
      ['/account/api/v1/backups/jobs/job-1'],
      ['/account/api/v1/backups/jobs/job-1'],
    ]);
    expect(info).not.toHaveBeenCalled();
  });

  it('a failed job throws the error the server recorded', async () => {
    fetchMock.mockResolvedValueOnce(job('queued')).mockResolvedValueOnce(
      job('failed', {
        error: { message: 'A manifest cannot be read', code: 'NOT_FOUND', status: 409 },
      })
    );
    await expect(settle(runAccountBackupJob(START, {}))).rejects.toMatchObject({
      message: 'A manifest cannot be read',
      code: 'NOT_FOUND',
      status: 409,
    });
  });

  it('a job longer than one request keeps being polled and reports its time', async () => {
    fetchMock.mockResolvedValue(job('running'));
    const work = runAccountBackupJob(START, {});
    await vi.advanceTimersByTimeAsync(35_000);
    const lines = info.mock.calls.map((c) => String(c[0]));
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('commands.backup.job.working');
    fetchMock.mockResolvedValue(job('done'));
    await expect(settle(work)).resolves.toMatchObject({ status: 'done' });
  });

  it('a lost poll is asked again, and a refused one is not', async () => {
    fetchMock
      .mockResolvedValueOnce(job('queued'))
      .mockRejectedValueOnce(new Error('fetch failed'))
      .mockRejectedValueOnce(refusal(503))
      .mockResolvedValueOnce(job('done'));
    await expect(settle(runAccountBackupJob(START, {}))).resolves.toMatchObject({ status: 'done' });

    fetchMock.mockReset();
    fetchMock.mockResolvedValueOnce(job('queued')).mockRejectedValue(refusal(404));
    await expect(settle(runAccountBackupJob(START, {}))).rejects.toMatchObject({ status: 404 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('gives up once the server stays away', async () => {
    fetchMock.mockResolvedValueOnce(job('queued')).mockRejectedValue(new Error('fetch failed'));
    await expect(settle(runAccountBackupJob(START, {}))).rejects.toThrow('fetch failed');
    expect(fetchMock).toHaveBeenCalledTimes(7);
  });
});
