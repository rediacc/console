import { ORG_ROLES, type PolicyOrgRole } from '@rediacc/shared/policy';
import type { SessionPrincipal } from './remote-config-types.js';

/**
 * The session's `orgRole` and `userEmail` as a principal, or undefined when the role is not one of
 * the policy's org roles (an older server, or a malformed answer). Never defaults to a role.
 */
export function sessionPrincipalOf(
  orgRole: unknown,
  userEmail: unknown
): SessionPrincipal | undefined {
  if (!(ORG_ROLES as readonly unknown[]).includes(orgRole)) return undefined;
  return {
    orgRole: orgRole as PolicyOrgRole,
    userEmail: typeof userEmail === 'string' ? userEmail : '',
  };
}

/**
 * The session's `approvalTap` (PLAN-cli-approval-tap D4): absent or false asks no tap, true asks one. Any other
 * value (the string "true", 1) is refused rather than read as false, so a malformed answer never turns the taps
 * off unnoticed.
 */
export function sessionApprovalTapOf(value: unknown): boolean {
  if (value === undefined || value === false) return false;
  if (value === true) return true;
  throw new Error(
    `The config server answered a malformed approvalTap (${JSON.stringify(value)}) on /configs/session; only a boolean is read.`
  );
}
