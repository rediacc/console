/**
 * The executor's repo-license paths: the pre-flight issuance for provisioning
 * and restore verbs, recovery when renet refuses a run for want of a license,
 * the opportunistic batch refresh, and the post-create identity refresh.
 */

import { isValidGuid } from '@rediacc/shared/validation';
import { t } from '../../i18n/index.js';
import type { SFTPClient } from '../../remote/sftp/index.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import {
  issueFreeRepoLicense,
  type LicenseAuthority,
  renewInstalledLicenses,
  resolveLicenseAuthority,
} from '../account/free-license.js';
import {
  issueRepoLicense,
  refreshRepoLicenseIdentity,
  refreshRepoLicensesBatch,
} from '../account/license.js';
import { isRefreshDue, markRefreshAttempted } from '../account/license-refresh-state.js';
import { getSubscriptionTokenState } from '../account/subscription-auth.js';
import { authorizeSubscriptionViaDeviceCode } from '../account/subscription-device-auth.js';
import { configService } from '../config/config-resources.js';
import { reportStateWriteRefused } from '../config/state-write-failure.js';
import { outputService } from '../core/output.js';
import { machineConnections } from '../machine/machine-connection.js';
import {
  isRepoProvisioningFunction,
  isRestoreLicenseFunction,
  makesTestCopy,
  RENET_LICENSE_REQUIRED_EXIT_CODE,
  type RenetLicenseFailure,
} from '../renet/renet-license-contract.js';
import { renetHold } from '../renet/renet-upload-decision.js';
import { telemetryService } from '../telemetry/telemetry.js';
import {
  type RecoveryFailure,
  resolveLicenseRecoveryGuidance,
} from './license-recovery-guidance.js';
import {
  RESTORE_TEST_PREFIX,
  type RepoLicenseContext,
  resolveRepoLicenseContext,
  resolveRestoreLicenseContext,
  resolveRestoreSizeGb,
  restoreLicenseAlreadyInstalled,
} from './repo-license-context.js';
import type { ExecuteOptions, ExecuteResult } from './types.js';

/**
 * Whether a failed run is the kind that license recovery can retry: renet
 * refused for want of a repo license, and the caller has not opted out of
 * machine activation.
 */
/*
 * Exit 10 is NO LONGER UNIQUE to the license path. renet now re-raises a child
 * process's own exit code verbatim (cmd/renet/execute_command.go), so a
 * `repo exec ... -- sh -c 'exit 10'` reports 10 too. That makes the structured
 * payload parse at the call site LOAD-BEARING rather than merely defensive:
 * this predicate answers "could this be a license refusal", and only a parsed
 * LICENSE_REQUIRED payload confirms it. Do not act on this function alone.
 */
export function needsLicenseRecovery(result: ExecuteResult): boolean {
  return !result.success && result.exitCode === RENET_LICENSE_REQUIRED_EXIT_CODE;
}

type LicenseIssuanceOutcome = { kind: 'success' } | ({ kind: 'failure' } & RecoveryFailure);

export async function resolveLicenseFailure(
  result: ExecuteResult,
  failure: RenetLicenseFailure,
  options: ExecuteOptions,
  machine: Awaited<ReturnType<typeof configService.getLocalMachine>>,
  sshPrivateKey: string,
  remoteRenetPath: string,
  sftp: SFTPClient,
  startTime: number
): Promise<ExecuteResult | null> {
  const guidance = resolveLicenseRecoveryGuidance(failure, options.machineName);
  if (guidance.failFastMessage) {
    return buildRecoveryFailureResult(
      result,
      guidance,
      guidance.failFastMessage,
      failure.reason,
      startTime
    );
  }
  try {
    await maybeOnboardSubscription(failure.reason, options.functionName);
  } catch (error) {
    return buildRecoveryFailureResult(
      result,
      guidance,
      error instanceof Error ? error.message : String(error),
      failure.reason,
      startTime
    );
  }
  const outcome = await maybeIssueLicense(options, machine, sshPrivateKey, remoteRenetPath, sftp);
  if (outcome.kind === 'success') {
    return null;
  }
  telemetryService.trackEvent('license_recovery_failed', {
    licenseRecoveryFailureMode: String(outcome.failureMode),
  });
  const recoveryGuidance = resolveLicenseRecoveryGuidance(failure, options.machineName, outcome);
  const recoveryFailedMsg = recoveryGuidance.recoveryFailedMessage;
  if (!recoveryFailedMsg) {
    return result;
  }
  return buildRecoveryFailureResult(
    result,
    recoveryGuidance,
    recoveryFailedMsg,
    failure.reason,
    startTime
  );
}

