import { t } from '../../i18n/index.js';
import type { SFTPClient } from '../../remote/sftp/index.js';
import type { MachineConfig } from '../../types/index.js';
import { ValidationError } from '../../utils/errors.js';
import { expectedAccountServerOrigin } from '../backup/backup-store-universe.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { sftpConfigForMachine, withSharedOrPooledSftp } from '../machine/machine-connection.js';
import { telemetryService } from '../telemetry/telemetry.js';
import { accountServerFetch } from './account-client.js';
import {
  CPU_CEILING_EXCEEDED,
  type CpuCeilingStatus,
  REPOSITORY_LIMIT_REACHED,
  warnCpuCeiling,
} from './license-cpu.js';
import {
  DEFAULT_DATASTORE,
  measureRepoSizeGb,
  readRemoteMachineId,
  scanRemoteLicenseStatuses,
  scanRemoteRepoLicenses,
  writeRepoLicense,
} from './license-machine.js';
import { freeLicensesToAdopt, reposWithForeignLicenseOrigin } from './license-origin.js';
import { abuseRefusalHint } from './license-refusal.js';
import type {
  MachineActivationStatus,
  RuntimeRepoLicenseStatus,
  SubscriptionLicenseReport,
} from './license-types.js';
import { agentMark, rethrowForMachine, warnOverPlan } from './licensed-machines.js';
import { rememberMachineCode } from './machine-codes.js';
import type { MachinesOverPlan } from './machine-view.js';
import { proofPublicKeyFor } from './repo-proof-key.js';
import { forgetOrigin, requestOf, restoredCopy } from './restored-copy.js';
import { getSubscriptionTokenState } from './subscription-auth.js';

export { refreshRepoLicensesBatch } from './license-batch.js';
export { isDatastoreScopedId } from './license-machine.js';
export type {
  MachineActivationStatus,
  RepoBatchRecoveryFailureMode,
  RepoBatchRefreshResult,
  RuntimeRepoLicenseStatus,
  SubscriptionLicenseReport,
} from './license-types.js';

/**
 * Fetch the account license report, propagating the server's own failure.
 *
 * The account view of `plan status` renders nothing BUT this report, so
 * a swallowed error there is indistinguishable from success: the verb exits 0
 * having printed nothing, and a real, actionable reason ("Token is bound to a
 * different IP address" on a token minted on another machine) is lost. Callers
 * whose output depends on the report use this variant so the reason reaches the
 * user; `fetchSubscriptionLicenseReport` below keeps the tolerant contract for
 * the one caller that degrades gracefully instead (`doctor`).
 */
export async function fetchSubscriptionLicenseReportOrThrow(): Promise<SubscriptionLicenseReport | null> {
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind !== 'ready') {
    return null;
  }

  try {
    const report = await accountServerFetch<SubscriptionLicenseReport>(
      '/account/api/v1/licenses/report'
    );
    return report;
  } catch (error) {
    telemetryService.trackError(error, { operation: 'license.fetch_report' });
    throw error;
  }
}

const loginOrgIds = new Map<string, Promise<string | undefined>>();

/** The account route that names the org behind the bearer itself (`self: true`). */
export const PROXY_INTROSPECT_PATH = '/account/api/v1/proxy/introspect';

/**
 * The organization of the active login. A stored token records it at login; a REDIACC_TOKEN env
 * token records nothing, so the server is asked once and the answer is reused for every org-bound
 * call of this process. The one caller is the `--proxy` path, whose env token is the proxy:exec
 * token `rdc auth token` mints, so the question is the token's own introspection (proxy:exec),
 * never the license report: that one needs license:read, which a proxy token never carries.
 * Undefined when there is no login, the token is inactive or the server names no org. The promise
 * rejects when the request fails (the failure is not cached, so a later call asks again).
 */
