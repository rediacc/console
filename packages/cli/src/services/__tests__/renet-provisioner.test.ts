import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VERSION } from '../../version.js';
import { compareVersions } from '../update/updater.js';

// Declared via vi.hoisted so they exist BEFORE the vi.mock factories below.
//
// vitest hoists every vi.mock call above the module body, so a factory that closes over a plain `const` only works while nothing imports the mocked module during the hoisted import phase. This file imports ../update/updater.js at the top, and the moment updater's import graph reached node:fs/promises the factory at line ~55 ran before these bindings initialised and the whole file
// failed to load with "Cannot access 'readFileMock' before initialization", taking all of its tests with it while the suite still looked green. vi.hoisted removes the ordering dependency entirely.
const {
  readFileMock,
  writeFileMock,
  mkdirMock,
  mkdtempMock,
  rmMock,
  statMock,
  computeSha256Mock,
  mockInstances,
  connectDelegate,
  executeRsyncMock,
  getRsyncCommandMock,
  createTempSSHKeyFileMock,
  removeTempSSHKeyFileMock,
  dialedOverride,
} = vi.hoisted(() => ({
  readFileMock: vi.fn(),
  writeFileMock: vi.fn(),
  mkdirMock: vi.fn(),
  mkdtempMock: vi.fn(),
  rmMock: vi.fn(),
  statMock: vi.fn(),
  computeSha256Mock: vi.fn(),
  mockInstances: [] as MockSFTPClient[],
  connectDelegate: vi.fn(() => Promise.resolve()),
  executeRsyncMock: vi.fn(),
  getRsyncCommandMock: vi.fn(),
  createTempSSHKeyFileMock: vi.fn(),
  removeTempSSHKeyFileMock: vi.fn(),
  /** When set, the mocked client reports it as the address its session reached (an IPv6 fallback). */
  dialedOverride: { host: undefined as string | undefined },
}));

// The persistent provision-state layer has its own suite (provision-state. test.ts); here it must be inert, its real config reads would wedge inside this file's blanket node:fs/promises mock.
vi.mock('../renet/provision-state.js', () => ({
  getFreshProvisionEntry: vi.fn(() => Promise.resolve(null)),
  recordProvisionVerified: vi.fn(() => Promise.resolve()),
  dropProvisionEntry: vi.fn(() => Promise.resolve()),
  isSetupVerifiedFresh: vi.fn(() => Promise.resolve(false)),
  recordSetupVerified: vi.fn(() => Promise.resolve()),
  RENET_PROVISION_STATE_TTL_MS: 60 * 60 * 1000,
}));

class MockSFTPClient {
  connect = vi.fn(() => connectDelegate());
  // The mocked signature returns Promise<string> but these bodies are sync lookup tables.
  // `async` satisfies tsc and then trips @typescript-eslint/require-await, which is right:
  // there is no await. So the body stays sync and is wrapped at the boundary, which is the pattern already used at remote/sync/__tests__/sftp-fallback.test.ts:31.
  exec = vi.fn<(command: string) => Promise<string>>((command: string) =>
    Promise.resolve(
      ((): string => {
        if (command === 'uname -m') return 'x86_64\n';
        if (command.includes('flock -w 120')) return 'UPDATED CURRENT_UPDATED\n';
        if (command.includes(' version 2>/dev/null')) return 'remote-hash\n';
        if (command.includes('command -v rsync')) return '';
        if (command.startsWith('readlink ')) return '';
        if (command.includes('find ')) return '';
        if (command.includes('sha256sum')) return 'remote-hash\n';
        if (command.includes('systemctl is-active --quiet rediacc-router')) return 'RESTARTED\n';
        if (command.startsWith('rm -f ')) return '';
        throw new Error(`Unexpected command: ${command}`);
      })()
    )
  );
  writeFile = vi.fn((_path: string, _data: Buffer) => Promise.resolve());
  exists = vi.fn((_path: string) => Promise.resolve(false));
  close = vi.fn();
  /** The real client reports the address it connected over; with no IPv6 fallback that is the configured host. */
  readonly dialedHost: string;

  constructor(config: { host: string }) {
    this.dialedHost = dialedOverride.host ?? config.host;
    mockInstances.push(this);
  }
}

vi.mock('node:fs/promises', () => ({
  default: {
    readFile: readFileMock,
    writeFile: writeFileMock,
    mkdir: mkdirMock,
    mkdtemp: mkdtempMock,
    rm: rmMock,
    stat: statMock,
  },
  readFile: readFileMock,
  writeFile: writeFileMock,
  mkdir: mkdirMock,
  mkdtemp: mkdtempMock,
  rm: rmMock,
  stat: statMock,
}));

