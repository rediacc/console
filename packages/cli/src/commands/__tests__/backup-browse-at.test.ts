import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${JSON.stringify(params)}` : key,
}));

const mockAccountServerFetch = vi.hoisted(() => vi.fn());
vi.mock('../../services/account/account-client.js', () => ({
  accountServerFetch: mockAccountServerFetch,
}));

const mockPick = vi.hoisted(() => vi.fn());
vi.mock('../../services/backup/backup-store-pick.js', async () => ({
  ...(await vi.importActual<object>('../../services/backup/backup-store-pick.js')),
  pickStores: mockPick,
}));
// The failure the executor would render (it exits the process in agent mode); the fallback renders only the one that ends the run.
const mockRenderFailure = vi.hoisted(() => vi.fn());
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: mockRenderFailure,
}));

const mockExecuteRepoFunction = vi.hoisted(() => vi.fn());
vi.mock('../../utils/repo-executor.js', () => ({
  executeRepoFunction: mockExecuteRepoFunction,
}));

const mockResolveRepoRef = vi.hoisted(() => vi.fn());
const mockResolveRepoRefLocal = vi.hoisted(() => vi.fn());
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: mockResolveRepoRef,
}));
vi.mock('../../utils/repo-ref-local.js', () => ({ resolveRepoRefLocal: mockResolveRepoRefLocal }));

vi.mock('../../services/backup/backup-runs-state.js', () => ({
  recordBackupRun: vi.fn(),
}));

const mockGetRepository = vi.hoisted(() => vi.fn());
vi.mock('../../services/config/config-resources.js', () => ({
  configService: { getRepository: mockGetRepository, listRepositories: async () => [] },
}));

/** Finds the snapshot in one store; `mockRestoreResolver` is what the command asked for. */
const mockFind = vi.hoisted(() => vi.fn());
const mockRestoreResolver = vi.hoisted(() => vi.fn());
vi.mock('../backup-restore-chunk.js', () => ({ restoreResolver: mockRestoreResolver }));

const mockPrint = vi.hoisted(() => vi.fn());
const mockWarn = vi.hoisted(() => vi.fn());
const mockInfo = vi.hoisted(() => vi.fn());
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: mockInfo,
    success: vi.fn(),
    warn: mockWarn,
    error: vi.fn(),
    print: mockPrint,
    format: (rows: unknown) => JSON.stringify(rows),
  },
}));

vi.mock('../../utils/guid-resolver.js', () => ({
  loadGuidMap: () => Promise.resolve({}),
  createGuidResolver: () => (guid: string) => guid,
}));

vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    getOutputFormat: () => 'table',
    handleError: (e: unknown) => {
      throw e;
    },
  };
});

const { registerBackupStorageCommands } = await import('../backup-storage.js');
const { ValidationError } = await import('../../utils/errors.js');
const { renderBrowseListing } = await import('../backup-storage-browse.js');

type BrowseOptions = {
  job?: { verb: string; steps: { name: string; params: Record<string, string> }[] };
};

/** The executor answers with `result`; a success then runs the job's render step, as the ticket would. */
function answer(result: { success: boolean; exitCode: number; stdout: string }): void {
  mockExecuteRepoFunction.mockImplementation(
    async (
      _fn: string,
      _repo: string,
      _machine: string,
      _params: unknown,
      options: BrowseOptions
    ) => {
      const step = options.job?.steps[0];
      if (result.success && step?.name === 'renderBackupBrowse') {
        await renderBrowseListing(result.stdout, {
          repo: step.params.repo,
          snapshot: step.params.snapshot,
          limit: step.params.limit,
        });
      }
      return result;
    }
  );
}

async function run(argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  const backup = program.command('backup');
  registerBackupStorageCommands(backup);
  await program.parseAsync(['node', 'rdc', 'backup', ...argv]);
}

const SNAPSHOT = '20260815T000000Z-0011223344556677';
// Browse reads a stored listing, so it asks for the nearest indexed snapshot (D-listing).

const listingStdout = JSON.stringify({
  source: 'snapshot',
  entries: [
    { path: '/app', type: 'dir', size: 0, modTime: '2026-08-16T06:36:28Z' },
    { path: '/readme.txt', type: 'file', size: 12, modTime: '2026-08-16T06:36:28Z' },
  ],
  truncated: false,
  totalSize: 12,
});

beforeEach(() => {
  vi.clearAllMocks();
  mockResolveRepoRef.mockResolvedValue({ repoKey: 'shop', machineName: 'm1' });
  mockGetRepository.mockResolvedValue({
    repositoryGuid: 'repo-guid',
    grandGuid: undefined,
    credential: 'secret',
  });
  mockFind.mockResolvedValue(SNAPSHOT);
  mockRestoreResolver.mockResolvedValue(mockFind);
  mockPick.mockImplementation((_lineage: string, from?: string) =>
    Promise.resolve({ stores: [from ?? 'home'], explicit: from !== undefined })
  );
  answer({ success: true, exitCode: 0, stdout: listingStdout });
});

afterEach(() => {
  process.exitCode = 0;
});

describe('backup browse without --at (regression control)', () => {
  it('runs backup_browse exactly as before and never touches the repo record or the server', async () => {
    await run(['browse', 'shop']);

    expect(mockExecuteRepoFunction).toHaveBeenCalledTimes(1);
    const [fn, repoKey, machine, params, options] = mockExecuteRepoFunction.mock.calls[0];
    expect(fn).toBe('backup_browse');
    expect(repoKey).toBe('shop');
    expect(machine).toBe('m1');
    expect(Object.keys(params).sort((a, b) => Number(a > b) - Number(a < b))).toEqual([
      'depth',
      'limit',
      'path',
    ]);
    expect(params.path).toBe('');
    expect(options).toMatchObject({ debug: undefined, captureOutput: true });
    // The listing print is the job's step, carrying no snapshot for a browse of the live image.
    expect(options.job).toEqual({
      verb: 'backup browse',
      steps: [
        {
          name: 'renderBackupBrowse',
          on: 'success',
          needsOutput: true,
          params: { repo: 'shop', snapshot: '', limit: expect.any(String) },
        },
      ],
    });
    expect(mockGetRepository).not.toHaveBeenCalled();
    expect(mockAccountServerFetch).not.toHaveBeenCalled();
    expect(mockRestoreResolver).not.toHaveBeenCalled();
  });
});

describe('backup browse failure', () => {
  it.each([
    ['without --at', ['browse', 'shop']],
    ['with --at', ['browse', 'shop', '--at', SNAPSHOT]],
  ])('returns after the executor rendered the failure %s, adding nothing', async (_label, argv) => {
    // The real executor renders the failure and sets the exit code; the action must leave it as set.
    mockExecuteRepoFunction.mockImplementation(() => {
      process.exitCode = 3;
      return Promise.resolve({ success: false, exitCode: 3, stdout: '' });
    });

    await expect(run(argv)).resolves.toBeUndefined();

    expect(process.exitCode).toBe(3);
    expect(mockPrint).not.toHaveBeenCalled();
    expect(mockWarn).not.toHaveBeenCalled();
  });
});

describe('backup browse as a job', () => {
  it('returns the ticket without printing or failing when the job outlives the attach window', async () => {
    mockExecuteRepoFunction.mockResolvedValue({ success: true, exitCode: 0, state: 'running' });

    await run(['browse', 'shop']);

    expect(mockPrint).not.toHaveBeenCalled();
    expect(mockWarn).not.toHaveBeenCalled();
    expect(process.exitCode).not.toBe(18);
  });
});

describe('backup browse --at', () => {
  it('dispatches backup_browse_at with a snapshot id as given', async () => {
    await run(['browse', 'shop', '--at', SNAPSHOT, '--path', '/app']);

    expect(mockRestoreResolver).toHaveBeenCalledWith({
      named: { key: 'shop', guid: 'repo-guid', lineage: 'repo-guid', command: 'browse' },
      at: SNAPSHOT,
      anyStream: false,
      store: undefined,
      indexed: true,
    });
    expect(mockExecuteRepoFunction).toHaveBeenCalledTimes(1);
    const [fn, repoKey, machine, params, options] = mockExecuteRepoFunction.mock.calls[0];
    expect(fn).toBe('backup_browse_at');
    expect(repoKey).toBe('shop');
    expect(machine).toBe('m1');
    expect(params).toMatchObject({ lineage: 'repo-guid', at: SNAPSHOT, path: '/app' });
    expect(options).toMatchObject({ debug: undefined, captureOutput: true });
    expect(options.job.verb).toBe('backup browse');
    expect(options.job.steps[0]).toMatchObject({
      name: 'renderBackupBrowse',
      params: { repo: 'shop', snapshot: SNAPSHOT },
    });
  });

  it('names the app a restored one came from, whose key its first listings have', async () => {
    const restored = { from: 'source-guid', at: '2026-12-25T00:00:00Z' };
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-guid', credential: 'x', restored });
    await run(['browse', 'shop', '--at', SNAPSHOT]);
    expect(mockExecuteRepoFunction.mock.calls[0][3]).toMatchObject({
      lineage: 'repo-guid',
      source_lineage: 'source-guid',
    });
  });

  it('uses the grand GUID as the lineage for a fork', async () => {
    mockGetRepository.mockResolvedValue({
      repositoryGuid: 'fork-guid',
      grandGuid: 'grand-guid',
      credential: 'secret',
    });
    await run(['browse', 'shop', '--at', SNAPSHOT]);

    expect(mockRestoreResolver).toHaveBeenCalledWith({
      named: { key: 'shop', guid: 'fork-guid', lineage: 'grand-guid', command: 'browse' },
      at: SNAPSHOT,
      anyStream: false,
      store: undefined,
      indexed: true,
    });
    expect(mockExecuteRepoFunction.mock.calls[0][3]).toMatchObject({
      lineage: 'grand-guid',
    });
  });

  it('dispatches the snapshot id a time resolves to', async () => {
    await run(['browse', 'shop', '--at', '2026-08-16T00:00:00Z']);

    expect(mockRestoreResolver).toHaveBeenCalledWith({
      named: {
        key: 'shop',
        guid: 'repo-guid',
        lineage: 'repo-guid',
        machine: 'm1',
        command: 'browse',
      },
      at: '2026-08-16T00:00:00Z',
      anyStream: false,
      store: undefined,
      indexed: true,
    });
    expect(mockExecuteRepoFunction.mock.calls[0][3]).toMatchObject({ at: SNAPSHOT });
  });

  it('refuses a repo with no credential and executes nothing', async () => {
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-guid' });

    await expect(run(['browse', 'shop', '--at', SNAPSHOT])).rejects.toBeInstanceOf(ValidationError);
    expect(mockExecuteRepoFunction).not.toHaveBeenCalled();
  });

  it('turns exit 18 into a warning and exit code 18, printing nothing', async () => {
    answer({ success: false, exitCode: 18, stdout: '' });

    await run(['browse', 'shop', '--at', SNAPSHOT]);

    expect(mockWarn).toHaveBeenCalledTimes(1);
    expect(mockWarn.mock.calls[0][0]).toContain('commands.backup.browse.noListing');
    expect(process.exitCode).toBe(18);
    expect(mockPrint).not.toHaveBeenCalled();
  });

  it('renders the listing rows on success', async () => {
    await run(['browse', 'shop', '--at', SNAPSHOT]);

    expect(mockPrint).toHaveBeenCalledTimes(1);
    const rows = JSON.parse(mockPrint.mock.calls[0][0] as string);
    expect(rows.map((r: { name: string }) => r.name)).toEqual(['/app', '/readme.txt']);
    expect(mockWarn).not.toHaveBeenCalled();
  });

  it('notes once that a live-mount listing may differ from the stored image, and still renders it', async () => {
    answer({
      success: true,
      exitCode: 0,
      stdout: JSON.stringify({ ...JSON.parse(listingStdout), listingSource: 'live-mount' }),
    });

    await run(['browse', 'shop', '--at', SNAPSHOT]);

    expect(mockWarn).toHaveBeenCalledTimes(1);
    expect(mockWarn.mock.calls[0][0]).toContain('commands.backup.browse.liveMountListing');
    expect(mockWarn.mock.calls[0][0]).toContain(SNAPSHOT);
    expect(mockPrint).toHaveBeenCalledTimes(1);
  });

  it('adds no note for a staged listing', async () => {
    answer({
      success: true,
      exitCode: 0,
      stdout: JSON.stringify({ ...JSON.parse(listingStdout), listingSource: 'staged' }),
    });

    await run(['browse', 'shop', '--at', SNAPSHOT]);

    expect(mockWarn).not.toHaveBeenCalled();
    expect(mockPrint).toHaveBeenCalledTimes(1);
  });
});

describe('backup browse --at store fallback', () => {
  const RANKED = { stores: ['eu-west', 'home'], explicit: false };
  const failed = (error: string) => ({ success: false, exitCode: 1, error, stdout: '' });
  /** The executor answers each backup_browse_at call in turn; the last repeats. */
  function answers(...results: Record<string, unknown>[]): void {
    let i = 0;
    mockExecuteRepoFunction.mockImplementation(() => {
      const result = results[Math.min(i, results.length - 1)];
      i += 1;
      return Promise.resolve(result);
    });
  }
  const stores = () => mockExecuteRepoFunction.mock.calls.map((c) => c[3].store);
  const FALLBACK = `commands.backup.restore.storeFallback ${JSON.stringify({ failed: 'eu-west', next: 'home' })}`;

  it('falls back to the next store on a 5xx and names the store that served', async () => {
    mockPick.mockResolvedValue(RANKED);
    answers(failed('HTTP 502 bad gateway'), { success: true, exitCode: 0, stdout: listingStdout });

    await run(['browse', 'shop', '--at', SNAPSHOT]);

    expect(stores()).toEqual(['eu-west', undefined]);
    expect(mockWarn).toHaveBeenCalledWith(FALLBACK);
    expect(mockInfo).toHaveBeenCalledWith(
      `commands.backup.restore.storeServed ${JSON.stringify({ store: 'home' })}`
    );
    expect(mockRenderFailure).not.toHaveBeenCalled();
    // Every attempt defers its failure, or the first would have exited the process.
    expect(mockExecuteRepoFunction.mock.calls.every((c) => c[4].failureIsAnswer === true)).toBe(
      true
    );
  });

  it('renders the last store failure when every store is unreachable, and prints no listing', async () => {
    mockPick.mockResolvedValue(RANKED);
    answers(failed('HTTP 502 bad gateway'), failed('connect ECONNREFUSED 10.0.0.1:443'));

    await run(['browse', 'shop', '--at', SNAPSHOT]);

    expect(stores()).toEqual(['eu-west', undefined]);
    expect(mockWarn).toHaveBeenCalledWith(FALLBACK);
    expect(mockRenderFailure).toHaveBeenCalledTimes(1);
    expect(mockRenderFailure.mock.calls[0][0]).toMatchObject({
      error: 'connect ECONNREFUSED 10.0.0.1:443',
    });
    expect(mockPrint).not.toHaveBeenCalled();
  });

  it('does not fall back when the snapshot is missing, and renders that failure', async () => {
    mockPick.mockResolvedValue(RANKED);
    answers(failed('snapshot snap-1 not found in the manifest index'));

    await run(['browse', 'shop', '--at', SNAPSHOT]);

    expect(stores()).toEqual(['eu-west']);
    expect(mockWarn).not.toHaveBeenCalled();
    expect(mockRenderFailure).toHaveBeenCalledTimes(1);
  });

  it('never falls back from an explicit --from, even on a 5xx', async () => {
    answers(failed('HTTP 503 service unavailable'));

    await run(['browse', 'shop', '--at', SNAPSHOT, '--from', 'eu-west']);

    expect(stores()).toEqual(['eu-west']);
    expect(mockWarn).not.toHaveBeenCalled();
    expect(mockRenderFailure).toHaveBeenCalledTimes(1);
  });
});

describe('backup browse --at resolves the time inside each store (item #acd03b8a)', () => {
  const AT = '2026-08-16T00:00:00Z';
  const RANKED = { stores: ['eu-west', 'home'], explicit: false };
  const IN_STORE: Record<string, string> = { 'eu-west': 'snap-eu', home: 'snap-home' };
  const resolvedIn = () => mockFind.mock.calls.map((c) => c[0]);
  const browsed = () => mockExecuteRepoFunction.mock.calls.map((c) => [c[3].store, c[3].at]);

  beforeEach(() => {
    mockFind.mockImplementation((store: string) => Promise.resolve(IN_STORE[store]));
  });

  it('with --from, resolves inside that store only', async () => {
    await run(['browse', 'shop', '--at', AT, '--from', 'eu-west']);

    expect(resolvedIn()).toEqual(['eu-west']);
    expect(browsed()).toEqual([['eu-west', 'snap-eu']]);
  });

  it('on a fallback, resolves the time again inside the next store', async () => {
    mockPick.mockResolvedValue(RANKED);
    let i = 0;
    mockExecuteRepoFunction.mockImplementation(() =>
      Promise.resolve(
        i++ === 0
          ? { success: false, exitCode: 1, error: 'HTTP 502 bad gateway', stdout: '' }
          : { success: true, exitCode: 0, stdout: listingStdout }
      )
    );

    await run(['browse', 'shop', '--at', AT]);

    expect(resolvedIn()).toEqual(['eu-west', 'home']);
    expect(browsed()).toEqual([
      ['eu-west', 'snap-eu'],
      [undefined, 'snap-home'],
    ]);
  });

  it('passes over a store holding no snapshot at that time, without a fallback warning', async () => {
    mockPick.mockResolvedValue(RANKED);
    mockFind.mockImplementation((store: string) =>
      store === 'eu-west'
        ? Promise.reject(new ValidationError('no snapshot at or before'))
        : Promise.resolve('snap-home')
    );

    await run(['browse', 'shop', '--at', AT]);

    expect(browsed()).toEqual([[undefined, 'snap-home']]);
    expect(mockWarn).not.toHaveBeenCalled();
  });

  it('throws the refusal of an explicit --from store that holds none, browsing nothing', async () => {
    mockFind.mockRejectedValue(new ValidationError('no snapshot at or before'));

    await expect(run(['browse', 'shop', '--at', AT, '--from', 'eu-west'])).rejects.toBeInstanceOf(
      ValidationError
    );
    expect(mockExecuteRepoFunction).not.toHaveBeenCalled();
  });
});
