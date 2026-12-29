/**
 * The operator-facing text of a license refusal (see license-recovery.ts): the
 * error code, guidance line and fail-fast or recovery-failed message per reason.
 */

import type { PreviewOverlay } from '@rediacc/shared/config-schema';
import { LICENSE_RULE_VALUES } from '@rediacc/shared/subscription/license-rule-values';
import { t } from '../../i18n/index.js';
import type { RepoBatchRecoveryFailureMode } from '../account/license.js';
import { isMachineRefusal } from '../account/license-refusal.js';
import { readPreviewOverlay, readRealAccountServer } from '../preview/state.js';
import { previewExpiryMessage } from '../preview/switch.js';
import type { RenetLicenseFailure } from '../renet/renet-license-contract.js';

/** Why no licence came: how the recovery failed, and the account server's refusal with its code when there was one. */
export interface RecoveryFailure {
  failureMode: RepoBatchRecoveryFailureMode;
  serverErrorSample?: string;
  serverErrorCode?: string;
}

function buildMissingLicenseMessage(
  outcome: RecoveryFailure | undefined,
  machineName: string
): string {
  const base = ((): string => {
    switch (outcome?.failureMode) {
      case 'token_not_ready':
        return t('errors.license.recoveryFailedTokenNotReady');
      case 'no_known_repos':
        return t('errors.license.recoveryFailedNoKnownRepos', { machine: machineName });
      case 'server_rejected_all': {
        const errorDetail = outcome.serverErrorSample ?? '';
        return t('errors.license.recoveryFailedServerRejected', {
          error: errorDetail,
          machine: machineName,
        });
      }
      default:
        return (
          `A repo license is required for this operation, and automatic issuance did not succeed. ` +
          `Run: rdc plan refresh -m ${machineName}`
        );
    }
  })();
  return base;
}

/** The D11 text for an `expired` or `cert_expired` refusal while the config is on a preview: the licence is a preview one, so the on-prem and refresh advice does not apply (PLAN-preview-signer.md D11). */
function previewExpiryGuidance(
  reason: 'expired' | 'cert_expired',
  preview: PreviewOverlay,
  realServer: string
): {
  errorCode: string;
  guidance: string;
  failFastMessage?: string;
  recoveryFailedMessage?: string;
} {
  const text = previewExpiryMessage(preview, realServer);
  // `expired` still tries a refresh first (no fail-fast), exactly as the non-preview case does; an expired cert cannot be refreshed, so it fails fast.
  return reason === 'expired'
    ? { errorCode: 'REPO_LICENSE_REFRESH_REQUIRED', guidance: text, recoveryFailedMessage: text }
    : { errorCode: 'REPO_LICENSE_DELEGATION_CERT_EXPIRED', guidance: text, failFastMessage: text };
}