vi.mock('../../remote/sftp/index.js', () => ({
  SFTPClient: MockSFTPClient,
}));

vi.mock('../core/embedded-assets.js', () => ({
  isSEA: () => false,
  getEmbeddedRenetBinary: vi.fn(),
  computeSha256: computeSha256Mock,
}));

vi.mock('../../remote/sync/index.js', async () => ({
  executeRsync: executeRsyncMock,
  getRsyncCommand: getRsyncCommandMock,
  rsyncUserHost: (
    await vi.importActual<typeof import('../../remote/sync/rsync.js')>('../../remote/sync/rsync.js')
  ).rsyncUserHost,
}));

vi.mock('../../remote/ssh/index.js', () => ({
  createTempSSHKeyFile: createTempSSHKeyFileMock,
  removeTempSSHKeyFile: removeTempSSHKeyFileMock,
}));

function parseVersionFromOutput(output: string): string | null {
  const match = /\d+\.\d+\.\d+/.exec(output);
  return match ? match[0] : null;
}

function wouldDowngrade(localVersion: string, remoteVersion: string): boolean {
  return compareVersions(localVersion, remoteVersion) < 0;
}

function shouldRestartServices(
  action: 'uploaded' | 'verified' | 'failed' | 'version_rejected',
  restartServices?: boolean
): boolean {
  return action === 'uploaded' && restartServices !== false;
}

const remoteInstallPath = `/usr/lib/rediacc/renet/${VERSION}/renet`;

function configureExec(
  instance: MockSFTPClient,
  options?: { remoteHash?: string; lockResult?: string }
) {
  const remoteHash = options?.remoteHash ?? 'remote-hash';
  const lockResult = options?.lockResult ?? 'UPDATED CURRENT_UPDATED\n';
  instance.exec.mockImplementation((command: string) =>
    Promise.resolve(
      ((): string => {
        if (command === 'uname -m') return 'x86_64\n';
        if (command.includes('flock -w 120')) return lockResult;
        if (command.includes(' version 2>/dev/null')) return `${remoteHash}\n`;
        if (command.includes('command -v rsync')) return '';
        if (command.startsWith('readlink ')) return '';
        if (command.includes('find ')) return '';
        if (command.includes('sha256sum')) return `${remoteHash}\n`;
        if (command.includes('systemctl is-active --quiet rediacc-router')) return 'RESTARTED\n';
        if (command.startsWith('rm -f ')) return '';
        throw new Error(`Unexpected command: ${command}`);
      })()
    )
  );
}

function getMockInstance(index: number): MockSFTPClient {
  return mockInstances[index];
}

describe('renet version parsing', () => {
  it('should parse English output', () => {
    expect(parseVersionFromOutput('renet version 0.4.90')).toBe('0.4.90');
  });

  it('should parse English output with newline', () => {
    expect(parseVersionFromOutput('renet version 0.4.90\n')).toBe('0.4.90');
  });

  it('should parse Chinese output', () => {
    expect(parseVersionFromOutput('renet版本 0.4.90')).toBe('0.4.90');
  });

  it('should parse Turkish output', () => {
    expect(parseVersionFromOutput('renet sürümü 0.5.0')).toBe('0.5.0');
  });

  it('should parse German output', () => {
    expect(parseVersionFromOutput('renet Version 0.4.90')).toBe('0.4.90');
  });

  it('should parse Arabic output', () => {
    expect(parseVersionFromOutput('renet الإصدار 0.4.90')).toBe('0.4.90');
  });

  it('should parse Russian output', () => {
    expect(parseVersionFromOutput('renet версия 1.0.0')).toBe('1.0.0');
  });

  it('should parse Japanese output', () => {
    expect(parseVersionFromOutput('renet バージョン 0.4.90')).toBe('0.4.90');
  });

  it('should return null for garbage output', () => {
    expect(parseVersionFromOutput('garbage output')).toBeNull();
  });

  it('should return null for empty string', () => {
    expect(parseVersionFromOutput('')).toBeNull();
  });

  it('should return null for partial version', () => {
    expect(parseVersionFromOutput('renet version 0.4')).toBeNull();
  });
});

describe('downgrade detection', () => {
  it('should detect downgrade (remote newer)', () => {
    expect(wouldDowngrade('0.4.90', '0.5.0')).toBe(true);
  });

  it('should not flag upgrade (remote older)', () => {
    expect(wouldDowngrade('0.5.0', '0.4.90')).toBe(false);
  });

  it('should not flag same version', () => {
    expect(wouldDowngrade('0.4.90', '0.4.90')).toBe(false);
  });

  it('should detect major version downgrade', () => {
    expect(wouldDowngrade('0.4.90', '1.0.0')).toBe(true);
  });

  it('should detect patch-level downgrade', () => {
    expect(wouldDowngrade('0.4.89', '0.4.90')).toBe(true);
  });

  it('should not flag patch-level upgrade', () => {
    expect(wouldDowngrade('0.4.91', '0.4.90')).toBe(false);
  });
});

