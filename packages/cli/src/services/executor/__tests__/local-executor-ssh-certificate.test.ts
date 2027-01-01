/**
 * The local executor hands the member pass certificate to the vault (8a00beed): getLocalConfig's
 * `sshCertificate` reaches buildLocalVault as `sshCertificate` when the config's `sshPrivateKey` is
 * the pass key, and is dropped when the key was read from a key file instead, since the certificate
 * certifies only the pass key.
 *
 * The SSH layer and the config service are the recording fakes job-start-directives.test.ts uses.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setOutputFormat } from '../../../utils/errors.js';
import { resetInvocationMinter } from '../../jobs/attach.js';
import { setJobExecutionTiming } from '../detached-execution.js';

const GUID = '22222222-2222-4222-8222-222222222222';

const {
  mockExecStreaming,
  mockGetLocalConfig,
  mockGetLocalMachine,
  mockListStorages,
  mockListRepositories,
  mockGetRepository,
} = vi.hoisted(() => ({
  mockExecStreaming: vi.fn(),
  mockGetLocalConfig: vi.fn(),
  mockGetLocalMachine: vi.fn(),
  mockListStorages: vi.fn(),
  mockListRepositories: vi.fn(),
  mockGetRepository: vi.fn(),
}));

vi.mock('../../../remote/sftp/index.js', () => ({
  SFTPClient: class MockSFTPClient {
    connect = vi.fn();
    close = vi.fn();
    exec = vi.fn();
    execStreaming = mockExecStreaming;
    isConnected = () => true;
  },
}));

vi.mock('../../config/config-resources.js', () => ({
  configService: {
    getLocalConfig: mockGetLocalConfig,
    getLocalMachine: mockGetLocalMachine,
    getRepository: mockGetRepository,
    getRepositoryKey: (ref: string) => Promise.resolve(`${ref}:copy`),
    listStorages: mockListStorages,
    listRepositories: mockListRepositories,
  },
}));

vi.mock('../../account/license.js', () => ({
  refreshRepoLicensesBatch: vi.fn(),
  issueRepoLicense: vi.fn(),
  refreshRepoLicenseIdentity: vi.fn(),
}));

vi.mock('../../../utils/agent-guard.js', () => ({
  isAgentEnvironment: vi.fn().mockReturnValue(false),
}));

vi.mock('../../account/license-refresh-state.js', () => ({
  isRefreshDue: vi.fn().mockResolvedValue(false),
  markRefreshAttempted: vi.fn().mockResolvedValue(undefined),
}));

// A vault shaped like buildLocalVault's (task, params, repositories keyed by GUID), so the directives have their real targets.
vi.mock('../../renet/renet-execution.js', () => ({
  buildLocalVault: vi.fn((opts: { functionName: string; params: Record<string, unknown> }) =>
    JSON.stringify({
      marker: 'vault',
      task: { function: opts.functionName, repository: GUID },
      params: opts.params,
      repositories: {
        [GUID]: {
          guid: GUID,
          name: 'mail',
          ...(typeof opts.params.network_id === 'number'
            ? { network_id: opts.params.network_id }
            : {}),
        },
      },
    })
  ),
  acquireRemoteRenet: vi.fn(() => ({ remotePath: '/usr/bin/renet', uploaded: false })),
  readSSHKey: vi.fn(() => 'PRIVATE_KEY'),
  readOptionalSSHKey: vi.fn(() => 'PUBLIC_KEY'),
  verifyMachineSetup: vi.fn(),
  getLocalRenetPath: vi.fn(),
}));

const { localExecutorService } = await import('../local-executor.js');
const { buildLocalVault } = await import('../../renet/renet-execution.js');

const JOB_ID = 'j18c1994eaa33d30d-3d9813b2';
const CERT = 'ssh-ed25519-cert-v01@openssh.com AAAApass member:u-1';

type Handlers = { stdin?: string; onStdout?: (data: Buffer) => void };
const line = (value: unknown) => `${JSON.stringify(value)}\n`;
const started =
  line({ type: 'job_handle', job_id: JOB_ID, unit: 'u', log_path: 'p' }) +
  line({
    type: 'job_status',
    job_id: JOB_ID,
    function: 'repository_up',
    state: 'succeeded',
    exit_code: 0,
    started_at: '2026-10-29T10:00:00Z',
    finished_at: '2026-10-29T10:00:01Z',
  });

/** The env values this file overwrote, as they were before the first test: restored, never just deleted. */
const SAVED_ENV = new Map<string, string | undefined>();

