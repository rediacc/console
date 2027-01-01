/**
 * What `machine status` says under its tables of an app or a datastore that needs a person. The tables themselves show such an
 * app as one that is down, and nothing in them tells why. The sentences are those of `machine health`.
 */

import type { ListResult } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { getRepositories } from '@rediacc/shared/renet-contract/data/list-types.generated';
import { dockerWaitOf } from '@rediacc/shared/services/machine';
import { routerNotServingOf } from '@rediacc/shared/services/machine/router-serving';
import { t } from '../../i18n/index.js';
import type { RuntimeRepoLicenseStatus } from '../../services/account/license.js';
import { outputService } from '../../services/core/output.js';
import { withRepoNames } from '../../utils/repo-names-in-text.js';
import { repoNamerOf, transferFindings, transfersOf } from './health-folds.js';
import { interruptedFindings } from './health-interrupted.js';

/** Work that was cut off, datastores that are not as they should be, a Docker that waits for its start, a router that does not serve, copies put aside and transfers refused. */
export function renderAttention(
  listResult: ListResult,
  guidMap: Readonly<Record<string, string>>,
  machineName: string
): void {
  const transfers = transfersOf(listResult);
  const down = [dockerWaitOf(listResult)?.text, routerNotServingOf(listResult)].filter(
    (one): one is string => Boolean(one)
  );
  const findings = [
    ...interruptedFindings(listResult),
    ...(listResult.datastore_problems ?? []).map(({ problem }) => ({
      severity: 'error',
      detail: problem,
    })),
    ...down.map((detail) => ({ severity: 'error', detail })),
    // A renet that knows no such copies is a finding of `machine health` alone.
    ...(transfers ? transferFindings(transfers, machineName) : []),
  ];
  if (findings.length === 0) return;
  const cutOff = (listResult.interrupted ?? []).map(({ guid, repo_name }) => ({
    name: guid,
    repo_name,
  }));
  const nameOf = repoNamerOf(guidMap, [...cutOff, ...getRepositories(listResult)]);
  outputService.info(`\n${t('commands.machine.status.attentionSection')}`);
  for (const { severity, detail } of findings) {
    const line = withRepoNames(detail, nameOf, (guid) => guid);
    if (severity === 'error') outputService.error(line);
    else outputService.warn(line);
  }
}

/**
 * Blocked-backup markers, printed under the table as errors.
 *
 * A column alone is not enough for this one. The marker is the only signal that
 * a machine's scheduled backups have silently stopped copying data, and a
 * single cell in a wide table on a machine with thirty repos is exactly where
 * that gets missed.
 */
export function renderBlockedBackupAlerts(
  licenseDetail: ReadonlyMap<string, RuntimeRepoLicenseStatus> | undefined,
  nameOf: (guid: string) => string
): void {
  if (!licenseDetail) return;
  for (const entry of licenseDetail.values()) {
    const marker = entry.blockedBackup;
    if (!marker) continue;
    outputService.error(
      t('commands.machine.status.licenseBackupBlocked', {
        repositoryGuid: nameOf(entry.repositoryGuid),
        at: marker.at,
        reason: marker.reason,
        message: marker.message,
      })
    );
  }
}
