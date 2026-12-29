/**
 * PLAN-free-license F5 at the executor's licence paths: with no login the
 * provisioning and restore pre-flights license through a FREE licence when the
 * authority says so (an agent or `--yes` without asking), the opportunistic
 * refresh and the expired-licence recovery renew through renet's own
 * blob-authenticated path, which is how a FREE licence is renewed, and a login
 * keeps the account path untouched.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  tokenState: vi.fn(),
  resolveAuthority: vi.fn(),
  issueFree: vi.fn(),
  renew: vi.fn(),
  issueRepoLicense: vi.fn(),
  refreshBatch: vi.fn(),
  deviceAuth: vi.fn(),
  isRefreshDue: vi.fn(),
  markRefreshAttempted: vi.fn(),
  resolveCtx: vi.fn(),
  getRepository: vi.fn(),
  acquire: vi.fn(),
  refreshIdentity: vi.fn(),
}));

vi.mock('../../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../account/subscription-auth.js', () => ({ getSubscriptionTokenState: m.tokenState }));
vi.mock('../../account/free-license.js', () => ({
  resolveLicenseAuthority: m.resolveAuthority,
  issueFreeRepoLicense: m.issueFree,
  renewInstalledLicenses: m.renew,
}));
vi.mock('../../account/license.js', () => ({
  issueRepoLicense: m.issueRepoLicense,
  refreshRepoLicensesBatch: m.refreshBatch,
  refreshRepoLicenseIdentity: m.refreshIdentity,
}));
vi.mock('../../account/license-refresh-state.js', () => ({
  isRefreshDue: m.isRefreshDue,
  markRefreshAttempted: m.markRefreshAttempted,
}));
vi.mock('../../account/subscription-device-auth.js', () => ({
  authorizeSubscriptionViaDeviceCode: m.deviceAuth,
}));
vi.mock('../../config/config-resources.js', () => ({
  configService: { getRepository: m.getRepository },
}));
vi.mock('../../config/state-write-failure.js', () => ({ reportStateWriteRefused: vi.fn() }));
vi.mock('../../core/output.js', () => ({ outputService: { info: vi.fn(), warn: vi.fn() } }));
vi.mock('../../machine/machine-connection.js', () => ({
  machineConnections: { acquire: m.acquire },
}));
vi.mock('../../telemetry/telemetry.js', () => ({
  telemetryService: { trackEvent: vi.fn(), trackError: vi.fn() },
}));
vi.mock('../../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => true }));
vi.mock('../repo-license-context.js', () => ({
  resolveRepoLicenseContext: m.resolveCtx,
  resolveRestoreLicenseContext: vi.fn(),
  resolveRestoreSizeGb: vi.fn(),
  restoreLicenseAlreadyInstalled: vi.fn(),
}));

import {
  ensureRepoLicenseForProvisioning,
  maybeRefreshRepoLicenses,
  refreshRepoIdentityFor,
  resolveLicenseFailure,
} from '../license-recovery.js';

const MACHINE = { ip: '10.0.0.1', user: 'root' } as never;
const SFTP = { exec: vi.fn() } as never;
const GUID = '11111111-2222-4333-8444-555555555555';
const CTX = { repositoryGuid: GUID, kind: 'grand', requestedSizeGb: 2, datastoreId: 'ds-1' };
const CREATE = { functionName: 'repository_create', machineName: 'm1', params: {} } as never;

beforeEach(() => {
  vi.clearAllMocks();
  m.tokenState.mockReturnValue({ kind: 'missing' });
  m.resolveCtx.mockResolvedValue(CTX);
  m.issueFree.mockResolvedValue(undefined);
  m.issueRepoLicense.mockResolvedValue(true);
  m.isRefreshDue.mockResolvedValue(true);
  // What the batch answers with no token (license-batch.ts): the renewal below is the fallback.
  m.refreshBatch.mockResolvedValue({ recoveryFailureMode: 'token_not_ready' });
  m.getRepository.mockResolvedValue(undefined);
});

describe('ensureRepoLicenseForProvisioning with no login', () => {
  it('takes a FREE licence for the repo when the authority is free, and never the account path', async () => {
    m.resolveAuthority.mockResolvedValue('free');
    await ensureRepoLicenseForProvisioning(CREATE, MACHINE, 'key', '/usr/bin/renet', SFTP);
    expect(m.issueFree).toHaveBeenCalledWith(
      'm1',
      MACHINE,
      'key',
      {
        repositoryGuid: GUID,
        grandGuid: undefined,
        kind: 'grand',
        requestedSizeGb: 2,
        datastoreId: 'ds-1',
      },
      '/usr/bin/renet',
      SFTP
    );
    expect(m.issueRepoLicense).not.toHaveBeenCalled();
    // The old agent refusal (errors.subscription.tokenRequired) is gone: the agent is licensed.
    expect(m.deviceAuth).not.toHaveBeenCalled();
  });

  it('issues through the account when the authority is the token', async () => {
    m.resolveAuthority.mockResolvedValue('token');
    await ensureRepoLicenseForProvisioning(CREATE, MACHINE, 'key', '/usr/bin/renet', SFTP);
    expect(m.issueRepoLicense).toHaveBeenCalledTimes(1);
    expect(m.issueFree).not.toHaveBeenCalled();
  });

  it('hands the device-code login to the authority as the login choice', async () => {
    m.resolveAuthority.mockImplementation(async (login: () => Promise<unknown>) => {
      await login();
      return 'token';
    });
    await ensureRepoLicenseForProvisioning(CREATE, MACHINE, 'key', '/usr/bin/renet', SFTP);
    expect(m.deviceAuth).toHaveBeenCalledTimes(1);
  });
});

describe('an install, which makes an app and a copy of it', () => {
  const COPY = '22222222-2222-4333-8444-555555555555';
  const issue = (params: object) =>
    ensureRepoLicenseForProvisioning(
      { functionName: 'repository_install', machineName: 'm1', params } as never,
      MACHINE,
      'key',
      '/usr/bin/renet',
      SFTP
    );

  it.each([
    ['token', m.issueRepoLicense],
    ['free', m.issueFree],
  ])('licenses the app first and then the copy as its fork, through %s', async (authority, by) => {
    m.resolveAuthority.mockResolvedValue(authority);
    await issue({ copy_guid: COPY });
    const same = { requestedSizeGb: 2, datastoreId: 'ds-1' };
    expect(by.mock.calls.map((call) => call[3])).toMatchObject([
      { ...same, repositoryGuid: GUID, grandGuid: GUID, kind: 'grand' },
      { ...same, repositoryGuid: COPY, grandGuid: GUID, kind: 'fork' },
    ]);
    expect(m.resolveAuthority).toHaveBeenCalledTimes(1);
  });

  it('takes no license for the copy when the app gets none, and none at all without a copy', async () => {
    m.resolveAuthority.mockResolvedValue('token');
    m.issueRepoLicense.mockResolvedValue(false);
    await expect(issue({ copy_guid: COPY })).rejects.toThrow();
    expect(m.issueRepoLicense).toHaveBeenCalledTimes(1);
    m.issueRepoLicense.mockClear();
    await expect(issue({ copy_guid: 'no guid' })).rejects.toThrow();
    expect(m.issueRepoLicense).not.toHaveBeenCalled();
  });
});

describe('FREE renewal with no login', () => {
  it('the opportunistic refresh renews due blobs through renet, not the token batch', async () => {
    m.renew.mockResolvedValue({ renewed: 1, results: [] });
    await maybeRefreshRepoLicenses(MACHINE, 'm1', 'key', '/usr/bin/renet', SFTP);
    expect(m.markRefreshAttempted).toHaveBeenCalledWith('m1');
    expect(m.renew).toHaveBeenCalledWith(MACHINE, 'key', {
      remoteRenetPath: '/usr/bin/renet',
      sftp: SFTP,
    });
    expect(m.refreshBatch).not.toHaveBeenCalled();
  });

  it('the opportunistic refresh honours the cooldown', async () => {
    m.isRefreshDue.mockResolvedValue(false);
    await maybeRefreshRepoLicenses(MACHINE, 'm1', 'key', '/usr/bin/renet', SFTP);
    expect(m.renew).not.toHaveBeenCalled();
  });

  it('an expired licence recovers by a forced renet renewal, and the run is retried', async () => {
    m.renew.mockResolvedValue({ renewed: 1, results: [] });
    const result = { success: false, exitCode: 10 } as never;
    const out = await resolveLicenseFailure(
      result,
      { reason: 'expired' } as never,
      { functionName: 'repository_up', machineName: 'm1', params: {} } as never,
      MACHINE,
      'key',
      '/usr/bin/renet',
      SFTP,
      Date.now()
    );
    expect(out).toBeNull();
    expect(m.renew).toHaveBeenCalledWith(MACHINE, 'key', {
      force: true,
      remoteRenetPath: '/usr/bin/renet',
      sftp: SFTP,
    });
  });

  it('a renewal that renewed nothing reports the token-not-ready guidance', async () => {
    m.renew.mockResolvedValue({ renewed: 0, results: [] });
    const out = await resolveLicenseFailure(
      { success: false, exitCode: 10 } as never,
      { reason: 'expired' } as never,
      { functionName: 'repository_up', machineName: 'm1', params: {} } as never,
      MACHINE,
      'key',
      '/usr/bin/renet',
      SFTP,
      Date.now()
    );
    expect(out).toMatchObject({ errorCode: 'REPO_LICENSE_REFRESH_REQUIRED' });
  });
});

describe('a new app that the account server refuses', () => {
  const refused = (code: string) => {
    m.tokenState.mockReturnValue({ kind: 'ready' });
    m.resolveAuthority.mockResolvedValue('token');
    m.issueRepoLicense.mockRejectedValue(
      Object.assign(new Error('New work waits.'), { status: 403, code })
    );
    return resolveLicenseFailure(
      { success: false, exitCode: 10 } as never,
      { reason: 'missing' } as never,
      CREATE,
      MACHINE,
      'key',
      '/usr/bin/renet',
      SFTP,
      Date.now()
    );
  };

  it('ends with the sentence and the code of the machine rule', async () => {
    expect(await refused('MACHINE_OVER_PLAN')).toMatchObject({
      errorCode: 'MACHINE_OVER_PLAN',
      error: 'New work waits.',
    });
  });

  it('control: any other refusal is that a license is missing', async () => {
    expect(await refused('SOMETHING_ELSE')).toMatchObject({
      errorCode: 'REPO_LICENSE_ISSUANCE_REQUIRED',
    });
  });
});

describe('recovery of a refused repo', () => {
  const X = '11111111-2222-4333-8444-aaaaaaaaaaaa';
  const Y = '11111111-2222-4333-8444-bbbbbbbbbbbb';
  const UP = {
    functionName: 'repository_up',
    machineName: 'm1',
    params: { repository: 'x' },
  } as never;
  const recover = (options: never, reason = 'missing') =>
    resolveLicenseFailure(
      { success: false, exitCode: 10 } as never,
      { reason } as never,
      options,
      MACHINE,
      'key',
      '/usr/bin/renet',
      SFTP,
      Date.now()
    );

  beforeEach(() => {
    m.getRepository.mockResolvedValue({ repositoryGuid: X });
    m.tokenState.mockReturnValue({ kind: 'ready' });
  });

  it('passes the refused repo GUID to the batch and fails when it is not licensed', async () => {
    m.refreshBatch.mockResolvedValue({
      recoveryFailureMode: 'server_rejected_all',
      serverErrorSample: 'size limit',
    });
    const out = await recover(UP);
    expect(m.refreshBatch).toHaveBeenCalledWith('m1', MACHINE, 'key', '/usr/bin/renet', SFTP, X);
    expect(out).toMatchObject({ errorCode: 'REPO_LICENSE_ISSUANCE_REQUIRED' });
  });

  it('succeeds when the batch licensed the refused repo', async () => {
    m.refreshBatch.mockResolvedValue({ recoveryFailureMode: null });
    expect(await recover(UP)).toBeNull();
  });

  it('keeps machine-wide semantics for a verb naming no repo', async () => {
    m.refreshBatch.mockResolvedValue({ recoveryFailureMode: null });
    await recover({ functionName: 'repository_up_all', machineName: 'm1', params: {} } as never);
    expect(m.refreshBatch).toHaveBeenCalledWith(
      'm1',
      MACHINE,
      'key',
      '/usr/bin/renet',
      SFTP,
      undefined
    );
  });

  it('takes a GUID-spelled repository param as the GUID without a config lookup', async () => {
    const guid = '0f3c2a1e-9b8d-4c7a-a6e5-1d2c3b4a5f60';
    m.refreshBatch.mockResolvedValue({ recoveryFailureMode: null });
    m.getRepository.mockClear();
    await recover({
      functionName: 'repository_up',
      machineName: 'm1',
      params: { repository: guid.toUpperCase() },
    } as never);
    expect(m.refreshBatch).toHaveBeenCalledWith('m1', MACHINE, 'key', '/usr/bin/renet', SFTP, guid);
    expect(m.getRepository).not.toHaveBeenCalled();
  });

  it('keeps machine-wide semantics for a tag-targeted verb, whose repository param is the source', async () => {
    m.refreshBatch.mockResolvedValue({ recoveryFailureMode: null });
    await recover({
      functionName: 'repository_up',
      machineName: 'm1',
      params: { repository: 'app', tag: 'dev' },
    } as never);
    expect(m.refreshBatch).toHaveBeenCalledWith(
      'm1',
      MACHINE,
      'key',
      '/usr/bin/renet',
      SFTP,
      undefined
    );
  });

  describe('with no login', () => {
    beforeEach(() => {
      m.tokenState.mockReturnValue({ kind: 'missing' });
      m.refreshBatch.mockResolvedValue({ recoveryFailureMode: 'token_not_ready' });
    });

    it('fails when only another repo was renewed', async () => {
      m.renew.mockResolvedValue({
        renewed: 1,
        results: [{ repositoryGuid: Y, outcome: 'renewed' }],
      });
      expect(await recover(UP, 'expired')).toMatchObject({
        errorCode: 'REPO_LICENSE_REFRESH_REQUIRED',
      });
    });

    it('succeeds when the refused repo was renewed', async () => {
      m.renew.mockResolvedValue({
        renewed: 2,
        results: [
          { repositoryGuid: Y, outcome: 'refused' },
          { repositoryGuid: X, outcome: 'renewed' },
        ],
      });
      expect(await recover(UP, 'expired')).toBeNull();
    });

    it('matches the refused repo whatever the GUID casing on either side', async () => {
      m.getRepository.mockResolvedValue({ repositoryGuid: X.toUpperCase() });
      m.renew.mockResolvedValue({
        renewed: 1,
        results: [{ repositoryGuid: X, outcome: 'renewed' }],
      });
      expect(await recover(UP, 'expired')).toBeNull();
    });
  });
});

describe('refreshRepoIdentityFor runs with no skip switch', () => {
  it('resolves the licence context and re-issues the identity proofs, then releases the lease', async () => {
    const release = vi.fn();
    const lease = { sftp: SFTP, machine: MACHINE, sshPrivateKey: 'key', release };
    m.acquire.mockResolvedValue(lease);
    m.resolveCtx.mockResolvedValue(CTX);
    await refreshRepoIdentityFor('repository_fork', 'm1', { tag: 'x' });
    expect(m.refreshIdentity).toHaveBeenCalledWith('m1', MACHINE, 'key', CTX, undefined, SFTP);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('still releases the lease when the identity refresh throws', async () => {
    const release = vi.fn();
    m.acquire.mockResolvedValue({ sftp: SFTP, machine: MACHINE, sshPrivateKey: 'key', release });
    m.resolveCtx.mockResolvedValue(CTX);
    m.refreshIdentity.mockRejectedValue(new Error('boom'));
    await expect(refreshRepoIdentityFor('repository_fork', 'm1', {})).rejects.toThrow('boom');
    expect(release).toHaveBeenCalledTimes(1);
  });
});