function setEnv(name: string, value: string): void {
  if (!SAVED_ENV.has(name)) SAVED_ENV.set(name, process.env[name]);
  process.env[name] = value;
}

function restoreEnv(name: string): void {
  const before = SAVED_ENV.get(name);
  if (before === undefined) delete process.env[name];
  else process.env[name] = before;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockExecStreaming.mockReset();
  mockExecStreaming.mockImplementation((_cmd: string, handlers: Handlers) => {
    handlers.onStdout?.(Buffer.from(started));
    return Promise.resolve(0);
  });
  setEnv('REDIACC_TELEMETRY_DISABLED', '1');
  setEnv('REDIACC_CONFIG', `execcert${Date.now()}`);
  resetInvocationMinter('inv-1');
  setJobExecutionTiming({ sleep: () => Promise.resolve() });
  setOutputFormat('table');
  mockGetLocalMachine.mockResolvedValue({
    machineName: 'hostinger',
    ip: '127.0.0.1',
    user: 'root',
    port: 22,
  });
  mockListStorages.mockResolvedValue([]);
  mockListRepositories.mockResolvedValue([{ name: 'mail', config: { repositoryGuid: GUID } }]);
  mockGetRepository.mockResolvedValue(undefined);
  vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
});

afterEach(() => {
  vi.restoreAllMocks();
  restoreEnv('REDIACC_TELEMETRY_DISABLED');
  restoreEnv('REDIACC_CONFIG');
  setJobExecutionTiming();
  resetInvocationMinter();
});

async function vaultInputsFor(config: Record<string, unknown>): Promise<Record<string, unknown>> {
  mockGetLocalConfig.mockResolvedValue({
    ssh: { privateKeyPath: '/tmp/id', publicKeyPath: '/tmp/id.pub' },
    ...config,
  });
  const result = await localExecutorService.execute({
    functionName: 'repository_up',
    machineName: 'hostinger',
    params: { repository: 'mail' },
    captureOutput: true,
    quietSpinners: true,
    requestId: 'inv-1:hostinger:1',
  });
  expect(result.exitCode).toBe(0);
  const calls = vi.mocked(buildLocalVault).mock.calls;
  expect(calls).toHaveLength(1);
  return calls[0][0] as unknown as Record<string, unknown>;
}

describe('the member pass certificate in the local executor vault', () => {
  it('passes the config certificate with the pass key it certifies', async () => {
    const inputs = await vaultInputsFor({ sshPrivateKey: 'PASS_KEY', sshCertificate: CERT });
    expect(inputs.sshPrivateKey).toBe('PASS_KEY');
    expect(inputs.sshCertificate).toBe(CERT);
  });

  it('drops the certificate when the key comes from a key file instead', async () => {
    const inputs = await vaultInputsFor({ sshCertificate: CERT });
    expect(inputs.sshPrivateKey).toBe('PRIVATE_KEY');
    expect(inputs.sshCertificate).toBeUndefined();
  });

  it('control: a plain stored key carries no certificate', async () => {
    const inputs = await vaultInputsFor({ sshPrivateKey: 'STORED_KEY' });
    expect(inputs.sshCertificate).toBeUndefined();
  });
});

describe('the repository in the local executor vault', () => {
  it('is the one a bare name was judged by, in a family of several', async () => {
    mockListRepositories.mockResolvedValue([
      { name: 'mail:latest', config: { repositoryGuid: GUID } },
      { name: 'mail:copy', config: { repositoryGuid: 'copy', grandGuid: GUID } },
    ]);
    const inputs = await vaultInputsFor({ sshPrivateKey: 'STORED_KEY' });
    expect(inputs.judgedKey).toBe('mail:copy');
  });
});
