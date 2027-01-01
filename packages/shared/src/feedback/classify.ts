/**
 * Bug precheck (PLAN-ui-findings-docs-proof D12, R21): a fixed classifier over the error code catalog decides whether a failure may raise the feedback offer. `bug` is Rediacc's own defect (internal error, contract mismatch, unhandled exception, an executor crash); `not-bug` is the network, a timeout, auth, quota, a missing or offline machine or a user input error. A code outside the catalog is `unknown` and goes to the server-side model precheck.
 *
 * The catalog is the CLI contract's error codes (the generated MCP registry's `contractErrorCodes`), the MCP-layer codes, and the lower-case wire code `contract_version_mismatch`. The test fails when a registry code has no class here.
 */

export type ErrorClass = 'bug' | 'not-bug' | 'unknown';

const BUG_CODES = [
  'contract_version_mismatch',
  'SERVER_ERROR',
  'UNCAUGHT_EXCEPTION',
  'EXECUTOR_FAILED',
  'EXECUTOR_SESSION_UNKNOWN',
  'EXEC_CHANNEL_CLEAR_REFUSED',
  'EXEC_CHANNEL_TRUNCATED',
  'EXEC_SLICE_MISSING_LEAF',
  'EXEC_SLICE_REQUIRED',
  'CONFIG_INTENTS_NOT_SAVED',
  'CONFIG_INTENTS_UNKNOWN',
  'REPO_LICENSE_INTEGRITY_ERROR',
  'REPO_LICENSE_DELEGATION_CERT_INVALID',
  'RENET_BUILD_UNVERIFIED',
  'RENET_UPLOAD_REFUSED_IN_EXECUTOR',
] as const;

const NOT_BUG_CODES = [
  // Network and timeouts.
  'NETWORK_ERROR',
  'EGRESS_UNREACHABLE',
  'TIMEOUT',
  'SSH_HANDSHAKE_TIMEOUT',
  'SSH_REFUSED',
  // Auth and access.
  'AUTH_REQUIRED',
  'SSH_AUTH_FAILED',
  'SSH_HOST_KEY_UNPINNED',
  // The first login on a new server: what that server answered.
  'HOST_KEY_CHANGED',
  'KEY_NOT_ACCEPTED',
  'PASSWORD_EXPIRED',
  'PASSWORD_LOGIN_OFF',
  'PASSWORD_REFUSED',
  'SECRET_PROOF',
  'SECRET_TERMINAL',
  'SECOND_FACTOR',
  'UNREACHABLE',
  // The account server asks for a sign-in, or does not serve the place.
  'COUNTRY_CLOSED',
  'ORG_SESSION_MISMATCH',
  'SESSION_REBIND',
  'SSO_REQUIRED',
  // The Terms, or a text that was read, have a newer version.
  'TERMS_ACCEPTANCE_REQUIRED',
  'TERMS_VERSION_NOT_PUBLISHED',
  'TEXT_VERSION_CHANGED',
  'STORED_KEY_CONSENT_REQUIRED',
  'UNCONFIRMED',
  'PERMISSION_DENIED',
  'PASSKEY_REQUIRED',
  'PASS_REFUSED',
  'SEALED_SESSION_REQUIRED',
  'ORG_TWO_FACTOR_REQUIRED',
  'GRAND_REPO_DENIED',
  'ACCESS_LOCKOUT',
  'ACCESS_FILE_CHANGED',
  'ACCESS_KEY_CONFLICT',
  'ACCESS_KEY_DUPLICATE_BLOB',
  'REDIACC_GRANT_EXPIRED',
  'REDIACC_GRANT_REVOKED',
  'REDIACC_KEY_ROTATED',
  'POLICY_DENIED',
  'NEEDS_CONFIRMATION',
  'PENDING_APPROVAL',
  'CONFIRMATION_REQUIRED',
  // Quota, limits and licence state.
  'ACCOUNT_OVER_PLAN',
  'CPU_CEILING_EXCEEDED',
  'MACHINE_ADMIN_REQUIRED',
  'MACHINE_OVER_PLAN',
  'MACHINE_REMOVED',
  'NEW_MACHINES_REACHED',
  'REPOSITORY_LIMIT_REACHED',
  'REPO_LICENSE_ISSUANCE_LIMIT_REACHED',
  'SUBSCRIPTION_EXPIRED',
  'SUBSCRIPTION_SUSPENDED',
  'AI_TASK_EXISTS',
  'AI_TASK_LIMIT',
  'CAMPAIGN_EMAIL_REDEEMED',
  'CAMPAIGN_EMAIL_UNVERIFIED',
  'CAMPAIGN_ENDED',
  'CAMPAIGN_EXHAUSTED',
  'CAMPAIGN_IP_LIMIT',
  'CAMPAIGN_IP_UNKNOWN',
  'CAMPAIGN_NOT_FOUND',
  'CAMPAIGN_NOT_STARTED',
  'CAMPAIGN_ORG_REDEEMED',
  'CAMPAIGN_PAUSED',
  'CAMPAIGN_TERMS_CHANGED',
  'CAMPAIGN_WINDOW_CLOSED',
  'FEEDBACK_DAILY_LIMIT',
  'FREE_LICENSE_NO_BACKUP',
  'LICENSE_REQUIRED',
  'REPO_LICENSE_CLOCK_ROLLBACK',
  'REPO_LICENSE_DELEGATION_CERT_EXPIRED',
  'REPO_LICENSE_IDENTITY_MISMATCH',
  'REPO_LICENSE_ISSUANCE_REQUIRED',
  'REPO_LICENSE_MACHINE_MISMATCH',
  'REPO_LICENSE_ORG_MISMATCH',
  'REPO_LICENSE_REFRESH_REQUIRED',
  'REPO_LICENSE_REPOSITORY_MISMATCH',
  // Machine, environment and run state.
  'AI_TASK_FAILED',
  // The machine is set up or moved, and an app that ran before does not run now.
  'APP_NOT_BACK',
  'BUSY',
  // The work is done, and something of it is left elsewhere.
  'PART_LEFT',
  // The command has looked and something is not well, or it could not look.
  'PROBLEMS_FOUND',
  'NOT_CHECKED',
  // A repair has run, and not every part of it worked.
  'REPAIR_FAILED',
  'DETACHED',
  'EXECUTION_ERROR',
  'GENERAL_ERROR',
  'HEALTH_GATE_FAILED',
  'INFRA_FAILED',
  'LOCAL_EXECUTION_FAILED',
  'RENET_DEV_ON_MACHINE',
  'RENET_NOT_ON_MACHINE',
  'RENET_DOWNGRADE_REFUSED',
  // User input.
  'AMBIGUOUS',
  'INVALID_REQUEST',
  'NOT_FOUND',
  'PRECONDITION_MISMATCH',
  'STATE_MISMATCH',
  'VALIDATION_ERROR',
] as const;

const CLASSES = new Map<string, ErrorClass>([
  ...BUG_CODES.map((code): [string, ErrorClass] => [code, 'bug']),
  ...NOT_BUG_CODES.map((code): [string, ErrorClass] => [code, 'not-bug']),
]);

/** Every code with a class, for the registry-coverage test. */
export const CLASSIFIED_CODES: readonly string[] = [...CLASSES.keys()];

const UNCLASSIFIED: ErrorClass = 'unknown';

/** Class of one error code: `bug`, `not-bug`, or `unknown` for a code outside the catalog. */
export function classifyError(code: string): ErrorClass {
  return CLASSES.get(code) ?? UNCLASSIFIED;
}
