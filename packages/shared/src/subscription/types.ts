/**
 * Subscription Types
 *
 * Centralized type definitions for the subscription system.
 * Used by account-server, renet, and CLI.
 */

import type { ForensicsClaim } from '../forensics/claim.js';

/**
 * Subscription plan codes.
 */
export type PlanCode = 'FREE' | 'COMMUNITY' | 'PROFESSIONAL' | 'BUSINESS' | 'ENTERPRISE';

/**
 * Subscription status values.
 */
export type SubscriptionStatus = 'ACTIVE' | 'INACTIVE' | 'EXPIRED' | 'SUSPENDED' | 'GRACE';

/**
 * Feature availability flags per subscription plan.
 */
export interface FeatureFlags {
  /** Social sign-in (google, github, microsoft, gitlab) */
  socialSignIn: boolean;
  /** Per-org OIDC connection */
  orgSso: boolean;
  /** DNS TXT verified domains */
  verifiedDomains: boolean;
  /** Just-in-time provisioning */
  jitProvisioning: boolean;
  /** SSO enforcement for the org */
  ssoEnforcement: boolean;
  /** SCIM 2.0 provisioning */
  scim: boolean;
  /** IdP group to team mapping */
  groupMapping: boolean;
}

/**
 * Subscription data payload.
 * This is the data that gets signed by the account server.
 */
export interface SubscriptionData {
  /** Schema version (2 = chain-enabled) */
  version: 2;
  /** UUID from account server */
  subscriptionId: string;
  /** Account server organization ID */
  organizationId: number;
  /** Customer identifier */
  customerId: string;
  /** Subscription plan code */
  planCode: PlanCode;
  /** Current subscription status */
  status: SubscriptionStatus;

  // Dates (ISO8601 format)
  /** When the subscription was issued */
  issuedAt: string;
  /** When the subscription expires */
  expiresAt: string;
  /** Last successful check-in with account server */
  lastCheckIn: string;
  /** When grace period ends (3 days after lastCheckIn) */
  gracePeriodEnds: string;

  // Limits & Features
  /** Maximum repository size in GB */
  maxRepositorySizeGb: number;
  /** Maximum successful repo-license issuances per UTC calendar month */
  maxRepoLicenseIssuancesPerMonth: number;
  /** Logical-CPU ceiling per machine; null or absent means unlimited. Recorded for the licence, enforced by the account server */
  maxCpusPerMachine?: number | null;
  /** Feature flags for this plan */
  features: FeatureFlags;

  // Activation
  /** Maximum number of machine activations */
  maxActivations: number;
  /** Current activation count */
  activationCount: number;

  // Chain (tamper-evident issuance ledger)
  /** Global monotonic sequence number per subscription */
  sequence: number;
  /** Hash of the previous issuance ledger entry ("genesis" for first) */
  prevChainHash: string;

  // Attribution
  /** Email of the account holder who issued this license */
  issuedByEmail?: string;
  /** Company/organization name */
  companyName?: string;
}

/**
 * Signed subscription blob.
 * Contains the subscription payload and Ed25519 signature.
 */
export interface SignedSubscriptionBlob {
  /** Base64 encoded SubscriptionData JSON */
  payload: string;
  /** Base64 encoded Ed25519 signature */
  signature: string;
  /** Public key identifier for key rotation support */
  publicKeyId: string;
  /** Chain hash: SHA256(prevChainHash + ":" + payload). Computed post-signing. */
  chainHash?: string;
}

export type RepoLicenseKind = 'grand' | 'fork';

/**
 * The plan basis a v3 licence names (PLAN-free-tier-org-binding D1): `free` on the Free plan (and any no-charge
 * subscription that is not free Professional), `free-eligible` on free Professional, `paid` on a paid plan.
 */
export type RepoLicenseBasis = 'free' | 'free-eligible' | 'paid';

/** The licence blob versions a parser accepts: 2, and 3 with the organization claims of D1. */
export type RepoLicenseVersion = 2 | 3;

