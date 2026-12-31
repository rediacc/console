/**
 * `machine prune --orphaned-repos` and `--prune-unknown` inside a hosted request (finding #dc29a962): only the images
 * this config archived itself are deleted, whatever flag is given.
 */

import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const LIVE = '11111111-1111-4111-8111-111111111111';
const EXPIRED = '22222222-2222-4222-8222-222222222222';
const FOREIGN = '33333333-3333-4333-8333-333333333333';

const OLDER = '44444444-4444-4444-8444-444444444444';

const mocks = vi.hoisted(() => ({
  images: [] as string[],
  archived: [] as object[],
  deletes: [] as string[],
  jobs: 0,
  format: 'table',
  others: {} as Record<string, unknown>,
  /** The clock of the machine, in seconds. */
  systemTime: undefined as number | undefined,
  /** What the machine reports of one image, by GUID. */
  machine: {} as Record<string, Record<string, unknown>>,
  /** What happens while a delete runs. */
  afterDelete: () => undefined as void,
  purged: 0,
  repos: () => Promise.resolve([] as unknown[]),
}));

vi.mock('../../../utils/errors.js', async (original) => ({
  ...(await original<typeof import('../../../utils/errors.js')>()),
  getOutputFormat: () => mocks.format,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../_validate.js', () => ({ assertMachineExists: () => Promise.resolve() }));
vi.mock('../../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({
    execute: (call: { functionName: string; params: { repository: string } }) => {
      // To this renet they are copies, which get no week.
      if (call.functionName === 'repository_delete_keep') {
        const refusal = { code: 'is_a_copy', message: 'a copy', guid: 'g', appStopped: false };
        return Promise.resolve({ success: false, exitCode: 1, stderr: JSON.stringify(refusal) });
      }
      mocks.deletes.push(call.params.repository);
      mocks.afterDelete();
      return Promise.resolve({ success: true });
    },
  }),
}));
vi.mock('../../../services/account/license-retire.js', () => ({
  settleDeletedRepoLicense: () => Promise.resolve(),
}));
vi.mock('../../../services/machine/machine-status.js', () => ({
  fetchMachineStatus: () =>
    Promise.resolve({
      system: { system_time: mocks.systemTime },
      repositories: mocks.images.map((name) => ({
        name,
        is_fork: false,
        size_human: '3G',
        modified_human: '9 days ago',
        container_count: 0,
        ...mocks.machine[name],
      })),
    }),
}));
vi.mock('../../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: () => Promise.resolve({}),
    getCurrentName: () => 'dev',
    applyDefaults: () => Promise.resolve({}),
    listRepositories: () => mocks.repos(),
    listArchivedRepositories: () => Promise.resolve(mocks.archived),
    expiredArchives: () => {
      mocks.purged += 1;
      return Promise.resolve({ expired: [], lastKeys: [] });
    },
  },
}));
vi.mock('../../../adapters/config-file-storage.js', () => ({
  configFileStorage: {
    list: () => Promise.resolve(['dev', ...Object.keys(mocks.others)]),
    load: (name: string) =>
      name in mocks.others && mocks.others[name] === undefined
        ? Promise.reject(new Error('bad'))
        : Promise.resolve(mocks.others[name] ?? {}),
  },
}));
vi.mock('../../../remote/vscode/index.js', () => ({
  listSSHConfigEntries: () => [],
  removePersistedKeys: () => undefined,
  removeSSHConfigEntry: () => undefined,
}));

import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../../services/core/request-context.js';
import { installJobDeps } from '../../__tests__/job-deps.js';
import { registerPruneCommand } from '../prune.js';

let restore: () => void;

beforeEach(() => {
  mocks.deletes = [];
  mocks.jobs = 0;
  mocks.format = 'table';
  mocks.images = [LIVE, EXPIRED, FOREIGN];
  mocks.archived = [
    {
      repositoryGuid: EXPIRED,
      deletedAt: '2020-01-01T00:00:00.000Z',
      placement: { machine: 'prod' },
    },
  ];
  mocks.others = {};
  mocks.machine = {};
  mocks.afterDelete = () => undefined;
  mocks.purged = 0;
  mocks.systemTime = undefined;
  process.exitCode = undefined;
  mocks.repos = () => Promise.resolve([{ name: 'app', config: { repositoryGuid: LIVE } }]);
  restore = installJobDeps(() => {
    mocks.jobs += 1;
    return Promise.resolve({
      success: true,
      exitCode: 0,
      durationMs: 1,
      state: 'succeeded' as const,
      stdout: '{"prune_phase":"datastore"}\n{"stale_locks":null}\n{"prune_phase":"units"}\nnone',
    });
  });
  vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  process.exitCode = undefined;
  restore();
  vi.restoreAllMocks();
});

