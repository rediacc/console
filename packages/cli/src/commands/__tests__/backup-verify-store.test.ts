import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({ t: (key: string) => key }));

const mockFetch = vi.hoisted(() => vi.fn());
const mockPrint = vi.hoisted(() => vi.fn());
const mockSetExitCode = vi.hoisted(() => vi.fn());
const mockRecord = vi.hoisted(() => vi.fn());
const mockExecute = vi.hoisted(() => vi.fn());

// These verbs read the hosted backup plane, which needs a login (PLAN-free-license R13); a logged-in operator is the case under test.
vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: () => ({
    kind: 'ready',
    token: { token: 't' },
    serverUrl: 'https://acct.example',
  }),
  getSubscriptionServerUrl: () => 'https://acct.example',
}));
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: mockFetch }));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    found: (code: number) => mockSetExitCode(code),
    notChecked: (code: number) => mockSetExitCode(code),
    info: vi.fn(),
    success: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    print: mockPrint,
  },
}));
vi.mock('../../services/core/request-context.js', async () => ({
  ...(await vi.importActual<typeof import('../../services/core/request-context.js')>(
    '../../services/core/request-context.js'
  )),
  setExitCode: mockSetExitCode,
}));
vi.mock('../../services/backup/backup-runs-state.js', () => ({ recordBackupRun: mockRecord }));
vi.mock('../../utils/errors.js', async () => ({
  ...(await vi.importActual<typeof import('../../utils/errors.js')>('../../utils/errors.js')),
  getOutputFormat: () => 'json',
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../utils/repo-executor.js', () => ({ executeRepoFunction: mockExecute }));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: vi.fn().mockResolvedValue({ repoKey: 'shop', machineName: 'm1' }),
}));
vi.mock('../../utils/repo-ref-local.js', () => ({
  resolveRepoRefLocal: vi.fn().mockResolvedValue({ repoKey: 'shop' }),
}));
vi.mock('../backup-storage-browse.js', () => ({
  RENET_NO_LISTING_EXIT: 18,
  resolveLineage: vi.fn().mockResolvedValue('lineage-1'),
  runBrowseAt: vi.fn(),
}));

import { registerBackupStorageCommands } from '../backup-storage.js';

const H = (c: string) => c.repeat(64);

interface Page {
  step: number;
  missing: string[];
  corrupt: string[];
}

/** The account's answer about the verify job: how far it is, and the pages with findings. */
function job(status: string, checked: number, findings: Page[] = [], moreFindings = false) {
  return {
    job: { id: 'job-1', status, error: null, verify: { checked }, findings, moreFindings },
  };
}

async function run(args: string[]) {
  const backup = new Command('backup');
  registerBackupStorageCommands(backup);
  await backup.parseAsync(['verify', ...args], { from: 'user' });
}

describe('backup verify --store', () => {
  beforeEach(() => {
    mockFetch.mockReset();
    mockPrint.mockReset();
    mockSetExitCode.mockReset();
    mockRecord.mockReset();
    mockExecute.mockReset();
  });

  it('starts the job and polls it to the end; a clean store exits 0', async () => {
    mockFetch.mockResolvedValueOnce(job('queued', 0)).mockResolvedValueOnce(job('done', 205));
    await run(['shop', '--store']);

    expect(mockFetch.mock.calls).toEqual([
      [
        '/account/api/v1/backups/verify',
        { method: 'POST', body: { lineageGuid: 'lineage-1', level: 'chunks' } },
      ],
      ['/account/api/v1/backups/jobs/job-1'],
    ]);

    expect(mockPrint).toHaveBeenCalledWith(
      { lineageGuid: 'lineage-1', checked: 205, missing: [], corrupt: [] },
      'json'
    );
    expect(mockSetExitCode).not.toHaveBeenCalled();
    expect(mockRecord).toHaveBeenCalledWith('shop', { kind: 'verify', status: 'verified' });
    // The store verify is a control-plane call: no machine is reached.
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('names corrupt and missing hashes and exits 1', async () => {
    mockFetch
      .mockResolvedValueOnce(job('running', 200, [{ step: 0, missing: [], corrupt: [H('b')] }]))
      .mockResolvedValueOnce(job('done', 203, [{ step: 4, missing: [H('c')], corrupt: [] }]));
    await run(['shop', '--store']);

    // The second poll asks only for what the first one did not hand over.
    expect(mockFetch.mock.calls[1]).toEqual(['/account/api/v1/backups/jobs/job-1?after=0']);

    expect(mockPrint).toHaveBeenCalledWith(
      { lineageGuid: 'lineage-1', checked: 203, missing: [H('c')], corrupt: [H('b')] },
      'json'
    );
    expect(mockSetExitCode).toHaveBeenCalledWith(1);
    expect(mockRecord).toHaveBeenCalledWith('shop', { kind: 'verify', status: 'mismatch' });
  });

  it('fetches the findings a finished job has not handed over yet', async () => {
    mockFetch
      .mockResolvedValueOnce(job('done', 9, [{ step: 0, missing: [H('a')], corrupt: [] }], true))
      .mockResolvedValueOnce(job('done', 9, [{ step: 1, missing: [H('b')], corrupt: [] }]));
    await run(['shop', '--store']);

    expect(mockPrint).toHaveBeenCalledWith(
      { lineageGuid: 'lineage-1', checked: 9, missing: [H('a'), H('b')], corrupt: [] },
      'json'
    );
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("prints a failed job's own error and records no verdict", async () => {
    const failed = job('failed', 0);
    mockFetch.mockResolvedValueOnce(job('queued', 0)).mockResolvedValueOnce({
      job: {
        ...failed.job,
        error: { message: 'A manifest cannot be read', code: null, status: 409 },
      },
    });
    await expect(run(['shop', '--store'])).rejects.toThrow('A manifest cannot be read');
    expect(mockPrint).not.toHaveBeenCalled();
    expect(mockRecord).not.toHaveBeenCalled();
  });

  it('a lineage with no stored chunks is neither verified nor exit 0', async () => {
    mockFetch.mockResolvedValueOnce(job('done', 0));
    await run(['shop', '--store']);

    expect(mockSetExitCode).toHaveBeenCalledWith(1);
    expect(mockRecord).toHaveBeenCalledWith('shop', { kind: 'verify', status: 'empty' });
    expect(mockRecord).not.toHaveBeenCalledWith(
      'shop',
      expect.objectContaining({ status: 'verified' })
    );
  });

  it('without --store, still runs the machine-side verb and never calls the server verify', async () => {
    mockExecute.mockResolvedValue({
      success: true,
      stdout: '{"status":"verified","level":"spot"}',
    });
    await run(['shop']);
    expect(mockExecute).toHaveBeenCalledWith(
      'backup_verify',
      'shop',
      'm1',
      { level: 'spot' },
      expect.anything(),
      expect.anything()
    );
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