function buildRecoveryFailureResult(
  result: ExecuteResult,
  guidance: ReturnType<typeof resolveLicenseRecoveryGuidance>,
  error: string,
  failureReason: string,
  startTime: number
): ExecuteResult {
  return {
    ...result,
    errorCode: guidance.errorCode,
    error,
    errorGuidance: guidance.guidance,
    licenseFailureReason: failureReason,
    durationMs: Date.now() - startTime,
  };
}

/** The single-repo issuance a recovery re-runs for this verb, or null when the batch refresh is the answer. */
function singleRepoReissueFor(
  functionName: string
): typeof ensureRepoLicenseForProvisioning | typeof ensureRepoLicenseForRestore | null {
  if (isRepoProvisioningFunction(functionName)) return ensureRepoLicenseForProvisioning;
  if (isRestoreLicenseFunction(functionName)) return ensureRepoLicenseForRestore;
  return null;
}

async function maybeIssueLicense(
  options: ExecuteOptions,
  machine: Awaited<ReturnType<typeof configService.getLocalMachine>>,
  sshPrivateKey: string,
  remoteRenetPath: string,
  sftp: SFTPClient
): Promise<LicenseIssuanceOutcome> {
  // NOTE: recovery is deliberately NOT gated on any "is this function licensed" predicate. There used to be one (isLicensedRenetFunction, with a repository_up/down/delete deny-list); it is deleted, because it was a hand-maintained second source of truth that had already drifted from renet's tier map, and nothing consumed it but this comment.
  //
  // The reasoning it encoded still holds and is why nothing like it belongs here: such a deny-list governs PRE-FLIGHT issuance, since operate-tier ops do not issue a license before running. But this method runs during RECOVERY, after renet has already reported
  // LICENSE_REQUIRED (reason=missing) for the repo on the target machine.
  // The repo image exists on disk there, so refreshRepoLicensesBatch can scan it and issue. Skipping recovery for deny-listed functions is the root cause of rediacc/console#482: `repo push --up` to a fresh machine fails because the license was issued for the source, not the destination, and the destination's repository_up recovery never tried to issue.

  // For provisioning verbs (create-tier, per renet's tier map), re-issue the pre-provisioning repo license. A restore (and `backup_browse_at`, the other chunk-store read verb) is the same shape: renet's `backup restore` exits LICENSE_REQUIRED (reason=missing) when the machine holds no licence at all, and the batch refresh below cannot answer it, because it scans images and a restore target has none yet.
  const reissue = singleRepoReissueFor(options.functionName);
  if (reissue) {
    try {
      await reissue(options, machine, sshPrivateKey, remoteRenetPath, sftp);
      return { kind: 'success' };
    } catch (err) {
      telemetryService.trackError(err, { operation: 'executor.repo_license_recovery' });
      return {
        kind: 'failure',
        failureMode: 'server_rejected_all',
        serverErrorSample: err instanceof Error ? err.message : String(err),
        serverErrorCode: (err as { code?: string } | null)?.code,
      };
    }
  }
  // For all other licensed operations, batch refresh existing repo licenses. A success needs the REFUSED repo licensed, not just any repo on the machine, or the retry meets the same refusal.
  const requiredGuid = await refusedRepoGuid(options);
  const batchResult = await refreshRepoLicensesBatch(
    options.machineName,
    machine,
    sshPrivateKey,
    remoteRenetPath,
    sftp,
    requiredGuid
  ).catch((err: unknown) => {
    telemetryService.trackError(err, { operation: 'executor.batch_refresh' });
    return {
      kind: 'failure' as const,
      failureMode: 'server_rejected_all' as const,
      serverErrorSample: String(err),
    };
  });
  if ('kind' in batchResult) {
    return batchResult;
  }
  if (batchResult.recoveryFailureMode === null) return { kind: 'success' };
  // No login: the batch needs a token, but an installed blob renews itself through renet's blob-authenticated path, which is how a FREE licence (or any licence on a machine whose operator is not logged in here) is renewed, without limit (PLAN-free-license R6).
  if (batchResult.recoveryFailureMode === 'token_not_ready') {
    return renewWithoutToken(machine, sshPrivateKey, remoteRenetPath, sftp, requiredGuid);
  }
  return {
    kind: 'failure',
    failureMode: batchResult.recoveryFailureMode,
    serverErrorSample: batchResult.serverErrorSample,
    serverErrorCode: batchResult.serverErrorCode,
  };
}