async function prune(...flags: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerPruneCommand(program);
  await program.parseAsync(['node', 'rdc', 'prune', 'prod', '--yes', ...flags]);
}

/** What a run on a computer writes to stderr. */
async function local(...flags: string[]): Promise<string> {
  const err = vi.mocked(process.stderr.write);
  const log = vi.mocked(console.error);
  err.mockClear();
  log.mockClear();
  await prune(...flags);
  // The table output wraps long lines.
  return [...err.mock.calls, ...log.mock.calls]
    .map((call) => String(call[0]))
    .join('\n')
    .replace(/\s+/g, ' ');
}

async function hosted(...flags: string[]): Promise<string> {
  const context = { output: createOutputState(), stdout: [], stderr: [] as string[] };
  await runInRequestContext(context, () => prune(...flags));
  return context.stderr.join('\n');
}

const count = (text: string, part: string) => text.split(part).length - 1;

describe('machine prune in the hosted service', () => {
  it.each([
    ['--orphaned-repos'],
    ['--orphaned-repos', '--force', '--grace-days', '0'],
    ['--prune-unknown'],
    ['--prune-unknown', '--force', '--force-delete-mounted'],
  ])('deletes no image, and names the local command: %s %s', async (...flags) => {
    const text = await hosted(...flags.filter(Boolean));
    // Another config on that computer may name what this one archived, and the run cannot read it.
    expect(mocks.deletes).toEqual([]);
    expect(text).toContain(
      `Skipping ${EXPIRED.slice(0, 8)}…: this service cannot read every config`
    );
    expect(text).toContain(
      "run 'rdc machine prune <machine> --orphaned-repos' with rdc on a computer"
    );
    expect(text).toContain(`${FOREIGN.slice(0, 8)}…: not known to this config`);
    expect(count(text, 'on a computer with rdc')).toBe(1);
  });

  it('says the sentence once when both forms run', async () => {
    const text = await hosted('--orphaned-repos', '--prune-unknown', '--dry-run');
    expect(count(text, 'on a computer with rdc')).toBe(1);
    expect(mocks.deletes).toEqual([]);
  });
});

describe('machine prune anywhere', () => {
  it('deletes nothing when the repositories of the config cannot be read', async () => {
    mocks.repos = () => Promise.reject(new Error('unreadable'));
    await expect(prune('--prune-unknown')).rejects.toThrow('unreadable');
    expect(mocks.deletes).toEqual([]);
  });

  it('refuses a grace time that is no number before anything runs', async () => {
    await expect(prune('--orphaned-repos', '--grace-days', 'abc')).rejects.toThrow('--grace-days');
    expect(mocks.jobs).toBe(0);
  });

  it.each(['--orphaned-repos', '--prune-unknown'])(
    'control: on a computer %s still deletes every image no config names',
    async (flag) => {
      await prune(flag);
      expect(mocks.deletes).toEqual([EXPIRED, FOREIGN]);
    }
  );
});

describe('machine prune --prune-unknown on a computer with several configs', () => {
  const naming = {
    resources: { repositories: { x: { tags: { latest: { repositoryGuid: FOREIGN } } } } },
  };

  it.each([[[]], [['--force', '--force-delete-mounted', '--grace-days', '0']]])(
    'never deletes an image another config names: %j',
    async (flags) => {
      mocks.others = { work: naming };
      const text = await local('--prune-unknown', ...flags);
      expect(mocks.deletes).toEqual([EXPIRED]);
      expect(text).toContain(`${FOREIGN.slice(0, 8)}…: exists in work`);
      expect(text).not.toContain('use --force');
    }
  );

  it.each([[[]], [['--force']]])('a config that cannot be read stops it: %j', async (flags) => {
    mocks.others = { broken: undefined };
    for (const form of ['--prune-unknown', '--orphaned-repos']) {
      await expect(prune(form, ...flags)).rejects.toThrow(/Refused: .*broken \(bad\)/);
    }
    expect(mocks.deletes).toEqual([]);
  });

  it('lists guid, size and age, and names the configs it has read', async () => {
    mocks.others = { work: { resources: {} } };
    const text = await local('--prune-unknown', '--dry-run');
    expect(text).toContain(`${FOREIGN} (3G, modified 9 days ago)`);
    expect(text).toContain('Configs read: dev, work. Configs on other computers');
    expect(mocks.deletes).toEqual([]);
  });

  it('--force of --orphaned-repos does not override another config either', async () => {
    mocks.others = { work: naming };
    await prune('--orphaned-repos', '--force');
    expect(mocks.deletes).toEqual([EXPIRED]);
  });
});

