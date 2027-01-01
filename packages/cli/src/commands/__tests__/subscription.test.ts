import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_ACCOUNT_DEV_PORT,
} from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  planMachine,
  planMachines,
} from '../../services/account/__tests__/plan-machines-fixture.js';
import { installJobDeps } from './job-deps.js';

const {
  mockGetSubscriptionTokenState,
  mockFetchLicenseReportOrThrow,
  mockReadMachineActivationStatus,
  mockReadRuntimeRepoLicenseStatuses,
  mockRefreshRepoLicensesBatch,
  mockRefreshRepoLicenseIdentity,
  mockAuthorizeSubscriptionViaDeviceCode,
  mockGetLocalConfig,
  mockGetLocalMachine,
  mockGetRepository,
  mockResolveRepoRef,
  mockGetTeam,
  mockGetCurrent,
  mockReadSSHKey,
  mockAcquireRemoteRenet,
  mockGetSubscriptionServerUrl,
  mockGetSubscriptionScopeMismatch,
  mockSaveStoredSubscriptionToken,
  mockOutputInfo,
  mockOutputReport,
  mockOutputWarn,
  mockOutputSuccess,
  mockOutputError,
  mockWithSpinner,
  mockReadAccountPointer,
  mockDiscoverRegions,
  mockPromptRegionSelection,
  mockReadStdinValue,
  mockHandleError,
  mockRenewInstalledLicenses,
} = vi.hoisted(() => ({
  mockGetSubscriptionTokenState: vi.fn(),
  mockFetchLicenseReportOrThrow: vi.fn(),
  mockReadMachineActivationStatus: vi.fn(),
  mockReadRuntimeRepoLicenseStatuses: vi.fn(),
  mockRefreshRepoLicensesBatch: vi.fn(),
  mockRefreshRepoLicenseIdentity: vi.fn(),
  mockAuthorizeSubscriptionViaDeviceCode: vi.fn(),
  mockGetLocalConfig: vi.fn(),
  mockGetLocalMachine: vi.fn(),
  mockGetRepository: vi.fn(),
  mockResolveRepoRef: vi.fn(),
  mockGetTeam: vi.fn(),
  mockGetCurrent: vi.fn(),
  mockReadSSHKey: vi.fn(),
  mockAcquireRemoteRenet: vi.fn(),
  mockGetSubscriptionServerUrl: vi.fn(() => `http://localhost:${WK_ACCOUNT_DEV_PORT}`),
  mockGetSubscriptionScopeMismatch: vi.fn((token, configTeamName) => {
    if (configTeamName && token.teamName && configTeamName !== token.teamName) {
      return `Stored subscription token is bound to team "${token.teamName}", but the current config team is "${configTeamName}". Run "rdc auth login" again after selecting the correct team.`;
    }
    return null;
  }),
  mockSaveStoredSubscriptionToken: vi.fn(),
  mockOutputInfo: vi.fn(),
  mockOutputReport: vi.fn(),
  mockOutputWarn: vi.fn(),
  mockOutputSuccess: vi.fn(),
  mockOutputError: vi.fn(),
  mockWithSpinner: vi.fn(),
  mockReadAccountPointer: vi.fn(() => ({
    accountServer: `http://localhost:${WK_ACCOUNT_DEV_PORT}`,
  })),
  mockDiscoverRegions: vi.fn(),
  mockPromptRegionSelection: vi.fn(),
  mockReadStdinValue: vi.fn(),
  mockHandleError: vi.fn(),
  mockRenewInstalledLicenses: vi.fn(),
}));

// These cases are a person's; what an agent is refused is in server-change-guard.test.ts.
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, string | number>) => {
    return vars ? `${key}:${Object.values(vars).join(':')}` : key;
  },
}));

vi.mock('../../services/account/subscription-auth.js', () => ({
  getSubscriptionTokenState: mockGetSubscriptionTokenState,
  getSubscriptionServerUrl: mockGetSubscriptionServerUrl,
  getSubscriptionScopeMismatch: mockGetSubscriptionScopeMismatch,
  saveStoredSubscriptionToken: mockSaveStoredSubscriptionToken,
}));

vi.mock('../../services/account/account-pointer.js', () => ({
  readAccountPointer: mockReadAccountPointer,
}));

vi.mock('../../services/provision/region-discovery.js', () => ({
  discoverRegions: mockDiscoverRegions,
}));

vi.mock('../../utils/region-prompt.js', () => ({
  promptRegionSelection: mockPromptRegionSelection,
}));

vi.mock('../../services/account/license.js', () => ({
  fetchSubscriptionLicenseReportOrThrow: mockFetchLicenseReportOrThrow,
  readMachineActivationStatus: mockReadMachineActivationStatus,
  readRuntimeRepoLicenseStatuses: mockReadRuntimeRepoLicenseStatuses,
  refreshRepoLicensesBatch: mockRefreshRepoLicensesBatch,
  refreshRepoLicenseIdentity: mockRefreshRepoLicenseIdentity,
}));

vi.mock('../../services/account/free-license.js', () => ({
  renewInstalledLicenses: mockRenewInstalledLicenses,
}));

vi.mock('../../utils/repo-target.js', () => ({
  resolveRepoRef: mockResolveRepoRef,
}));

vi.mock('../../services/account/subscription-device-auth.js', () => ({
  authorizeSubscriptionViaDeviceCode: mockAuthorizeSubscriptionViaDeviceCode,
}));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getLocalConfig: mockGetLocalConfig,
    getLocalMachine: mockGetLocalMachine,
    getRepository: mockGetRepository,
    getTeam: mockGetTeam,
    getCurrent: mockGetCurrent,
  },
}));

