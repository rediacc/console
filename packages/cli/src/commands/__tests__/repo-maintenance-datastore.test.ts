/**
 * `repo gc` and `repo fsck` must enumerate EVERY datastore the config places
 * repos on, not just the machine's default (#74).
 *
 * `repository_list` lists exactly one datastore, there is no `--all-datastores`
 * on it the way there is on the licence verbs (private/renet/cmd/renet/
 * license_scope.go:23 registers that flag for `repository license-status` and
 * `license-scan` only). Both commands compare that one listing against the WHOLE
 * config, so a repo family living on a named datastore was invisible: fsck
 * reported its refs as dangling, and gc could never collect its unreachable
 * commits. Asking each recorded mount in turn needs no new renet surface.
 */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

const mockGetCurrent = vi.hoisted(() => vi.fn());
const mockListRepositories = vi.hoisted(() => vi.fn());

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: mockGetCurrent,
    listRepositories: mockListRepositories,
  },
}));

const mockExecute = vi.hoisted(() => vi.fn());
vi.mock('../../services/executor/executor-factory.js', () => ({
  getExecutor: () => ({ execute: mockExecute }),
}));

vi.mock('../repo-list-parser.js', () => ({
  parseRepositoryListOutput: (raw: string) => JSON.parse(raw),
}));

vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
}));
vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    handleError: (e: unknown) => {
      throw e;
    },
  };
});

const { registerRepoMaintenanceCommands } = await import('../repo-maintenance.js');

const NAMED_MOUNT = '/mnt/rediacc-ds/tier1';
const ORPHAN_GUID = 'dddddddd-dddd-dddd-dddd-dddddddddddd';

/**
 * One family on a named datastore holding an unreachable, unmounted, immutable
 * commit, a gc candidate that only exists in that datastore's listing.
 */
function configWithNamedDatastore(): void {
  mockGetCurrent.mockResolvedValue({
    resources: {
      repositories: {
        app: { placement: { datastore: 'tier1' } },
        [ORPHAN_GUID]: { placement: { datastore: 'tier1' } },
      },
    },
  });
  // The orphan is a commit object, the record `repo commit` keys by its own GUID; a named immutable fork tag is a repository gc never collects.
  mockListRepositories.mockResolvedValue([
    { name: 'app:latest', config: { repositoryGuid: 'guid-app', tag: 'latest', head: 'guid-app' } },
    {
      name: `${ORPHAN_GUID}:latest`,
      config: { repositoryGuid: ORPHAN_GUID, tag: 'latest', immutable: true },
    },
  ]);
}

async function run(argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  const repo = program.command('repo');
  // fsck lives under `repo admin` (§5.4); gc is a direct repo verb.
  const admin = repo.command('admin');
  registerRepoMaintenanceCommands(repo, admin);
  await program.parseAsync(['node', 'rdc', 'repo', ...argv]);
}

function listedDatastores(): (string | undefined)[] {
  return mockExecute.mock.calls
    .filter((c) => c[0].functionName === 'repository_list')
    .map((c) => c[0].datastore);
}

beforeEach(() => {
  vi.clearAllMocks();
  configWithNamedDatastore();
  mockExecute.mockImplementation(({ functionName, datastore }) => {
    if (functionName === 'repository_fsck') {
      return Promise.resolve({ success: true, stdout: '{"fsck_present":{"guids":[]}}\n' });
    }
    if (functionName !== 'repository_list') return Promise.resolve({ success: true, stdout: '' });
    // The orphan exists ONLY in the named datastore. A run that enumerates just the default finds nothing to collect.
    return Promise.resolve({
      success: true,
      stdout:
        datastore === NAMED_MOUNT
          ? JSON.stringify([{ name: ORPHAN_GUID, mounted: false }])
          : JSON.stringify([]),
    });
  });
});