describe('service restart decision', () => {
  it('should restart after upload by default', () => {
    expect(shouldRestartServices('uploaded')).toBe(true);
  });

  it('should restart after upload when explicitly true', () => {
    expect(shouldRestartServices('uploaded', true)).toBe(true);
  });

  it('should not restart after upload when explicitly false', () => {
    expect(shouldRestartServices('uploaded', false)).toBe(false);
  });

  it('should not restart when binary was verified (no change)', () => {
    expect(shouldRestartServices('verified')).toBe(false);
  });

  it('should not restart on failure', () => {
    expect(shouldRestartServices('failed')).toBe(false);
  });

  it('should not restart on version rejected', () => {
    expect(shouldRestartServices('version_rejected')).toBe(false);
  });
});

describe('RenetProvisionerService', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mockInstances.length = 0;
    connectDelegate.mockResolvedValue(undefined);
    readFileMock.mockResolvedValue(Buffer.from('renet-binary'));
    writeFileMock.mockResolvedValue(undefined);
    mkdirMock.mockResolvedValue(undefined);
    mkdtempMock.mockResolvedValue('/tmp/rdc-renet-local');
    rmMock.mockResolvedValue(undefined);
    statMock.mockResolvedValue({ mtimeMs: 1_000, size: 12 });
    computeSha256Mock.mockReturnValue('local-hash');
    executeRsyncMock.mockResolvedValue({
      success: true,
      filesTransferred: 1,
      bytesTransferred: 123,
      errors: [],
      duration: 10,
    });
    getRsyncCommandMock.mockResolvedValue('rsync');
    createTempSSHKeyFileMock.mockResolvedValue('/tmp/key');
    removeTempSSHKeyFileMock.mockResolvedValue(undefined);
  });

  it('coalesces concurrent provisioning calls for the same host', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const firstConnectGate = Promise.withResolvers<void>();
    let connectCalls = 0;
    connectDelegate.mockImplementation(async () => {
      connectCalls += 1;
      if (connectCalls === 1) {
        await firstConnectGate.promise;
      }
    });

    const provisionPromise1 = renetProvisioner.provision(
      { host: 'hostinger', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );
    const provisionPromise2 = renetProvisioner.provision(
      { host: 'hostinger', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );

    await vi.waitFor(() => expect(mockInstances).toHaveLength(1));
    configureExec(getMockInstance(0));
    firstConnectGate.resolve();

    const [result1, result2] = await Promise.all([provisionPromise1, provisionPromise2]);
    expect(result1.action).toBe('uploaded');
    expect(result2.action).toBe('uploaded');
    expect(result1.remotePath).toBe(remoteInstallPath);
    expect(mockInstances).toHaveLength(1);
    expect(getMockInstance(0).writeFile).toHaveBeenCalledTimes(1);
  });

  it('allows different hosts to provision in parallel with distinct staging paths', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const firstConnectGate = Promise.withResolvers<void>();
    const secondConnectGate = Promise.withResolvers<void>();
    let connectCalls = 0;
    connectDelegate.mockImplementation(async () => {
      connectCalls += 1;
      if (connectCalls === 1) {
        await firstConnectGate.promise;
        return;
      }
      await secondConnectGate.promise;
    });

    const promise1 = renetProvisioner.provision(
      { host: 'host-1', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );
    const promise2 = renetProvisioner.provision(
      { host: 'host-2', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );

    await vi.waitFor(() => expect(mockInstances).toHaveLength(2));
    configureExec(getMockInstance(0));
    configureExec(getMockInstance(1));
    firstConnectGate.resolve();
    secondConnectGate.resolve();

    const [result1, result2] = await Promise.all([promise1, promise2]);
    expect(result1.action).toBe('uploaded');
    expect(result2.action).toBe('uploaded');
    expect(result1.remotePath).toBe(remoteInstallPath);
    expect(result2.remotePath).toBe(remoteInstallPath);

    const stagingPath1 = String(getMockInstance(0).writeFile.mock.calls[0]?.[0] ?? '');
    const stagingPath2 = String(getMockInstance(1).writeFile.mock.calls[0]?.[0] ?? '');
    expect(stagingPath1).not.toBe(stagingPath2);
  });

  it('returns verified when the lock-holder recheck sees the binary already updated', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const connectGate = Promise.withResolvers<void>();
    connectDelegate.mockImplementation(async () => {
      await connectGate.promise;
    });
    const provisionPromise = renetProvisioner.provision(
      { host: 'hostinger', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );

    await vi.waitFor(() => expect(mockInstances).toHaveLength(1));
    configureExec(getMockInstance(0), { lockResult: 'VERIFIED\n' });
    connectGate.resolve();

    const result = await provisionPromise;
    expect(result.action).toBe('verified');
    expect(result.remotePath).toBe(remoteInstallPath);
    expect(
      getMockInstance(0).exec.mock.calls.some(([command]) =>
        String(command).includes('systemctl is-active --quiet rediacc-router')
      )
    ).toBe(false);
  });

  it('uses delta sync from the current slot when rsync is available', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const connectGate = Promise.withResolvers<void>();
    connectDelegate.mockImplementation(async () => {
      await connectGate.promise;
    });
    const provisionPromise = renetProvisioner.provision(
      { host: 'hostinger', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );

    await vi.waitFor(() => expect(mockInstances).toHaveLength(1));
    getMockInstance(0).exec.mockImplementation((command: string) =>
      Promise.resolve(
        ((): string => {
          if (command === 'uname -m') return 'x86_64\n';
          if (command.includes('flock -w 120')) return 'UPDATED CURRENT_UPDATED\n';
          if (command.includes(' version 2>/dev/null')) return 'remote-hash\n';
          if (command.includes('command -v rsync')) return '/usr/bin/rsync\n';
          if (command.startsWith('readlink ')) return '/usr/lib/rediacc/renet/0.5.9/renet\n';
          if (command.startsWith('cp -f ')) return '';
          if (command.includes('sha256sum')) return 'local-hash\n';
          throw new Error(`Unexpected command: ${command}`);
        })()
      )
    );
    connectGate.resolve();

    const result = await provisionPromise;
    expect(result.success).toBe(true);
    expect(result.action).toBe('uploaded');
    expect(executeRsyncMock).toHaveBeenCalledTimes(1);
    expect(executeRsyncMock.mock.calls[0]?.[0]).toMatchObject({
      destination: expect.stringContaining('hostinger:/tmp/.rdc-staging-renet'),
      remoteRsyncPath: '/usr/bin/rsync',
    });
    expect(getMockInstance(0).writeFile).not.toHaveBeenCalled();
  });

  it('rsyncs to the address the session reached, not the configured host, after an IPv6 fallback', async () => {
    const reached = '2001:db8::7';
    dialedOverride.host = reached;
    try {
      const { renetProvisioner } = await import('../renet/renet-provisioner.js');
      const connectGate = Promise.withResolvers<void>();
      connectDelegate.mockImplementation(async () => {
        await connectGate.promise;
      });
      const provisionPromise = renetProvisioner.provision(
        { host: 'hostinger', username: 'muhammed', privateKey: 'key' },
        { localBinaryPath: '/tmp/renet' }
      );
      await vi.waitFor(() => expect(mockInstances).toHaveLength(1));
      getMockInstance(0).exec.mockImplementation((command: string) =>
        Promise.resolve(
          ((): string => {
            if (command === 'uname -m') return 'x86_64\n';
            if (command.includes('flock -w 120')) return 'UPDATED CURRENT_UPDATED\n';
            if (command.includes(' version 2>/dev/null')) return 'remote-hash\n';
            if (command.includes('command -v rsync')) return '/usr/bin/rsync\n';
            if (command.startsWith('readlink ')) return '/usr/lib/rediacc/renet/0.5.9/renet\n';
            if (command.startsWith('cp -f ')) return '';
            if (command.includes('sha256sum')) return 'local-hash\n';
            throw new Error(`Unexpected command: ${command}`);
          })()
        )
      );
      connectGate.resolve();
      const result = await provisionPromise;
      expect(result.success).toBe(true);
      expect(executeRsyncMock).toHaveBeenCalledTimes(1);
      const destination = String(
        (executeRsyncMock.mock.calls[0]?.[0] as { destination: string }).destination
      );
      expect(destination).toContain(reached);
      expect(destination).not.toContain('hostinger');
    } finally {
      dialedOverride.host = undefined;
    }
  });

  it('uses the current slot as delta seed even when it matches the target path', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const connectGate = Promise.withResolvers<void>();
    connectDelegate.mockImplementation(async () => {
      await connectGate.promise;
    });
    const provisionPromise = renetProvisioner.provision(
      { host: 'hostinger', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );

    await vi.waitFor(() => expect(mockInstances).toHaveLength(1));
    getMockInstance(0).exec.mockImplementation((command: string) =>
      Promise.resolve(
        ((): string => {
          if (command === 'uname -m') return 'x86_64\n';
          if (command.includes('flock -w 120')) return 'UPDATED CURRENT_UPDATED\n';
          if (command.includes(' version 2>/dev/null')) return 'remote-hash\n';
          if (command.includes('command -v rsync')) return '/usr/bin/rsync\n';
          if (command.startsWith('readlink ')) return `${remoteInstallPath}\n`;
          if (command.startsWith('cp -f ')) return '';
          if (command.includes('sha256sum')) return 'local-hash\n';
          throw new Error(`Unexpected command: ${command}`);
        })()
      )
    );
    connectGate.resolve();

    const result = await provisionPromise;
    expect(result.success).toBe(true);
    expect(result.action).toBe('uploaded');
    expect(executeRsyncMock).toHaveBeenCalledTimes(1);
    expect(getMockInstance(0).writeFile).not.toHaveBeenCalled();
  });

  it('updates current to the newly activated slot for mixed-version installs', async () => {
    const { buildLockedInstallCommand } = await import('../renet/renet-remote-install.js');
    const remoteInstallPathNext = '/usr/lib/rediacc/renet/0.6.1/renet';
    const command = buildLockedInstallCommand(
      '/tmp/staging-renet',
      'local-hash',
      remoteInstallPathNext
    );

    expect(command).toContain('/usr/lib/rediacc/renet/current/renet');
    expect(command).toContain('/usr/lib/rediacc/renet/0.6.1/renet');
    expect(command).toContain('/usr/lib/rediacc/renet/current/renet.tmp');
    expect(command).toContain('ln -sfn');
    expect(command).toContain('mv -Tf');
  });

  it('falls back to SFTP upload when delta sync is unavailable', async () => {
    getRsyncCommandMock.mockRejectedValue(new Error('rsync missing'));
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const connectGate = Promise.withResolvers<void>();
    connectDelegate.mockImplementation(async () => {
      await connectGate.promise;
    });
    const provisionPromise = renetProvisioner.provision(
      { host: 'hostinger', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );

    await vi.waitFor(() => expect(mockInstances).toHaveLength(1));
    getMockInstance(0).exec.mockImplementation((command: string) =>
      Promise.resolve(
        ((): string => {
          if (command === 'uname -m') return 'x86_64\n';
          if (command.includes('flock -w 120')) return 'UPDATED CURRENT_UPDATED\n';
          if (command.includes(' version 2>/dev/null')) return 'remote-hash\n';
          if (command.includes('command -v rsync')) return '/usr/bin/rsync\n';
          if (command.startsWith('readlink ')) return '/usr/lib/rediacc/renet/0.5.9/renet\n';
          throw new Error(`Unexpected command: ${command}`);
        })()
      )
    );
    connectGate.resolve();

    const result = await provisionPromise;
    expect(result.success).toBe(true);
    expect(result.action).toBe('uploaded');
    expect(executeRsyncMock).not.toHaveBeenCalled();
    expect(getMockInstance(0).writeFile).toHaveBeenCalledTimes(1);
  });

  it('prefers embedded remote rsync when system rsync is missing', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const connectGate = Promise.withResolvers<void>();
    connectDelegate.mockImplementation(async () => {
      await connectGate.promise;
    });
    const provisionPromise = renetProvisioner.provision(
      { host: 'hostinger', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );

    await vi.waitFor(() => expect(mockInstances).toHaveLength(1));
    getMockInstance(0).exec.mockImplementation((command: string) =>
      Promise.resolve(
        ((): string => {
          if (command === 'uname -m') return 'x86_64\n';
          if (command.includes('flock -w 120')) return 'UPDATED CURRENT_UPDATED\n';
          if (command.includes(' version 2>/dev/null')) return 'remote-hash\n';
          if (command.includes('command -v rsync')) return '/usr/local/bin/rsync-renet\n';
          if (command.startsWith('readlink ')) return '';
          if (command.includes('find ')) return '/usr/lib/rediacc/renet/0.5.8/renet\n';
          if (command.startsWith('cp -f ')) return '';
          if (command.includes('sha256sum')) return 'local-hash\n';
          throw new Error(`Unexpected command: ${command}`);
        })()
      )
    );
    connectGate.resolve();

    const result = await provisionPromise;
    expect(result.success).toBe(true);
    expect(executeRsyncMock.mock.calls[0]?.[0]).toMatchObject({
      remoteRsyncPath: '/usr/local/bin/rsync-renet',
    });
  });

  it('surfaces a clear error when flock is unavailable remotely', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const connectGate = Promise.withResolvers<void>();
    connectDelegate.mockImplementation(async () => {
      await connectGate.promise;
    });
    const provisionPromise = renetProvisioner.provision(
      { host: 'hostinger', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );

    await vi.waitFor(() => expect(mockInstances).toHaveLength(1));
    getMockInstance(0).exec.mockImplementation((command: string) =>
      Promise.resolve(
        ((): string => {
          if (command === 'uname -m') return 'x86_64\n';
          if (command.includes('flock -w 120'))
            throw new Error('Command exited with code 127: FLOCK_MISSING');
          if (command.includes(' version 2>/dev/null')) return 'remote-hash\n';
          if (command.includes('command -v rsync')) return '';
          if (command.startsWith('readlink ')) return '';
          if (command.includes('find ')) return '';
          if (command.startsWith('rm -f ')) return '';
          throw new Error(`Unexpected command: ${command}`);
        })()
      )
    );
    connectGate.resolve();

    const result = await provisionPromise;
    expect(result.success).toBe(false);
    expect(result.error).toContain("missing 'flock'");
  });

  it('keeps the install command off the provisioner class, so tests drive the one production builder', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    expect('buildLockedInstallCommand' in renetProvisioner).toBe(false);
  });

  it('builds a lock command that is safe for POSIX sh', async () => {
    const { buildLockedInstallCommand } = await import('../renet/renet-remote-install.js');
    const command = buildLockedInstallCommand(
      '/tmp/staging-renet',
      'local-hash',
      remoteInstallPath
    );

    expect(command).toContain("flock -w 120 -E 75 '/tmp/.rdc-renet-provision.lock' sh -c");
    expect(command).toContain("'set -eu;");
    expect(command).not.toContain('pipefail');
    expect(command).toContain('/usr/lib/rediacc/renet/current/renet');
  });

  it('gives a lock timeout its own exit status and marker', async () => {
    // Without `-E`, flock's timeout exits 1, which the install body can also produce: a machine busy with someone else's provision was reported as "Unexpected provisioning result: (empty output)" and read as a broken install rather than as contention.
    const { buildLockedInstallCommand } = await import('../renet/renet-remote-install.js');
    const command = buildLockedInstallCommand(
      '/tmp/staging-renet',
      'local-hash',
      remoteInstallPath
    );

    expect(command).toContain('-E 75');
    expect(command).toContain('[ "$rc" = 75 ] && echo FLOCK_TIMEOUT >&2');
    // The body's own status must still propagate untouched.
    expect(command).toContain('exit "$rc"');
  });

  it('marks verified when only the current pointer changes', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const connectGate = Promise.withResolvers<void>();
    connectDelegate.mockImplementation(async () => {
      await connectGate.promise;
    });
    const provisionPromise = renetProvisioner.provision(
      { host: 'hostinger', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet', restartServices: true }
    );

    await vi.waitFor(() => expect(mockInstances).toHaveLength(1));
    configureExec(getMockInstance(0), {
      remoteHash: 'local-hash',
      lockResult: 'CURRENT_UPDATED\n',
    });
    connectGate.resolve();

    const result = await provisionPromise;
    expect(result.action).toBe('verified');
    expect(result.servicesRestarted).toBe(true);
  });

  it('serves repeat provisions from cache with no connection, execs, or local reads', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const config = { host: 'hostinger', username: 'muhammed', privateKey: 'key' };

    const first = await renetProvisioner.provision(config, { localBinaryPath: '/tmp/renet' });
    expect(first.action).toBe('uploaded');
    expect(mockInstances).toHaveLength(1);
    const execCallsAfterFirst = getMockInstance(0).exec.mock.calls.length;
    const readCallsAfterFirst = readFileMock.mock.calls.length;
    const statCallsAfterFirst = statMock.mock.calls.length;

    const second = await renetProvisioner.provision(config, { localBinaryPath: '/tmp/renet' });
    expect(second.success).toBe(true);
    expect(second.action).toBe('verified');
    expect(second.arch).toBe('amd64');
    expect(second.remotePath).toBe(remoteInstallPath);
    // Cache hit: no new SFTP connection, no remote execs, no local file reads.
    expect(mockInstances).toHaveLength(1);
    expect(getMockInstance(0).connect).toHaveBeenCalledTimes(1);
    expect(getMockInstance(0).exec.mock.calls.length).toBe(execCallsAfterFirst);
    expect(readFileMock.mock.calls.length).toBe(readCallsAfterFirst);
    expect(statMock.mock.calls.length).toBe(statCallsAfterFirst);
  });

  it('memoizes the local binary hash and invalidates the memo on mtime change', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');

    await renetProvisioner.provision(
      { host: 'host-1', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );
    expect(computeSha256Mock).toHaveBeenCalledTimes(1);

    // Different host (provision cache miss), same binary identity: hash served from memo.
    await renetProvisioner.provision(
      { host: 'host-2', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );
    expect(computeSha256Mock).toHaveBeenCalledTimes(1);

    // mtime change invalidates the memo, forcing a re-hash.
    statMock.mockResolvedValue({ mtimeMs: 2_000, size: 12 });
    await renetProvisioner.provision(
      { host: 'host-3', username: 'muhammed', privateKey: 'key' },
      { localBinaryPath: '/tmp/renet' }
    );
    expect(computeSha256Mock).toHaveBeenCalledTimes(2);
  });

  it('reuses the detected arch when the provision cache entry expires', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const config = { host: 'hostinger', username: 'muhammed', privateKey: 'key' };

    const first = await renetProvisioner.provision(config, { localBinaryPath: '/tmp/renet' });
    expect(first.arch).toBe('amd64');
    expect(
      getMockInstance(0).exec.mock.calls.some(([command]) => String(command) === 'uname -m')
    ).toBe(true);

    // Expire the provision cache entry so the next call takes the full path again.
    const internals = renetProvisioner as unknown as {
      cache: Map<string, { provisionedAt: number }>;
    };
    for (const entry of internals.cache.values()) {
      entry.provisionedAt -= 2 * 60 * 60 * 1000;
    }

    const second = await renetProvisioner.provision(config, { localBinaryPath: '/tmp/renet' });
    expect(second.success).toBe(true);
    expect(second.arch).toBe('amd64');
    expect(mockInstances).toHaveLength(2);
    // Arch memo: the second connection never runs `uname -m`.
    expect(
      getMockInstance(1).exec.mock.calls.some(([command]) => String(command) === 'uname -m')
    ).toBe(false);
  });
});