/**
 * The GUID of the repo a refused run named, or undefined for a machine-wide verb
 * (or a name the config does not know), where recovery keeps machine-wide semantics.
 */
async function refusedRepoGuid(options: ExecuteOptions): Promise<string | undefined> {
  if (!options.functionName.startsWith('repository_') || options.functionName.endsWith('_all')) {
    return undefined;
  }
  const name = options.params?.repository;
  if (typeof name !== 'string' || !name) return undefined;
  // A tag-targeted verb names the SOURCE in `repository` while the licence it needs is the tag's, so it keeps machine-wide semantics.
  if (typeof options.params?.tag === 'string' && options.params.tag) return undefined;
  if (isValidGuid(name)) return name.toLowerCase();
  try {
    return (await configService.getRepository(name))?.repositoryGuid?.toLowerCase() || undefined;
  } catch (err) {
    telemetryService.trackError(err, { operation: 'executor.refused_repo_guid' });
    return undefined;
  }
}

/** Recovery with no token: renet renews every installed blob now; a success is a renewal of the refused repo (any renewal when none is named). */
async function renewWithoutToken(
  machine: Awaited<ReturnType<typeof configService.getLocalMachine>>,
  sshPrivateKey: string,
  remoteRenetPath: string,
  sftp: SFTPClient,
  requiredGuid?: string
): Promise<LicenseIssuanceOutcome> {
  try {
    const { renewed, results } = await renewInstalledLicenses(machine, sshPrivateKey, {
      force: true,
      remoteRenetPath,
      sftp,
    });
    const recovered = requiredGuid
      ? results.some(
          (r) =>
            r.repositoryGuid.toLowerCase() === requiredGuid.toLowerCase() && r.outcome === 'renewed'
        )
      : renewed > 0;
    if (recovered) return { kind: 'success' };
  } catch (err) {
    telemetryService.trackError(err, { operation: 'executor.renew_without_token' });
  }
  return { kind: 'failure', failureMode: 'token_not_ready' };
}

/**
 * Opportunistically refresh repo licences on a machine we are already talking
 * to.
 *
 * Gated on a per-machine cooldown, NOT on whether the renet binary happened to
 * change. It used to run only `if (renetUploaded)`, which coupled licence
 * maintenance to binary churn: on a stable machine renet does not change for
 * weeks, so a daily-active operator got no refresh at all and licences drifted
 * toward expiry unattended. Binary version and licence age are unrelated.
 *
 * Best-effort throughout. A machine can never refresh its own licences (renet
 * only verifies them; issuance is CLI-side), so this is the only proactive
 * path, but it can only run where the operator's subscription token lives,
 * and it stays silent when there is none.
 *
 * It keeps what is in use here licensed and nothing else: a repository that holds a licence on this machine, or is
 * mounted on it. A copy that was only pushed here gets its first licence when somebody starts it or runs `plan refresh`.
 *
 * REDIACC_NO_PROVISION=1 skips it whole, the same explicit hold that keeps the machine's renet in place
 * ({@link renetHold}): a run under that hold (ops health reads, a pinned machine) never writes the machine,
 * licences included. The development-build default hold does not skip it: only the explicit setting does.
 */
