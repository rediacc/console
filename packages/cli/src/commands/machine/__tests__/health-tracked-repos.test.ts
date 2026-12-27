/**
 * `machine health` judges the licences of the repos the config tracks and only notes the rest on the machine (review 9d87048b.1): composeMachineHealth must hand the config's GUID set to the shared verdict. A regression that drops the option (or passes another set) judges every repo again and turns the note back into a red verdict.
 */

import { describe, expect, it, vi } from 'vitest';

const TRACKED = '11111111-1111-4111-8111-111111111111';
const UNTRACKED = '22222222-2222-4222-8222-222222222222';

const guidMap = vi.hoisted(() => ({ value: {} as Record<string, string> }));

vi.mock('../../../utils/guid-resolver.js', () => ({
  loadGuidMap: () => Promise.resolve(guidMap.value),
}));
vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    listArchivedRepositories: () => Promise.resolve([]),
    getRepositoryGuidMap: () => Promise.resolve(guidMap.value),
    getLocalConfig: () => Promise.reject(new Error('no config in this test')),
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

const outdated = vi.hoisted(() => vi.fn((): Promise<string[]> => Promise.resolve([])));
vi.mock('../../../services/backup/backup-schedule-drift.js', () => ({
  outdatedScheduleUnits: outdated,
}));

const { composeMachineHealth } = await import('../health.js');

const missing = (repositoryGuid: string) => ({
  repositoryGuid,
  status: 'missing',
  installed: false,
  runtimeValid: false,
});

const listing = (guids: string[]) => ({
  network: {},
  services: [],
  containers: { containers: [] },
  system_containers: [],
  block_devices: [],
  repositories: [],
  license_statuses: guids.map(missing),
});

describe('composeMachineHealth passes the tracked repo set to the licence verdict', () => {
  it('notes an untracked unlicensed repo instead of judging it', async () => {
    guidMap.value = { [TRACKED]: 'shop:latest' };
    const { health } = await composeMachineHealth('m1', listing([UNTRACKED]));
    expect(health.issues.join(' ')).toContain('1 repo(s) on this machine are not tracked');
    expect(health.details.licenses.total).toBe(0);
  });

  it('control: the same listing judges the repo once the config tracks it', async () => {
    guidMap.value = { [UNTRACKED]: 'mail:latest' };
    const { health } = await composeMachineHealth('m1', listing([UNTRACKED]));
    expect(health.issues.join(' ')).not.toContain('not tracked');
    expect(health.details.licenses.total).toBe(1);
  });
});

describe('composeMachineHealth and the backup units on the machine', () => {
  const codes = async () =>
    (await composeMachineHealth('m1', listing([]))).health.findings.map(({ code }) => code);

  it('names units that this config would write differently', async () => {
    outdated.mockResolvedValueOnce(['nightly']);
    expect(await codes()).toContain('backup.schedule.outdated');
    expect(outdated).toHaveBeenCalledWith('m1');
  });

  it('says that they could not be compared, and stays healthy', async () => {
    const before = (await composeMachineHealth('m1', listing([]))).health.exitCode;
    outdated.mockRejectedValueOnce(new Error('unreachable'));
    const { health } = await composeMachineHealth('m1', listing([]));
    expect(health.findings).toContainEqual(
      expect.objectContaining({
        code: 'backup.schedule.not-compared',
        severity: 'info',
        detail: expect.stringContaining('unreachable'),
      })
    );
    expect(health.exitCode).toBe(before);
  });
});
