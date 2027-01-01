// Who an error is for: the person who typed the command, the machine or network it ran on, or Rediacc.

import { ERROR_CODES, type ErrorCode } from './errors.js';

/**
 * `user` is input, auth, permission or plan limits. `environment` is the network, a machine, SSH,
 * Docker or disk. `rediacc` is a defect or outage on Rediacc's side.
 */
export type ErrorOrigin = 'user' | 'environment' | 'rediacc';

/** The 15 envelope codes. `Record<ErrorCode, ...>` makes the type checker refuse a missing code. */
export const ERROR_CODE_ORIGINS: Record<ErrorCode, ErrorOrigin> = {
  GENERAL_ERROR: 'environment',
  INVALID_REQUEST: 'user',
  AUTH_REQUIRED: 'user',
  PERMISSION_DENIED: 'user',
  NOT_FOUND: 'user',
  NETWORK_ERROR: 'environment',
  SERVER_ERROR: 'rediacc',
  VALIDATION_ERROR: 'user',
  PRECONDITION_MISMATCH: 'user',
  AMBIGUOUS: 'user',
  STATE_MISMATCH: 'user',
  HEALTH_GATE_FAILED: 'environment',
  INFRA_FAILED: 'environment',
  BUSY: 'environment',
  DETACHED: 'environment',
};

/**
 * Named codes the source emits as `errorCode`, as a `code` property or literal, or as the first argument of a CliExitError. A named
 * code's origin overrides the origin of the envelope code it rides on. Codes that renet reports
 * and the CLI forwards verbatim (cluster-snapshot, renet-execution) are not listed: they are not
 * known at build time, and the envelope omits `origin` for them.
 */
