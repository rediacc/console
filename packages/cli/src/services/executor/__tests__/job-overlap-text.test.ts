import { describe, expect, it } from 'vitest';
import { withFeedbackOption } from '../../feedback/hint.js';
import { busyError, busyInAnswer } from '../busy.js';
import { JobOverlapRefusedError } from '../detached-execution.js';
import { overlapWarningLines } from '../job-client.js';

describe('overlap warning text comes from the en catalog', () => {
  it('renders a refusal with its subject, origin and attach line', () => {
    const lines = overlapWarningLines({
      action: 'refuse',
      jobId: 'j1-abcdef01',
      function: 'repository_up',
      repo: 'mail',
      state: 'running',
      startedAt: '2026-11-04T10:00:00Z',
      origin: { sshUser: 'ops', client: 'rdc', config: { name: 'eu' } },
      attach: 'rdc job wait j1-abcdef01',
    } as never);
    expect(lines).toEqual([
      'Refused: job j1-abcdef01 (repository_up on mail) is running, started 2026-11-04T10:00:00Z, started by ops via rdc (config eu).',
      '  See it: rdc job wait j1-abcdef01',
    ]);
  });

  it('falls back to the older-renet origin text', () => {
    const [head] = overlapWarningLines({ action: 'warn', jobId: 'j2-00000000' } as never);
    expect(head).toBe(
      'Warning: job j2-00000000 (work) is running, started by: unknown (older renet).'
    );
  });

  const HELD = {
    ...{ action: 'refuse', jobId: 'j1-abcdef01', repoGuid: 'guid-1', lockClass: 'repo-shared' },
    ...{ startedAt: '2026-12-26T13:26:00Z', origin: { sshUser: 'ops', client: 'rdc' } },
  };
  const call = { machineName: 'm1', params: { repository: 'shop:latest' } };
  const refusedBy = (work: string, more: object = {}) =>
    new JobOverlapRefusedError([{ ...HELD, function: work, ...more } as never], call);
  const runs = (error: JobOverlapRefusedError) => error.next?.options?.map(({ run }) => run);

  it.each([
    ['backup_snapshot', 'a backup'],
    ['repository_up', 'a start'],
    ['repository_down', 'a stop'],
    ['repository_fork', 'a copy'],
    ['repository_migrate', 'a move'],
    ['repository_resize', 'a resize'],
    ['repository_promote', 'a promote'],
    ['repository_delete_keep', 'a delete'],
    ['repository_trim', 'repository_trim'],
  ])('%s is said as "%s", with the app, the machine and the time', (work, words) => {
    const error = refusedBy(work);
    expect(error).toMatchObject({ code: 'BUSY', exitCode: 15, retryable: true });
    expect(error.message).toBe(
      `Refused: ${words} of shop has been running on m1 since 2026-12-26T13:26:00Z (job j1-abcdef01). Nothing was started.`
    );
    expect(error.details).toEqual(['started by ops via rdc']);
    expect(runs(error)).toEqual([
      'rdc job logs j1-abcdef01 -m m1 --follow',
      'rdc job wait j1-abcdef01 -m m1',
    ]);
  });

  it('never says how to end it, and asks for no feedback report', () => {
    for (const work of [
      'backup_snapshot',
      'repository_migrate',
      'repository_up',
      'machine_prune',
    ]) {
      const { next, exitCode } = refusedBy(work);
      expect(withFeedbackOption(next, { argv: ['backup', 'snapshot'], exitCode })).toBe(next);
      expect(JSON.stringify(next)).not.toMatch(/cancel|feedback/);
    }
    // Control: a failure that nobody expects has the report.
    const other = withFeedbackOption(undefined, { argv: ['backup', 'snapshot'], exitCode: 1 });
    expect(JSON.stringify(other)).toContain('rdc feedback report --last');
  });

  it('work on the whole machine is not said to be of this app', () => {
    const error = refusedBy('machine_prune', {
      repoGuid: undefined,
      lockClass: 'machine-exclusive',
    });
    expect(error.message).toContain('Refused: machine_prune has been running on m1');
  });

  it('nothing is known of the other job: said without a gap, and no command is made up', () => {
    const error = new JobOverlapRefusedError([], call);
    expect(error.message).toBe(
      'Refused: another command has been running on m1. Nothing was started.'
    );
    expect(runs(error)).toEqual([]);
  });

  it.each([
    'renet backup snapshot (process 813, since 2026-12-26T13:26:00Z). A cold backup has stopped the app. It starts it again',
    'renet backup snapshot (process 813, since 2026-12-26T13:26:00Z)',
  ])('a lock that the engine meets has the same words and the same code: %s', (by) => {
    const stderr = `{"message":"shop was not moved. repository 'guid-1': another operation is in progress: ${by}"}`;
    const found = busyInAnswer({ success: false, stderr }, call);
    const error = busyError(found!);
    expect(error).toMatchObject({ code: 'BUSY', exitCode: 15, retryable: true });
    expect(error.message).toBe(
      'Refused: a backup of shop has been running on m1 since 2026-12-26T13:26:00Z. Nothing was started.'
    );
    expect(error.next?.options?.map(({ run }) => run)).toEqual(['rdc backup status -m m1']);
    expect(error.details).toEqual(
      by.includes('cold') ? ['A cold backup has stopped the app. It starts it again'] : undefined
    );
  });

  it('control: another failure is none of these', () => {
    expect(busyInAnswer({ success: false, error: 'disk full' }, call)).toBeUndefined();
  });
});
