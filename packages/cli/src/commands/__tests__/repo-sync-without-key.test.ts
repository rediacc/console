/**
 * A repository without an SSH key of its own is reached with the key of the machine. `repo sync` has rsync start the engine's `repository transfer` there, and refuses where it cannot.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const GUID = '11111111-2222-4333-8444-555555555555';
const RENET = '/usr/lib/rediacc/renet/current/renet';

const m = vi.hoisted(() => ({
  ownKey: false,
  kubeCluster: undefined as string | undefined,
  engineHelp: 'Flags:\n      --cluster-folder string   Name',
  unusable: undefined as string | undefined,
  asked: [] as string[],
  sftp: 0,
  detailOptions: undefined as unknown,
  runs: [] as { remoteRsyncPath?: string; universalUser?: string }[],
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${JSON.stringify(values)}` : key,
}));
vi.mock('ora', () => {
  const spinner = {
    text: '',
    start: () => spinner,
    succeed: vi.fn(),
    fail: vi.fn(),
    stop: vi.fn(),
  };
  return { default: () => spinner };
});
vi.mock('../../remote/ssh/index.js', () => ({
  createTempSSHKeyFile: () => Promise.resolve('/tmp/key'),
  createTempKnownHostsFile: () => Promise.resolve('/tmp/kh'),
  removeTempSSHKeyFile: () => Promise.resolve(),
  removeTempKnownHostsFile: () => Promise.resolve(),
}));
const sftpRun = () => {
  m.sftp++;
  return Promise.resolve({
    success: true,
    filesTransferred: 1,
    bytesTransferred: 1,
    duration: 1,
    errors: [],
  });
};
vi.mock('../../remote/sync/index.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  executeRsync: (options: (typeof m.runs)[number]) => {
    m.runs.push(options);
    return Promise.resolve({ success: true, filesTransferred: 1, bytesTransferred: 1, errors: [] });
  },
  rsyncUnusableReason: () => Promise.resolve(m.unusable),
  sftpUploadPaths: sftpRun,
  sftpUploadFile: sftpRun,
  sftpDownloadDirectory: sftpRun,
  sftpDownloadFile: sftpRun,
  warnSkippedEntries: vi.fn(),
}));
vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getLocalConfig: () =>
      Promise.resolve({ machines: { m1: { ip: '10.0.0.1' } }, sshPrivateKey: 'TEAM' }),
    getRepository: () => Promise.resolve({ repositoryGuid: GUID }),
  },
}));
vi.mock('../../services/core/audit.js', () => ({ auditService: { recordOperation: vi.fn() } }));
vi.mock('../../services/core/request-context.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  setExitCode: vi.fn(),
  writeStderr: vi.fn(),
  writeStdout: vi.fn(),
}));
vi.mock('../../services/machine/machine-connection.js', () => ({
  withPooledSftp: (_config: unknown, use: (sftp: unknown) => unknown) =>
    use({
      // Every folder of --remote is missing, so the skeleton of the parents is sent too.
      exists: () => Promise.resolve(false),
      execStreaming: (command: string, on: { onStdout: (data: Buffer) => void }) => {
        m.asked.push(command);
        on.onStdout(Buffer.from(m.engineHelp));
        return Promise.resolve(0);
      },
    }),
}));
vi.mock('../../services/machine/ssh-connection.js', () => ({
  getSSHConnectionDetails: (_t: string, _m: string, _r: string, options: unknown) => {
    m.detailOptions = options;
    return Promise.resolve({
      host: '10.0.0.1',
      port: 22,
      user: 'admin',
      privateKey: 'KEY',
      ownKey: m.ownKey,
      known_hosts: 'kh',
      universalUser: 'rediacc',
      workingDirectory: `${WK_DATASTORE_PATH}/mounts/${GUID}`,
      datastore: WK_DATASTORE_PATH,
    });
  },
}));
vi.mock('../../services/renet/renet-execution.js', () => ({
  acquireRemoteRenet: () => Promise.resolve({ remotePath: RENET }),
  readSSHKey: vi.fn(),
}));
vi.mock('../../services/repo/repo-key-deployment.js', () => ({
  deployRepoKeyIfNeeded: () => Promise.resolve(),
}));
vi.mock('../../services/repo/repo-mount-check.js', () => ({
  assertRepoMountedOnMachine: () => Promise.resolve(),
}));
vi.mock('../../utils/command-policy.js', () => ({
  enforceResolvedTarget: () => Promise.resolve(),
  validateRemotePath: vi.fn(),
  CMD: new Proxy({}, { get: (_t, p) => String(p) }),
}));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: () =>
    Promise.resolve({
      name: 'shop',
      repoKey: 'shop:test',
      machineName: 'm1',
      kubeCluster: m.kubeCluster,
      datastore: m.kubeCluster && 'data',
    }),
}));
vi.mock('../../utils/spinner.js', () => ({
  oraOptions: (text: string) => ({ text }),
  withSpinner: (_label: string, fn: () => unknown) => fn(),
}));

const { registerRepoSyncCommands } = await import('../repo-sync.js');
const { buildRsyncArgs } = await import('../../remote/sync/rsync.js');

let dir = '';
const byGuid = `sudo '${RENET}' repository transfer --guid '${GUID}' --datastore '${WK_DATASTORE_PATH}' --`;

beforeEach(() => {
  Object.assign(m, {
    ownKey: false,
    kubeCluster: undefined,
    engineHelp: 'Flags:\n      --cluster-folder string   Name',
    unusable: undefined,
    asked: [],
    sftp: 0,
    runs: [],
  });
  dir = mkdtempSync(path.join(tmpdir(), 'repo-sync-key-'));
  writeFileSync(path.join(dir, 'f.txt'), 'x');
  vi.stubEnv('REDIACC_NO_PROVISION', '0');
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

async function sync(what: 'upload' | 'download' | 'status', ...flags: string[]): Promise<void> {
  const repo = new Command().exitOverride();
  registerRepoSyncCommands(repo);
  await repo.parseAsync(['node', 'rdc', 'sync', what, 'shop:test', '--local', dir, ...flags]);
}

const quoteless = (command: string | undefined) => command?.replaceAll("'", '');

describe('repo sync of a repository without a key of its own', () => {
  it.each(['upload', 'download'] as const)(
    '%s goes through the sandbox of the engine',
    async (what) => {
      await sync(what);
      expect(m.runs.map((run) => quoteless(run.remoteRsyncPath))).toEqual([quoteless(byGuid)]);
    }
  );

  it('the folders above --remote go the same way', async () => {
    await sync('upload', '--remote', 'a/b/c');
    expect(m.runs.map((run) => quoteless(run.remoteRsyncPath))).toEqual([
      quoteless(byGuid),
      quoteless(byGuid),
    ]);
  });

  it('a repository of a cluster is named by its folder and reached with the key of the machine', async () => {
    m.kubeCluster = 'k1';
    await sync('upload');
    expect(m.detailOptions).toEqual({ withMachineKey: true });
    expect(quoteless(m.runs[0].remoteRsyncPath)).toMatch(
      /repository transfer --cluster-folder shop --datastore \S*data --$/
    );
  });

  it('CONTROL: with a key of its own the line of the key confines it, as before', async () => {
    m.ownKey = true;
    await sync('upload');
    expect(m.detailOptions).toEqual({ withMachineKey: false });
    expect(m.runs[0].remoteRsyncPath).toBeUndefined();
    expect(m.asked).toEqual([]);
  });

  it('an engine without the command is refused before anything is sent, with the reason', async () => {
    m.engineHelp = 'Manage repositories\nAvailable Commands: ...';
    vi.stubEnv('REDIACC_NO_PROVISION', '1');
    await expect(sync('upload')).rejects.toThrow(
      /engineTooOld .*"machine":"m1".*REDIACC_NO_PROVISION=1 holds it/
    );
    vi.stubEnv('REDIACC_NO_PROVISION', '0');
    await expect(sync('download')).rejects.toThrow(/engineTooOld .*readNeverUpdates/);
    expect(m.runs).toEqual([]);
    expect(m.sftp).toBe(0);
  });

  it.each([
    ['upload', []],
    ['upload', ['--dry-run']],
    ['download', []],
    ['status', []],
  ] as const)('%s %j does not fall back to SFTP', async (what, flags) => {
    m.unusable = 'cannot start';
    await expect(sync(what, ...flags)).rejects.toThrow('errors.sync.noKeyNeedsRsync');
    expect(m.sftp).toBe(0);
  });

  it('CONTROL: with a key of its own SFTP stays the way without rsync', async () => {
    m.ownKey = true;
    m.unusable = 'cannot start';
    await sync('upload');
    expect(m.sftp).toBe(1);
  });
});

describe('buildRsyncArgs', () => {
  it('starts the named command and keeps the owner mapping of a privileged receive', () => {
    const args = buildRsyncArgs({ isUpload: true, remoteRsyncPath: byGuid }, 'ssh', 'rediacc');
    expect(args[args.indexOf('--rsync-path') + 1]).toBe(byGuid);
    expect(args).toEqual(
      expect.arrayContaining([
        '--chown',
        'rediacc:rediacc',
        '--numeric-ids',
        '--no-links',
        '--no-D',
      ])
    );
    const own = buildRsyncArgs({ isUpload: true }, 'ssh', 'rediacc');
    expect(own[own.indexOf('--rsync-path') + 1]).toBe('sudo rsync');
  });
});
