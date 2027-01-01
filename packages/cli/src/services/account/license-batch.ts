/**
 * `refreshRepoLicensesBatch`: scan every repo on a machine, renew or issue
 * their licenses in one account-server call, and install the returned blobs.
 * Re-exported from `license.ts`.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import { t } from '../../i18n/index.js';
import type { SFTPClient } from '../../remote/sftp/index.js';
import type { MachineConfig } from '../../types/index.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { sftpConfigForMachine, withSharedOrPooledSftp } from '../machine/machine-connection.js';
import { beginningOf } from '../redact/shortened.js';
import { warnWithoutApps } from '../serve/apps-at-hand.js';
import { telemetryService } from '../telemetry/telemetry.js';
import { accountServerFetch } from './account-client.js';
import { type CpuCeilingStatus, warnCpuCeiling } from './license-cpu.js';
import {
  DEFAULT_DATASTORE,
  readRemoteMachineId,
  scanRemoteLicenseStatuses,
  scanRemoteRepoLicenses,
  writeRepoLicense,
} from './license-machine.js';
import {
  configAccountOrigin,
  freeLicensesToAdopt,
  renewalOrigin,
  reposWithForeignLicenseOrigin,
} from './license-origin.js';
import { abuseRefusalHint, isMachineRefusal } from './license-refusal.js';
import type {
  RemoteRepoLicenseScanEntry,
  RepoBatchRecoveryFailureMode,
  RepoBatchRefreshResult,
  RepoLicenseFailure,
} from './license-types.js';
import { agentMark, machineRefusal, warnOverPlan } from './licensed-machines.js';
import { rememberMachineCode } from './machine-codes.js';
import type { MachinesOverPlan } from './machine-view.js';
import { type ProofRepoEntry, proofPublicKeyFor } from './repo-proof-key.js';
import { forgetOrigins, requestOf } from './restored-copy.js';
import { getSubscriptionTokenState } from './subscription-auth.js';

/** The failure text of a repo on the machine that the config does not track; the summary reports these as skipped, not failed. */
export const UNTRACKED_REPO_ERROR =
  'Repository exists on target machine but is not tracked in local config';

/**
 * The `proofPublicKey` field of one batch row (PLAN-free-tier-org-binding FB10): the key derived from the credential the
 * local config holds, or no field when it holds none.
 */
function proofKeyField(
  localRepos: readonly ProofRepoEntry[],
  repositoryGuid: string
): { proofPublicKey?: string } {
  const proofPublicKey = proofPublicKeyFor(localRepos, repositoryGuid);
  return proofPublicKey === undefined ? {} : { proofPublicKey };
}

function resolveKnownRemoteRepos(
  remoteRepos: RemoteRepoLicenseScanEntry[],
  repoByGuid: Map<string, { grandGuid?: string }>
): {
  knownRemoteRepos: (RemoteRepoLicenseScanEntry & {
    grandGuid?: string;
    kind: 'grand' | 'fork';
  })[];
  unknownRepoFailures: RepoLicenseFailure[];
} {
  const unknownRepoFailures: RepoLicenseFailure[] = [];
  const knownRemoteRepos = remoteRepos.flatMap((repo) => {
    const resolved = resolveRepoBatchKind(repo.repositoryGuid, repoByGuid);
    if (!resolved) {
      unknownRepoFailures.push({
        repositoryGuid: repo.repositoryGuid,
        error: UNTRACKED_REPO_ERROR,
      });
      return [];
    }
    return [{ ...repo, grandGuid: resolved.grandGuid, kind: resolved.kind }];
  });
  return { knownRemoteRepos, unknownRepoFailures };
}

