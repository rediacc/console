import { t } from '../i18n/index.js';
import type {
  MachineActivationStatus,
  RepoBatchRefreshResult,
} from '../services/account/license.js';
import { UNTRACKED_REPO_ERROR } from '../services/account/license-batch.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';

/**
 * Print the batch summary and set the exit code. A repo the config does not track is not this config's to license: it
 * is counted as skipped and never fails the run. Every other entry in `failures` (a server refusal, a licence held by
 * another account server, an unready token) fails it with exit 1.
 */
export function renderRepoBatchRefreshSummary(batchSummary: RepoBatchRefreshResult): void {
  const untracked = batchSummary.failures.filter((f) => f.error === UNTRACKED_REPO_ERROR);
  const failures = batchSummary.failures.filter((f) => f.error !== UNTRACKED_REPO_ERROR);
  const skipped =
    untracked.length > 0 ? `, skipped ${untracked.length} (not tracked in this config)` : '';
  outputService.report(
    `Repo licenses: scanned ${batchSummary.scanned}, issued ${batchSummary.issued}, refreshed ${batchSummary.refreshed}, unchanged ${batchSummary.unchanged}, failed ${failures.length}${skipped}`
  );
  for (const failure of batchSummary.failures) {
    outputService.warn(`${failure.repositoryGuid}: ${failure.error}`);
  }
  if (failures.length > 0) setExitCode(1);
}

export function renderMachineActivationStatus(
  machineName: string,
  activation: MachineActivationStatus | null
): void {
  outputService.report(t('commands.subscription.activation.status.header', { machineName }));
  if (!activation) {
    outputService.warn(t('commands.subscription.activation.status.unavailable'));
    return;
  }

  outputService.report(
    t('commands.subscription.activation.status.machineId', { machineId: activation.machineId })
  );
  if (typeof activation.activeCount === 'number' && typeof activation.maxCount === 'number') {
    outputService.report(
      t('commands.subscription.activation.status.activations', {
        active: activation.activeCount,
        max: activation.maxCount,
      })
    );
  }
  if (activation.active) {
    outputService.report(
      t('commands.subscription.activation.status.active', { lastSeenAt: activation.lastSeenAt })
    );
    return;
  }
  outputService.warn(t('commands.subscription.activation.status.inactive'));
}

export function formatRuntimeRepoLicenseStatus(entry: {
  status: string;
  runtimeValid: boolean;
  refreshRecommendedAt?: string;
}): string {
  if (entry.runtimeValid) {
    if (entry.refreshRecommendedAt && new Date(entry.refreshRecommendedAt) <= new Date()) {
      return 'valid (refresh recommended)';
    }
    return 'valid';
  }

  switch (entry.status) {
    case 'missing':
      return 'missing';
    case 'expired':
      return 'expired';
    case 'machine_mismatch':
      return 'machine mismatch';
    case 'repository_mismatch':
      return 'repository mismatch';
    case 'sequence_regression':
      return 'sequence regression';
    case 'invalid_signature':
      return 'invalid signature';
    case 'identity_mismatch':
      return 'identity mismatch';
    case 'org_bound':
      return 'bound to another organization';
    case 'clock_rollback':
      return 'clock set back';
    default:
      return 'unknown';
  }
}