/** A shared-SFTP stand-in whose exec answers from `answer`, recording every command. */
function fakeSftp(answer: (command: string) => string) {
  return {
    exec: vi.fn<(command: string) => Promise<string>>((command: string) =>
      Promise.resolve(answer(command))
    ),
    writeFile: vi.fn((_path: string, _data: Buffer) => Promise.resolve()),
    exists: vi.fn((_path: string) => Promise.resolve(false)),
  };
}

/** Anything that would change the machine: staging, activation, symlinks, restarts, locks. */
const MUTATING_COMMAND = /mv -f|mv -Tf|ln -s|systemctl|flock|mkdir|chmod|rm -f/;

function probeAnswer(slots: {
  slot?: { hash: string; version: string };
  current?: { hash: string; version: string };
}): (command: string) => string {
  return (command: string) => {
    if (command === 'uname -m') return 'x86_64\n';
    if (command.includes('SLOT_HASH')) {
      const lines: string[] = [];
      lines.push(
        slots.slot
          ? `SLOT_HASH ${slots.slot.hash}\nSLOT_VERSION renet version ${slots.slot.version}`
          : 'SLOT_ABSENT'
      );
      lines.push(
        slots.current
          ? `CURRENT_HASH ${slots.current.hash}\nCURRENT_VERSION renet version ${slots.current.version}`
          : 'CURRENT_ABSENT'
      );
      return `${lines.join('\n')}\n`;
    }
    throw new Error(`Unexpected command: ${command}`);
  };
}

