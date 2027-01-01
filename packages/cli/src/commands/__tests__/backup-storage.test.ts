import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// What an agent is refused is in backup-taken-away.test.ts.
vi.mock('../../services/policy/lineage-owner.js', () => ({ assertAgentMayTakeBackups: vi.fn() }));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key} ${JSON.stringify(params)}` : key,
}));

const mockAccountServerFetch = vi.hoisted(() => vi.fn());
// These verbs read the hosted backup plane, which needs a login (PLAN-free-license R13); a logged-in operator is the case under test.
const mockOwners = vi.hoisted(() => vi.fn());
const mockElsewhere = vi.hoisted(() => vi.fn());
const mockOwnerOf = vi.hoisted(() => vi.fn());
vi.mock('../../services/backup/backup-lines.js', () => ({
  ownersByStream: mockOwners,
  backupsElsewhere: mockElsewhere,
  ownerOfSnapshot: mockOwnerOf,
  SNAPSHOT_ID: /^\d{8}T\d{6}Z-[0-9a-f]{16}$/,
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({
    kind: 'ready',
    token: { token: 't' },
    serverUrl: 'https://acct.example',
  }),
  getSubscriptionServerUrl: () => 'https://acct.example',
}));
vi.mock('../../services/account/account-client.js', () => ({
  accountServerFetch: mockAccountServerFetch,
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

const mockRecordBackupRun = vi.hoisted(() => vi.fn());
vi.mock('../../services/backup/backup-runs-state.js', () => ({
  recordBackupRun: mockRecordBackupRun,
}));

const mockGetRepository = vi.hoisted(() => vi.fn());
const mockGetCurrent = vi.hoisted(() => vi.fn());
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getRepository: mockGetRepository,
    getCurrent: mockGetCurrent,
    listRepositories: () => Promise.resolve([]),
  },
}));

const mockPrint = vi.hoisted(() => vi.fn());
const mockInfo = vi.hoisted(() => vi.fn());
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: mockInfo,
    success: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    print: mockPrint,
    // real-ish format: join a marker so assertions can read rows back
    format: (rows: unknown) => JSON.stringify(rows),
  },
}));

vi.mock('../../utils/guid-resolver.js', () => ({
  loadGuidMap: () => Promise.resolve({}),
  createGuidResolver: () => (guid: string) => (guid === 'lin-1' ? 'shop' : guid),
}));

const outputFormat = vi.hoisted(() => ({ value: 'table' }));

vi.mock('../../utils/errors.js', async () => {
  const actual =
    await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js');
  return {
    ...actual,
    getOutputFormat: () => outputFormat.value,
    handleError: (e: unknown) => {
      throw e;
    },
  };
});

const mockRenderFailure = vi.hoisted(() => vi.fn());
vi.mock('../../utils/local-execution-failures.js', () => ({
  renderLocalExecutionFailure: mockRenderFailure,
}));

const { outputService } = await import('../../services/core/output.js');
const { registerBackupStorageCommands } = await import('../backup-storage.js');

async function run(argv: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  const backup = program.command('backup');
  registerBackupStorageCommands(backup);
  await program.parseAsync(['node', 'rdc', 'backup', ...argv]);
}

beforeEach(() => {
  vi.clearAllMocks();
  outputFormat.value = 'table';
});

afterEach(() => {
  process.exitCode = 0;
});

describe('backup usage', () => {
  it('fetches usage through the account tunnel and renders per-lineage rows', async () => {
    mockAccountServerFetch.mockResolvedValue({
      subscriptionId: 's1',
      storedBytes: 1024,
      chunkCount: 3,
      usageAdjustment: 0,
      leasedBytes: 0,
      activeLeases: 0,
      usedBytes: 1024,
      quotaBytes: 10 * 1024 ** 3,
      overLimit: false,
      retentionStartedAt: null,
      lineages: [
        {
          lineageGuid: 'lin-1',
          storedBytes: 1024,
          chunkCount: 3,
          logicalBytes: 2048,
          updatedAt: '2026-08-14T10:00:00.000Z',
        },
      ],
    });

    await run(['usage']);

    expect(mockAccountServerFetch).toHaveBeenCalledWith('/account/api/v1/backups/usage');
    // The rendered table (format() -> JSON here) resolves the lineage GUID to a name.
    const printed = mockPrint.mock.calls.map((c) => String(c[0])).join('\n');
    expect(printed).toContain('shop');
    expect(printed).toContain('lin-1');
    expect(mockInfo.mock.calls.join()).not.toContain('was deleted on');
  });

  it('says of whom the repository is deleted, and how to see what is left', async () => {
    const past = '2026-12-01T00:00:00.000Z';
    const lineage = (lineageGuid: string, orphanedAt: string | null) => ({
      ...{ lineageGuid, orphanedAt, storedBytes: 1, liveBytes: 1, waitingBytes: 0 },
      ...{ chunkCount: 1, logicalBytes: 1, updatedAt: past },
    });
    mockAccountServerFetch.mockResolvedValue({
      ...{ usedBytes: 1, quotaBytes: 9, liveBytes: 1, leasedBytes: 0, chunkCount: 1 },
      ...{ waitingBytes: 0, waitingChunks: 0, churnCapBytes: 0 },
      // In two stores, not in the config, waiting out its days, and alive.
      lineages: [
        ...[lineage('lin-1', past), lineage('lin-1', past), lineage('gone', past)],
        ...[lineage('later', '2999-01-01T00:00:00.000Z'), lineage('alive', null)],
      ],
    });
    await run(['usage']);
    const said = mockInfo.mock.calls
      .map((c) => String(c[0]))
      .filter((l) => / was deleted on /.test(l));
    expect(said).toEqual([
      expect.stringMatching(/^"shop" was deleted on 2026-12-01.*rdc backup purge shop --dry-run$/),
      expect.stringMatching(
        /lineage gone was deleted on .*rdc backup purge --lineage gone --dry-run$/
      ),
    ]);
  });
});

describe('backup verify', () => {
  beforeEach(() => {
    mockResolveRepoRef.mockResolvedValue({ repoKey: 'shop', machineName: 'm1', tag: 'latest' });
  });

  /** The step plan the verify job carries (PLAN-detached-jobs J4): its records and the verdict print run once the job is seen finished. */
  const plannedSteps = (call: unknown[]) =>
    (call[4] as { job: { steps: { name: string; params: Record<string, unknown> }[] } }).job.steps;

  it('maps --deep to level=full and plans the verdict and a verified run on the job ticket', async () => {
    mockExecuteRepoFunction.mockResolvedValue({ success: true });
    await run(['verify', 'shop', '--deep']);

    const call = mockExecuteRepoFunction.mock.calls[0];
    expect(call[0]).toBe('backup_verify');
    expect(call[3]).toEqual({ level: 'full' });
    const steps = plannedSteps(call);
    expect(steps.map((s) => s.name)).toEqual([
      'reportVerifyVerdict',
      'recordVerifyVerdict',
      'recordVerifyVerdictFailed',
    ]);
    // The recorded status comes from renet's verdict at step time, so no literal status rides the plan.
    expect(steps[1].params).toEqual({ repo: 'shop' });
    // Nothing is recorded or printed outside the job's steps.
    expect(mockRecordBackupRun).not.toHaveBeenCalled();
    expect(mockPrint).not.toHaveBeenCalled();
    expect(process.exitCode).not.toBe(1);
  });

  it('defaults to level=spot and renders a mismatch after the records, printing nothing on stdout', async () => {
    const failed = {
      success: false,
      exitCode: 1,
      error: 'verification found problems (see records above)',
      stdout: '{"status":"mismatch"}\n',
    };
    mockRenderFailure.mockImplementation(() => {
      process.exitCode = 1;
    });
    mockExecuteRepoFunction.mockResolvedValue(failed);
    const stderrWrite = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    try {
      await run(['verify', 'shop']);

      expect(mockPrint).not.toHaveBeenCalled();
      // The record "see records above" refers to reaches the operator, before the failure rendering.
      expect(stderrWrite.mock.calls.map((c) => String(c[0])).join('')).toContain(
        '"status":"mismatch"'
      );
      expect(mockRenderFailure).toHaveBeenCalledWith(failed, failed.error);
      expect(stderrWrite.mock.invocationCallOrder[0]).toBeLessThan(
        mockRenderFailure.mock.invocationCallOrder[0]
      );
    } finally {
      stderrWrite.mockRestore();
    }

    const call = mockExecuteRepoFunction.mock.calls[0];
    expect(call[3]).toEqual({ level: 'spot' });
    expect((call[4] as { failureIsAnswer?: boolean }).failureIsAnswer).toBe(true);
    expect(plannedSteps(call)[2].params).toEqual({ repo: 'shop' });
    expect(process.exitCode).toBe(1);
  });

  it('refuses --deep with --store by name, before any work', async () => {
    await expect(run(['verify', 'shop', '--deep', '--store'])).rejects.toThrow(
      'commands.backup.verify.deepStoreExclusive'
    );
    expect(mockExecuteRepoFunction).not.toHaveBeenCalled();
    expect(mockAccountServerFetch).not.toHaveBeenCalled();
  });
});

describe('backup manifests', () => {
  beforeEach(() => void mockElsewhere.mockReset().mockResolvedValue([]));

  it('a restored app: the listing says that there are earlier backups in another lineage, and how to get them', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop2:latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'app2' });
    mockAccountServerFetch.mockResolvedValue({ manifests: [] });
    const newest = '20261212T020000Z-aaaaaaaaaaaaaaaa';
    mockElsewhere.mockResolvedValue([
      { machine: 'web', machineName: 'web', isEarly: true, newest },
    ]);
    const { outputService } = await import('../../services/core/output.js');
    await run(['manifests', 'shop2']);
    expect(mockElsewhere).toHaveBeenCalledWith('app2', 'app2');
    expect(outputService.info).toHaveBeenCalledWith(
      expect.stringMatching(
        /"shop2" has more backups.*earlier.*20261212T020000Z-a+\..*rdc backup restore shop2@web -m <machine> --as <name> --at <time>/
      )
    );
  });

  it('scopes to a repo lineage when a ref is given', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({ manifests: [] });

    await run(['manifests', 'shop']);

    expect(mockAccountServerFetch).toHaveBeenCalledWith(
      '/account/api/v1/backups/manifests?lineage=lin-1'
    );
  });

  it('lists all lineages when no ref is given', async () => {
    mockAccountServerFetch.mockResolvedValue({ manifests: [] });
    await run(['manifests']);
    expect(mockAccountServerFetch).toHaveBeenCalledWith('/account/api/v1/backups/manifests');
  });

  const entry = (over: Record<string, unknown>) => ({
    snapshotId: 'snap-aaaaaaaaaaaa',
    lineageGuid: 'lin-1',
    streamId: 's-1',
    cellSizeBytes: 1048576,
    totalBytes: 2147483648,
    addedBytes: 1048576,
    addedChunkCount: 3,
    createdAt: '2026-10-01T10:00:00.000Z',
    ...over,
  });

  const FORK = {
    ...{ repository: 'shop:test', repositoryGuid: 'fork-1', machine: 'm1', machineId: 'code-1' },
    ...{ isFork: true, isOldPlace: false },
  };
  const OLD = { ...FORK, repository: 'shop', machine: 'm0', isFork: false, isOldPlace: true };
  const listed = { manifests: [entry({}), entry({ streamId: 's-2' }), entry({ streamId: 's-3' })] };

  it('says of each snapshot which repository and machine it came from', async () => {
    mockAccountServerFetch.mockResolvedValue(listed);
    mockOwners.mockResolvedValue(
      new Map([
        ['s-1', FORK],
        ['s-2', OLD],
      ])
    );
    await run(['manifests']);
    const rows = JSON.parse(mockPrint.mock.calls[0]?.[0] as string) as Record<string, string>[];
    expect(rows.map((r) => [r.repo, r.machine])).toEqual([
      ['shop:test', 'm1'],
      ['shop', 'm0 (not its place now)'],
      [expect.any(String), '-'],
    ]);
  });

  it('says so when the account server does not tell', async () => {
    mockAccountServerFetch.mockResolvedValue(listed);
    mockOwners.mockResolvedValue(undefined);
    await run(['manifests']);
    expect(outputService.warn).toHaveBeenCalledWith('commands.backup.manifests.ownersUnknown');
  });

  it('renders newest first with repo name, short parent, humanized sizes and index', async () => {
    mockAccountServerFetch.mockResolvedValue({
      manifests: [
        entry({
          snapshotId: '20261001T100000Z-aaaaaaaabbbbbbbb',
          createdAt: '2026-10-01T10:00:00Z',
        }),
        entry({
          snapshotId: '20261002T100000Z-ccccccccdddddddd',
          lineageGuid: 'lin-9',
          parentSnapshotId: '20261001T100000Z-aaaaaaaabbbbbbbb',
          hasIndex: true,
          createdAt: '2026-10-02T10:00:00Z',
        }),
      ],
    });
    await run(['manifests']);
    const rows = JSON.parse(mockPrint.mock.calls[0]?.[0] as string);
    expect(rows.map((r: { id: string }) => r.id)).toEqual(['cccccccc', 'aaaaaaaa']);
    expect(rows[0]).toMatchObject({
      repo: 'lin-9'.slice(0, 8),
      parent: 'aaaaaaaa',
      snapshot: '2026-10-02 10:00:00',
      index: 'yes',
      added: '1M / 3',
    });
    expect(rows[1]).toMatchObject({ repo: 'shop', parent: '-', index: 'no', total: '2G' });
  });

  it('orders mixed fractional and whole-second timestamps by time', async () => {
    mockAccountServerFetch.mockResolvedValue({
      manifests: [
        entry({ snapshotId: 'a-aaaaaaaa', createdAt: '2026-10-01T10:00:00.500Z' }),
        entry({ snapshotId: 'b-bbbbbbbb', createdAt: '2026-10-01T10:00:00Z' }),
        entry({ snapshotId: 'c-cccccccc', createdAt: '2026-10-01T10:00:01Z' }),
      ],
    });
    await run(['manifests']);
    const rows = JSON.parse(mockPrint.mock.calls[0]?.[0] as string);
    expect(rows.map((r: { id: string }) => r.id)).toEqual(['cccccccc', 'aaaaaaaa', 'bbbbbbbb']);
  });

  it('places a manifest with an unparseable createdAt last instead of scrambling the order', async () => {
    mockAccountServerFetch.mockResolvedValue({
      manifests: [
        entry({ snapshotId: 'a-aaaaaaaa', createdAt: 'x' }),
        entry({ snapshotId: 'b-bbbbbbbb', createdAt: '2026-10-01T10:00:00Z' }),
        entry({ snapshotId: 'c-cccccccc', createdAt: '2026-10-02T10:00:00Z' }),
      ],
    });
    await run(['manifests']);
    const rows = JSON.parse(mockPrint.mock.calls[0]?.[0] as string);
    expect(rows.map((r: { id: string }) => r.id)).toEqual(['cccccccc', 'bbbbbbbb', 'aaaaaaaa']);
  });

  it('json keeps every wire field, adds repo (full GUID never truncated, null when unknown) and sorts newest first', async () => {
    outputFormat.value = 'json';
    mockAccountServerFetch.mockResolvedValue({
      truncated: false,
      manifests: [
        entry({ snapshotId: 'old-1', createdAt: '2026-10-01T10:00:00Z' }),
        entry({
          snapshotId: 'new-2',
          lineageGuid: 'lineage-unknown-0123456789',
          createdAt: '2026-10-02T10:00:00Z',
        }),
      ],
    });
    await run(['manifests']);
    const [payload, format] = mockPrint.mock.calls[0] as [Record<string, unknown>, string];
    expect(format).toBe('json');
    expect(payload.truncated).toBe(false);
    const manifests = payload.manifests as Record<string, unknown>[];
    expect(manifests.map((m) => m.snapshotId)).toEqual(['new-2', 'old-1']);
    expect(manifests[0]).toMatchObject({ repo: null, lineageGuid: 'lineage-unknown-0123456789' });
    expect(manifests[1]).toMatchObject({ repo: 'shop', streamId: 's-1', totalBytes: 2147483648 });
  });
});

/**
 * `backup retention`, the operator's ONLY handle on which snapshots the server
 * DELETES, and it had no behavioural test at all until the testing-surface
 * audit named the gap. `check:ci-retention-knob-parity` compares spellings
 * across four layers; it says nothing about what the command actually sends.
 *
 * The failure mode is silent: a wrong flag-to-field mapping widens what
 * `retentionPolicySweep` deletes, the operator typed a correct command, and the
 * snapshots they asked to keep are gone.
 */
/** The account's answer once the job behind a request is done. */
function doneJob(result: Record<string, unknown>) {
  return { job: { id: 'job-1', status: 'done', error: null, ...result } };
}

describe('backup retention', () => {
  it('shows the policy the SERVER is enforcing, scoped to the lineage', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({
      policies: [],
      ...doneJob({ preview: { policySource: 'default', streams: [] } }),
    });

    await run(['retention', 'shop']);

    // Read back from the server, never printed from local config: what is shown has to be what is enforced, on the surface that decides what is deleted.
    expect(mockAccountServerFetch).toHaveBeenCalledWith(
      '/account/api/v1/backups/retention?lineage=lin-1'
    );
  });

  it('names the effective policy and where it came from (F5)', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    const knobs = {
      keepLast: 3,
      keepHourly: null,
      keepDaily: 7,
      keepWeekly: null,
      keepMonthly: null,
      keepYearly: null,
    };
    mockAccountServerFetch.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('/retention/preview')
          ? doneJob({
              preview: {
                lineageGuid: 'lin-1',
                policySource: 'plan',
                streams: [{ streamId: 's-1', policySource: 'plan', policy: knobs }],
                deleted: [],
                keptSnapshots: 4,
                freedBytes: 0,
                freedChunks: 0,
              },
            })
          : { policies: [] }
      )
    );

    await run(['retention', 'shop']);

    expect(mockAccountServerFetch).toHaveBeenCalledWith(
      '/account/api/v1/backups/retention/preview',
      { method: 'POST', body: { lineageGuid: 'lin-1' } }
    );
    const infos = vi.mocked(outputService.info).mock.calls.map((c) => String(c[0]));
    expect(infos.join('\n')).toContain('commands.backup.retention.effective');
    expect(infos.join('\n')).toContain('commands.backup.retention.source.plan');
    // The per-stream rows carry the same source and the knob counts.
    const printed = mockPrint.mock.calls.map((c) => String(c[0])).join('\n');
    expect(printed).toContain('"stream":"s-1"');
    expect(printed).toContain('"daily":7');
  });

  it('retention preview lists the snapshots the next sweep deletes and the bytes freed (F6)', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue(
      doneJob({
        preview: {
          lineageGuid: 'lin-1',
          policySource: 'default',
          streams: [],
          deleted: [
            { snapshotId: 'snap-old', streamId: 's-1', createdAt: '2026-01-01T00:00:00.000Z' },
          ],
          keptSnapshots: 7,
          freedBytes: 4096,
          freedChunks: 1,
        },
      })
    );

    await run(['retention', 'preview', 'shop']);

    expect(mockAccountServerFetch).toHaveBeenCalledWith(
      '/account/api/v1/backups/retention/preview',
      { method: 'POST', body: { lineageGuid: 'lin-1' } }
    );
    expect(mockPrint.mock.calls.map((c) => String(c[0])).join('\n')).toContain('snap-old');
    const infos = vi.mocked(outputService.info).mock.calls.map((c) => String(c[0]));
    expect(infos.join('\n')).toContain('commands.backup.retention.preview.summary');
  });

  it('set --stream declares the policy for that stream alone (F1)', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({ policies: [] });

    await run(['retention', 'set', 'shop', '--keep-daily', '3', '--stream', 's-1']);

    // accountServerFetch serializes the body itself, so the command passes the object.
    const [, init] = mockAccountServerFetch.mock.calls[0] as [string, { body: unknown }];
    expect(init.body).toEqual({ lineageGuid: 'lin-1', streamId: 's-1', keepDaily: 3 });
  });

  it('clear --stream scopes the delete to that stream', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({ policies: [] });

    await run(['retention', 'clear', 'shop', '--stream', 's-1']);

    expect(mockAccountServerFetch.mock.calls[0][0]).toBe(
      '/account/api/v1/backups/retention?lineage=lin-1&stream=s-1'
    );
  });

  it('set sends the declared knobs by their WIRE names, as numbers', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({ policies: [] });

    await run(['retention', 'set', 'shop', '--keep-last', '7', '--keep-monthly', '12']);

    const [url, init] = mockAccountServerFetch.mock.calls[0] as [
      string,
      { method: string; body: unknown },
    ];
    expect(url).toBe('/account/api/v1/backups/retention');
    expect(init.method).toBe('PUT');
    const body = init.body as Record<string, unknown>;
    // THE DEFECT: a flag mapped to the wrong field, or sent as a STRING. Zod would reject a string, but a mis-mapped field is accepted and silently changes which snapshots survive.
    expect(body).toEqual({ lineageGuid: 'lin-1', keepLast: 7, keepMonthly: 12 });
  });

  it('set says which forks go by the rule too, and nothing for the rule of one stream', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({ policies: [] });
    const tags = {
      latest: { repositoryGuid: 'lin-1' },
      test: { repositoryGuid: 'fork-1', grandGuid: 'lin-1' },
    };
    mockGetCurrent.mockResolvedValue({
      resources: { repositories: { shop: { grand: 'latest', tags } } },
    });
    const said = () => mockInfo.mock.calls.filter(([line]) => String(line).includes('shop:test'));
    mockInfo.mockClear();
    await run(['retention', 'set', 'shop', '--keep-last', '7', '--stream', 'st-1']);
    expect(said()).toHaveLength(0);
    await run(['retention', 'set', 'shop', '--keep-last', '7']);
    expect(said()).toHaveLength(1);
    mockGetCurrent.mockReset();
  });

  it('set --keep-within sends the window as whole seconds', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({ policies: [] });

    await run(['retention', 'set', 'shop', '--keep-within', '24h']);

    const [, init] = mockAccountServerFetch.mock.calls[0] as [string, { body: unknown }];
    expect(init.body).toEqual({ lineageGuid: 'lin-1', keepWithinSeconds: 86_400 });
  });

  it.each(['24', '1x', '0h'])('set --keep-within %s is refused before any call', async (value) => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });

    await expect(run(['retention', 'set', 'shop', '--keep-within', value])).rejects.toThrow(
      'commands.backup.retention.keepWithinInvalid'
    );
    expect(mockAccountServerFetch).not.toHaveBeenCalled();
  });

  const policyRow = (over: Record<string, unknown>) => ({
    lineageGuid: 'lin-1',
    streamId: null,
    keepLast: 3,
    keepHourly: null,
    keepDaily: 7,
    keepWeekly: null,
    keepMonthly: null,
    keepYearly: null,
    keepWithinSeconds: null,
    pendingPolicy: null,
    effectiveAt: null,
    updatedAt: '2026-11-02T00:00:00.000Z',
    ...over,
  });

  it('set says when a change that keeps less takes effect, and shows the policy still in force', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({
      policies: [
        policyRow({
          pendingPolicy: {
            keepLast: 1,
            keepHourly: null,
            keepDaily: 1,
            keepWeekly: null,
            keepMonthly: null,
            keepYearly: null,
            keepWithinSeconds: null,
          },
          effectiveAt: '2026-11-09T08:00:00.000Z',
        }),
      ],
    });

    await run(['retention', 'set', 'shop', '--keep-last', '1', '--keep-daily', '1']);

    // THE DEFECT: an echo that prints the request as if it were in force, while the server keeps the old rule for the delay window.
    const warned = vi
      .mocked(outputService.warn)
      .mock.calls.map((c) => String(c[0]))
      .join('\n');
    expect(warned).toContain('commands.backup.retention.set.pending');
    expect(warned).toContain('2026-11-09 08:00');
    const printed = mockPrint.mock.calls.map((c) => String(c[0])).join('\n');
    expect(printed).toContain('"last":3');
    expect(printed).toContain('"daily":7');
  });

  it('set with nothing waiting does not claim a delay', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({ policies: [policyRow({})] });

    await run(['retention', 'set', 'shop', '--keep-last', '3']);

    expect(vi.mocked(outputService.warn)).not.toHaveBeenCalled();
  });

  it('show lists the window and a waiting change', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('/retention/preview')
          ? doneJob({
              preview: {
                lineageGuid: 'lin-1',
                policySource: 'declared',
                streams: [],
                deleted: [],
                keptSnapshots: 0,
                freedBytes: 0,
                freedChunks: 0,
              },
            })
          : {
              policies: [
                policyRow({
                  keepWithinSeconds: 86_400,
                  pendingPolicy: { clear: true },
                  effectiveAt: '2026-11-09T08:00:00.000Z',
                }),
              ],
            }
      )
    );
    outputFormat.value = 'json';

    await run(['retention', 'shop']);

    const printed = mockPrint.mock.calls.map((c) => JSON.stringify(c[0])).join('\n');
    expect(printed).toContain('keepWithinSeconds');
    expect(printed).toContain('pendingPolicy');
  });

  it('preview names why each kept snapshot stays', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue(
      doneJob({
        preview: {
          lineageGuid: 'lin-1',
          policySource: 'declared',
          streams: [],
          deleted: [
            { snapshotId: 'snap-old', streamId: 's-1', createdAt: '2026-01-01T00:00:00.000Z' },
          ],
          kept: [
            { snapshotId: 'a', streamId: 's-1', createdAt: 'x', reasons: ['within'] },
            { snapshotId: 'b', streamId: 's-1', createdAt: 'x', reasons: ['within', 'hourly'] },
            { snapshotId: 'c', streamId: 's-1', createdAt: 'x', reasons: ['floor'] },
          ],
          keptSnapshots: 3,
          freedBytes: 4096,
          freedChunks: 1,
        },
      })
    );

    await run(['retention', 'preview', 'shop']);

    const infos = vi
      .mocked(outputService.info)
      .mock.calls.map((c) => String(c[0]))
      .join('\n');
    expect(infos).toContain('commands.backup.retention.preview.reasons');
    expect(infos).toContain('within 2');
    expect(infos).toContain('hourly 1');
    expect(infos).toContain('floor 1');
  });

  it('set REFUSES an empty knob set instead of silently clearing the policy', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });

    // The server REPLACES every knob rather than merging, so a knob-less PUT would wipe the policy while reading like a no-op. That is data loss by omission, so it must be refused rather than sent.
    await expect(run(['retention', 'set', 'shop'])).rejects.toThrow();
    expect(mockAccountServerFetch).not.toHaveBeenCalled();
  });

  it('set refuses a non-integer knob rather than coercing it', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });

    await expect(run(['retention', 'set', 'shop', '--keep-last', 'seven'])).rejects.toThrow();
    expect(mockAccountServerFetch).not.toHaveBeenCalled();
  });

  it('clear under a delayed-deletion window says the removal waits, not that it happened', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({
      policies: [
        {
          lineageGuid: 'lin-1',
          streamId: null,
          keepLast: 3,
          keepWithinSeconds: null,
          pendingPolicy: { clear: true },
          effectiveAt: '2026-11-09T08:00:00.000Z',
        },
      ],
    });

    await run(['retention', 'clear', 'shop']);

    const warned = vi
      .mocked(outputService.warn)
      .mock.calls.map((c) => String(c[0]))
      .join('\n');
    expect(warned).toContain('commands.backup.retention.pendingClear');
    expect(warned).toContain('2026-11-09 08:00');
    expect(vi.mocked(outputService.success)).not.toHaveBeenCalled();
  });

  it('clear sends a DELETE scoped to the lineage', async () => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
    mockAccountServerFetch.mockResolvedValue({ policies: [] });

    await run(['retention', 'clear', 'shop']);

    const [url, init] = mockAccountServerFetch.mock.calls[0] as [string, { method: string }];
    // THE DEFECT: an UNSCOPED delete. Without the lineage this clears the policy for a repository the operator did not name.
    expect(url).toBe('/account/api/v1/backups/retention?lineage=lin-1');
    expect(init.method).toBe('DELETE');
  });
});

/**
 * `backup snapshots delete <repo> <id>` (plan F10): the manual delete the quota error's "prune old
 * snapshots" points at. The id is checked against the named repository's history first, so an id
 * from another repository never reaches the delete route.
 */
describe('backup snapshots delete', () => {
  beforeEach(() => {
    mockResolveRepoRefLocal.mockResolvedValue({ repoKey: 'shop', name: 'shop', tag: 'latest' });
    mockGetRepository.mockResolvedValue({ repositoryGuid: 'repo-1', grandGuid: 'lin-1' });
  });
  const remove = (id: string) => run(['snapshots', 'delete', 'shop', id]);

  it('deletes through the account route once the id is one of this repository', async () => {
    mockOwnerOf.mockResolvedValue('own');
    mockAccountServerFetch.mockResolvedValueOnce({ deleted: ['snap-1'] });
    await remove('snap-1');
    expect(mockOwnerOf).toHaveBeenCalledWith({ lineage: 'lin-1', guid: 'repo-1' }, 'snap-1');
    const [url, init] = mockAccountServerFetch.mock.calls[0] as [string, { method: string }];
    expect(url).toBe('/account/api/v1/backups/snapshots/snap-1');
    expect(init.method).toBe('DELETE');
  });

  it.each<[string, unknown, string]>([
    ['not in its history', 'none', 'commands.backup.snapshots.delete.notInRepo'],
    ['of another one', { text: 'shop (a fork) on web', key: 'shop:test' }, 'Nothing was deleted'],
    ['of nobody knows whom', {}, 'Nothing was deleted'],
  ])('refuses an id that is %s, without calling the delete route', async (_name, owner, text) => {
    mockOwnerOf.mockResolvedValue(owner);
    await expect(remove('snap-other')).rejects.toThrow(text);
    expect(mockAccountServerFetch).not.toHaveBeenCalled();
  });

  it('does not read an outage as "not in this repository"', async () => {
    mockOwnerOf.mockRejectedValue(new Error('unavailable'));
    await expect(remove('snap-1')).rejects.toThrow('unavailable');
    expect(mockAccountServerFetch).not.toHaveBeenCalled();
  });
});
