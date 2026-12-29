/**
 * Shapes shared by the license modules: what renet's scans report and what the
 * account server's license report carries. Re-exported from `license.ts`.
 */

import type { MachinesOverPlan, PlanMachines } from './machine-view.js';

export interface RemoteRepoLicenseScanEntry {
  repositoryGuid: string;
  /**
   * Identity of the datastore holding this repo, minted at datastore create
   * and REMINTED at fork. It scopes both the signed payload and the on-machine
   * license store, which is what makes a same-node datastore fork re-meter.
   * Absent for the plain default datastore, which carries no descriptor.
   */
  datastoreId?: string;
  datastorePath?: string;
  requestedSizeGb: number;
  luksUuid?: string;
  storageFingerprint?: string;
  currentRefreshRecommendedAt?: string;
  currentHardExpiresAt?: string;
  /** The `renewalUrl` of the installed licence: the account server that issued it. Absent on a licence that predates it. */
  currentRenewalUrl?: string;
  /** The subscription id of the installed licence; `free:<hash>` marks a FREE licence. Absent when the scan does not report it. */
  currentSubscriptionId?: string;
  /** The machine's online logical CPUs, forwarded in the issuance request for the plan's CPU ceiling. Absent from an older renet. */
  cpuCount?: number;
  /** The repository is mounted, so in use on this machine now. Absent when it is not, and from an older renet. */
  mounted?: boolean;
  /** The repository is registered to start with this machine. Absent when it is not, and from an older renet. */
  autostart?: boolean;
  /** Why `mounted` or `autostart` could not be read; their absence then proves nothing. */
  useUnknown?: string;
}

/** The persistent marker renet's backup gate writes when licensing refuses a backup. */
interface RepoLicenseBlockedBackup {
  repositoryGuid: string;
  code: string;
  reason: string;
  message: string;
  at: string;
  source: string;
}

/** One repo's slice of the last unattended `renet license renew` run. */
interface RepoLicenseRenewal {
  repositoryGuid: string;
  datastoreId?: string;
  keyId: string;
  outcome: string;
  newKeyId?: string;
  newSequence?: number;
  code?: string;
  message?: string;
}

export type RepoBatchRecoveryFailureMode =
  'token_not_ready' | 'no_known_repos' | 'server_rejected_all' | null; // null = success or partial success (valid > 0)

/** One repository that a batch gave no licence, and the account server's code when it was refused there. */
export interface RepoLicenseFailure {
  repositoryGuid: string;
  error: string;
  code?: string;
}

export interface RepoBatchRefreshResult {
  scanned: number;
  issued: number;
  refreshed: number;
  unchanged: number;
  failed: number;
  valid: number;
  invalidSignatureDetected: number;
  failures: RepoLicenseFailure[];
  recoveryFailureMode: RepoBatchRecoveryFailureMode;
  serverErrorSample?: string;
  /** The code of the refusal that `serverErrorSample` is the text of. */
  serverErrorCode?: string;
  /** The subscription is over its machines. The notice is printed already. */
  overPlan?: MachinesOverPlan;
}

interface RepoLicenseIssuancesUsage {
  used: number;
  limit: number;
  windowStart: string;
  windowEnd: string;
}

export interface SubscriptionLicenseReport {
  subscriptionId: string;
  orgId?: string;
  orgName?: string;
  teamId?: string;
  teamName?: string;
  planCode: string;
  /** 'paid' or 'free-eligible'; absent from an older account server. Display only. */
  pricingBasis?: string;
  status: string;
  machines: PlanMachines;
  repoLicenseIssuances: RepoLicenseIssuancesUsage;
  repoLicenses: {
    totalTrackedRepos: number;
    validCount: number;
    refreshRecommendedCount: number;
    hardExpiredCount: number;
    /** Newest license per tracked repository; absent from servers that predate the reconcile view. */
    recent?: {
      repositoryGuid: string;
      freshness: 'valid' | 'refresh_recommended' | 'hard_expired';
      kind?: string;
      refreshRecommendedAt?: string;
      hardExpiresAt?: string;
    }[];
  };
}

export interface MachineActivationStatus {
  machineId: string;
  active: boolean;
  lastSeenAt?: string;
  activeCount?: number;
  maxCount?: number;
}

export interface RuntimeRepoLicenseStatus {
  repositoryGuid: string;
  status:
    | 'valid'
    | 'missing'
    | 'expired'
    | 'machine_mismatch'
    | 'repository_mismatch'
    | 'sequence_regression'
    | 'invalid_signature'
    | 'identity_mismatch'
    | 'cert_expired'
    | 'cert_invalid'
    | 'org_bound'
    | 'clock_rollback'
    | 'unknown';
  message?: string;
  runtimeValid: boolean;
  installed: boolean;
  issuedAt?: string;
  refreshRecommendedAt?: string;
  hardExpiresAt?: string;
  expiresAt?: string;
  machineId?: string;
  kind?: string;
  grandGuid?: string;
  datastoreId?: string;
  datastorePath?: string;
  /** Present = unattended backups for this repo have been failing on licensing. */
  blockedBackup?: RepoLicenseBlockedBackup;
  lastRenewal?: RepoLicenseRenewal;
}
