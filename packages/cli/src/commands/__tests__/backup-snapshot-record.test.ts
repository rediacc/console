import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: object) => (params ? `${key} ${JSON.stringify(params)}` : key),
}));

const mockExecute = vi.hoisted(() => vi.fn());
const state = vi.hoisted(() => ({ format: 'table' }));

vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: vi.fn() }));
vi.mock('../../services/core/output.js', () => ({
  outputService: { info: vi.fn(), success: vi.fn(), warn: vi.fn(), error: vi.fn(), print: vi.fn() },
}));
// Which repository a bare name means: backup-ways-on.test.ts and backup-named.test.ts.
vi.mock('../backup-named.js', () => ({ assertNamesTheApp: () => Promise.resolve() }));
vi.mock('../../services/core/request-context.js', () => ({ setExitCode: vi.fn() }));
vi.mock('../../services/config/short-name.js', () => ({ shortName: (name: string) => name }));
vi.mock('../../services/backup/backup-runs-state.js', () => ({ recordBackupRun: vi.fn() }));
vi.mock('../../utils/errors.js', () => ({
  ValidationError: class ValidationError extends Error {},
  getOutputFormat: () => state.format,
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

import { outputService } from '../../services/core/output.js';
import { setExitCode } from '../../services/core/request-context.js';
import { registerBackupStorageCommands } from '../backup-storage.js';

const record = {
  guid: 'g1',
  status: 'stored',
  snapshotId: 'snap-42',
  imageBytes: 1048576,
  rehashReason: 'anchor-missing',
  readCapBps: 52428800,
  hashWorkers: 3,
  chunksUploaded: 7,
  bytesUploaded: 2048,
  durationMs: 1500,
};

async function snapshot(args: string[] = []) {
  const backup = new Command('backup');
  backup.exitOverride();
  registerBackupStorageCommands(backup);
  await backup.parseAsync(['snapshot', 'shop', ...args], { from: 'user' });
}

function infoText(): string {
  return vi
    .mocked(outputService.info)
    .mock.calls.map((c) => String(c[0]))
    .join('\n');
}

// REGRESSION: `rdc backup snapshot` returned 0 and printed nothing of renet's record, so the read cap, hash workers and rehash reason could not be observed.
describe('backup snapshot prints the record renet emits', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.format = 'table';
    mockExecute.mockResolvedValue({
      success: true,
      exitCode: 0,
      stdout: `time="x" level=info msg="hi"\n${JSON.stringify(record)}\n`,
    });
  });

  it.each([true, false])(
    'names what the start after a cold backup has put aside, whether it was stored or not: %s',
    async (success) => {
      const old = { name: 'old', as: 'old-aside', at: '2026-12-28T01:02:03Z', bytes: 1 };
      const stdout = JSON.stringify({ ...record, containersAside: [old] });
      mockExecute.mockResolvedValue({ success, stdout, exitCode: success ? 0 : 1 });
      await snapshot(['--cold']);
      const warned = JSON.stringify(vi.mocked(outputService.warn).mock.calls);
      expect(warned).toContain('containersAside.byBackup');
      expect(warned).toContain('old-aside');
      mockExecute.mockResolvedValue({ success: true, stdout: JSON.stringify(record) });
      vi.mocked(outputService.warn).mockClear();
      await snapshot(['--cold']);
      expect(outputService.warn).not.toHaveBeenCalled();
    }
  );

  it('captures renet output', async () => {
    await snapshot();
    expect(mockExecute.mock.calls[0][4]).toMatchObject({ captureOutput: true });
  });

  it('table output carries the read cap, hash workers, id and rehash reason', async () => {
    await snapshot();
    const text = infoText();
    expect(text).toContain('snap-42');
    expect(text).toContain('anchor-missing');
    expect(text).toContain('50.0 MB');
    expect(text).toContain('"workers":3');
  });

  it('an unlimited read cap (0) prints "unlimited", an absent one prints nothing', async () => {
    const withCap = (cap: number | undefined) => ({ ...record, readCapBps: cap });
    mockExecute.mockResolvedValue({
      success: true,
      exitCode: 0,
      stdout: `${JSON.stringify(withCap(0))}\n`,
    });
    await snapshot();
    expect(infoText()).toContain('commands.backup.snapshot.readCapUnlimited');
    vi.mocked(outputService.info).mockClear();
    mockExecute.mockResolvedValue({
      success: true,
      exitCode: 0,
      stdout: `${JSON.stringify(withCap(undefined))}\n`,
    });
    await snapshot();
    expect(infoText()).not.toContain('readCap');
  });

  it('json output is the record', async () => {
    state.format = 'json';
    await snapshot();
    expect(outputService.print).toHaveBeenCalledWith(record, 'json');
  });

  it.each([
    ['nothing', ''],
    ['no answer of a backup', '{"status":"stored"}\n'],
    ['a stored backup without its id', '{"guid":"g1","status":"stored"}\n'],
    ['a word that nobody knows', '{"guid":"g1","status":"fine"}\n'],
  ])('output with %s is an error that names the list of the backups', async (_what, stdout) => {
    mockExecute.mockResolvedValue({ success: true, exitCode: 0, stdout });
    const error: unknown = await snapshot().catch((e: unknown) => e);
    expect(String(error)).toContain('commands.backup.snapshot.noAnswer');
    expect(JSON.stringify(error)).toContain('rdc backup manifests shop');
    expect(outputService.print).not.toHaveBeenCalled();
    expect(outputService.info).not.toHaveBeenCalled();
  });

  it('the record is read from its own line', async () => {
    const stdout = `{"status":"one"}\n${JSON.stringify(record)}\n{"status":"two"}\n`;
    mockExecute.mockResolvedValue({ success: true, exitCode: 0, stdout });
    state.format = 'json';
    await snapshot();
    expect(outputService.print).toHaveBeenCalledWith(record, 'json');
  });

  it('a quota refusal keeps exit 16 and prints no record', async () => {
    mockExecute.mockResolvedValue({ success: false, exitCode: 16, stdout: JSON.stringify(record) });
    await snapshot();
    expect(setExitCode).toHaveBeenCalledWith(16);
    expect(outputService.info).not.toHaveBeenCalled();
  });

  it.each([
    ['healthy', {}, true, 'skippedHealthy'],
    ['busy', {}, true, 'skippedBusy'],
    ['busy', { overdue: true }, false, 'skippedOverdue'],
    ['fault', {}, false, 'skippedFault'],
  ])(
    'says why nothing was backed up (%s %j), and no summary of 0 B',
    async (skipKind, more, success, key) => {
      const skipped = { guid: 'g1', status: 'skipped', reason: 'why', skipKind, ...more };
      mockExecute.mockResolvedValue({ success, exitCode: 1, stdout: JSON.stringify(skipped) });
      await snapshot(['--dry-run']);
      expect(outputService.warn).toHaveBeenCalledWith(
        `commands.backup.snapshot.${key} {"name":"shop","reason":"why"}`
      );
      expect(infoText()).not.toContain('summary');
    }
  );
});