export interface RepoLicense {
  /**
   * 2, or 3 when the blob carries the organization claims below (PLAN-free-tier-org-binding D1). The claims are
   * additive, so a reader that knows only v2 ignores them.
   */
  version: RepoLicenseVersion;
  subscriptionId: string;
  machineId: string;
  clientMachineId?: string;
  repositoryGuid: string;
  grandGuid: string;
  kind: RepoLicenseKind;
  planCode: PlanCode;
  status: SubscriptionStatus;
  maxRepositorySizeGb: number;
  luksUuid?: string;
  storageFingerprint?: string;
  /**
   * Identity of the datastore the repo lives in. Validated by renet exactly
   * like luksUuid/storageFingerprint, so a same-node fork (which mints its own
   * datastore identity) fails closed and re-meters on first touch.
   */
  datastoreId?: string;
  /**
   * Absolute URL of the issuing server's `POST /licenses/renew` endpoint. The
   * server self-describes so renet — which holds no account credentials and
   * knows no server address — can renew using the blob itself as the bearer.
   * Absent on blobs issued before self-renewal existed.
   */
  renewalUrl?: string;
  issuedAt: string;
  refreshRecommendedAt: string;
  hardExpiresAt: string;
  /** Global monotonic sequence number per subscription */
  sequence: number;
  /** Hash of the previous issuance ledger entry */
  prevChainHash: string;
  issuedByEmail?: string;
  companyName?: string;
  /**
   * The forensics claim (PLAN-forensics-shipping D9), stamped at issue and renewal from
   * the plan and the repo's forensics settings. Absent on blobs issued before it existed,
   * which renet reads as disabled.
   */
  forensics?: ForensicsClaim;
  /** v3: the organization the repository is licensed to (its binding org). Absent on v2. */
  orgId?: string;
  /** v3: the plan basis of that organization's subscription at issue. Absent on v2. */
  basis?: RepoLicenseBasis;
  /** v3: whether the organization ever paid; renet keeps the long machine grace when true. Absent on v2. */
  everPaid?: boolean;
  /**
   * v3, optional: the organization the repository came from, set only on the first blob issued after an
   * owner-approved transfer, so a renet that bound the repository to that organization admits the new one.
   */
  transferFrom?: string;
}

export interface SignedRepoLicense {
  payload: string;
  signature: string;
  publicKeyId: string;
  /** Chain hash: SHA256(prevChainHash + ":" + payload). Computed post-signing. */
  chainHash?: string;
  /**
   * Delegation certificate embedded in on-premise-signed licenses. Present
   * when the license was signed by a delegated key rather than the upstream
   * master key; renet validates it against its baked master key before
   * trusting the delegated signature.
   */
  delegationCert?: SignedDelegationCert;
}

/**
 * Signed delegation certificate.
 * Wraps a {@link DelegationCert} payload with the upstream master key's
 * Ed25519 signature. Travels embedded in on-premise-signed repo licenses.
 */
export interface SignedDelegationCert {
  /** Base64-encoded DelegationCert JSON */
  payload: string;
  /** Base64-encoded Ed25519 signature by the upstream master key */
  signature: string;
  /** Fingerprint of the upstream master key that signed this cert */
  publicKeyId: string;
}

/**
 * Delegation certificate for on-premise license signing.
 * Signed by the upstream master key. Authorizes a delegated key to sign
 * licenses within the specified constraints.
 */
export interface DelegationCert {
  version: 1;
  subscriptionId: string;
  planCode: PlanCode;
  /** The machines the own server covers at the same time. */
  maxMachines: number;
  /** The new machines it allows at once; absent on a certificate from before this field, which follows the plan. */
  maxNewMachines?: number;
  /** The licenses sold, which scale the limits the certificate does not carry itself. */
  licenses?: number;
  maxRepositorySizeGb: number;
  maxRepoLicenseIssuancesPerMonth: number;
  /**
   * Backup-storage quota in PHYSICAL unique stored bytes for this subscription.
   * Rides inside the signed cert (populated from the subscription row, like
   * maxRepositorySizeGb) because the on-prem admin has no subscription-edit
   * surface. Optional for backward compatibility — certs issued before storage
   * backups default to the plan value when read.
   */
  storageQuotaBytes?: number;
  /**
   * Forensic-capture quota in bytes. Optional for the same reason as
   * `storageQuotaBytes`: certs issued before forensics shipping carry none and
   * read the plan value.
   */
  forensicsQuotaBytes?: number;
  /** Upper bound on the chain sequence number */
  maxTotalIssuances: number;
  /** Base64 SPKI Ed25519 public key of the on-premise server */
  delegatedPublicKey: string;
  /** Chain starting point (continuation from previous cert or "genesis") */
  genesisHash: string;
  /**
   * Chain sequence at which this cert was issued. Used by on-premise upload
   * verification to validate that the new cert's chain anchor still links to
   * an entry in the local issuance ledger (sequence-advancement during
   * air-gapped renewal transit). Optional for backward compatibility — older
   * certs default to 0 when read.
   */
  genesisSequence?: number;
  validFrom: string;
  validUntil: string;
  issuedAt: string;
}

/**
 * API token scopes for machine licensing.
 */