export function resolveLoginOrgId(): Promise<string | undefined> {
  const key = loginKeyOf();
  if (key === undefined) return Promise.resolve(undefined);
  const state = getSubscriptionTokenState();
  if (state.kind === 'ready' && state.token.orgId) return Promise.resolve(state.token.orgId);
  let known = loginOrgIds.get(key);
  if (!known) {
    known = accountServerFetch<{ active: boolean; orgId?: string }>(PROXY_INTROSPECT_PATH, {
      method: 'POST',
      // `self: true` introspects the bearer; the route still requires a non-empty `token`.
      body: { token: 'self', self: true },
    }).then((answer) => {
      // The request read the token again: when the login changed between the two reads, the org
      // belongs to the new token, so it is not kept under this key and the new login is asked.
      if (loginKeyOf() === key) return answer.active ? answer.orgId : undefined;
      loginOrgIds.delete(key);
      return resolveLoginOrgId();
    });
    known.catch(() => loginOrgIds.delete(key));
    loginOrgIds.set(key, known);
  }
  return known;
}

/** The server and token of the active login, or undefined when there is none. */
function loginKeyOf(): string | undefined {
  const state = getSubscriptionTokenState();
  return state.kind === 'ready' ? `${state.token.serverUrl}|${state.token.token}` : undefined;
}

/**
 * Null-on-error view of the license report, for callers that render a degraded
 * result rather than an error (`doctor` races this against a timeout and shows
 * a warn row). Anything whose output IS the report must use the throwing
 * variant above instead.
 */
export async function fetchSubscriptionLicenseReport(): Promise<SubscriptionLicenseReport | null> {
  try {
    return await fetchSubscriptionLicenseReportOrThrow();
  } catch {
    return null;
  }
}

export function readMachineActivationStatus(
  machine: MachineConfig,
  sshPrivateKey: string,
  remoteRenetPath?: string,
  sharedSftp?: SFTPClient
): Promise<MachineActivationStatus | null> {
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind !== 'ready') {
    return Promise.resolve(null);
  }

  return withSharedOrPooledSftp(
    sharedSftp,
    sftpConfigForMachine(machine, sshPrivateKey),
    async (sftp) => {
      const machineId = await readRemoteMachineId(sftp, remoteRenetPath);
      const report = await fetchSubscriptionLicenseReport();
      if (!report) {
        return null;
      }

      const activation = report.machines.machines.find((entry) => entry.machineId === machineId);
      return {
        machineId,
        active: Boolean(activation),
        lastSeenAt: activation?.lastSeenAt,
        activeCount: report.machines.counted,
        maxCount: report.machines.covered,
      };
    }
  );
}

export function readRuntimeRepoLicenseStatuses(
  machineName: string,
  machine: MachineConfig
): Promise<RuntimeRepoLicenseStatus[]> {
  return scanRemoteLicenseStatuses(machineName, machine.datastore ?? DEFAULT_DATASTORE);
}

export function issueRepoLicense(
  machineName: string,
  machine: MachineConfig,
  sshPrivateKey: string,
  params: {
    repositoryGuid: string;
    grandGuid?: string;
    kind: 'grand' | 'fork';
    requestedSizeGb: number;
    luksUuid?: string;
    storageFingerprint?: string;
    datastoreId?: string;
    cpuCount?: number;
    /** `restore`: own data comes back, which never waits. Everything else is new work, or a license already held. */
    purpose?: 'new' | 'restore';
    /** The repository a restore copied, when the restored record carries no lineage. */
    restoredFrom?: string;
  },
  remoteRenetPath?: string,
  sharedSftp?: SFTPClient
): Promise<boolean> {
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind !== 'ready') return Promise.resolve(false);

  return withSharedOrPooledSftp(
    sharedSftp,
    sftpConfigForMachine(machine, sshPrivateKey, machineName),
    async (sftp) => {
      const machineId = await readRemoteMachineId(sftp, remoteRenetPath);
      const copy = await restoredCopy(params.repositoryGuid);
      const proofPublicKey = await localProofPublicKey(params.repositoryGuid);

      const { license, cpuCeiling, overPlan } = await activateRepoOrHint(machineName, {
        machineId,
        repositoryGuid: params.repositoryGuid,
        grandGuid: params.grandGuid,
        kind: params.kind,
        requestedSizeGb: params.requestedSizeGb,
        luksUuid: params.luksUuid,
        storageFingerprint: params.storageFingerprint,
        datastoreId: params.datastoreId,
        cpuCount: params.cpuCount,
        purpose: params.purpose === 'restore' ? 'restore' : 'new',
        restoredFrom: params.restoredFrom,
        ...requestOf(copy),
        ...agentMark(),
        ...(proofPublicKey === undefined ? {} : { proofPublicKey }),
      });
      warnCpuCeiling(cpuCeiling);
      warnOverPlan(overPlan);
      await rememberMachineCode(machineName, machineId);
      // The blob must land in the population renet reads for THIS datastore,
      // which is the same identity that was just stamped into the payload.
      await writeRepoLicense(machineName, params.repositoryGuid, license, params.datastoreId);
      await forgetOrigin(copy);
      return true;
    }
  );
}