async function applyBatchRefreshResults(
  machineName: string,
  results: {
    repositoryGuid: string;
    status: 'issued' | 'refreshed' | 'unchanged' | 'failed';
    license?: unknown;
    error?: string;
    code?: string;
    details?: Record<string, unknown>;
  }[],
  failures: RepoLicenseFailure[],
  datastoreIdByGuid: Map<string, string | undefined>
): Promise<{
  issued: number;
  refreshed: number;
  unchanged: number;
  failed: number;
}> {
  let issued = 0;
  let refreshed = 0;
  let unchanged = 0;
  let failed = failures.length;

  for (const result of results) {
    const counts = await applySingleBatchRefreshResult(
      machineName,
      result,
      failures,
      datastoreIdByGuid.get(result.repositoryGuid)
    );
    issued += counts.issued;
    refreshed += counts.refreshed;
    unchanged += counts.unchanged;
    failed += counts.failed;
  }

  return { issued, refreshed, unchanged, failed };
}

async function applySingleBatchRefreshResult(
  machineName: string,
  result: {
    repositoryGuid: string;
    status: 'issued' | 'refreshed' | 'unchanged' | 'failed';
    license?: unknown;
    error?: string;
    code?: string;
    details?: Record<string, unknown>;
  },
  failures: RepoLicenseFailure[],
  datastoreId: string | undefined
): Promise<{
  issued: number;
  refreshed: number;
  unchanged: number;
  failed: number;
}> {
  if ((result.status === 'issued' || result.status === 'refreshed') && result.license) {
    await writeRepoLicense(machineName, result.repositoryGuid, result.license, datastoreId);
  }
  if (result.status === 'issued') {
    return { issued: 1, refreshed: 0, unchanged: 0, failed: 0 };
  }
  if (result.status === 'refreshed') {
    return { issued: 0, refreshed: 1, unchanged: 0, failed: 0 };
  }
  if (result.status === 'unchanged') {
    return { issued: 0, refreshed: 0, unchanged: 1, failed: 0 };
  }
  // A per-repository refusal of the abuse controls carries its code when the server sends one; the hint follows it. A refusal of the machine rule is answered in the CLI's words instead.
  const refused = machineRefusal(result.code, result.details, machineName);
  const hint = abuseRefusalHint(result.code, result.details);
  const error = result.error ?? DEFAULTS.CLOUD.UNKNOWN_ERROR;
  failures.push({
    repositoryGuid: result.repositoryGuid,
    error: refused ?? (hint ? `${error} ${hint}` : error),
    ...(result.code && { code: result.code }),
  });
  return { issued: 0, refreshed: 0, unchanged: 0, failed: 1 };
}

function resolveRepoBatchKind(
  repositoryGuid: string,
  repoByGuid: Map<string, { grandGuid?: string }>
): { kind: 'grand' | 'fork'; grandGuid?: string } | null {
  const repo = repoByGuid.get(repositoryGuid);
  if (!repo) {
    return null;
  }
  const grandGuid = repo.grandGuid;
  if (grandGuid && grandGuid !== repositoryGuid) {
    return { kind: 'fork', grandGuid };
  }
  return { kind: 'grand', grandGuid: grandGuid ?? repositoryGuid };
}

type ServerErrorSample = Pick<RepoBatchRefreshResult, 'serverErrorSample' | 'serverErrorCode'>;

/** What a batch says of one refusal. A sentence of the machine rule ends with what to do, so it is never cut. */
const sampleOf = ({ error, code }: RepoLicenseFailure): ServerErrorSample => ({
  serverErrorSample: isMachineRefusal(code) ? error : beginningOf(error, 200),
  ...(code && { serverErrorCode: code }),
});

function pickServerErrorSample(
  failures: RepoLicenseFailure[],
  serverFailuresStart: number
): ServerErrorSample {
  if (failures.length === 0) return {};
  return sampleOf(failures[serverFailuresStart < failures.length ? serverFailuresStart : 0]);
}

function requiredRepoErrorSample(
  failures: RepoLicenseFailure[],
  requiredGuid: string
): ServerErrorSample {
  const own = failures.find((f) => f.repositoryGuid.toLowerCase() === requiredGuid.toLowerCase());
  const error = `Repository ${requiredGuid} was not licensed by the account server`;
  return sampleOf(own ?? { repositoryGuid: requiredGuid, error });
}