export type ApiTokenScope =
  | 'license:read'
  | 'license:activate'
  | 'subscription:read'
  | 'audit:write'
  | 'delegation:renew'
  // `delegation:issue` mints the subscription's delegation cert and its auto-renew token in one call (POST /delegation/issue), the licence step of `rdc server install`. Privileged (owner/admin, checked again at use) and granted by the CLI login of an owner or admin; a token holding it can stand up an on-premise signer for the subscription.
  | 'delegation:issue'
  // Proxy plane (rdc serve): `proxy:exec` lets a client submit commands to an executor, `proxy:admin` lets it manage the executor itself. `proxy:admin` is privileged (owner/admin only); `proxy:exec` is creatable by any member.
  | 'proxy:exec'
  | 'proxy:admin'
  // `proxy:attest` marks the executor leg token the account server mints for itself (routes/console-executor.ts `executorHeaders`): the executor trusts a field the account attests in a forwarded body (the answerer's approver role on a fix question card) only from a token carrying it. Never creatable through the token API, so neither a browser nor a CLI ever holds it.
  | 'proxy:attest'
  // Config plane: `config:enroll` lets a headless CLI enroll against a machine secret and add its key slot to its own config-store membership (rdc vault enable --machine-secret). Creatable by any member — not privileged.
  | 'config:enroll'
  // Campaign plane: `campaign:redeem` lets a CLI login redeem a campaign code for its creator's org (`rdc plan redeem <code>`, POST /redeem/token). Creatable by any member, like the portal's redeem route, and part of every CLI login.
  | 'campaign:redeem'
  // Backup plane: `backup:read` lets a CLI query the subscription's backup storage state through the tunnel (usage, manifest index, verify). Read-only, creatable by any member — not privileged. The MACHINE never holds this: it commits its own manifests via the license-blob storage session.
  | 'backup:read'
  // `backup:manage` declares the server-enforced GFS retention policy, which SCHEDULES DELETIONS. It is deliberately not folded into `backup:read`: a token minted to show a usage bar must not be able to shrink history.
  | 'backup:manage'
  // `backup:restore` mints a restore session for one lineage from an API token (POST /backups/restore-session), so the CLI can rebuild an image straight from the chunk store with no machine. Privileged (owner/admin), team-scoped tokens only, and never part of a member's CLI login: it turns a token into a download credential.
  | 'backup:restore'
  // Forensics plane (PLAN-forensics-investigation D7): `forensics:read` reads the incident timeline, flows, file opens and chain material (`rdc incident status|export`, `rdc repo flows|opens`, `rdc forensics verify`); `incident:manage` declares and closes incidents. Both privileged (owner/admin only).
  | 'forensics:read'
  | 'incident:manage';

/**
 * API token for machine authentication.
 * Generated from web portal, IP-bound on first use.
 */
export interface ApiToken {
  id: string;
  name: string;
  tokenHash: string;
  subscriptionId: string;
  teamId: string | null;
  scopes: ApiTokenScope[];
  boundIp: string | null;
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdByUserId?: string | null;
}

/**
 * Subscription storage format in Organization.License column.
 */
export interface OrganizationSubscription {
  /** The signed subscription blob from account server */
  signedBlob: SignedSubscriptionBlob;
  /** Cached decoded data for quick access (redundant but performant) */
  cachedData: {
    planCode: PlanCode;
    status: SubscriptionStatus;
    maxRepositorySizeGb: number;
    maxRepoLicenseIssuancesPerMonth: number;
    features: FeatureFlags;
    expiresAt: string;
    gracePeriodEnds: string;
  };
}

/**
 * Billing period for plan pricing.
 */
export type BillingPeriod = 'monthly' | 'annual';

/**
 * Pricing configuration for a subscription plan.
 * Amounts are in cents (USD).
 */
export interface PlanPricing {
  monthlyPriceCents: number;
  annualPriceCents: number;
  currency: 'usd';
}

/**
 * How a subscription on a plan code is paid for (PLAN-pricing-plan-model.md Design 1).
 * 'free-eligible' exists only on PROFESSIONAL: free Professional is the PROFESSIONAL plan
 * code with the free limits, so renet needs no new plan code. Every other subscription is
 * 'paid', including the zero-priced FREE and COMMUNITY floors.
 */
export type PricingBasis = 'free-eligible' | 'paid';

/**
 * The plan dimensions PLAN_LIMITS cannot carry, because PLAN_LIMITS is the flat number map
 * the generated subscription schema hands renet as `map[string]map[string]int`.
 * `null` means unlimited (for repositories on ENTERPRISE: per quote, set by the
 * per-subscription override).
 */