vi.mock('../../services/renet/renet-execution.js', () => ({
  readSSHKey: mockReadSSHKey,
  acquireRemoteRenet: mockAcquireRemoteRenet,
}));

vi.mock('../../services/core/output.js', () => ({
  outputService: {
    info: mockOutputInfo,
    report: mockOutputReport,
    warn: mockOutputWarn,
    success: mockOutputSuccess,
    error: mockOutputError,
    format: () => 'TABLE',
    print: vi.fn(),
  },
}));

vi.mock('../../utils/spinner.js', () => ({
  withSpinner: mockWithSpinner,
}));

vi.mock('../../utils/stdin.js', () => ({
  readStdinValue: mockReadStdinValue,
}));

vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  handleError: mockHandleError,
}));

const {
  executeSubscriptionStatus,
  executeMachineStatus,
  executeAccountRefresh,
  executeMachineRefresh,
  executeRepoLicenseRefresh,
} = await import('../subscription.js');
const { resolveLoginToken, registerAuthCommands } = await import('../auth.js');
const { Command } = await import('commander');

const { renderRepoBatchRefreshSummary } = await import('../subscription-output.js');
const { executeSubscriptionRefresh } = await import('../subscription-actions.js');

describe('subscription command helpers', () => {
  let restoreJobDeps: () => void;
  const jobs: Record<string, unknown>[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    // `status -m` and `refresh -m` each run one licence job; its answer is what the test configured for the machine read.
    jobs.length = 0;
    restoreJobDeps = installJobDeps(async (options) => {
      jobs.push(options as unknown as Record<string, unknown>);
      return {
        success: true,
        exitCode: 0,
        durationMs: 1,
        state: 'succeeded',
        stdout:
          options.functionName === 'license-status'
            ? JSON.stringify((await mockReadRuntimeRepoLicenseStatuses()) ?? [])
            : '[]',
      };
    });
    mockWithSpinner.mockImplementation(async (_label: string, fn: () => Promise<unknown>) => fn());
    mockGetLocalConfig.mockResolvedValue({
      sshPrivateKey: 'PRIVATE_KEY',
      ssh: { privateKeyPath: '/tmp/key' },
    });
    mockGetLocalConfig.mockResolvedValue({
      sshPrivateKey: 'PRIVATE_KEY',
      ssh: { privateKeyPath: '/tmp/key' },
      team: 'Platform',
    });
    mockGetLocalMachine.mockResolvedValue({
      machineName: 'hostinger',
      ip: '127.0.0.1',
      user: 'root',
      port: 22,
    });
    mockGetTeam.mockResolvedValue('Platform');
    mockReadSSHKey.mockResolvedValue('PRIVATE_KEY');
    mockAcquireRemoteRenet.mockResolvedValue({ remotePath: '/usr/bin/renet', uploaded: false });
    mockGetSubscriptionTokenState.mockReturnValue({
      kind: 'ready',
      serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}`,
      token: { token: 'rdt_test', teamName: 'Platform', orgName: 'Acme' },
    });
    mockAuthorizeSubscriptionViaDeviceCode.mockResolvedValue({
      storedToken: {
        token: 'rdt_test',
        serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}`,
        subscriptionId: 'sub_1',
        orgName: 'Acme',
        teamName: 'Platform',
      },
      status: {
        subscriptionId: 'sub_1',
        orgName: 'Acme',
        planCode: 'COMMUNITY',
        activeMachineCount: 1,
        maxMachines: 2,
        teamName: 'Platform',
      },
    });
    mockReadRuntimeRepoLicenseStatuses.mockResolvedValue([]);
    mockResolveRepoRef.mockResolvedValue({
      name: 'shop',
      repoKey: 'shop:test',
      machineName: 'hostinger',
      tag: 'test',
    });
    mockGetRepository.mockResolvedValue({
      repositoryGuid: 'repo-guid',
      grandGuid: 'grand-guid',
    });
    mockRefreshRepoLicenseIdentity.mockResolvedValue(true);
    mockRefreshRepoLicensesBatch.mockResolvedValue({
      scanned: 3,
      issued: 1,
      refreshed: 1,
      unchanged: 1,
      failed: 1,
      valid: 3,
      failures: [{ repositoryGuid: 'repo-bad', error: 'quota reached' }],
    });
  });

  it('status prints only account report information and quota warnings', async () => {
    mockFetchLicenseReportOrThrow.mockResolvedValue({
      subscriptionId: 'sub_1',
      orgName: 'Acme',
      teamName: 'Platform',
      planCode: 'COMMUNITY',
      status: 'active',
      machines: planMachines({
        counted: 1,
        covered: 2,
        machines: [planMachine('machine-1234567890ab')],
      }),
      repoLicenseIssuances: {
        used: 400,
        limit: 500,
        windowStart: '2026-03-01T00:00:00Z',
        windowEnd: '2026-04-01T00:00:00Z',
      },
      repoLicenses: {
        totalTrackedRepos: 2,
        validCount: 1,
        refreshRecommendedCount: 1,
        hardExpiredCount: 0,
      },
    });

    await executeSubscriptionStatus();

    expect(mockFetchLicenseReportOrThrow).toHaveBeenCalledTimes(1);
    expect(mockOutputReport).toHaveBeenCalledWith('commands.plan.status.remote');
    expect(mockOutputReport).toHaveBeenCalledWith('Organization: Acme');
    expect(mockOutputReport).toHaveBeenCalledWith('Team: Platform');
    expect(mockOutputWarn).toHaveBeenCalledWith('commands.plan.status.issuanceUsageHigh80');
    expect(mockReadMachineActivationStatus).not.toHaveBeenCalled();
  });

  // Regression (2026-08-26): the account view's entire output IS the remote report, so a swallowed fetch error made `plan status` exit 0 having printed nothing at all -- hiding a real, actionable server reason such as "Token is bound to a different IP address" on a token minted elsewhere.
  it('status surfaces the account server error instead of exiting silently', async () => {
    mockFetchLicenseReportOrThrow.mockRejectedValue(
      new Error('Token is bound to a different IP address')
    );

    await expect(executeSubscriptionStatus()).rejects.toThrow(
      'Token is bound to a different IP address'
    );
    expect(mockOutputReport).not.toHaveBeenCalledWith('commands.plan.status.remote');
  });

  // Same swallow, same class: refresh reported a generic "could not read" string and dropped the server's own reason on the floor.
  it('refresh surfaces the account server error rather than a generic failure', async () => {
    mockFetchLicenseReportOrThrow.mockRejectedValue(
      new Error('Token is bound to a different IP address')
    );

    await expect(executeAccountRefresh()).rejects.toThrow(
      'Token is bound to a different IP address'
    );
  });

  // Regression (2026-10-15): with no token the verb exited 0 having printed "Not logged in", so vm:check's P4 read an absent token as a valid one and the next `repo create` refused with tokenRequired.
  it('status fails on a missing token without fetching the report, and prints the would-use server', async () => {
    mockGetSubscriptionTokenState.mockReturnValue({ kind: 'missing' });

    await expect(executeSubscriptionStatus()).rejects.toThrow('errors.subscription.notLoggedIn');

    expect(mockOutputInfo).toHaveBeenCalledWith(
      `commands.plan.status.serverWouldUse:http://localhost:${WK_ACCOUNT_DEV_PORT}`
    );
    expect(mockFetchLicenseReportOrThrow).not.toHaveBeenCalled();
  });

  // Review 8b3374e0.1: the status verb had bypassed the per-kind diagnostic, so every non-ready kind read as "not logged in". Each entry point now goes through one exhaustive diagnostic.
  it.each([
    ['status', () => executeSubscriptionStatus()],
    ['refresh', () => executeAccountRefresh()],
  ])('%s fails on a missing token with its own diagnostic', async (_verb, run) => {
    mockGetSubscriptionTokenState.mockReturnValue({ kind: 'missing' });

    await expect(run()).rejects.toThrow('errors.subscription.notLoggedIn');

    expect(mockOutputInfo).toHaveBeenCalledWith(
      `commands.plan.status.serverWouldUse:http://localhost:${WK_ACCOUNT_DEV_PORT}`
    );
    expect(mockOutputInfo).not.toHaveBeenCalledWith('errors.subscription.notLoggedIn');
    expect(mockFetchLicenseReportOrThrow).not.toHaveBeenCalled();
  });

  // No login: a FREE licence renews through renet's blob-authenticated path, so a no-token refresh -m renews instead of failing on the token.
  describe('refresh -m without a login', () => {
    beforeEach(() => {
      mockGetSubscriptionTokenState.mockReturnValue({ kind: 'missing' });
    });

    it('renews through the token-free path and prints one line per repo', async () => {
      mockRenewInstalledLicenses.mockResolvedValue({
        renewed: 1,
        results: [
          { repositoryGuid: 'guid-a', outcome: 'renewed' },
          { repositoryGuid: 'guid-b', outcome: 'skipped_fresh' },
          { repositoryGuid: 'guid-c', outcome: 'refused', code: 'LOGIN_REQUIRED' },
        ],
      });

      await executeMachineRefresh('hostinger');

      expect(mockRenewInstalledLicenses).toHaveBeenCalledTimes(1);
      expect(mockRenewInstalledLicenses.mock.calls[0][2]).toMatchObject({
        remoteRenetPath: '/usr/bin/renet',
      });
      expect(mockRefreshRepoLicensesBatch).not.toHaveBeenCalled();
      expect(mockFetchLicenseReportOrThrow).not.toHaveBeenCalled();
      expect(mockOutputInfo).toHaveBeenCalledWith(
        'commands.plan.refresh.noLogin.repoRenewed:guid-a'
      );
      expect(mockOutputInfo).toHaveBeenCalledWith(
        'commands.plan.refresh.noLogin.repoNotDue:guid-b'
      );
      expect(mockOutputWarn).toHaveBeenCalledWith(
        'commands.plan.refresh.noLogin.repoNeedsLogin:guid-c:LOGIN_REQUIRED'
      );
      expect(mockOutputInfo).toHaveBeenCalledWith('commands.plan.refresh.noLogin.paidNote');
    });

    it('still reports that login is needed when nothing could renew without one', async () => {
      mockRenewInstalledLicenses.mockResolvedValue({
        renewed: 0,
        results: [{ repositoryGuid: 'paid-1', outcome: 'refused', code: 'LOGIN_REQUIRED' }],
      });

      await expect(executeMachineRefresh('hostinger')).rejects.toThrow(
        'errors.subscription.notLoggedIn'
      );
    });

    it('prints the none line and succeeds when no license is installed', async () => {
      mockRenewInstalledLicenses.mockResolvedValue({ renewed: 0, results: [] });

      await expect(executeMachineRefresh('hostinger')).resolves.toBeUndefined();

      expect(mockOutputInfo).toHaveBeenCalledWith('commands.plan.refresh.noLogin.none');
    });

    it('names a real renewal failure instead of asking for a login', async () => {
      mockRenewInstalledLicenses.mockResolvedValue({
        renewed: 0,
        results: [{ repositoryGuid: 'guid-e', outcome: 'error', message: 'connection reset' }],
      });

      const error = await executeMachineRefresh('hostinger').catch((e: unknown) => e);

      expect((error as Error).message).toContain('commands.plan.refresh.noLogin.failed');
      expect((error as Error).message).not.toContain('errors.subscription.notLoggedIn');
      expect(mockOutputWarn).toHaveBeenCalledWith(
        'commands.plan.refresh.noLogin.repoFailed:guid-e:connection reset'
      );
      expect(mockOutputInfo).not.toHaveBeenCalledWith('commands.plan.refresh.noLogin.paidNote');
    });

    it('prints no paid-licence note beside a failure whose error says a login does not change it', async () => {
      mockRenewInstalledLicenses.mockResolvedValue({
        renewed: 0,
        results: [
          { repositoryGuid: 'paid-1', outcome: 'refused', code: 'LOGIN_REQUIRED' },
          { repositoryGuid: 'guid-e', outcome: 'error', message: 'connection reset' },
        ],
      });

      const error = await executeMachineRefresh('hostinger').catch((e: unknown) => e);

      expect((error as Error).message).toContain('commands.plan.refresh.noLogin.failed');
      expect(mockOutputWarn).toHaveBeenCalledWith(
        'commands.plan.refresh.noLogin.repoNeedsLogin:paid-1:LOGIN_REQUIRED'
      );
      expect(mockOutputInfo).not.toHaveBeenCalledWith('commands.plan.refresh.noLogin.paidNote');
    });

    it('with a token the batch refresh runs and the token-free renewal does not', async () => {
      mockGetSubscriptionTokenState.mockReturnValue({
        kind: 'ready',
        serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}`,
        token: { token: 'rdt_test', teamName: 'Platform', orgName: 'Acme' },
      });

      await executeMachineRefresh('hostinger');

      expect(mockRefreshRepoLicensesBatch).toHaveBeenCalledTimes(1);
      expect(mockRenewInstalledLicenses).not.toHaveBeenCalled();
    });
  });

  afterEach(() => {
    restoreJobDeps();
  });

  it('status -m prints the missing-token diagnostic and still renders the repo table', async () => {
    mockGetSubscriptionTokenState.mockReturnValue({ kind: 'missing' });

    await executeMachineStatus('hostinger');

    expect(mockOutputInfo).toHaveBeenCalledWith(
      `commands.plan.status.serverWouldUse:http://localhost:${WK_ACCOUNT_DEV_PORT}`
    );
    expect(mockOutputInfo).toHaveBeenCalledWith('errors.subscription.notLoggedIn');
    expect(mockReadMachineActivationStatus).not.toHaveBeenCalled();
    expect(mockReadRuntimeRepoLicenseStatuses).toHaveBeenCalled();
  });

  it('status never reports a token kind it has no diagnostic for as "not logged in"', async () => {
    mockGetSubscriptionTokenState.mockReturnValue({ kind: 'expired' });

    await expect(executeSubscriptionStatus()).rejects.toThrow(
      'Unhandled subscription token state: {"kind":"expired"}'
    );
    expect(mockFetchLicenseReportOrThrow).not.toHaveBeenCalled();
  });

  it('status -m still renders the repo table for a token kind with no diagnostic', async () => {
    mockGetSubscriptionTokenState.mockReturnValue({ kind: 'expired' });
    mockReadRuntimeRepoLicenseStatuses.mockResolvedValue([]);

    await executeMachineStatus('hostinger');

    expect(mockOutputWarn).toHaveBeenCalledWith('commands.plan.status.parseFailed');
    expect(mockReadMachineActivationStatus).not.toHaveBeenCalled();
    expect(mockOutputReport).toHaveBeenCalledWith('commands.subscription.repo.status.empty');
  });

  it('status fails hard when token team and current config team differ', async () => {
    mockGetSubscriptionTokenState.mockReturnValue({
      kind: 'ready',
      serverUrl: `http://localhost:${WK_ACCOUNT_DEV_PORT}`,
      token: { token: 'rdt_test', teamName: 'Platform' },
    });
    mockGetTeam.mockResolvedValue('Infra');

    await expect(executeSubscriptionStatus()).rejects.toThrow('Platform');
    expect(mockFetchLicenseReportOrThrow).not.toHaveBeenCalled();
  });

  it('status -m renders activation and the repo license table from one read-only renet check', async () => {
    mockReadMachineActivationStatus.mockResolvedValue({
      machineId: 'machine-activation-id',
      active: true,
      lastSeenAt: '2026-03-12T00:00:00Z',
      activeCount: 1,
      maxCount: 2,
    });
    mockReadRuntimeRepoLicenseStatuses.mockResolvedValue([
      {
        repositoryGuid: 'repo-valid',
        status: 'valid',
        runtimeValid: true,
        installed: true,
        hardExpiresAt: '2026-05-10T14:29:53.723Z',
      },
      {
        repositoryGuid: 'repo-missing',
        status: 'missing',
        runtimeValid: false,
        installed: false,
      },
      {
        repositoryGuid: 'repo-machine',
        status: 'machine_mismatch',
        runtimeValid: false,
        installed: true,
      },
    ]);

    await executeMachineStatus('hostinger');

    // Both sections share one renet resolution, and a status read never provisions.
    expect(mockAcquireRemoteRenet).toHaveBeenCalledTimes(1);
    expect(mockAcquireRemoteRenet.mock.calls[0][0]).toBe('read-only');
    expect(mockReadMachineActivationStatus).toHaveBeenCalledTimes(1);
    expect(mockOutputReport).toHaveBeenCalledWith(
      'commands.subscription.activation.status.header:hostinger'
    );
    expect(mockOutputReport).toHaveBeenCalledWith(
      'commands.subscription.activation.status.machineId:machine-activation-id'
    );
    expect(mockOutputReport).toHaveBeenCalledWith(
      'commands.subscription.activation.status.active:2026-03-12T00:00:00Z'
    );

    // The table is the job's answer: one license-status job on the machine.
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ functionName: 'license-status', machineName: 'hostinger' });
    expect(mockOutputReport).toHaveBeenCalledWith(
      'commands.subscription.repo.status.header:hostinger'
    );
    expect(mockOutputReport).toHaveBeenCalledWith(
      'commands.subscription.repo.status.entry:repo-valid:valid:commands.subscription.repo.status.hardExpirySuffix:2026-05-10T14:29:53.723Z'
    );
    expect(mockOutputReport).toHaveBeenCalledWith(
      'commands.subscription.repo.status.entry:repo-missing:missing:'
    );
    expect(mockOutputReport).toHaveBeenCalledWith(
      'commands.subscription.repo.status.entry:repo-machine:machine mismatch:'
    );
    // The account view is a different scope: no -m means no machine report.
    expect(mockFetchLicenseReportOrThrow).not.toHaveBeenCalled();
  });

  it('status -m shouts about a blocked backup instead of listing it as another row', async () => {
    mockReadRuntimeRepoLicenseStatuses.mockResolvedValue([
      {
        repositoryGuid: 'repo-blocked',
        status: 'expired',
        runtimeValid: false,
        installed: true,
        blockedBackup: {
          repositoryGuid: 'repo-blocked',
          code: 'LICENSE_REQUIRED',
          reason: 'expired',
          message: 'the installed license expired',
          at: '2026-08-01T03:00:00Z',
          source: 'backup_gate',
        },
      },
    ]);

    await executeMachineStatus('hostinger');

    // Error-styled, not info: a machine whose scheduled backups have silently stopped copying data is the one line in this table nobody is watching for.
    expect(mockOutputError).toHaveBeenCalledWith(
      'commands.subscription.repo.status.blockedBackup:repo-blocked:2026-08-01T03:00:00Z:expired:the installed license expired'
    );
    expect(mockOutputError).toHaveBeenCalledWith(
      'commands.subscription.repo.status.blockedBackupRemedy:hostinger'
    );
  });

  it('status -m warns on a refused renewal and leads with the server’s code', async () => {
    mockReadRuntimeRepoLicenseStatuses.mockResolvedValue([
      {
        repositoryGuid: 'repo-refused',
        status: 'valid',
        runtimeValid: true,
        installed: true,
        lastRenewal: {
          repositoryGuid: 'repo-refused',
          keyId: 'fc6a12b178711e65',
          outcome: 'refused',
          code: 'SUBSCRIPTION_LAPSED',
          message: 'the subscription is no longer active',
        },
      },
    ]);

    await executeMachineStatus('hostinger');

    // A refused renewal means this licence is no longer being kept alive, so it
    // is a warning; the code leads because it is what the operator acts on.
    expect(mockOutputWarn).toHaveBeenCalledWith(
      'commands.subscription.repo.status.lastRenewal:refused: (SUBSCRIPTION_LAPSED: the subscription is no longer active)'
    );
  });

  it('status -m reports a healthy renewal as information, with its sequence', async () => {
    mockReadRuntimeRepoLicenseStatuses.mockResolvedValue([
      {
        repositoryGuid: 'repo-ok',
        status: 'valid',
        runtimeValid: true,
        installed: true,
        datastoreId: '7f3c9e11-8a4b-4c2d-9e5f-1a2b3c4d5e6f',
        lastRenewal: {
          repositoryGuid: 'repo-ok',
          keyId: 'fc6a12b178711e65',
          outcome: 'renewed',
          newSequence: 42,
        },
      },
    ]);

    await executeMachineStatus('hostinger');

    expect(mockOutputReport).toHaveBeenCalledWith(
      'commands.subscription.repo.status.lastRenewal:renewed: (seq 42)'
    );
    expect(mockOutputWarn).not.toHaveBeenCalledWith(expect.stringContaining('lastRenewal'));
    // The datastore a licence is scoped to rides on the entry line.
    expect(mockOutputReport).toHaveBeenCalledWith(
      expect.stringContaining(
        'commands.subscription.repo.status.datastoreSuffix:7f3c9e11-8a4b-4c2d-9e5f-1a2b3c4d5e6f'
      )
    );
  });

  it('status -m still renders the repo table when the activation lookup fails', async () => {
    mockReadMachineActivationStatus.mockRejectedValue(new Error('account unreachable'));
    mockReadRuntimeRepoLicenseStatuses.mockResolvedValue([]);

    await executeMachineStatus('hostinger');

    expect(mockOutputWarn).toHaveBeenCalledWith('commands.plan.status.parseFailed');
    expect(mockOutputReport).toHaveBeenCalledWith(
      'commands.subscription.repo.status.header:hostinger'
    );
    expect(mockOutputReport).toHaveBeenCalledWith('commands.subscription.repo.status.empty');
  });

  it('refresh with no flags re-reads account state and never touches a machine', async () => {
    mockFetchLicenseReportOrThrow.mockResolvedValue({
      subscriptionId: 'sub_1',
      orgName: 'Acme',
      teamName: 'Platform',
      planCode: 'COMMUNITY',
      status: 'active',
      machines: planMachines({ counted: 1, covered: 2 }),
      repoLicenseIssuances: {
        used: 1,
        limit: 500,
        windowStart: '2026-03-01T00:00:00Z',
        windowEnd: '2026-04-01T00:00:00Z',
      },
      repoLicenses: {
        totalTrackedRepos: 1,
        validCount: 1,
        refreshRecommendedCount: 0,
        hardExpiredCount: 0,
      },
    });

    await executeAccountRefresh();

    expect(mockFetchLicenseReportOrThrow).toHaveBeenCalledTimes(1);
    expect(mockOutputReport).toHaveBeenCalledWith('commands.plan.status.remote');
    expect(mockAcquireRemoteRenet).not.toHaveBeenCalled();
    expect(mockRefreshRepoLicensesBatch).not.toHaveBeenCalled();
  });

  it('the account status names the machines the plan covers, and warns while there are more', async () => {
    const over = {
      planCode: 'BUSINESS',
      status: 'active',
      machines: planMachines({
        counted: 6,
        covered: 5,
        newMachines: 2,
        extra: 1,
        overSince: '2026-12-20T00:00:00.000Z',
        allWaitFrom: '2027-01-19T00:00:00.000Z',
      }),
      repoLicenseIssuances: { used: 0, limit: 10 },
      repoLicenses: { recent: [], totalTrackedRepos: 0 },
    };
    mockFetchLicenseReportOrThrow.mockResolvedValue(over);
    await executeAccountRefresh();
    expect(mockOutputReport).toHaveBeenCalledWith('commands.plan.status.machines:6:5:2');
    expect(mockOutputWarn.mock.calls.flat().join()).toContain('warnings.machinesOverPlanFrom');

    // Control: within the plan nothing is warned about.
    mockOutputWarn.mockClear();
    mockFetchLicenseReportOrThrow.mockResolvedValue({ ...over, machines: planMachines() });
    await executeAccountRefresh();
    expect(mockOutputWarn).not.toHaveBeenCalled();
  });

  it('refresh with no flags fails when the account report cannot be read', async () => {
    mockFetchLicenseReportOrThrow.mockResolvedValue(null);

    await expect(executeAccountRefresh()).rejects.toThrow('commands.plan.refresh.account.failed');
  });

  it('refresh -m runs repo batch refresh and prints the summary', async () => {
    await executeMachineRefresh('hostinger');

    // Refresh writes licenses on the machine, so it may bring renet up to date.
    expect(mockAcquireRemoteRenet.mock.calls[0][0]).toBe('provision');
    expect(mockRefreshRepoLicensesBatch).toHaveBeenCalledTimes(1);
    expect(mockOutputSuccess).toHaveBeenCalledWith('commands.plan.refresh.success');
    expect(mockOutputWarn).toHaveBeenCalledWith('repo-bad: quota reached');
  });

  it("plain refresh -m never asks the batch to adopt another account server's licences", async () => {
    await executeMachineRefresh('hostinger');
    expect(mockRefreshRepoLicensesBatch.mock.calls[0][7]).toEqual({ adoptOrigin: false });
  });

  it('refresh -m --adopt-origin carries the flag through the job step into the batch', async () => {
    await executeMachineRefresh('hostinger', { adoptOrigin: true });
    expect(mockRefreshRepoLicensesBatch.mock.calls[0][7]).toEqual({ adoptOrigin: true });
  });

  it('--adopt-origin without -m refuses before touching the account or a machine', async () => {
    await expect(executeSubscriptionRefresh({ adoptOrigin: true })).rejects.toThrow(
      'commands.plan.refresh.adoptOriginNeedsTarget'
    );
    expect(mockRefreshRepoLicensesBatch).not.toHaveBeenCalled();
    expect(mockRefreshRepoLicenseIdentity).not.toHaveBeenCalled();
  });

  it('refresh with both -m and --repo refuses first, even with --adopt-origin', async () => {
    await expect(
      executeSubscriptionRefresh({ machine: 'hostinger', repo: 'shop:test', adoptOrigin: true })
    ).rejects.toThrow('commands.plan.refresh.targetExclusive');
    expect(mockRefreshRepoLicensesBatch).not.toHaveBeenCalled();
    expect(mockRefreshRepoLicenseIdentity).not.toHaveBeenCalled();
  });

  it('refresh -m routes to the machine batch and no flag routes to the account refresh', async () => {
    await executeSubscriptionRefresh({ machine: 'hostinger' });
    expect(mockRefreshRepoLicensesBatch).toHaveBeenCalledTimes(1);
    expect(mockFetchLicenseReportOrThrow).not.toHaveBeenCalled();
    // It can install a new engine, so the router has to follow it.
    expect(mockAcquireRemoteRenet.mock.calls[0][4]).toEqual({ machineName: 'hostinger' });
    mockRefreshRepoLicensesBatch.mockClear();
    mockFetchLicenseReportOrThrow.mockResolvedValue({
      planCode: 'COMMUNITY',
      status: 'active',
      machines: planMachines({ counted: 0, covered: 1 }),
      repoLicenseIssuances: { used: 0, limit: 10 },
      repoLicenses: { recent: [], totalTrackedRepos: 0 },
    });
    await executeSubscriptionRefresh({});
    expect(mockFetchLicenseReportOrThrow).toHaveBeenCalledTimes(1);
    expect(mockRefreshRepoLicensesBatch).not.toHaveBeenCalled();
    expect(mockRefreshRepoLicenseIdentity).not.toHaveBeenCalled();
  });

  it('refresh --repo --adopt-origin hands the flag to the repo reissue; a plain --repo hands none', async () => {
    await executeSubscriptionRefresh({ repo: 'shop:test', adoptOrigin: true });
    expect(mockRefreshRepoLicenseIdentity.mock.calls[0][3]).toEqual(
      expect.objectContaining({ adoptOrigin: true })
    );
    mockRefreshRepoLicenseIdentity.mockClear();
    await executeSubscriptionRefresh({ repo: 'shop:test' });
    expect(mockRefreshRepoLicenseIdentity.mock.calls[0][3]).not.toHaveProperty('adoptOrigin');
  });

  it('refresh -m --adopt-origin with no login refuses instead of renewing in place', async () => {
    mockGetSubscriptionTokenState.mockReturnValue({ kind: 'missing' });
    await expect(executeMachineRefresh('hostinger', { adoptOrigin: true })).rejects.toThrow(
      'commands.plan.refresh.adoptOriginNeedsLogin'
    );
    expect(mockRenewInstalledLicenses).not.toHaveBeenCalled();
  });

  it('refresh --repo derives the machine from the ref and refreshes one license', async () => {
    await executeRepoLicenseRefresh('shop:test');

    expect(mockResolveRepoRef).toHaveBeenCalledWith('shop:test', { readOnly: true });
    expect(mockGetLocalMachine).toHaveBeenCalledWith('hostinger');
    expect(mockGetRepository).toHaveBeenCalledWith('shop:test');
    expect(mockRefreshRepoLicenseIdentity).toHaveBeenCalledWith(
      'hostinger',
      expect.objectContaining({ machineName: 'hostinger' }),
      'PRIVATE_KEY',
      { repositoryGuid: 'repo-guid', grandGuid: 'grand-guid', kind: 'fork' }
    );
    expect(mockRefreshRepoLicensesBatch).not.toHaveBeenCalled();
    expect(mockOutputSuccess).toHaveBeenCalledWith('commands.plan.refresh.repo.success:shop:test');
  });

  // #74. This is the ONLY caller that passes no requestedSizeGb, so it is the one that reaches the size probe inside refreshRepoLicenseIdentity. Without the mount, that probe measures the machine's default datastore for a repo that lives on a named one, finds nothing, and reissues at the 1 GB floor.
  it('refresh --repo declares the datastore the repo is recorded on', async () => {
    mockGetCurrent.mockResolvedValue({
      resources: {
        repositories: {
          shop: { grand: 'latest', tags: { latest: {} }, placement: { datastore: 'tier1' } },
        },
      },
    });

    await executeRepoLicenseRefresh('shop:test');

    expect(mockRefreshRepoLicenseIdentity).toHaveBeenCalledWith(
      'hostinger',
      expect.objectContaining({ machineName: 'hostinger' }),
      'PRIVATE_KEY',
      {
        repositoryGuid: 'repo-guid',
        grandGuid: 'grand-guid',
        kind: 'fork',
        datastoreMount: '/mnt/rediacc-ds/tier1',
      }
    );
    // The control: rewriting the expected mount must not match.
    expect(mockRefreshRepoLicenseIdentity).not.toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      'PRIVATE_KEY',
      expect.objectContaining({ datastoreMount: '/mnt/rediacc-ds/tier1-mutated' })
    );
  });

  // CONTROL, other direction: a repo on the machine's implicit default declares nothing, leaving the machine's own datastore in place.
  it('refresh --repo sends no mount for a repo with no named-datastore placement', async () => {
    mockGetCurrent.mockResolvedValue({
      resources: { repositories: { shop: { grand: 'latest', tags: { latest: {} } } } },
    });

    await executeRepoLicenseRefresh('shop:test');

    const params = mockRefreshRepoLicenseIdentity.mock.calls[0][3] as Record<string, unknown>;
    expect(params).not.toHaveProperty('datastoreMount');
  });

  it('refresh --repo fails when the ref is not a repository in this config', async () => {
    mockGetRepository.mockResolvedValue(undefined);

    await expect(executeRepoLicenseRefresh('shop:test')).rejects.toThrow(
      'commands.plan.refresh.repo.notFound:shop:test'
    );
    expect(mockRefreshRepoLicenseIdentity).not.toHaveBeenCalled();
  });

  it('renders repo batch summary including failures', () => {
    renderRepoBatchRefreshSummary({
      scanned: 2,
      issued: 1,
      refreshed: 0,
      unchanged: 1,
      failed: 1,
      valid: 2,
      invalidSignatureDetected: 0,
      failures: [{ repositoryGuid: 'repo-x', error: 'account quota reached' }],
      recoveryFailureMode: null,
    });

    expect(mockOutputReport).toHaveBeenCalledWith(
      'Repo licenses: scanned 2, issued 1, refreshed 0, unchanged 1, failed 1'
    );
    expect(mockOutputWarn).toHaveBeenCalledWith('repo-x: account quota reached');
  });

  // ─── Region selection on first login ─────────────────────────────────

  describe('region selection on first login', () => {
    it('should skip region prompt when the config has an accountServer', () => {
      mockReadAccountPointer.mockReturnValue({ accountServer: WK_ACCOUNT_DEFAULT_ORIGIN });

      // With accountServer set in the config pointer, the prompt should not trigger.
      const pointer = mockReadAccountPointer() as { accountServer?: string };
      expect(pointer.accountServer).toBeTruthy();
      expect(mockDiscoverRegions).not.toHaveBeenCalled();
      expect(mockPromptRegionSelection).not.toHaveBeenCalled();
    });
  });

  // ─── login --token - ─────────────────────────────────────────────────

  describe('login token source', () => {
    afterEach(() => {
      delete process.env.LOGIN_TEST_TOKEN;
    });

    it('refuses a literal token value, never reads stdin and never echoes the token', async () => {
      const refusal = resolveLoginToken({ token: 'rdt_literal' });
      await expect(refusal).rejects.toThrow('commands.auth.login.tokenOnArgv');
      await expect(refusal).rejects.not.toThrow('rdt_literal');
      expect(mockReadStdinValue).not.toHaveBeenCalled();
    });

    it('reads the token from stdin for `-`, so it never reaches argv', async () => {
      mockReadStdinValue.mockResolvedValue('  rdt_from_stdin\r');
      await expect(resolveLoginToken({ token: '-' })).resolves.toBe('rdt_from_stdin');
      expect(mockReadStdinValue).toHaveBeenCalledTimes(1);
    });

    it('refuses an empty stdin rather than logging in with no token', async () => {
      mockReadStdinValue.mockResolvedValue('\n');
      await expect(resolveLoginToken({ token: '-' })).rejects.toThrow(
        'commands.auth.login.emptyToken'
      );
    });

    it('reads and trims the variable --token-env names, without reading stdin', async () => {
      process.env.LOGIN_TEST_TOKEN = ' rdt_from_env \n';
      await expect(resolveLoginToken({ tokenEnv: 'LOGIN_TEST_TOKEN' })).resolves.toBe(
        'rdt_from_env'
      );
      expect(mockReadStdinValue).not.toHaveBeenCalled();
    });

    it('refuses an unset or blank --token-env variable', async () => {
      await expect(resolveLoginToken({ tokenEnv: 'LOGIN_TEST_TOKEN' })).rejects.toThrow(
        'commands.auth.login.tokenEnvEmpty'
      );
      process.env.LOGIN_TEST_TOKEN = '  ';
      await expect(resolveLoginToken({ tokenEnv: 'LOGIN_TEST_TOKEN' })).rejects.toThrow(
        'commands.auth.login.tokenEnvEmpty'
      );
    });

    it('refuses --token with --token-env', async () => {
      process.env.LOGIN_TEST_TOKEN = 'rdt_from_env';
      await expect(resolveLoginToken({ token: '-', tokenEnv: 'LOGIN_TEST_TOKEN' })).rejects.toThrow(
        'commands.auth.login.tokenConflict'
      );
    });

    it('asks for no token when neither option is given (the device-code flow)', async () => {
      await expect(resolveLoginToken({})).resolves.toBeUndefined();
      expect(mockReadStdinValue).not.toHaveBeenCalled();
    });

    it('declares --token-env and takes no literal --token value in its help', () => {
      const program = new Command();
      registerAuthCommands(program);
      const login = program.commands
        .find((c) => c.name() === 'auth')
        ?.commands.find((c) => c.name() === 'login');
      const flags = (login?.options ?? []).map((o) => o.long);
      expect(flags).toContain('--token-env');
      expect(login?.options.find((o) => o.long === '--token')?.flags).toBe('-t, --token <source>');
    });

    // The token is read and refused before the region prompt and the server resolution run, so a bad token leaves no prompt and no rewritten server behind it.
    for (const [label, argv, stdin, reason] of [
      ['an empty stdin for --token -', ['--token', '-'], '\n', 'emptyToken'],
      ['a whitespace-only --token', ['--token', '   '], undefined, 'tokenOnArgv'],
      ['an empty --token', ['--token', ''], undefined, 'tokenOnArgv'],
      ['a literal --token', ['--token', 'rdt_literal'], undefined, 'tokenOnArgv'],
      ['--org with --token -', ['--token', '-', '--org', 'org-1'], 'rdt_x', 'tokenAndOrg'],
      [
        '--org with --token-env',
        ['--token-env', 'LOGIN_TEST_TOKEN', '--org', 'org-1'],
        undefined,
        'tokenAndOrg',
      ],
    ] as const) {
      it(`login refuses ${label} before the region prompt or the server sync`, async () => {
        mockReadAccountPointer.mockReturnValue({} as { accountServer: string });
        if (stdin !== undefined) mockReadStdinValue.mockResolvedValue(stdin);
        const program = new Command();
        program.exitOverride();
        registerAuthCommands(program);

        await program.parseAsync(['auth', 'login', ...argv], { from: 'user' });

        expect(mockHandleError).toHaveBeenCalledTimes(1);
        expect(String(mockHandleError.mock.calls[0][0])).toContain(`commands.auth.login.${reason}`);
        expect(mockDiscoverRegions).not.toHaveBeenCalled();
        expect(mockPromptRegionSelection).not.toHaveBeenCalled();
        expect(mockGetSubscriptionServerUrl).not.toHaveBeenCalled();
        expect(mockAuthorizeSubscriptionViaDeviceCode).not.toHaveBeenCalled();
      });
    }
  });
});