export async function maybeRefreshRepoLicenses(
  machine: Awaited<ReturnType<typeof configService.getLocalMachine>>,
  machineName: string,
  sshPrivateKey: string,
  remoteRenetPath: string,
  sftp: SFTPClient
): Promise<void> {
  // The ENTIRE body is best-effort. This runs on every machine-touching command as a side-effect of doing something else, so nothing in here, token lookup, local state IO, the network call, may surface as a failure of the command the operator actually asked for.
  if (renetHold() === 'env') return;
  try {
    if (!(await isRefreshDue(machineName))) return;
    // Marked before the attempt, not after: a refresh that throws must still consume its cooldown slot, or an unreachable machine would be retried on every single command.
    await markRefreshAttempted(machineName);

    // No login: renet's own renewal keeps the installed blobs alive, FREE licences included (they renew without limit, R6). Only due blobs are sent.
    if (getSubscriptionTokenState().kind !== 'ready') {
      await renewInstalledLicenses(machine, sshPrivateKey, { remoteRenetPath, sftp });
      return;
    }

    const result = await refreshRepoLicensesBatch(
      machineName,
      machine,
      sshPrivateKey,
      remoteRenetPath,
      sftp,
      undefined,
      undefined,
      { inUseOnly: true }
    );
    if (result.invalidSignatureDetected > 0) {
      const refreshed = result.issued + result.refreshed;
      if (refreshed > 0) {
        outputService.info(t('warnings.licenseSignatureRefreshed', { count: refreshed }));
      } else {
        outputService.warn(
          t('warnings.licenseSignatureRefreshFailed', {
            count: result.invalidSignatureDetected,
          })
        );
      }
    }
  } catch (error) {
    // Non-blocking: license check failure should not prevent command execution. The one failure
    // reported is a remote config refusing the cooldown write while its store is unreachable.
    reportStateWriteRefused(error);
  }
}

async function maybeOnboardSubscription(reason: string, functionName: string): Promise<boolean> {
  if (reason !== 'missing') {
    return false;
  }
  // The single-repo reissue (provisioning, restore) resolves its own authority, where the free licence is offered; logging in here first would pre-empt that offer.
  if (singleRepoReissueFor(functionName)) {
    return false;
  }
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind === 'ready') {
    return false;
  }
  if (isAgentEnvironment()) {
    throw new ValidationError(t('errors.subscription.tokenRequired'));
  }
  await authorizeSubscriptionViaDeviceCode(undefined, {
    interactive: process.stdin.isTTY && process.stdout.isTTY,
    announceIntro: true,
  });
  return true;
}

/**
 * Pre-flight for the repo-provisioning verbs (isRepoProvisioningFunction,
 * i.e. create-tier in renet's map: repository_create / repository_fork):
 * Ensure subscription token exists (trigger device-code auth if needed)
 * and pre-issue a repo license (without identity proofs since the repo
 * doesn't exist yet). The server enforces machine slot limits during
 * issuance. After creation, maybeRefreshRepoIdentity re-issues the
 * license with identity proofs.
 */
export async function ensureRepoLicenseForProvisioning(
  options: ExecuteOptions,
  machine: Awaited<ReturnType<typeof configService.getLocalMachine>>,
  sshPrivateKey: string,
  remoteRenetPath: string,
  sftp?: SFTPClient
): Promise<void> {
  // No login: a human is offered a login or a free licence, an agent or --yes takes the free licence (PLAN-free-license R11).
  const authority = await resolveLicenseAuthority(loginViaDeviceCode);

  const repoLicenseCtx = await resolveRepoLicenseContext(
    options.functionName,
    options.machineName,
    options.params ?? {},
    sftp!,
    { remoteRenetPath, required: true }
  );
  if (!repoLicenseCtx) {
    throw new Error(t('errors.subscription.activationFailed'));
  }

  // One after the other and the original first: a copy takes no place of its own once its original has a license.
  for (const ctx of licensesFor(options, repoLicenseCtx)) {
    const issued = await issueFor(
      authority,
      options.machineName,
      machine,
      sshPrivateKey,
      ctx,
      remoteRenetPath,
      sftp,
      'new'
    );
    if (!issued) {
      throw new Error(t('errors.subscription.activationFailed'));
    }
  }
}