/** How a batch treats licences another account server issued. */
export interface RepoBatchRefreshOptions {
  /**
   * Reissue licences whose `renewalUrl` names another account server from this config's server, moving them over.
   * Only `plan refresh --adopt-origin` sets it; every other batch leaves such a licence untouched and warns.
   */
  adoptOrigin?: boolean;
  /**
   * Ask for nothing on behalf of a repository that neither holds a licence here nor runs or is meant to run here. A copy that was
   * pushed to this machine and never started is such a one, and its first licence would make the machine count
   * (PLAN-license-machines B28). The background refresh sets it; what a person asks for, and the recovery of a refused
   * command, does not.
   */
  inUseOnly?: boolean;
}

/** Whether a repository holds a licence on the scanned machine, in date or not, or is mounted there or set to start with it. A pushed copy has no autostart. */
const heldOrInUse = (repo: RemoteRepoLicenseScanEntry): boolean =>
  repo.mounted === true ||
  repo.autostart === true ||
  repo.currentRefreshRecommendedAt !== undefined ||
  repo.currentHardExpiresAt !== undefined;

/**
 * The repositories the background refresh asks for. One whose use the machine could not tell is NOT asked for: a missing
 * tool there would otherwise turn every stored copy into a counted app. It is named instead, with what to do, so a
 * running app is never left without a licence in silence.
 */
function reposInUse(
  machineName: string,
  remoteRepos: RemoteRepoLicenseScanEntry[],
  localRepos: { name: string; config: { repositoryGuid: string } }[]
): RemoteRepoLicenseScanEntry[] {
  const nameByGuid = new Map(localRepos.map((repo) => [repo.config.repositoryGuid, repo.name]));
  return remoteRepos.filter((repo) => {
    if (heldOrInUse(repo)) return true;
    const name = nameByGuid.get(repo.repositoryGuid);
    if (repo.useUnknown && name) {
      outputService.warn(
        `${name} has no license on ${machineName}, and the machine could not tell whether it runs there (${repo.useUnknown}). If it does, run: rdc plan refresh -m ${machineName}`
      );
    }
    return false;
  });
}

/** The refusal a batch that sent nothing reports: the foreign-origin skip, the required repo's own when it was one. */
function foreignSkipSample(
  failures: RepoLicenseFailure[],
  foreignSkips: RepoLicenseFailure[],
  requiredGuid: string | undefined
): ServerErrorSample {
  if (foreignSkips.length === 0) return {};
  if (requiredGuid) return requiredRepoErrorSample(failures, requiredGuid);
  return sampleOf(foreignSkips[0]);
}

export function refreshRepoLicensesBatch(
  machineName: string,
  machine: MachineConfig,
  sshPrivateKey: string,
  remoteRenetPath?: string,
  sharedSftp?: SFTPClient,
  requiredGuid?: string,
  scanned?: RemoteRepoLicenseScanEntry[],
  options: RepoBatchRefreshOptions = {}
): Promise<RepoBatchRefreshResult> {
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind !== 'ready') {
    return Promise.resolve({
      scanned: 0,
      issued: 0,
      refreshed: 0,
      unchanged: 0,
      failed: 0,
      valid: 0,
      invalidSignatureDetected: 0,
      failures: [{ repositoryGuid: '*', error: 'Subscription token is not ready' }],
      recoveryFailureMode: 'token_not_ready',
      serverErrorSample: undefined,
    });
  }

  return withSharedOrPooledSftp(
    sharedSftp,
    sftpConfigForMachine(machine, sshPrivateKey, machineName),
    (sftp) =>
      runRepoLicenseBatch(
        sftp,
        machineName,
        machine,
        remoteRenetPath,
        requiredGuid,
        scanned,
        options
      )
  );
}