describe('right before each delete', () => {
  const naming = {
    resources: { repositories: { x: { tags: { latest: { repositoryGuid: FOREIGN } } } } },
  };

  it.each([
    ['mounted', () => (mocks.machine = { [FOREIGN]: { mounted: true } }), 'mounted or running now'],
    ['registered in a config', () => (mocks.others = { work: naming }), 'exists in work'],
  ])('an image that is %s meanwhile stays', async (_what, happens, reason) => {
    mocks.afterDelete = () => void happens();
    const text = await local('--orphaned-repos');
    expect(text).toContain(`Skipping ${FOREIGN.slice(0, 8)}…: ${reason}`);
    expect(mocks.deletes).toEqual([EXPIRED]);
  });

  it.each(['--orphaned-repos', '--prune-unknown'])(
    'a config that breaks after the first delete stops %s, which says what is gone',
    async (flag) => {
      mocks.afterDelete = () => void (mocks.others = { broken: undefined });
      const text = await local(flag);
      expect(mocks.deletes).toEqual([EXPIRED]);
      expect(text).toContain(`Stopped after 1 deleted repository image(s): ${EXPIRED}. 1 more`);
      expect(text).toContain('broken (bad)');
      expect(text).not.toContain('No repository image was deleted');
      expect(text).not.toContain('Prune completed');
      expect(process.exitCode).toBe(1);
      expect(mocks.purged).toBe(0);
    }
  );

  it('the json document of a stopped run still lists what was deleted', async () => {
    mocks.format = 'json';
    mocks.afterDelete = () => void (mocks.others = { broken: undefined });
    await prune('--orphaned-repos', '--prune-unknown');
    const written = vi.mocked(process.stdout.write).mock.calls.map((call) => String(call[0]));
    expect(JSON.parse(written.join('')).data).toMatchObject({
      deleted_repos: [EXPIRED],
      set_aside_repos: [],
      skipped_repos: [{ guid: FOREIGN, reason: expect.stringContaining('broken (bad)') }],
    });
    expect(process.exitCode).toBe(1);
  });

  it.each(['--orphaned-repos', '--prune-unknown'])(
    '%s goes by the clock of the machine when the one here is fast',
    async (flag) => {
      mocks.images = [EXPIRED];
      mocks.systemTime = Date.parse('2020-01-02T00:00:00.000Z') / 1000;
      await prune(flag);
      expect(mocks.deletes).toEqual([]);
      // Control: a machine that agrees.
      mocks.systemTime = Date.now() / 1000;
      await prune(flag);
      expect(mocks.deletes).toEqual([EXPIRED]);
    }
  );

  it('a daemon reads the file of its enrolled config, which may name the image by now', async () => {
    mocks.others = {
      dev: { resources: { repositories: { x: { tags: { latest: { repositoryGuid: OLDER } } } } } },
    };
    mocks.archived.push({ repositoryGuid: OLDER, deletedAt: '2020-01-01T00:00:00.000Z' });
    mocks.images.push(OLDER);
    const text = await hosted('--orphaned-repos', '--dry-run');
    expect(text).toContain(`${OLDER.slice(0, 8)}…: active in dev`);
  });

  it('a hosted run that holds a sealed copy of its config deletes nothing and says why', async () => {
    const context = {
      output: createOutputState(),
      stdout: [],
      stderr: [] as string[],
      config: createRequestConfigScope({} as never),
    };
    await runInRequestContext(context, () => prune('--orphaned-repos'));
    expect(mocks.deletes).toEqual([]);
    expect(context.stderr.join('\n').replace(/\s+/g, ' ')).toContain('cannot read every config');
  });
});

describe('the json document', () => {
  it('holds what --prune-unknown deleted, and what it left with the reason', async () => {
    mocks.format = 'json';
    mocks.machine = { [FOREIGN]: { mounted: true } };
    await prune('--prune-unknown');
    const written = vi.mocked(process.stdout.write).mock.calls.map((call) => String(call[0]));
    expect(JSON.parse(written.join('')).data).toMatchObject({
      orphaned_repos: [{ guid: EXPIRED }, { guid: FOREIGN }],
      deleted_repos: [EXPIRED],
      set_aside_repos: [],
      skipped_repos: [{ guid: FOREIGN, reason: 'mounted or running' }],
    });
  });
});

describe('--dry-run', () => {
  it('drops no archive record; a real run does', async () => {
    await prune('--orphaned-repos', '--dry-run');
    expect(mocks.purged).toBe(0);
    await prune('--orphaned-repos');
    expect(mocks.purged).toBe(1);
  });
});