/** The licenses a provisioning call needs: that of the new repository, and for an install also that of the copy it tests. */
function licensesFor(
  { functionName, params }: ExecuteOptions,
  made: RepoLicenseContext
): RepoLicenseContext[] {
  if (!makesTestCopy(functionName)) return [made];
  const copyGuid = params?.copy_guid;
  if (typeof copyGuid !== 'string' || !isValidGuid(copyGuid)) {
    throw new Error(t('errors.subscription.activationFailed'));
  }
  const grandGuid = made.repositoryGuid;
  return [
    { ...made, grandGuid },
    { ...made, repositoryGuid: copyGuid, grandGuid, kind: 'fork' },
  ];
}

/**
 * Pre-flight for `backup_restore` and `backup_browse_at` (isRestoreLicenseFunction): install the
 * repo licence the restore needs as its chunk-store credential, on a machine
 * that may hold none at all.
 *
 * This is the disaster-recovery case, and it is the whole point: the target
 * of a real restore is a fresh replacement box. renet's `resolveRestoreLicense`
 * prefers the target's own blob, then one from the same lineage, then any
 * installed blob, and exits LICENSE_REQUIRED on a machine holding none (which
 * `maybeIssueLicense` answers with this same function), so the pre-existing remedy was
 * to create a throwaway carrier repo first, which no operator in a DR
 * situation would know, and which is precisely what this removes. The licence
 * is issued silently, as one timed step, exactly as provisioning renders one.
 *
 * Two things it must NOT do, both load-bearing:
 *
 * - It must not route through the repo-provisioning path. `backup_restore` is
 *   TierNone in renet's map on purpose, so an expired licence can never lock a
 *   customer out of their own backed-up data. See `isRestoreLicenseFunction`.
 * - It must not issue for an arbitrary guid. The licence is minted for the
 *   SOURCE repo's guid, which the restored record already carries, so the
 *   very next `--up` (operate-tier, resolved guid-specifically with no
 *   any-repo fallback) finds it. A carrier licence would satisfy the restore
 *   and then fail the deploy: "restored, and the repo will not start".
 *
 * Structurally parallel to `ensureRepoLicenseForProvisioning`, and a COPY of
 * its shared parts rather than a shared helper. That is deliberate: the
 * provisioning version runs CONCURRENTLY with machine verification and any
 * factored-out helper would have to stay correct for both callers, which is a
 * standing tax for two short bodies that are free to diverge.
 */
export async function ensureRepoLicenseForRestore(
  options: ExecuteOptions,
  machine: Awaited<ReturnType<typeof configService.getLocalMachine>>,
  sshPrivateKey: string,
  remoteRenetPath: string,
  sftp: SFTPClient
): Promise<void> {
  // No login: a human is offered a login or a free licence, an agent or --yes takes the free licence (PLAN-free-license R11).
  const authority = await resolveLicenseAuthority(loginViaDeviceCode);

  const params = options.params ?? {};
  const base = await resolveRestoreLicenseContext(options.machineName, params, sftp, {
    remoteRenetPath,
    required: true,
  });
  if (!base) {
    throw new Error(t('errors.subscription.activationFailed'));
  }

  if (await restoreLicenseAlreadyInstalled(base, machine, remoteRenetPath, sftp)) {
    return;
  }

  const issued = await issueFor(
    authority,
    options.machineName,
    machine,
    sshPrivateKey,
    {
      ...base,
      requestedSizeGb: await resolveRestoreSizeGb(base.grandGuid ?? base.repositoryGuid, params.at),
    },
    remoteRenetPath,
    sftp,
    // Own data comes back whatever the machines count; the throwaway copy of a test restore is new work.
    String(params.repository ?? '').startsWith(RESTORE_TEST_PREFIX) ? 'new' : 'restore'
  );
  if (!issued) {
    throw new Error(t('errors.subscription.activationFailed'));
  }
}