/**
 * The repository proof key the issuance carries (PLAN-free-tier-org-binding FB10), derived from the credential the
 * local config holds; undefined when the config cannot be read or holds no credential for the repository, so the
 * issuance goes on without one.
 */
async function localProofPublicKey(repositoryGuid: string): Promise<string | undefined> {
  try {
    return proofPublicKeyFor(await configService.listRepositories(), repositoryGuid);
  } catch (error) {
    telemetryService.trackError(error, { operation: 'license.proof_public_key' });
    return undefined;
  }
}

/** The hint line of a licence refusal: a cap (repository count, CPU ceiling) or an abuse-control refusal; null for any other. */
function licenseRefusalHint(
  code: string | undefined,
  details: Record<string, unknown> | undefined
): string | null {
  if (code === REPOSITORY_LIMIT_REACHED) return t('errors.subscription.repositoryLimitHint');
  if (code === CPU_CEILING_EXCEEDED) return t('errors.subscription.cpuCeilingExceededHint');
  return abuseRefusalHint(code, details);
}

interface IssuedLicense {
  license: unknown;
  cpuCeiling?: CpuCeilingStatus;
  overPlan?: MachinesOverPlan;
}

/** POST /licenses/activate-repo; a refusal of the machine rule is answered in the CLI's words; a cap refusal (repository count, CPU ceiling) or an abuse-control refusal is rethrown with one hint line appended. */
async function activateRepoOrHint(
  machineName: string,
  body: Record<string, unknown>
): Promise<IssuedLicense> {
  try {
    return await accountServerFetch<IssuedLicense>('/account/api/v1/licenses/activate-repo', {
      method: 'POST',
      body,
    });
  } catch (error) {
    const { code, details } = error as { code?: string; details?: Record<string, unknown> };
    const hint = licenseRefusalHint(code, details);
    if (error instanceof Error && hint) error.message = `${error.message}\n${hint}`;
    return rethrowForMachine(error, machineName);
  }
}

/**
 * Identity proofs, size and datastore identity for ONE repo, read from renet's
 * own license scan.
 *
 * The scan is the source rather than a `stat` of our own, and that is a
 * correctness requirement, not a tidiness one. `storageFingerprint` is a signed
 * payload field whose exact bytes renet re-derives and compares
 * (pkg/license/identity.go); its format is `kind:size:mtime:mode` with Go's
 * FileMode bits, which no `stat -c` format string reproduces. The CLI used to
 * mint `%F:%d:%i:%s:%Y` here, a string that can never equal renet's, so every
 * non-LUKS repo (kube repos are directories, not LUKS images) carried a
 * fingerprint that would fail the moment renet's comparison started firing.
 * Reading the scan means there is exactly one producer of those bytes.
 *
 * It also answers WHICH datastore the repo lives in, which the machine's
 * primary-datastore path cannot: a repo in a named datastore needs that
 * datastore's identity both in the payload and in the store path.
 */