export const NAMED_ERROR_ORIGINS: Record<string, ErrorOrigin> = {
  UNCAUGHT_EXCEPTION: 'rediacc',
  EGRESS_UNREACHABLE: 'environment',
  SSH_REFUSED: 'environment',
  SSH_HANDSHAKE_TIMEOUT: 'environment',
  SSH_AUTH_FAILED: 'user',
  // An executor refused a machine with no pinned host key: the operator pins it (`rdc machine scan-keys`).
  SSH_HOST_KEY_UNPINNED: 'user',
  // The first login of `machine add` with a password: the person checks the server, the password or the server's settings.
  HOST_KEY_CHANGED: 'user',
  PASSWORD_REFUSED: 'user',
  PASSWORD_LOGIN_OFF: 'user',
  SECOND_FACTOR: 'user',
  PASSWORD_EXPIRED: 'user',
  KEY_NOT_ACCEPTED: 'user',
  UNREACHABLE: 'environment',
  // The work is done, and what is left is for the person to settle (outputService.partLeft).
  PART_LEFT: 'user',
  // The machine is set up or moved, and an app may not run that ran before (services/renet/converge-ending.ts).
  APP_NOT_BACK: 'environment',
  // The command has looked and something is not well (outputService.found), or it could not look (outputService.notChecked).
  PROBLEMS_FOUND: 'environment',
  NOT_CHECKED: 'environment',
  // A repair has run, and not every part of it worked (outputService.repairFailed).
  REPAIR_FAILED: 'environment',
  // A push that sends a stored own SSH key was refused without consent (services/config/stored-key-consent.ts): the operator passes --allow-stored-key.
  STORED_KEY_CONSENT_REQUIRED: 'user',
  // An executor refused a command that asks before it acts, because the request was not confirmed (services/serve/command-dispatch.ts): the caller confirms it, or passes --yes.
  UNCONFIRMED: 'user',
  // A password for an app that is being installed (commands/blueprint.ts): it is typed in a terminal, or comes from the form after a yes.
  SECRET_PROOF: 'user',
  SECRET_TERMINAL: 'user',
  // A served run that a passkey for exactly this run would let in (utils/approved-run.ts): the person approves it.
  PASSKEY_REQUIRED: 'user',
  // Its approval was not for this run, was used before, or could not be confirmed in time (services/serve/relayed-send.ts).
  PASS_REFUSED: 'user',
  LICENSE_REQUIRED: 'user',
  // Refusals of the account server for new work, by the plan and by the number of machines (services/account/licensed-machines.ts).
  NEW_MACHINES_REACHED: 'user',
  MACHINE_OVER_PLAN: 'user',
  ACCOUNT_OVER_PLAN: 'user',
  MACHINE_REMOVED: 'user',
  MACHINE_ADMIN_REQUIRED: 'user',
  CPU_CEILING_EXCEEDED: 'user',
  REPOSITORY_LIMIT_REACHED: 'user',
  REPO_LICENSE_ISSUANCE_LIMIT_REACHED: 'user',
  SUBSCRIPTION_EXPIRED: 'user',
  SUBSCRIPTION_SUSPENDED: 'user',
  FREE_LICENSE_NO_BACKUP: 'user',
  FEEDBACK_DAILY_LIMIT: 'user',
  // Refusals of the account server that rdc says in a sentence of its own (services/account/account-client-refusals.ts, terms-answers.ts):
  // the place, the sign-in that the organization asks for, and the Terms.
  COUNTRY_CLOSED: 'user',
  ORG_SESSION_MISMATCH: 'user',
  SSO_REQUIRED: 'user',
  SESSION_REBIND: 'user',
  TERMS_ACCEPTANCE_REQUIRED: 'user',
  TERMS_VERSION_NOT_PUBLISHED: 'user',
  TEXT_VERSION_CHANGED: 'user',
  // The organization requires two-factor and this member has not set it up: they do so in the portal.
  ORG_TWO_FACTOR_REQUIRED: 'user',
  CAMPAIGN_IP_LIMIT: 'user',
  CAMPAIGN_NOT_FOUND: 'user',
  CAMPAIGN_EMAIL_UNVERIFIED: 'user',
  CAMPAIGN_NOT_STARTED: 'user',
  CAMPAIGN_WINDOW_CLOSED: 'user',
  CAMPAIGN_PAUSED: 'user',
  CAMPAIGN_ENDED: 'user',
  CAMPAIGN_EXHAUSTED: 'user',
  CAMPAIGN_ORG_REDEEMED: 'user',
  CAMPAIGN_EMAIL_REDEEMED: 'user',
  CAMPAIGN_IP_UNKNOWN: 'user',
  CAMPAIGN_TERMS_CHANGED: 'user',
  EXECUTOR_SESSION_UNKNOWN: 'environment',
  // The sealed exec channel and its per-request slices (PLAN-config-unlock-security Design E4): a
  // dropped answer or a client that sent no slice is the client's or the network's, never rediacc's.
  EXEC_CHANNEL_TRUNCATED: 'environment',
  EXEC_CHANNEL_CLEAR_REFUSED: 'environment',
  SEALED_SESSION_REQUIRED: 'environment',
  EXEC_SLICE_REQUIRED: 'environment',
  EXEC_SLICE_MISSING_LEAF: 'environment',
  CONFIG_INTENTS_NOT_SAVED: 'environment',
  CONFIG_INTENTS_UNKNOWN: 'environment',
  LOCAL_EXECUTION_FAILED: 'environment',
  RENET_NOT_ON_MACHINE: 'environment',
  REPO_LICENSE_ISSUANCE_REQUIRED: 'user',
  REPO_LICENSE_REFRESH_REQUIRED: 'user',
  REPO_LICENSE_MACHINE_MISMATCH: 'user',
  REPO_LICENSE_REPOSITORY_MISMATCH: 'user',
  REPO_LICENSE_IDENTITY_MISMATCH: 'user',
  REPO_LICENSE_ORG_MISMATCH: 'user',
  REPO_LICENSE_CLOCK_ROLLBACK: 'environment',
  REPO_LICENSE_INTEGRITY_ERROR: 'environment',
  REPO_LICENSE_DELEGATION_CERT_EXPIRED: 'user',
  REPO_LICENSE_DELEGATION_CERT_INVALID: 'environment',
  RENET_BUILD_UNVERIFIED: 'environment',
  RENET_DEV_ON_MACHINE: 'environment',
  RENET_DOWNGRADE_REFUSED: 'user',
  RENET_UPLOAD_REFUSED_IN_EXECUTOR: 'environment',
  ACCESS_LOCKOUT: 'user',
  ACCESS_KEY_CONFLICT: 'user',
  ACCESS_KEY_DUPLICATE_BLOB: 'user',
  ACCESS_FILE_CHANGED: 'environment',
  GRAND_REPO_DENIED: 'user',
  TIMEOUT: 'environment',
  EXECUTION_ERROR: 'environment',
  POLICY_DENIED: 'user',
  // The policy decision a grand-guarded destructive call gets until the caller confirms it (LM4: elicitation or the `confirm` argument).
  CONFIRMATION_REQUIRED: 'user',
  EXECUTOR_FAILED: 'environment',
  // Background AI tasks (services/ai/background-task.ts): a reused task id, the per-user cap, and a step that ended in a model or session failure.
  AI_TASK_EXISTS: 'user',
  AI_TASK_LIMIT: 'user',
  AI_TASK_FAILED: 'environment',
};

function lookup(code: string | undefined): ErrorOrigin | undefined {
  if (code === undefined) return undefined;
  if (Object.hasOwn(NAMED_ERROR_ORIGINS, code)) return NAMED_ERROR_ORIGINS[code];
  if (Object.hasOwn(ERROR_CODE_ORIGINS, code)) return ERROR_CODE_ORIGINS[code as ErrorCode];
  return undefined;
}

/**
 * The origin of a failure: its named code first, then its envelope code. Undefined for a code the
 * tables do not know, which the JSON envelope then leaves without `origin`.
 */
export function errorOrigin(code: string, namedCode?: string): ErrorOrigin | undefined {
  return lookup(namedCode) ?? lookup(code);
}

/** Every envelope code, for consumers that list them next to their origin. */
export function listErrorCodeOrigins(): { code: string; origin: ErrorOrigin }[] {
  return [...Object.keys(ERROR_CODES), ...Object.keys(NAMED_ERROR_ORIGINS)].map((code) => ({
    code,
    origin: lookup(code) as ErrorOrigin,
  }));
}
