/**
 * `repo delete` of a repo whose machine left the config (#80f7476a): `rdc repo delete
 * obsram:latest -y` failed `Machine "obs-lab" not found. Available: hostinger`. The delete is now
 * config-only: the entry is archived and no machine step runs.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  config: undefined as unknown,
  archived: [] as string[],
  /** The base copies that were cleared, and how much was in the archive by then. */
  cleared: [] as string[],
  info: [] as string[],
  settled: [] as string[],
  printed: [] as unknown[],
  machineCalls: 0,
  agent: false,
  /** The archived records of the config. */
  kept: [] as object[],
}));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve(structuredClone(h.config)),
    resolveDestructiveTarget: (key: string) =>
      Promise.resolve({
        key: key.includes(':') ? key : `${key}:latest`,
        config: { repositoryGuid: '11111111-1111-4111-8111-111111111111' },
      }),
    // Live under its name, so no archived record of it is looked for.
    getRepository: () => Promise.resolve({}),
    getLiveGrand: () => Promise.resolve({}),
    listRepositories: () => Promise.resolve([]),
    listArchivedRepositories: () => Promise.resolve(h.kept),
    archiveRepository: (key: string) => {
      h.archived.push(key);
      return Promise.resolve();
    },
  },
}));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: () => Promise.resolve(),
  CMD: { REPO_DELETE: 'repo.delete' },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: (line: string) => h.info.push(line),
    warn: () => undefined,
    error: () => undefined,
    success: () => undefined,
    print: (data: unknown) => h.printed.push(data),
  },
}));
vi.mock('../repo-delete-settle.js', () => ({
  isFork: () => false,
  settleCloudBackups: (name: string) => {
    h.settled.push(`backups:${name}`);
    return Promise.resolve();
  },
  settleRepoLicense: (name: string) => {
    h.settled.push(`license:${name}`);
    return Promise.resolve();
  },
  settleConfigEntry: () => Promise.resolve(),
}));
vi.mock('../../utils/agent-guard.js', async (orig) => ({
  ...(await orig<object>()),
  isAgentEnvironment: () => h.agent,
}));
vi.mock('../../services/repo/push-bases.js', () => ({
  clearPushBases: ({ name }: { name: string }) => {
    h.cleared.push(`${name}, archived: ${h.archived.length}`);
    return Promise.resolve();
  },
}));
const temporary = vi.hoisted(() => ({ end: vi.fn() }));
vi.mock('../../services/repo/temporary-forks.js', () => ({ endTemporaryFork: temporary.end }));
// The machine-side path must not run for a gone machine.
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () => {
    h.machineCalls += 1;
    return Promise.reject(new Error('Machine "obs-lab" not found. Available: hostinger'));
  },
}));

import { setCurrentOutputFormat } from '../../services/core/output-format.js';
import { handleRepoDelete } from '../repo-create-delete-teardown.js';
import { goneMachineOf } from '../repo-delete-machine-gone.js';

function config(machines: string[]): RdcConfig {
  return {
    schemaVersion: 3,
    id: '00000000-0000-0000-0000-000000000000',
    version: 1,
    resources: {
      machines: Object.fromEntries(machines.map((m) => [m, { ip: '1.2.3.4', user: 'root' }])),
      repositories: {
        obsram: {
          grand: 'latest',
          placement: { machine: 'obs-lab' },
          tags: { latest: { repositoryGuid: '11111111-1111-4111-8111-111111111111' } },
        },
      },
    },
  };
}

beforeEach(() => {
  h.archived = [];
  h.cleared = [];
  h.info = [];
  h.settled = [];
  h.printed = [];
  h.machineCalls = 0;
  h.kept = [];
  h.agent = false;
});