const TEST_HOST = { host: 'inspect-host', username: 'u', privateKey: 'key' };

describe('inspect (read-only)', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mockInstances.length = 0;
    readFileMock.mockResolvedValue(Buffer.from('renet-binary'));
    statMock.mockResolvedValue({ mtimeMs: 1_000, size: 12 });
    computeSha256Mock.mockReturnValue('local-hash');
  });

  it('reports hash drift without staging, activating, locking or restarting anything', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const sftp = fakeSftp(
      probeAnswer({
        slot: { hash: 'remote-hash', version: VERSION },
        current: { hash: 'remote-hash', version: VERSION },
      })
    );

    const result = await renetProvisioner.inspect(
      TEST_HOST,
      { localBinaryPath: '/tmp/renet' },
      sftp as never
    );

    expect(result.drift).toBe('hash');
    expect(result.remotePath).toBe(remoteInstallPath);
    expect(result.remoteHash).toBe('remote-hash');
    expect(result.localHash).toBe('local-hash');
    const commands = sftp.exec.mock.calls.map(([command]) => command);
    expect(commands.filter((command) => MUTATING_COMMAND.test(command))).toEqual([]);
    expect(sftp.writeFile).not.toHaveBeenCalled();
    expect(executeRsyncMock).not.toHaveBeenCalled();
  });

  it('reports version drift when the remote runs another release', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const sftp = fakeSftp(
      probeAnswer({
        slot: { hash: 'remote-hash', version: '0.0.1' },
        current: { hash: 'remote-hash', version: '0.0.1' },
      })
    );

    const result = await renetProvisioner.inspect(
      TEST_HOST,
      { localBinaryPath: '/tmp/renet' },
      sftp as never
    );

    expect(result.drift).toBe('version');
    expect(result.remoteVersion).toBe('0.0.1');
  });

  it('reports missing with no path when neither slot nor current holds a binary', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const sftp = fakeSftp(probeAnswer({}));

    const result = await renetProvisioner.inspect(
      TEST_HOST,
      { localBinaryPath: '/tmp/renet' },
      sftp as never
    );

    expect(result.drift).toBe('missing');
    expect(result.remotePath).toBeNull();
  });

  it('falls back to current when this version has no slot on the machine', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const sftp = fakeSftp(probeAnswer({ current: { hash: 'local-hash', version: VERSION } }));

    const result = await renetProvisioner.inspect(
      TEST_HOST,
      { localBinaryPath: '/tmp/renet' },
      sftp as never
    );

    expect(result.drift).toBe('none');
    expect(result.remotePath).toMatch(/\/current\/renet$/);
  });
});

