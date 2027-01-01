/**
 * `machine status` renders the jobs section of `renet list all` (PLAN-detached-jobs J21): one row
 * per live or recently finished job with its id, verb, repo, start time, origin, state and the
 * exact attach command, and the JSON output carries the jobs with their repo names resolved.
 */

import type { JobInfo } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const out = vi.hoisted(() => ({ info: vi.fn(), print: vi.fn(), format: 'table' }));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: out.info, print: out.print },
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getOutputFormat: () => out.format,
}));
vi.mock('../../services/config/config-resources.js', () => ({ configService: {} }));
vi.mock('../../i18n/index.js', () => ({
  t: (k: string, p?: Record<string, unknown>) => (p ? `${k} ${JSON.stringify(p)}` : k),
}));

const { printRepoStatusRecord } = await import('../repo.js');
const { runningJobLines, enrichJobs, statusJsonDocument, jobsOfStatusRecord } = await import(
  '../machine/status.js'
);

const GUID = 'a0000000-0000-4000-8000-000000000001';
const FOREIGN = 'b0000000-0000-4000-8000-000000000002';
const resolve = (guid: string) => (guid === GUID ? 'mail' : guid);

const live: JobInfo = {
  job_id: 'j-123',
  function: 'backup_snapshot',
  repo_guid: GUID,
  machine: 'hostinger',
  state: 'running',
  lock_class: 'repo-shared',
  started_at: '2026-10-29T10:00:00Z',
  attach: 'rdc job logs j-123 -m hostinger --follow',
  origin: { client: 'rdc', config_name: 'default', ssh_user: 'muhammed' },
};

function params(line: string): Record<string, string> {
  return JSON.parse(line.slice(line.indexOf('{'))) as Record<string, string>;
}

describe('machine status running jobs', () => {
  it('renders one row per job, carrying the attach command', () => {
    const lines = runningJobLines([live], resolve);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe('commands.machine.status.runningJobsSection');
    const row = params(lines[1]);
    expect(row).toEqual({
      id: 'j-123',
      verb: 'backup_snapshot',
      repo: 'mail',
      startedAt: '2026-10-29T10:00:00Z',
      origin: 'rdc default (muhammed)',
      state: 'running',
      attach: 'rdc job logs j-123 -m hostinger --follow',
    });
  });

  it('a job from another config shows its GUID and its origin', () => {
    const foreign: JobInfo = {
      ...live,
      job_id: 'j-9',
      repo_guid: FOREIGN,
      origin: { client: 'proxy', config_name: 'ops', actor: 'alice@example.com' },
    };
    const row = params(runningJobLines([foreign], resolve)[1]);
    expect(row.repo).toBe(FOREIGN);
    expect(row.origin).toBe('proxy ops (alice@example.com)');
  });

  it('a command-kind job without a repo or origin falls back to its command and a dash', () => {
    const cmd: JobInfo = {
      job_id: 'j-7',
      command: 'setup',
      state: 'succeeded',
      lock_class: 'machine-exclusive',
      started_at: '2026-10-29T09:00:00Z',
      attach: 'rdc job logs j-7 --follow',
    };
    const row = params(runningJobLines([cmd], resolve)[1]);
    expect(row.verb).toBe('setup');
    expect(row.repo).toBe('-');
    expect(row.origin).toBe('-');
  });

  it('JSON output carries the jobs with the repo name resolved', () => {
    const out = enrichJobs([live], resolve);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ job_id: 'j-123', repo_guid: GUID, repository: 'mail' });
  });

  it('the printed JSON document always carries a jobs key, empty when renet reports none', () => {
    const doc = statusJsonDocument({ machine: 'hostinger' }, undefined, resolve, null, []);
    expect(Object.keys(doc)).toEqual([
      'machine',
      'jobs',
      'stale_binary',
      'backup_staleness',
      'verify_failures',
      'target_misses',
    ]);
    expect(doc.jobs).toEqual([]);
    const withJob = statusJsonDocument({ machine: 'hostinger' }, [live], resolve, null, []);
    expect(withJob.jobs).toEqual([{ ...live, repository: 'mail' }]);
  });

  it('control: an empty or absent jobs section prints nothing extra', () => {
    expect(runningJobLines([], resolve)).toEqual([]);
    expect(runningJobLines(undefined, resolve)).toEqual([]);
    expect(enrichJobs(undefined, resolve)).toEqual([]);
  });
});

