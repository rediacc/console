/**
 * The identity refresh runs after renet already did the work, so its failure must not turn the call into a failure:
 * the caller records the result (`repo commit`) only on success. 2026-12-22: a refresh refused over a foreign account
 * server left six commit images on a test machine that no config recorded.
 */

import { WK_ACCOUNT_DEV_PORT } from '@rediacc/shared/config/well-known.generated';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { state, mockExecStreaming, mockRefresh, mockWarn } = vi.hoisted(() => {
  const state = { exitCode: 0 };
  return {
    state,
    mockRefresh: vi.fn(),
    mockWarn: vi.fn(),
    // Every requested function runs as a machine job: one attached `job start` stream of handle and status trailer.
    mockExecStreaming: vi.fn((_cmd: string, opts: { onStdout?: (d: string) => void }) => {
      const jobId = 'j18c1994eaa33d30d-3d9813b2';
      opts.onStdout?.(
        `${JSON.stringify({ type: 'job_handle', job_id: jobId, unit: 'u', log_path: 'p' })}\n` +
          `${JSON.stringify({
            type: 'job_status',
            job_id: jobId,
            function: 'repository_commit',
            state: state.exitCode === 0 ? 'succeeded' : 'failed',
            exit_code: state.exitCode,
            started_at: '2026-12-22T10:00:00Z',
            finished_at: '2026-12-22T10:00:01Z',
          })}\n`
      );
      return Promise.resolve(state.exitCode);
    }),
  };
});

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../machine/machine-connection.js', () => {
  const sftp = { exec: vi.fn(() => Promise.resolve('')), execStreaming: mockExecStreaming };
  return {
    machineConnections: {
      acquireFor: vi.fn(() =>
        Promise.resolve({ sftp, ensure: () => Promise.resolve(sftp), release: vi.fn() })
      ),
    },
    withSharedOrPooledSftp: vi.fn(),
  };
});
vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getLocalConfig: vi.fn(() =>
      Promise.resolve({
        sshPrivateKey: 'PRIVATE_KEY',
        sshPublicKey: 'PUBLIC_KEY',
        ssh: { privateKeyPath: '/tmp/id', publicKeyPath: '/tmp/id.pub' },
      })
    ),
    getLocalMachine: vi.fn(() =>
      Promise.resolve({ ip: '127.0.0.1', user: 'root', port: 22, knownHosts: 'kh' })
    ),
    getRepository: vi.fn(() => Promise.resolve(undefined)),
    getRepositoryKey: vi.fn(() => Promise.resolve(undefined)),
    listStorages: vi.fn(() => Promise.resolve([])),
    listRepositories: vi.fn(() => Promise.resolve([])),
  },
}));
vi.mock('../local-executor-provision.js', () => ({
  provisionAndVerify: vi.fn(() =>
    Promise.resolve({
      remoteRenetPath: '/usr/bin/renet',
      renetUploaded: false,
      routerRefreshDue: false,
    })
  ),
}));
vi.mock('../session-converge.js', () => ({
  sessionConvergeDeps: vi.fn(() => ({})),
  prepareSessionVault: vi.fn((_s, _d, _o, vault: string) => Promise.resolve(vault)),
}));
vi.mock('../../renet/renet-execution.js', () => ({
  buildLocalVault: vi.fn(() => '{"task":{}}'),
  acquireRemoteRenet: vi.fn(),
  readSSHKey: vi.fn(() => 'PRIVATE_KEY'),
  readOptionalSSHKey: vi.fn(() => 'PUBLIC_KEY'),
  verifyMachineSetup: vi.fn(),
}));
vi.mock('../license-recovery.js', () => ({
  maybeRefreshRepoIdentity: mockRefresh,
  needsLicenseRecovery: vi.fn(() => false),
  refreshRepoIdentityFor: vi.fn(),
  resolveLicenseFailure: vi.fn(),
}));
vi.mock('../../core/output.js', () => ({
  outputService: {
    info: vi.fn(),
    warn: mockWarn,
    setOperationDuration: vi.fn(),
    getCommandName: () => undefined,
  },
}));
vi.mock('../../telemetry/telemetry.js', () => ({
  isTelemetryDisabled: () => true,
  telemetryService: { annotateCommand: vi.fn() },
}));
vi.mock('../../telemetry/otlp-credentials.js', () => ({
  agentTelemetry: vi.fn(() => Promise.resolve(null)),
  fetchOtlpCredentials: vi.fn(),
}));
vi.mock('../../core/audit.js', () => ({ auditService: { recordOperation: vi.fn() } }));

const { localExecutorService } = await import('../local-executor.js');

const REFUSAL = `skipped: issued by http://localhost:${WK_ACCOUNT_DEV_PORT}, not this config's account server`;

function commit() {
  return localExecutorService.execute({
    functionName: 'repository_commit',
    machineName: 'hostinger',
    params: { repository: 'app-a' },
    captureOutput: true,
    quietSpinners: true,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  state.exitCode = 0;
  mockRefresh.mockResolvedValue(undefined);
});

describe('the identity refresh after a successful operation', () => {
  it('keeps the success when the refresh fails, and warns with the machine and the reason', async () => {
    mockRefresh.mockRejectedValue(new Error(REFUSAL));

    const result = await commit();

    expect(result.success).toBe(true);
    expect(result.exitCode).toBe(0);
    expect(mockWarn).toHaveBeenCalledWith(
      `warnings.licenseIdentityRefreshFailed:${JSON.stringify({ machine: 'hostinger', reason: REFUSAL })}`
    );
  });

  it('warns nothing when the refresh succeeds', async () => {
    const result = await commit();

    expect(result.success).toBe(true);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(mockWarn).not.toHaveBeenCalled();
  });

  it('leaves a failed operation failed and runs no refresh', async () => {
    state.exitCode = 1;

    const result = await commit();

    expect(result.success).toBe(false);
    expect(mockRefresh).not.toHaveBeenCalled();
  });
});