export interface PlanCaps {
  /** Organization members, active plus pending invitations. Never scaled per licence. */
  maxUsers: number | null;
  /** ORIGINAL repositories only; a fork never counts. */
  maxRepositories: number | null;
  /** Logical CPUs per machine, as the OS reports them (hyperthreads and vCPUs included). */
  maxCpusPerMachine: number | null;
}

/** Self-serve floating-licence count a plan sells; `max: null` is open-ended (quoted). */
export interface FloatingLicenceRange {
  min: number;
  max: number | null;
}

/**
 * Display metadata for a subscription plan.
 */
export interface PlanMetadata {
  displayName: string;
  description: string;
  paid: boolean;
  featured: boolean;
  /** Purchasable via self-serve checkout. False for every plan (no checkout; paid plans are sold through partners or an account link). */
  selfServe: boolean;
  /**
   * The web console (browser-driven command execution through an executor) is
   * available on this plan. Off for COMMUNITY until the free-usage meter
   * (PLAN-console-ai-credits.md AC19) lands: ruling RD1 gives COMMUNITY the
   * console metered by that free allowance, so the flag flips when the meter
   * is wired, not because the console is a paid-only capability.
   */
  webConsole: boolean;
  /**
   * The Rediacc-hosted AI tier (prepaid credits) is available on this plan.
   * Grants and reservations both check it; the provider choice shows the
   * Rediacc tier only for an entitled org.
   */
  rediaccAiCredits: boolean;
}

/**
 * Subscription validation result.
 */
export interface SubscriptionValidationResult {
  /** Whether the subscription is valid */
  valid: boolean;
  /** Decoded subscription data if valid */
  data?: SubscriptionData;
  /** Error message if invalid */
  error?: string;
  /** Whether the subscription is in grace period */
  inGracePeriod?: boolean;
}

// ─── API token IP rebind (PLAN-token-ip-rebind.md) ───────────────────── A first-use API token is bound to the IP of its first caller. When the caller's address changes, the account server refuses with the body below, and a current TOTP code from the token creator's authenticator moves the binding (POST API_TOKEN_IP_REBIND_PATH with the same bearer token).

/** `code` on the 403 a first-use token gets from an address other than its bound one. */
export const TOKEN_IP_MISMATCH = 'TOKEN_IP_MISMATCH' as const;

/**
 * What can clear a TOKEN_IP_MISMATCH: 'totp' when the token's creator has 2FA
 * enabled (the rebind route will accept a code), 'relogin' otherwise.
 */
export type TokenIpRebindHint = 'totp' | 'relogin';

/** The 403 body. `error` is byte-identical to the pre-rebind text, so older CLIs still match it. */
export interface TokenIpMismatchBody {
  error: string;
  code: typeof TOKEN_IP_MISMATCH;
  rebind: TokenIpRebindHint;
}

/** The rebind route, authenticated by the token being moved (no scope, no IP check). */
export const API_TOKEN_IP_REBIND_PATH = '/account/api/v1/api-token-ip/rebind' as const;

export interface ApiTokenIpRebindRequest {
  /** A current 6-digit TOTP code (/^\d{6}$/). Backup codes are refused. */
  code: string;
}

export interface ApiTokenIpRebindResponse {
  /** false when the token was already bound to the caller's address (nothing written, no code spent). */
  rebound: boolean;
  boundIp: string;
}

/**
 * Refusal codes from the rebind route (on top of TOKEN_IP_MISMATCH from the
 * auth check and TOTP_INVALID for a wrong code):
 * - TOTP_INVALID 400, body carries `attemptsRemaining`
 * - TOTP_REPLAYED 409, the code's time step is at or below the last one used
 * - IP_REBIND_LOCKED 429, body carries `retryAfter` (seconds) plus a Retry-After header
 * - IP_REBIND_DISABLED 403, the failure cap was reached; only re-login helps
 * - IP_REBIND_UNAVAILABLE 409, body carries `reason`
 * - CLIENT_IP_UNKNOWN 400, the caller's address cannot be determined
 */
export const API_TOKEN_IP_REBIND_ERROR_CODES = {
  TOTP_INVALID: 'TOTP_INVALID',
  TOTP_REPLAYED: 'TOTP_REPLAYED',
  IP_REBIND_LOCKED: 'IP_REBIND_LOCKED',
  IP_REBIND_DISABLED: 'IP_REBIND_DISABLED',
  IP_REBIND_UNAVAILABLE: 'IP_REBIND_UNAVAILABLE',
  CLIENT_IP_UNKNOWN: 'CLIENT_IP_UNKNOWN',
} as const;

/** `reason` on IP_REBIND_UNAVAILABLE. */
export type ApiTokenIpRebindUnavailableReason = 'not_first_use' | 'no_creator' | 'no_totp';