describe('repo status running jobs', () => {
  it('takes the jobs of the status record, which renet already filtered to the repo GUID', () => {
    const jobs = jobsOfStatusRecord({ name: 'mail', jobs: [live] });
    expect(jobs).toEqual([live]);
    const lines = runningJobLines(jobs, () => 'mail');
    expect(lines).toHaveLength(2);
    expect(params(lines[1] as string)).toMatchObject({ id: 'j-123', repo: 'mail' });
  });

  it('control: a record with no jobs, an empty list or an older renet prints nothing extra', () => {
    expect(runningJobLines(jobsOfStatusRecord({ name: 'mail', jobs: [] }), resolve)).toEqual([]);
    expect(runningJobLines(jobsOfStatusRecord({ name: 'mail' }), resolve)).toEqual([]);
    expect(jobsOfStatusRecord(null)).toEqual([]);
  });
});

describe('repo status record printing', () => {
  const record = JSON.stringify({ name: 'mail', jobs: [live] });
  beforeEach(() => {
    out.info.mockClear();
    out.print.mockClear();
  });

  it('the text view prints the job rows after the record', () => {
    out.format = 'table';
    printRepoStatusRecord(record, 'mail');
    expect(out.info).toHaveBeenCalledTimes(2);
  });

  it('JSON output prints the record only: the jobs ride in it, with no extra rows', () => {
    out.format = 'json';
    printRepoStatusRecord(record, 'mail');
    expect(out.print).toHaveBeenCalledOnce();
    expect(out.info).not.toHaveBeenCalled();
  });
});

describe('repo status freeze and route switch lines (PLAN-ai-security-fixes-mobile RV3, RV4)', () => {
  beforeEach(() => {
    out.info.mockClear();
    out.print.mockClear();
  });

  it('the text view names a freeze and a route switch, each in one line', () => {
    out.format = 'table';
    printRepoStatusRecord(
      JSON.stringify({
        name: 'mail',
        jobs: [],
        freeze: { frozen: true, frozenAt: 't0', expiresAt: 't1', pausedCount: 3 },
        route_switch: {
          parent_guid: GUID,
          fork_guid: FOREIGN,
          fork_name: 'mail:blue',
          role: 'parent',
        },
      }),
      'mail'
    );
    const lines = out.info.mock.calls.map((c) => String(c[0]));
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('commands.repo.freeze.status');
    expect(lines[0]).toContain('"paused":"3"');
    expect(lines[1]).toContain('commands.repo.route.statusParent');
    expect(lines[1]).toContain('"fork":"mail:blue"');
  });

  it('the text view names a hold with its reason, or with its state when nobody could read it', () => {
    out.format = 'table';
    const holdLine = (hold: Record<string, unknown>) => {
      out.info.mockClear();
      printRepoStatusRecord(JSON.stringify({ name: 'mail', jobs: [], route_hold: hold }), 'mail');
      return out.info.mock.calls.map((c) => String(c[0]));
    };
    expect(holdLine({ held: true, state: 'held', reason: 'install' })).toEqual([
      'commands.repo.route.statusHeld {"reason":"install"}',
    ]);
    expect(holdLine({ held: true, state: 'unreadable' })).toEqual([
      'commands.repo.route.statusHeld {"reason":"unreadable"}',
    ]);
    expect(holdLine({ held: false })).toEqual([]);
  });

  it('JSON output carries the hold as a field', () => {
    out.format = 'json';
    const hold = { held: true, state: 'held', reason: 'person' };
    printRepoStatusRecord(JSON.stringify({ name: 'mail', jobs: [], route_hold: hold }), 'mail');
    expect(out.print.mock.calls[0][0]).toMatchObject({ route_hold: hold });
  });

  it('a repository in neither state adds no line, and JSON output adds none', () => {
    out.format = 'table';
    printRepoStatusRecord(JSON.stringify({ name: 'mail', jobs: [] }), 'mail');
    expect(out.info).not.toHaveBeenCalled();
    out.format = 'json';
    printRepoStatusRecord(
      JSON.stringify({ name: 'mail', jobs: [], freeze: { frozen: true } }),
      'mail'
    );
    expect(out.info).not.toHaveBeenCalled();
  });
});
