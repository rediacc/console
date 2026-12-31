/**
 * `machine health` judges the licences of the repos the config tracks and only notes the rest on the machine (review 9d87048b.1): composeMachineHealth must hand the config's GUID set to the shared verdict. A regression that drops the option (or passes another set) judges every repo again and turns the note back into a red verdict.
 */

import { FINDING_CODES_BY_SOURCE } from '@rediacc/shared/findings';
import { afterEach, describe, expect, it, vi } from 'vitest';

const TRACKED = '11111111-1111-4111-8111-111111111111';
const UNTRACKED = '22222222-2222-4222-8222-222222222222';

const guidMap = vi.hoisted(() => ({
  value: {} as Record<string, string>,
  read: (): Promise<Record<string, string>> => Promise.resolve(guidMap.value),
}));

vi.mock('../../../utils/guid-resolver.js', () => ({
  loadGuidMap: () => Promise.resolve(guidMap.value),
}));
vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    listArchivedRepositories: () => Promise.resolve([]),
    getRepositoryGuidMap: () => guidMap.read(),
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
const { createOutputState, runInRequestContext } = await import(
  '../../../services/core/request-context.js'
);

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

describe('composeMachineHealth and a config that cannot be read', () => {
  const read = guidMap.read;
  afterEach(() => {
    guidMap.read = read;
  });
  const SAID = 'license.config-unread';
  const codesOf = ({ health }: Awaited<ReturnType<typeof composeMachineHealth>>) =>
    health.findings.map(({ code }) => code);

  it('judges every app on the machine and says why', async () => {
    guidMap.read = () => Promise.reject(new Error('the file of mail is locked'));
    const { health } = await composeMachineHealth('m1', listing([TRACKED, UNTRACKED]));
    expect(health.details.licenses).toMatchObject({ total: 2, missing: 2, untracked: 0 });
    expect(health.issues).toContain('All repo licenses are missing');
    expect(health.findings).toContainEqual(
      expect.objectContaining({
        code: SAID,
        severity: 'info',
        detail: expect.stringContaining('could not be read'),
      })
    );
    expect(health.issues.join(' ')).toContain('the file of mail is locked');
    expect(Object.values(FINDING_CODES_BY_SOURCE).flat()).toContain(SAID);
  });

  it('is said without an effect on the exit code', async () => {
    const before = (await composeMachineHealth('m1', listing([]))).health.exitCode;
    guidMap.read = () => Promise.reject(new Error('locked'));
    const answer = await composeMachineHealth('m1', listing([]));
    expect(answer.health.exitCode).toBe(before);
    expect(codesOf(answer)).toContain(SAID);
  });

  it('a connection with limits hears no reason and no name, and counts what its listing has', async () => {
    guidMap.read = () => Promise.reject(new Error('the file of mail is locked'));
    const rows = listing([TRACKED, UNTRACKED]);
    const repositories = [{ name: UNTRACKED, repo_name: 'mail', mounted: true }];
    const limited = {
      stdout: [],
      stderr: [],
      output: createOutputState(),
      limits: { repos: ['shop'] },
    };
    const { health } = await runInRequestContext(
      limited as unknown as Parameters<typeof runInRequestContext>[0],
      () => composeMachineHealth('m1', { ...rows, repositories })
    );
    expect(health.findings.map(({ code }) => code)).toContain(SAID);
    expect(JSON.stringify(health)).not.toContain('mail');
    expect(health.details.licenses.total).toBe(rows.license_statuses.length);
  });

  it('a config without apps is read: every app on the machine is noted, none is judged', async () => {
    guidMap.value = {};
    const answer = await composeMachineHealth('m1', listing([TRACKED, UNTRACKED]));
    expect(answer.health.details.licenses).toMatchObject({ total: 0, untracked: 2 });
    expect(codesOf(answer)).not.toContain(SAID);
  });

  it('a config with apps is read: its own are judged', async () => {
    guidMap.value = { [TRACKED]: 'shop:latest' };
    const answer = await composeMachineHealth('m1', listing([TRACKED, UNTRACKED]));
    expect(answer.health.details.licenses).toMatchObject({ total: 1, untracked: 1 });
    expect(codesOf(answer)).not.toContain(SAID);
  });
});

describe('composeMachineHealth and an app that has ended', () => {
  const ended = (repository: string, name: string) => ({
    id: `id-${name}`,
    name,
    repository,
    state: 'exited',
    status: 'Exited (1) 2 minutes ago',
  });
  const both = {
    ...listing([]),
    containers: { containers: [ended(TRACKED, 'web'), ended(UNTRACKED, 'inbox')] },
  };
  const lines = (issues: string[]) => issues.filter((text) => /ontainer|last start/.test(text));

  it('is named as the config calls it, and by its id where the config does not have it', async () => {
    guidMap.value = { [TRACKED]: 'shop:latest' };
    const { health } = await composeMachineHealth('m1', both);
    expect(lines(health.issues)).toEqual([
      'Container shop/web has ended with an error: Exited (1) 2 minutes ago',
      `Container ${UNTRACKED}/inbox has ended with an error: Exited (1) 2 minutes ago`,
    ]);
    expect(health.findings.map(({ subject }) => subject)).toContain('shop/web');
  });

  it('names another app and the user of a hub nowhere in the reason of a failed start', async () => {
    guidMap.value = { [TRACKED]: 'shop:latest' };
    const start_error = 'network 5 is taken (holder: hub-user jane, datastore /mnt/jane)';
    const repositories = [{ name: TRACKED, repo_name: 'shop', mounted: true, start_error }];
    const { health } = await composeMachineHealth('m1', { ...both, repositories });
    expect(lines(health.issues)[0]).toMatch(
      /^The last start of shop did not end well: network 5 is taken/
    );
    expect(JSON.stringify(health)).not.toContain('jane');
  });

  it('gives a connection with limits only the number of those that it does not cover', async () => {
    const start_error = 'the disk of mail is full';
    const repositories = [{ name: TRACKED, repo_name: 'mail', mounted: true, start_error }];
    const limited = {
      stdout: [],
      stderr: [],
      output: createOutputState(),
      limits: { repos: ['shop'] },
    };
    const { health } = await runInRequestContext(
      limited as unknown as Parameters<typeof runInRequestContext>[0],
      () => composeMachineHealth('m1', { ...both, repositories })
    );
    expect(lines(health.issues)).toEqual([
      'The last start of 1 app(s) that this connection does not cover did not end well',
      '1 container(s) of apps that this connection does not cover ended with an error',
    ]);
    expect(JSON.stringify(health)).not.toMatch(/mail|inbox/);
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