describe('repo delete when the machine is gone', () => {
  it('names the gone machine, and nothing when the machine exists', async () => {
    h.config = config(['hostinger']);
    expect(await goneMachineOf('obsram:latest')).toBe('obs-lab');
    h.config = config(['hostinger', 'obs-lab']);
    expect(await goneMachineOf('obsram:latest')).toBeUndefined();
  });

  it('archives the config entry, says what it removed, and never reaches for the machine', async () => {
    h.config = config(['hostinger']);
    await handleRepoDelete('obsram:latest', { yes: true });

    expect(h.machineCalls).toBe(0);
    expect(h.archived).toEqual(['obsram:latest']);
    expect(h.info).toContainEqual(
      expect.stringMatching(/obsram:latest.*obs-lab|machineGoneArchived/)
    );
    expect(h.settled).toEqual(['backups:obsram:latest', 'license:obsram:latest']);
  });

  it('archives with --archive-config too, the flag that failed in the report', async () => {
    h.config = config(['hostinger']);
    await handleRepoDelete('obsram:latest', { yes: true, archiveConfig: true });
    expect(h.archived).toEqual(['obsram:latest']);
    expect(h.machineCalls).toBe(0);
  });

  it('prints its result under -o json, and nothing on a terminal', async () => {
    h.config = config(['hostinger']);
    await handleRepoDelete('obsram:latest', { yes: true });
    expect(h.printed).toEqual([]);

    setCurrentOutputFormat('json');
    try {
      await handleRepoDelete('obsram:latest', { yes: true });
    } finally {
      setCurrentOutputFormat('table');
    }
    expect(h.printed).toEqual([
      {
        repository: 'obsram:latest',
        repositoryGuid: '11111111-1111-4111-8111-111111111111',
        machine: 'obs-lab',
        action: 'delete',
      },
    ]);
  });

  it('does not purge the backups while another machine keeps an old disk of it', async () => {
    h.config = config(['hostinger']);
    const repositoryGuid = '11111111-1111-4111-8111-111111111111';
    h.kept = [{ repositoryGuid, asideOn: 'hostinger', asideUntil: '2099-01-01T00:00:00Z' }];
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    await handleRepoDelete('obsram:latest', { yes: true, purgeBackups: true });
    expect([h.archived, h.settled]).toEqual([[], []]);
    h.kept = [];
    await handleRepoDelete('obsram:latest', { yes: true, purgeBackups: true });
    exit.mockRestore();
    expect(h.archived).toEqual(['obsram:latest']);
  });

  it('keeps the backups when an AI asks for their delete, and archives nothing', async () => {
    h.config = config(['hostinger']);
    h.agent = true;
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    await handleRepoDelete('obsram:latest', { yes: true, purgeBackups: true });
    exit.mockRestore();
    expect([h.archived, h.settled]).toEqual([[], []]);
  });

  it('removes the temporary copy of a fork first, and archives nothing when that fails', async () => {
    h.config = config(['hostinger']);
    temporary.end.mockRejectedValueOnce(new Error('still there'));
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    await handleRepoDelete('obsram:latest', { yes: true });
    expect(h.archived).toEqual([]);
    await handleRepoDelete('obsram:latest', { yes: true });
    exit.mockRestore();
    expect(temporary.end).toHaveBeenCalledWith(
      'obsram:latest',
      '11111111-1111-4111-8111-111111111111'
    );
    expect(h.archived).toEqual(['obsram:latest']);
  });

  it('clears the base copies of its pushes before the entry goes to the archive', async () => {
    h.config = config(['hostinger']);
    await handleRepoDelete('obsram:latest', { yes: true });
    expect(h.cleared).toEqual(['obsram:latest, archived: 0']);
  });

  it('writes nothing on --dry-run', async () => {
    h.config = config(['hostinger']);
    await handleRepoDelete('obsram:latest', { dryRun: true });
    expect(h.archived).toEqual([]);
  });

  it('takes the machine path when the machine exists', async () => {
    h.config = config(['hostinger', 'obs-lab']);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never);
    await handleRepoDelete('obsram:latest', { yes: true });
    exit.mockRestore();
    expect(h.machineCalls).toBe(1);
    expect(h.archived).toEqual([]);
  });
});
