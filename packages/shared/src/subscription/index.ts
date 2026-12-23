/**
 * @rediacc/shared/subscription
 *
 * Centralized subscription schema for the Rediacc platform.
 * Used by account-server, renet, and CLI.
 */

// Constants
export {
  comparePlans,
  DELEGATION_CERT_CREATE_RATE_LIMIT,
  DELEGATION_RENEW_PATH,
  exceedsLimit,
  FREE_ACCOUNT_MACHINES,
  FREE_PROFESSIONAL_MACHINES,
  FREE_PROFESSIONAL_PROVISIONAL_MACHINES,
  getDisplayPrice,
  getForensicsQuotaBytesForPlan,
  getPaidPlans,
  getPlanFeatures,
  getPlanLimit,
  getPlanLimits,
  getPlanMetadata,
  getPlanPricing,
  getStorageQuotaBytesForPlan,
  hasFeature,
  isValidPlanCode,
  LICENSE_RENEW_PATH,
  MACHINE_AUTO_RELEASE_HOURS,
  MACHINE_AUTO_RELEASE_MS,
  MACHINE_ID_GRACE_PERIOD_DAYS,
  MACHINE_ID_GRACE_PERIOD_MS,
  MACHINE_RECORD_RETENTION_MONTHS,
  MACHINES_PER_LICENSE,
  MAX_ACTIVE_DELEGATION_CERTS_PER_SUBSCRIPTION,
  MONTHLY_MACHINES_PER_LICENSE,
  MONTHLY_MACHINES_PER_SLOT_NO_CHARGE,
  NEW_MACHINE_FREE_DAYS,
  NEW_MACHINE_NOTICE_DAY,
  NEW_MACHINES_AT_ONCE_MAX,
  OVER_LIMIT_ALL_MACHINES_DAYS,
  OVER_LIMIT_NOTICE_DAYS,
  PLAN_DELEGATION_CERT_DEFAULT_DAYS,
  PLAN_DELEGATION_CERT_MAX_DAYS,
  PLAN_FEATURES,
  PLAN_LIMITS,
  PLAN_METADATA,
  PLAN_ORDER,
  PLAN_PRICING,
  PROGRESSIVE_LIMIT_KEYS,
  REMOVED_MACHINE_RETURN_DAYS,
  REMOVED_MACHINE_UNDO_HOURS,
  RENEWAL_MANIFEST_MAX_AGE_MS,
  SUBSCRIPTION_CONFIG,
  TRIAL_PERIOD_DAYS,
} from './constants.js';
// Crypto (Ed25519 signature verification)
export {
  clearPublicKeys,
  computeChainHash,
  createSignedSubscription,
  generateKeyPair,
  getPublicKeyIds,
  hasPublicKey,
  importPrivateKey,
  importPublicKey,
  type SignedPayload,
  signPayloadMldsa,
  signSubscriptionPayload,
  verifyAndDecodeSubscription,
  verifySignature,
  verifySignedPayload,
} from './crypto.js';
// Delegation cert id (shared by the CLI and the on-premise account server)
export { DELEGATION_CERT_ID_LENGTH, delegationCertId } from './delegation-cert-id.js';
export type {
  ComputedValidity,
  ComputeValidityInput,
  ValidityClampReason,
} from './delegation-cert-policy.js';
// Delegation cert validity policy
export {
  computeDelegationCertValidity,
  computeRenewalThresholdDays,
  SubscriptionExpiredForDelegationError,
} from './delegation-cert-policy.js';
// Public-key fingerprint (shared with Go renet)
export {
  computePublicKeyId,
  isValidPublicKeyId,
  PUBLIC_KEY_ID_PATTERN,
} from './fingerprint.js';
// The machine rule (PLAN-license-machines.md)
export {
  judgeMachines,
  judgeNewWork,
  type MachineFacts,
  type MachineJudgement,
  type MachineLimits,
  type MachineLimitsSubject,
  type MachineRuleInput,
  type MachineState,
  machineLicensedUntil,
  machineLimitsOf,
  type NewWorkRefusal,
  type NewWorkRefusalReason,
} from './machine-rule.js';
// Public plan names (display only; the plan codes stay the identifiers)
export type { PlanDisplayNameOptions, PlanNameId } from './plan-display-name.js';
export { PLAN_DISPLAY_NAMES, planDisplayName, planNameId } from './plan-display-name.js';
// The one plan-limit table (PLAN-ui-findings-docs-proof.md Design 1)
export type { PlanLimitRow } from './plan-limit-table.js';
export {
  getDefaultActivations,
  MACHINES_PER_FLOATING_LICENCE,
  PLAN_LIMIT_TABLE,
} from './plan-limit-table.js';
export type {
  RenewalRequestManifest,
  SignedRenewalRequestManifest,
} from './renewal-manifest.js';
// Air-gapped renewal manifest
export {
  canonicalManifestBytes,
  isManifestExpired,
  RENEWAL_MANIFEST_SCHEMA_VERSION,
  verifyManifestSignature,
} from './renewal-manifest.js';
// Repo licence payload schema, v2 and v3 (PLAN-free-tier-org-binding D1)
export {
  decodeRepoLicensePayload,
  type ParsedRepoLicense,
  parseRepoLicense,
  REPO_LICENSE_BASES,
  RepoLicenseBasisSchema,
  RepoLicensePayloadSchema,
  RepoLicenseV2Schema,
  RepoLicenseV3Schema,
  safeParseRepoLicense,
} from './repo-license.js';
export type { SigningKey } from './signing-keys.js';
// Signing keys (Ed25519 public keys for signature verification)
export { CURRENT_SIGNING_KEY, SIGNING_KEYS } from './signing-keys.js';
// Types
export type {
  ApiToken,
  ApiTokenScope,
  BillingPeriod,
  DelegationCert,
  FeatureFlags,
  OrganizationSubscription,
  PlanCode,
  PlanMetadata,
  PlanPricing,
  RepoLicense,
  RepoLicenseBasis,
  RepoLicenseKind,
  RepoLicenseVersion,
  SignedDelegationCert,
  SignedRepoLicense,
  SignedSubscriptionBlob,
  SubscriptionData,
  SubscriptionStatus,
  SubscriptionValidationResult,
} from './types.js';
// Validation
export {
  calculateGracePeriodEnd,
  decodeSubscriptionPayload,
  encodeSubscriptionPayload,
  getEffectivePlanCode,
  isGracePeriodExpired,
  isInGracePeriod,
  isSubscriptionActive,
  isSubscriptionExpired,
  validateOrganizationSubscription,
  validateSignedBlob,
  validateSubscription,
  validateSubscriptionData,
} from './validation.js';