async function readRepoLicenseInputs(
  machineName: string,
  datastore: string,
  repositoryGuid: string,
  callerDatastoreId?: string
): Promise<{
  luksUuid?: string;
  storageFingerprint?: string;
  datastoreId?: string;
  datastorePath?: string;
  requestedSizeGb?: number;
  currentRenewalUrl?: string;
  currentSubscriptionId?: string;
  cpuCount?: number;
}> {
  let scanned: Awaited<ReturnType<typeof scanRemoteRepoLicenses>>;
  try {
    scanned = await scanRemoteRepoLicenses(machineName, datastore);
  } catch (error) {
    // A scan that throws proves no identity either: issuing from here would bind the licence to nothing, so it refuses on the same path as a scan with no entry.
    throw new RepoIdentityUnreadableError(
      repositoryGuid,
      error instanceof Error ? error.message : String(error)
    );
  }
  // A byte-clone fork keeps its parent's GUID, and the scan walks the primary datastore and then the attached ones by name, so a replica attached beside its parent is listed after it. The first entry alone would license that fork under the parent's datastore id.
  const entry =
    scanned.find(
      (repo) => repo.repositoryGuid === repositoryGuid && repo.datastoreId === callerDatastoreId
    ) ?? scanned.find((repo) => repo.repositoryGuid === repositoryGuid);
  if (!entry) {
    // The scan answered and this repository is not in it. renet's scan is fail-closed: an image whose LUKS header cannot be read gets no entry rather than a fingerprint minted in place of its UUID. Issuing from here would bind the licence to no identity at all, so refuse.
    throw new RepoIdentityUnreadableError(repositoryGuid);
  }
  return {
    luksUuid: entry.luksUuid,
    storageFingerprint: entry.storageFingerprint,
    datastoreId: entry.datastoreId,
    // The mount the machine itself reports for this repo. Better than anything the client can derive, and it is the datastore the size probe below must measure when the scan could not price the repo.
    datastorePath: entry.datastorePath,
    requestedSizeGb: entry.requestedSizeGb,
    // The account server that issued the installed licence, read from the same scan entry, so the foreign-origin check costs no second scan.
    currentRenewalUrl: entry.currentRenewalUrl,
    currentSubscriptionId: entry.currentSubscriptionId,
    cpuCount: entry.cpuCount,
  };
}

/**
 * Refuse to reissue a licence whose `renewalUrl` names another account server than this config's, unless `adoptOrigin`.
 * A reissue from here writes this server's blob over it with this server's sequence, which renet refuses as
 * `sequence_regression` when the other server's chain is ahead. A licence with no `renewalUrl` names no origin.
 */
function assertRepoLicenseOriginAllowed(
  machineName: string,
  repositoryGuid: string,
  currentRenewalUrl: string | undefined,
  currentSubscriptionId: string | undefined,
  adoptOrigin: boolean
): void {
  if (adoptOrigin || !currentRenewalUrl) return;
  const entries = [
    {
      repositoryGuid,
      requestedSizeGb: 0,
      currentRenewalUrl,
      currentSubscriptionId,
    },
  ];
  const foreign = reposWithForeignLicenseOrigin(entries, machineName);
  if (!foreign.has(repositoryGuid)) return;
  if (freeLicensesToAdopt(entries, foreign, machineName).has(repositoryGuid)) return;
  let licenseOrigin = currentRenewalUrl;
  try {
    licenseOrigin = new URL(currentRenewalUrl).origin;
  } catch {
    // An unparseable renewalUrl is reported as written.
  }
  throw new ValidationError(
    t('errors.license.foreignOriginSkipped', {
      repo: repositoryGuid,
      machine: machineName,
      licenseOrigin,
      configOrigin: expectedAccountServerOrigin() ?? '',
    })
  );
}

/** The machine's license scan failed, or answered without this repository, so its identity cannot be read. */
class RepoIdentityUnreadableError extends Error {
  constructor(
    readonly repositoryGuid: string,
    scanFailure?: string
  ) {
    super(
      `Repository ${repositoryGuid} was not issued a license: the machine could not read its LUKS header, so the identity to bind the license to is unknown (an unbound license would be accepted for any image). Check the image with "rdc machine status" and "renet repository license-scan" on the machine.` +
        (scanFailure === undefined ? '' : ` The license scan itself failed: ${scanFailure}`)
    );
    this.name = 'RepoIdentityUnreadableError';
  }
}