export function resolveLicenseRecoveryGuidance(
  failure: RenetLicenseFailure,
  machineName: string,
  outcome?: RecoveryFailure,
  preview: PreviewOverlay | undefined = readPreviewOverlay()
): {
  errorCode?: string;
  guidance?: string;
  failFastMessage?: string;
  recoveryFailedMessage?: string;
} {
  if (preview && (failure.reason === 'expired' || failure.reason === 'cert_expired')) {
    return previewExpiryGuidance(failure.reason, preview, readRealAccountServer());
  }
  switch (failure.reason) {
    case 'missing': {
      // Another try is refused as well, so the sentence of the rule stands alone, and its code with it.
      if (isMachineRefusal(outcome?.serverErrorCode) && outcome?.serverErrorSample) {
        const text = outcome.serverErrorSample;
        return {
          errorCode: outcome.serverErrorCode,
          guidance: text,
          recoveryFailedMessage: text,
        };
      }
      const recoveryFailedMessage = buildMissingLicenseMessage(outcome, machineName);
      return {
        errorCode: 'REPO_LICENSE_ISSUANCE_REQUIRED',
        guidance: `Issue repo licenses explicitly with: rdc plan refresh -m ${machineName}`,
        recoveryFailedMessage,
      };
    }
    case 'expired':
      return {
        errorCode: 'REPO_LICENSE_REFRESH_REQUIRED',
        guidance: `Refresh repo licenses explicitly with: rdc plan refresh -m ${machineName}`,
        recoveryFailedMessage:
          `The installed repo license must be refreshed before this operation can continue. ` +
          `Run: rdc plan refresh -m ${machineName}`,
      };
    case 'machine_mismatch':
      return {
        errorCode: 'REPO_LICENSE_MACHINE_MISMATCH',
        guidance: `Reissue repo licenses from this machine context with: rdc plan refresh -m ${machineName}`,
        failFastMessage:
          `The installed repo license belongs to a different machine. ` +
          `Reissue it from this machine context with: rdc plan refresh -m ${machineName}`,
      };
    case 'repository_mismatch':
      return {
        errorCode: 'REPO_LICENSE_REPOSITORY_MISMATCH',
        guidance: `Refresh repo licenses explicitly with: rdc plan refresh -m ${machineName}`,
        failFastMessage:
          `The installed repo license does not match the target repository. ` +
          `Refresh repo licenses explicitly with: rdc plan refresh -m ${machineName}`,
      };
    case 'sequence_regression':
      return {
        errorCode: 'REPO_LICENSE_INTEGRITY_ERROR',
        guidance: `Replace the installed repo license with: rdc plan refresh -m ${machineName}`,
        failFastMessage:
          `The installed repo license is older than the latest accepted sequence. ` +
          `Replace it with a newer repo license using: rdc plan refresh -m ${machineName}`,
      };
    case 'invalid_signature':
      return {
        errorCode: 'REPO_LICENSE_INTEGRITY_ERROR',
        guidance: `Replace the installed repo license with: rdc plan refresh -m ${machineName}`,
        failFastMessage:
          `The installed repo license could not be trusted. ` +
          `Replace it with a newly issued repo license using: rdc plan refresh -m ${machineName}`,
      };
    case 'identity_mismatch':
      return {
        errorCode: 'REPO_LICENSE_IDENTITY_MISMATCH',
        guidance: `Reissue repo licenses with: rdc plan refresh -m ${machineName}`,
        failFastMessage:
          `The repository identity does not match the installed repo license. ` +
          `Reissue repo licenses with: rdc plan refresh -m ${machineName}`,
      };
    case 'cert_expired':
      return {
        errorCode: 'REPO_LICENSE_DELEGATION_CERT_EXPIRED',
        guidance: `Renew the on-prem delegation cert, then: rdc plan refresh -m ${machineName}`,
        failFastMessage:
          `The on-prem delegation cert covering this license has expired. ` +
          `Renew it on the on-prem account server (auto-renew or the portal renew flow), ` +
          `then run: rdc plan refresh -m ${machineName}`,
      };
    case 'cert_invalid':
      return {
        errorCode: 'REPO_LICENSE_DELEGATION_CERT_INVALID',
        guidance: `Fix the on-prem delegation cert, then: rdc plan refresh -m ${machineName}`,
        failFastMessage:
          `The delegation cert attached to the installed repo license could not be trusted. ` +
          `Fix the on-prem cert, then reissue with: rdc plan refresh -m ${machineName}`,
      };
    case 'org_bound':
      return {
        errorCode: 'REPO_LICENSE_ORG_MISMATCH',
        guidance: t('errors.license.orgMismatchGuidance'),
        failFastMessage: t('errors.license.orgMismatch'),
      };
    case 'clock_rollback':
      return {
        errorCode: 'REPO_LICENSE_CLOCK_ROLLBACK',
        guidance: t('errors.license.clockRollbackGuidance'),
        failFastMessage: t('errors.license.clockRollback'),
      };
    case 'expired_free_grace':
      return {
        errorCode: 'REPO_LICENSE_REFRESH_REQUIRED',
        guidance: `Refresh repo licenses explicitly with: rdc plan refresh -m ${machineName}`,
        recoveryFailedMessage: t('errors.license.freeGraceShort', {
          hours: LICENSE_RULE_VALUES.freeMachineIdGraceHours,
          machine: machineName,
        }),
      };
    default:
      return {};
  }
}
