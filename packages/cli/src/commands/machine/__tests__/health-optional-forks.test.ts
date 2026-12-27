/**
 * `machine health` and a fork that no schedule covers. renet keeps the record of its earlier backups, which grows old
 * once the schedule leaves the fork out, so without the config every such fork turns the machine to a warning.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const MAIL = '11111111-1111-4111-8111-111111111111';
const TRIAL = '22222222-2222-4222-8222-222222222222';
const strategy = vi.hoisted(() => ({ more: {} as Record<string, unknown> }));

vi.mock('../../../services/backup/backup-schedule-drift.js', () => ({
  outdatedScheduleUnits: () => Promise.resolve([]),
}));
vi.mock('../../../utils/guid-resolver.js', () => ({ loadGuidMap: () => Promise.resolve({}) }));
vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    listArchivedRepositories: () => Promise.resolve([]),
    getRepositoryGuidMap: () => Promise.resolve({}),
    getLocalConfig: () => Promise.reject(new Error('no machine in this test')),
    getCurrent: () =>
      Promise.resolve({
        resources: {
          machines: { m1: { ip: '192.0.2.1', user: 'u', backupStrategies: ['s'] } },
          repositories: {
            mail: {
              ...{ grand: 'latest', placement: { machine: 'm1' } },
              tags: {
                latest: { repositoryGuid: MAIL },
                trial: { repositoryGuid: TRIAL, grandGuid: MAIL, parentGuid: MAIL },
              },
            },
          },
          backupStrategies: {
            s: {
              ...{ schedule: '0 3 * * *', destinations: [], ...strategy.more },
            },
          },
        },
      }),
  },
}));
vi.mock('../../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: () => Promise.reject(new Error('no executor in this test')) }),
}));
vi.mock('../status.js', () => ({
  fetchStaleBackups: () => Promise.resolve([]),
  fetchMissedTargets: () => Promise.resolve([]),
  staleBinariesOf: () => null,
}));
vi.mock('../../../i18n/index.js', () => ({ t: (k: string) => k }));

const { composeMachineHealth } = await import('../health.js');

const OLD = { age_days: 30, last_success_at: '2026-11-25T00:00:00Z' };
const SKIPPED = { age_days: -1, last_skipped_at: '2026-12-24T00:00:00Z' };
const BROKEN = { age_days: 0, last_verify_status: 'mismatch' };
const issuesOf = async (guid: string, record: object) => {
  const listing = {
    ...{ network: {}, services: [], containers: { containers: [] }, system_containers: [] },
    ...{ block_devices: [], repositories: [], license_statuses: [] },
    backup_coverage: { repos: [{ guid, ...record }] },
  };
  const { health } = await composeMachineHealth('m1', listing);
  return health.issues.filter((issue) => /back(ed )?up/.test(issue));
};

it('the verdict of a machine has the copies put aside, by the name of their repository', async () => {
  const copy = { name: MAIL, written: '2026-12-24T22:10:00Z', allocated: 1024 };
  const listing = {
    ...{ network: {}, services: [], containers: { containers: [] }, system_containers: [] },
    ...{
      block_devices: [],
      repositories: [{ name: MAIL, repo_name: 'mail' }],
      license_statuses: [],
    },
    transfers: { put_aside: [copy], push_refused: [] },
  };
  const { health } = await composeMachineHealth('m1', listing);
  expect(health.findings).toContainEqual(
    expect.objectContaining({ code: 'transfer.copy.put-aside', subject: 'mail' })
  );
});

describe('a repository with an old, skipped or failed backup', () => {
  beforeEach(() => {
    strategy.more = {};
  });

  it.each([OLD, SKIPPED, BROKEN])('a fork that no schedule covers is no issue (%j)', async (r) => {
    expect(await issuesOf(TRIAL, r)).toEqual([]);
  });

  it.each([OLD, SKIPPED, BROKEN])('an original is one (%j)', async (record) => {
    expect(await issuesOf(MAIL, record)).toHaveLength(1);
    // Also when no schedule covers it.
    strategy.more = { exclude: ['mail'] };
    expect(await issuesOf(MAIL, record)).toHaveLength(1);
  });

  it('a fork that a schedule covers is one, and so is a repository the config does not know', async () => {
    strategy.more = { includeForks: true };
    expect(await issuesOf(TRIAL, OLD)).toHaveLength(1);
    strategy.more = {};
    expect(await issuesOf('99999999-9999-4999-8999-999999999999', OLD)).toHaveLength(1);
  });

  it('a schedule that cannot be resolved excuses nothing', async () => {
    strategy.more = { include: ['ghost'] };
    expect(await issuesOf(TRIAL, OLD)).toHaveLength(1);
  });
});