export function refreshRepoLicenseIdentity(
  machineName: string,
  machine: MachineConfig,
  sshPrivateKey: string,
  params: {
    repositoryGuid: string;
    grandGuid?: string;
    kind: 'grand' | 'fork';
    requestedSizeGb?: number;
    /**
     * The datastore identity the CALLER already resolved (the placement it just
     * provisioned into). It picks the scan entry when the scan lists this GUID
     * in several datastores, which a fork attached beside its parent does. Past
     * that it is a fallback, not an override: the scan is the better answer
     * because it reads the repo's actual home. The fallback matters when the
     * scan lists the repo without a datastore identity, where dropping to none
     * would write the reissue to the unscoped path that renet does not read for
     * a datastore-resident repo. A scan that fails or omits the repo refuses
     * the reissue before this is read.
     */
    datastoreId?: string;
    /**
     * Mount of the datastore this repo's image lives on, as the CALLER recorded
     * it (`repo.placement`). A fallback, on the same terms as `datastoreId`
     * above: the scan reports the machine's own `datastorePath` and that wins.
     *
     * It matters when the scan cannot price the repo, no licence installed
     * yet, or a scan that failed, and the size probe has to measure the image
     * itself. The machine's DEFAULT datastore is the wrong guess there for any
     * repo created with `repo create --datastore <d>`: the image is at
     * `/mnt/rediacc-ds/<d>/repositories/<guid>`, the probe found nothing, and
     * the reissue silently asked for the 1 GB floor.
     */
    datastoreMount?: string;
    /**
     * Reissue even when the installed licence names another account server than this config's. Only the explicit
     * moves set it (`plan refresh --repo --adopt-origin`, a migration); without it such a licence is refused.
     */
    adoptOrigin?: boolean;
  },
  remoteRenetPath?: string,
  sharedSftp?: SFTPClient
): Promise<boolean> {
  const tokenState = getSubscriptionTokenState();
  if (tokenState.kind !== 'ready') return Promise.resolve(false);

  return withSharedOrPooledSftp(
    sharedSftp,
    sftpConfigForMachine(machine, sshPrivateKey, machineName),
    async (sftp) => {
      // The PRIMARY datastore for the scan below, not the repo's home: the scan command passes --all-datastores, so it walks every attached named datastore too and reports each repo tagged with its own datastorePath. That is why the scan half of this function was never the bug.
      const datastore = machine.datastore ?? DEFAULT_DATASTORE;
      let scanned: Awaited<ReturnType<typeof readRepoLicenseInputs>>;
      try {
        scanned = await readRepoLicenseInputs(
          machineName,
          datastore,
          params.repositoryGuid,
          params.datastoreId
        );
      } catch (error) {
        if (!(error instanceof RepoIdentityUnreadableError)) throw error;
        outputService.warn(error.message);
        return false;
      }
      const { datastoreMount, adoptOrigin, ...issueParams } = params;
      assertRepoLicenseOriginAllowed(
        machineName,
        params.repositoryGuid,
        scanned.currentRenewalUrl,
        scanned.currentSubscriptionId,
        adoptOrigin === true
      );
      const requestedSizeGb =
        params.requestedSizeGb ??
        scanned.requestedSizeGb ??
        (await measureRepoSizeGb(sftp, params.repositoryGuid, [
          // Most authoritative first: the machine's own answer, then the placement the caller recorded, then the machine default, which is right only for a repo that really is on the default datastore.
          scanned.datastorePath,
          datastoreMount,
          datastore,
        ]));
      return issueRepoLicense(
        machineName,
        machine,
        sshPrivateKey,
        {
          ...issueParams,
          requestedSizeGb,
          luksUuid: scanned.luksUuid,
          storageFingerprint: scanned.storageFingerprint,
          datastoreId: scanned.datastoreId ?? params.datastoreId,
          cpuCount: scanned.cpuCount,
        },
        remoteRenetPath,
        sftp
      );
    }
  );
}