// `identity_mismatch` joins `machine_mismatch`: after `backup snapshot --accept-identity-change` the image's UUID is new, an unexpired licence answers `unchanged` to a plain refresh, and the repository stays unmountable until the refresh window opens. Only a forced GUID is reissued.
// machine_mismatch force-reissues (the documented remedy the guidance points users at). invalid_signature no longer triggers a reissue: with the per-signer license layout a foreign-universe file is simply never selected, so a genuine invalid_signature means the machine's OWN key can't validate its own file, that must fail fast, not loop reissuing (matches subscription-licensing.md).
// A foreign-origin licence joins only when `adopted` names it (all of them under `adoptOrigin`, else just the FREE ones freeLicensesToAdopt moves): its dates are fresh, so the server would answer `unchanged` unless the request drops them.
function forceReissueSet(
  licenseStatuses: { repositoryGuid: string; status: string }[],
  foreignOrigin: Set<string>,
  adopted: Set<string>,
  sameOriginCopies: Set<string>
): Set<string> {
  const guids = new Set(
    licenseStatuses
      .filter((s) => s.status === 'machine_mismatch' || s.status === 'identity_mismatch')
      .map((s) => s.repositoryGuid)
  );
  // A foreign-origin licence that is not adopted is left out of the batch, so it is no pending reissue either, whatever its status. A guid that also has a same-origin copy keeps that copy in the batch (skipForeignOrigin), so the copy's mismatch is still reissued; only the foreign copies are excluded.
  for (const guid of foreignOrigin) {
    if (adopted.has(guid)) guids.add(guid);
    else if (!sameOriginCopies.has(guid)) guids.delete(guid);
  }
  return guids;
}

/**
 * Leave every foreign-origin licence out of the batch, warning once per repository with both servers named.
 *
 * Bench and production sign with one key, so renet accepts either server's blob and keeps one chain per
 * (key, subscription, repo): a bench blob written over a production one carries a lower sequence and renet then refuses
 * the repository as `sequence_regression` (2026-11-11: eleven hostinger licences, mail backups refused for two hours,
 * written by the background refresh of a health read under `--config eu-bench`). Moving licences between account
 * servers is `plan refresh --adopt-origin`, never a side effect.
 */
function skipForeignOrigin<T extends RemoteRepoLicenseScanEntry>(
  machineName: string,
  repos: T[],
  foreignOrigin: Set<string>,
  nameByGuid: Map<string, string>
): { kept: T[]; skipped: RepoLicenseFailure[] } {
  const configOrigin = configAccountOrigin(machineName);
  const skipped: RepoLicenseFailure[] = [];
  const warned = new Set<string>();
  const kept = repos.filter((repo) => {
    if (!foreignOrigin.has(repo.repositoryGuid)) return true;
    // Entry by entry: a same-origin copy of a guid (another datastore) is kept beside its foreign sibling.
    if (!repo.currentRenewalUrl || renewalOrigin(repo.currentRenewalUrl) === configOrigin) {
      return true;
    }
    if (warned.has(repo.repositoryGuid)) return false;
    warned.add(repo.repositoryGuid);
    const vars = {
      repo: nameByGuid.get(repo.repositoryGuid) ?? repo.repositoryGuid,
      machine: machineName,
      licenseOrigin: renewalOrigin(repo.currentRenewalUrl),
      configOrigin,
    };
    outputService.warn(t('warnings.licenseForeignOriginSkipped', vars));
    skipped.push({
      repositoryGuid: repo.repositoryGuid,
      error: t('errors.license.foreignOriginSkipped', vars),
    });
    return false;
  });
  return { kept, skipped };
}

/**
 * The repos a batch sends: the scanned ones the config tracks, minus every foreign-origin licence unless `adoptOrigin`,
 * and the GUIDs whose current dates the request drops.
 */