describe('repo gc / fsck enumerate every recorded datastore (#74)', () => {
  it('lists the machine default AND each named mount', async () => {
    await run(['gc', '-m', 'm1']);

    expect(listedDatastores()).toEqual([undefined, NAMED_MOUNT]);
  });

  it('finds a gc candidate that lives only in the named datastore', async () => {
    await run(['gc', '-m', 'm1', '--apply']);

    const gc = mockExecute.mock.calls.find((c) => c[0].functionName === 'repository_gc');
    expect(gc, 'the orphan in the named datastore was never collected').toBeDefined();
    expect(gc?.[0].params.candidates).toContain(ORPHAN_GUID);
  });

  it('deletes the candidate from the datastore it was found in, not the default', async () => {
    await run(['gc', '-m', 'm1', '--apply']);

    const gc = mockExecute.mock.calls.find((c) => c[0].functionName === 'repository_gc');
    expect(gc?.[0].params.candidates).toBe(`${ORPHAN_GUID}@${NAMED_MOUNT}`);
  });

  it('says that it deletes before it does, and not without --apply', async () => {
    const { outputService } = await import('../../services/core/output.js');
    const info = vi.mocked(outputService.info);
    const starts = () => info.mock.calls.findIndex(([said]) => /gc\.starts|^Deleting/.test(said));
    info.mockClear();
    await run(['gc', '-m', 'm1']);
    expect(starts()).toBe(-1);
    await run(['gc', '-m', 'm1', '--apply']);
    const gc = mockExecute.mock.calls.findIndex(([c]) => c.functionName === 'repository_gc');
    expect(info.mock.invocationCallOrder[starts()]).toBeLessThan(
      mockExecute.mock.invocationCallOrder[gc]
    );
  });

  it.each([
    ['a comma', 'tier,1'],
    ['an at sign', 'tier@1'],
  ])(
    'refuses a datastore name with %s, which the candidate list cannot carry',
    async (_n, name) => {
      mockGetCurrent.mockResolvedValue({
        resources: {
          repositories: {
            app: { placement: { datastore: name } },
            [ORPHAN_GUID]: { placement: { datastore: name } },
          },
        },
      });
      mockExecute.mockImplementation(({ functionName, datastore }) =>
        Promise.resolve({
          success: true,
          stdout:
            functionName === 'repository_list' && datastore === `/mnt/rediacc-ds/${name}`
              ? JSON.stringify([{ name: ORPHAN_GUID, mounted: false }])
              : JSON.stringify([]),
        })
      );

      await expect(run(['gc', '-m', 'm1', '--apply'])).rejects.toThrow('datastorePathUnsupported');
      expect(mockExecute.mock.calls.some((c) => c[0].functionName === 'repository_gc')).toBe(false);
    }
  );

  it('control: a datastore path without either character is sent', async () => {
    await run(['gc', '-m', 'm1', '--apply']);

    expect(mockExecute.mock.calls.some((c) => c[0].functionName === 'repository_gc')).toBe(true);
  });

  it('fsck is one repository_fsck job naming each recorded mount, and lists nothing else', async () => {
    await run(['admin', 'fsck', '-m', 'm1']);

    const fsck = mockExecute.mock.calls.filter((c) => c[0].functionName === 'repository_fsck');
    expect(fsck).toHaveLength(1);
    expect(fsck[0][0].params).toEqual({ datastores: NAMED_MOUNT });
    expect(listedDatastores()).toEqual([]);
  });

  it('fsck names no extra datastore when nothing is placed on a named one', async () => {
    mockGetCurrent.mockResolvedValue({ resources: { repositories: { app: {} } } });

    await run(['admin', 'fsck', '-m', 'm1']);

    const fsck = mockExecute.mock.calls.find((c) => c[0].functionName === 'repository_fsck');
    expect(fsck?.[0].params).toEqual({});
  });
});

describe('a config without an app', () => {
  it('gc says that nothing was compared, and does not call the machine clean', async () => {
    const holds = (guids: string[]) =>
      mockExecute.mockResolvedValue({
        success: true,
        stdout: JSON.stringify(guids.map((name) => ({ name, mounted: false }))),
      });
    mockGetCurrent.mockResolvedValue({ resources: {} });
    mockListRepositories.mockResolvedValue([]);
    holds([ORPHAN_GUID]);
    await expect(run(['gc', '-m', 'm1'])).rejects.toThrow(
      'nothingCompared:{"machine":"m1","count":1}'
    );
    // Control: an empty machine has nothing to compare, and is clean.
    holds([]);
    await run(['gc', '-m', 'm1']);
  });
});

describe('repo gc on a machine that gives no list', () => {
  const unanswered = (mounts: (string | undefined)[]) =>
    mockExecute.mockImplementation(({ datastore }) =>
      Promise.resolve(
        mounts.includes(datastore)
          ? { success: false, error: 'gone' }
          : { success: true, stdout: '[]' }
      )
    );
  const said = async (attachedTo: string) => {
    const { outputService } = await import('../../services/core/output.js');
    mockGetCurrent.mockResolvedValue({
      resources: { repositories: { app: { placement: { datastore: 'tier1' } } } },
      state: { datastores: { tier1: { attachedTo } } },
    });
    mockListRepositories.mockResolvedValue([
      { name: 'app:latest', config: { repositoryGuid: 'g', placement: { datastore: 'tier1' } } },
    ]);
    process.exitCode = 0;
    await run(['gc', '-m', 'm1']);
    const code = process.exitCode;
    process.exitCode = 0;
    return {
      code,
      warned: vi.mocked(outputService.warn).mock.calls.join(),
      clean: vi.mocked(outputService.success).mock.calls.length > 0,
    };
  };

  it.each([
    ['its default datastore', undefined, 'gc.defaultDatastore'],
    ['a datastore of its own', NAMED_MOUNT, NAMED_MOUNT],
  ])('does not call it clean without %s', async (_what, mount, name) => {
    unanswered([mount]);
    const { code, warned, clean } = await said('m1');
    expect(warned).toContain('gc.notLookedAt');
    expect(warned).toContain(name);
    expect([code, clean]).toEqual([1, false]);
  });

  it('a datastore of another machine is no part of it', async () => {
    unanswered([NAMED_MOUNT]);
    expect(await said('m2')).toEqual({ code: 0, warned: '', clean: true });
  });
});
