import type { ApiTokenScope } from './types.js';

/**
 * The scopes of a CLI login, one list for both ends: the account server grants them in `loginScopesFor`
 * and the CLI's headless password login asks for them. A scope added here reaches both, so the two
 * cannot drift (the headless login once lacked `campaign:redeem`).
 */

/** Granted to every login, plain members included. */
export const LOGIN_BASE_SCOPES = [
  'license:activate',
  'license:read',
  'subscription:read',
  'backup:read',
  'config:enroll',
  'campaign:redeem',
] as const satisfies readonly ApiTokenScope[];

/** Written by every CLI login for its own operations; the portal withholds it from plain members, a device flow grants it. */
export const LOGIN_AUDIT_SCOPE = 'audit:write' as const satisfies ApiTokenScope;

/** Owner and admin logins on a 2FA account only; `POST /delegation/issue` re-checks the role at use. */
export const LOGIN_MANAGER_SCOPES = [
  'backup:manage',
  'delegation:issue',
] as const satisfies readonly ApiTokenScope[];