function selectBatchRepos(
  machineName: string,
  remoteRepos: RemoteRepoLicenseScanEntry[],
  localRepos: { name: string; config: { repositoryGuid: string; grandGuid?: string } }[],
  licenseStatuses: { repositoryGuid: string; status: string }[],
  adoptOrigin: boolean
): {
  knownRemoteRepos: ReturnType<typeof resolveKnownRemoteRepos>['knownRemoteRepos'];
  unknownRepoFailures: RepoLicenseFailure[];
  foreignSkips: RepoLicenseFailure[];
  forceReissueGuids: Set<string>;
} {
  const foreignOrigin = reposWithForeignLicenseOrigin(remoteRepos, machineName);
  const freeAdopted = freeLicensesToAdopt(remoteRepos, foreignOrigin, machineName);
  const configOrigin = configAccountOrigin(machineName);
  const sameOriginCopies = new Set(
    remoteRepos
      .filter(
        (repo) =>
          foreignOrigin.has(repo.repositoryGuid) &&
          (!repo.currentRenewalUrl || renewalOrigin(repo.currentRenewalUrl) === configOrigin)
      )
      .map((repo) => repo.repositoryGuid)
  );
  const forceReissueGuids = forceReissueSet(
    licenseStatuses,
    foreignOrigin,
    adoptOrigin ? foreignOrigin : freeAdopted,
    sameOriginCopies
  );
  const repoByGuid = new Map(
    localRepos.map((entry) => [entry.config.repositoryGuid, { grandGuid: entry.config.grandGuid }])
  );
  const { knownRemoteRepos: resolvedRepos, unknownRepoFailures } = resolveKnownRemoteRepos(
    remoteRepos,
    repoByGuid
  );
  if (adoptOrigin) {
    return {
      knownRemoteRepos: resolvedRepos,
      unknownRepoFailures,
      foreignSkips: [],
      forceReissueGuids,
    };
  }
  const { kept, skipped } = skipForeignOrigin(
    machineName,
    resolvedRepos,
    new Set([...foreignOrigin].filter((guid) => !freeAdopted.has(guid))),
    new Map(localRepos.map((entry) => [entry.config.repositoryGuid, entry.name]))
  );
  return { knownRemoteRepos: kept, unknownRepoFailures, foreignSkips: skipped, forceReissueGuids };
}

/** The answer of a batch that sends nothing: no tracked repo, or every tracked repo licensed by another server. */
function emptyBatchResult(
  scanned: number,
  unknownRepoFailures: RepoLicenseFailure[],
  foreignSkips: RepoLicenseFailure[],
  invalidSignatureDetected: number,
  requiredGuid: string | undefined
): RepoBatchRefreshResult {
  const failures = [...unknownRepoFailures, ...foreignSkips];
  const recoveryFailureMode: RepoBatchRecoveryFailureMode =
    foreignSkips.length === 0 && scanned > 0 ? 'no_known_repos' : 'server_rejected_all';
  return {
    scanned,
    issued: 0,
    refreshed: 0,
    unchanged: 0,
    failed: failures.length,
    valid: 0,
    invalidSignatureDetected,
    failures,
    recoveryFailureMode,
    ...foreignSkipSample(failures, foreignSkips, requiredGuid),
  };
}

/** The caller's `license-scan` answer when it holds one, else a scan job of its own. */
function remoteScan(
  machineName: string,
  datastore: string,
  scanned?: RemoteRepoLicenseScanEntry[]
): Promise<RemoteRepoLicenseScanEntry[]> {
  return scanned ? Promise.resolve(scanned) : scanRemoteRepoLicenses(machineName, datastore);
}

/**
 * Scan, batch-refresh and install repo licenses over an established connection.
 * With `requiredGuid` (the repo renet refused) the batch only counts as a
 * recovery when THAT repo came back licensed; without it any licensed repo does.
 * `scanned` is a `license-scan` answer the caller already holds (the `plan refresh` job's output), which
 * spares a second scan job.
 */