/** The device-code login the licence paths ran before the free licence existed. */
async function loginViaDeviceCode(): Promise<void> {
  await authorizeSubscriptionViaDeviceCode(undefined, {
    interactive: process.stdin.isTTY && process.stdout.isTTY,
    announceIntro: true,
  });
}

/** Issue through the account (`token`) or take a FREE licence (`free`) for the same repo context. */
async function issueFor(
  authority: LicenseAuthority,
  machineName: string,
  machine: Awaited<ReturnType<typeof configService.getLocalMachine>>,
  sshPrivateKey: string,
  repoLicenseCtx: RepoLicenseContext,
  remoteRenetPath: string,
  sftp: SFTPClient | undefined,
  purpose: 'new' | 'restore'
): Promise<boolean> {
  if (authority === 'token') {
    return issueRepoLicense(
      machineName,
      machine,
      sshPrivateKey,
      {
        repositoryGuid: repoLicenseCtx.repositoryGuid,
        grandGuid: repoLicenseCtx.grandGuid,
        kind: repoLicenseCtx.kind,
        requestedSizeGb: repoLicenseCtx.requestedSizeGb,
        // Both halves of the scope, from one resolution: the server embeds it in the signed payload and the writer puts the blob on the path renet reads for this datastore. Sending one without the other is how the license ends up somewhere nothing looks.
        datastoreId: repoLicenseCtx.datastoreId,
        purpose,
      },
      remoteRenetPath,
      sftp
    );
  }
  await issueFreeRepoLicense(
    machineName,
    machine,
    sshPrivateKey,
    {
      repositoryGuid: repoLicenseCtx.repositoryGuid,
      grandGuid: repoLicenseCtx.grandGuid,
      kind: repoLicenseCtx.kind,
      requestedSizeGb: repoLicenseCtx.requestedSizeGb,
      datastoreId: repoLicenseCtx.datastoreId,
    },
    remoteRenetPath,
    sftp
  );
  return true;
}

export async function maybeRefreshRepoIdentity(
  options: ExecuteOptions,
  machine: Awaited<ReturnType<typeof configService.getLocalMachine>>,
  sshPrivateKey: string,
  remoteRenetPath: string,
  sftp: SFTPClient
): Promise<void> {
  if (!isRepoProvisioningFunction(options.functionName)) return;
  const repoLicense = await resolveRepoLicenseContext(
    options.functionName,
    options.machineName,
    options.params ?? {},
    sftp,
    { remoteRenetPath, required: false }
  );
  if (repoLicense) {
    await refreshRepoLicenseIdentity(
      options.machineName,
      machine,
      sshPrivateKey,
      repoLicense,
      remoteRenetPath,
      sftp
    );
  }
}

/**
 * Re-issue a repo license with identity proofs, for callers that ran a
 * create/fork with deferIdentityRefresh. Resolves the machine and SSH key
 * from the active config, reuses a pooled connection, and shares the SFTP
 * session with license issuance.
 */
export async function refreshRepoIdentityFor(
  functionName: string,
  machineName: string,
  params: Record<string, unknown>
): Promise<void> {
  const lease = await machineConnections.acquire(machineName);
  try {
    const repoLicense = await resolveRepoLicenseContext(
      functionName,
      machineName,
      params,
      lease.sftp,
      { required: false }
    );
    if (repoLicense) {
      await refreshRepoLicenseIdentity(
        machineName,
        lease.machine,
        lease.sshPrivateKey,
        repoLicense,
        undefined,
        lease.sftp
      );
    }
  } finally {
    lease.release();
  }
}