describe('provision uploadGuard', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mockInstances.length = 0;
    readFileMock.mockResolvedValue(Buffer.from('renet-binary'));
    statMock.mockResolvedValue({ mtimeMs: 1_000, size: 12 });
    computeSha256Mock.mockReturnValue('local-hash');
    getRsyncCommandMock.mockResolvedValue('rsync');
  });

  function provisionAnswer(remoteHash: string): (command: string) => string {
    return (command: string) => {
      if (command === 'uname -m') return 'x86_64\n';
      if (command.includes('flock -w 120')) {
        return remoteHash === 'local-hash' ? 'VERIFIED\n' : 'UPDATED CURRENT_UPDATED\n';
      }
      if (command.includes(' version 2>/dev/null')) return `${remoteHash}\n`;
      if (command.includes('command -v rsync')) return '';
      if (command.startsWith('readlink ')) return '';
      if (command.includes('find ')) return '';
      if (command.includes('sha256sum')) return `${remoteHash}\n`;
      if (command.startsWith('rm -f ')) return '';
      throw new Error(`Unexpected command: ${command}`);
    };
  }

  it('runs the guard when the remote hash differs, before staging', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const sftp = fakeSftp(provisionAnswer('remote-hash'));
    const uploadGuard = vi.fn(() => {
      expect(sftp.writeFile).not.toHaveBeenCalled();
    });

    const result = await renetProvisioner.provision(
      TEST_HOST,
      { localBinaryPath: '/tmp/renet', uploadGuard },
      sftp as never
    );

    expect(result.success).toBe(true);
    expect(uploadGuard).toHaveBeenCalledTimes(1);
    expect(sftp.writeFile).toHaveBeenCalledTimes(1);
  });

  it('does not run the guard when the remote already matches', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const sftp = fakeSftp(provisionAnswer('local-hash'));
    const uploadGuard = vi.fn();

    const result = await renetProvisioner.provision(
      TEST_HOST,
      { localBinaryPath: '/tmp/renet', uploadGuard },
      sftp as never
    );

    expect(result.success).toBe(true);
    expect(uploadGuard).not.toHaveBeenCalled();
  });

  it('a throwing guard stops the provision before anything is staged', async () => {
    const { renetProvisioner } = await import('../renet/renet-provisioner.js');
    const sftp = fakeSftp(provisionAnswer('remote-hash'));
    const uploadGuard = vi.fn(() => {
      throw new Error('dirty renet tree');
    });

    const result = await renetProvisioner.provision(
      TEST_HOST,
      { localBinaryPath: '/tmp/renet', uploadGuard },
      sftp as never
    );

    expect(result.success).toBe(false);
    expect(result.error).toContain('dirty renet tree');
    expect(sftp.writeFile).not.toHaveBeenCalled();
    const commands = sftp.exec.mock.calls.map(([command]) => command);
    expect(commands.some((command) => /flock|find |command -v rsync/.test(command))).toBe(false);
  });
});

describe('buildRouterRefreshCommand', () => {
  // The router unit carries the Docker socket glob, so an upgraded router gets its unit re-rendered by the new binary before the restart, or it keeps scanning the old socket layout.
  it('re-installs an active router from the updated binary before restarting it', async () => {
    const { buildRouterRefreshCommand } = await import('../renet/router-engine.js');
    const cmd = buildRouterRefreshCommand('/usr/lib/rediacc/renet/1.2.3/renet', '/c/renet');
    const active = cmd.indexOf('sudo systemctl is-active --quiet rediacc-router && ');
    const install = cmd.indexOf("sudo '/usr/lib/rediacc/renet/1.2.3/renet' proxy install");
    const restart = cmd.indexOf('then sudo systemctl restart rediacc-router && echo RESTARTED');
    expect(active).toBe(0);
    expect(install).toBeGreaterThan(active);
    expect(restart).toBeGreaterThan(install);
    expect(cmd.endsWith('|| true')).toBe(true);
  });
});