async function runRepoLicenseBatch(
  sftp: SFTPClient,
  machineName: string,
  machine: MachineConfig,
  remoteRenetPath: string | undefined,
  requiredGuid: string | undefined,
  scanned: RemoteRepoLicenseScanEntry[] | undefined,
  options: RepoBatchRefreshOptions
): Promise<RepoBatchRefreshResult> {
  warnWithoutApps('planRefresh', machineName);
  const datastore = machine.datastore ?? DEFAULT_DATASTORE;
  const [machineId, allRemoteRepos, localRepos, licenseStatuses] = await Promise.all([
    readRemoteMachineId(sftp, remoteRenetPath),
    remoteScan(machineName, datastore, scanned),
    configService.listRepositories().catch((err: unknown) => {
      telemetryService.trackError(err, {
        operation: 'license.list_repositories',
      });
      return [];
    }),
    scanRemoteLicenseStatuses(machineName, datastore).catch(() => []),
  ]);

  const remoteRepos = options.inUseOnly
    ? reposInUse(machineName, allRemoteRepos, localRepos)
    : allRemoteRepos;

  const { knownRemoteRepos, unknownRepoFailures, foreignSkips, forceReissueGuids } =
    selectBatchRepos(
      machineName,
      remoteRepos,
      localRepos,
      licenseStatuses,
      options.adoptOrigin === true
    );

  if (knownRemoteRepos.length === 0) {
    return emptyBatchResult(
      remoteRepos.length,
      unknownRepoFailures,
      foreignSkips,
      forceReissueGuids.size,
      requiredGuid
    );
  }

  const copies = new Map(localRepos.map((entry) => [entry.config.repositoryGuid, entry]));
  const body = await accountServerFetch<{
    results: {
      repositoryGuid: string;
      status: 'issued' | 'refreshed' | 'unchanged' | 'failed';
      license?: unknown;
      error?: string;
      code?: string;
      details?: Record<string, unknown>;
    }[];
    cpuCeiling?: CpuCeilingStatus;
    overPlan?: MachinesOverPlan;
  }>('/account/api/v1/licenses/activate-repo-batch', {
    method: 'POST',
    body: {
      machineId,
      cpuCount: knownRemoteRepos.find((repo) => repo.cpuCount !== undefined)?.cpuCount,
      ...agentMark(),
      repos: knownRemoteRepos.map((repo) => {
        const forceReissue = forceReissueGuids.has(repo.repositoryGuid);
        return {
          machineId,
          repositoryGuid: repo.repositoryGuid,
          grandGuid: repo.grandGuid,
          kind: repo.kind,
          requestedSizeGb: repo.requestedSizeGb,
          luksUuid: repo.luksUuid,
          storageFingerprint: repo.storageFingerprint,
          datastoreId: repo.datastoreId,
          ...requestOf(copies.get(repo.repositoryGuid)),
          currentRefreshRecommendedAt: forceReissue ? undefined : repo.currentRefreshRecommendedAt,
          currentHardExpiresAt: forceReissue ? undefined : repo.currentHardExpiresAt,
          ...proofKeyField(localRepos, repo.repositoryGuid),
        };
      }),
    },
  });

  warnCpuCeiling(body.cpuCeiling);
  warnOverPlan(body.overPlan);
  await rememberMachineCode(machineName, machineId);

  // Each blob goes back to the population its repo was scanned from. Two repos in a batch can legitimately carry the SAME guid on one machine (a same-node datastore fork does not remint guids), which is exactly why the store is scoped by datastore and why this map is keyed the way the server keys its results.
  const datastoreIdByGuid = new Map(
    knownRemoteRepos.map((repo) => [repo.repositoryGuid, repo.datastoreId])
  );

  const failures: RepoLicenseFailure[] = [...unknownRepoFailures, ...foreignSkips];
  const serverFailuresBefore = failures.length;
  const { issued, refreshed, unchanged, failed } = await applyBatchRefreshResults(
    machineName,
    body.results,
    failures,
    datastoreIdByGuid
  );

  await forgetOrigins(copies, body.results);

  const validCount = issued + refreshed + unchanged;
  const recovered = requiredGuid
    ? body.results.some(
        (r) =>
          r.repositoryGuid.toLowerCase() === requiredGuid.toLowerCase() &&
          (r.status === 'issued' || r.status === 'refreshed' || r.status === 'unchanged')
      )
    : validCount > 0;
  const recoveryFailureMode: RepoBatchRecoveryFailureMode = recovered
    ? null
    : 'server_rejected_all';
  const refused = requiredGuid
    ? requiredRepoErrorSample(failures, requiredGuid)
    : pickServerErrorSample(failures, serverFailuresBefore);
  return {
    scanned: remoteRepos.length,
    issued,
    refreshed,
    unchanged,
    failed,
    valid: validCount,
    invalidSignatureDetected: forceReissueGuids.size,
    failures,
    recoveryFailureMode,
    ...(recovered ? {} : refused),
    ...(body.overPlan ? { overPlan: body.overPlan } : {}),
  };
}
