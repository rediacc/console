import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getConfigDir } from '@rediacc/shared/paths';
import {
  LOGIN_AUDIT_SCOPE,
  LOGIN_BASE_SCOPES,
  LOGIN_MANAGER_SCOPES,
} from '@rediacc/shared/subscription/login-scopes';
import { t } from '../../i18n/index.js';
import { ValidationError } from '../../utils/errors.js';
import { parseJsonText } from '../../utils/json-text.js';
import { readStdinValue } from '../../utils/stdin.js';
import { getEffectiveConfigName } from '../config/config-name.js';
import { outputService } from '../core/output.js';
import { getSubscriptionTokenFile } from './subscription-auth.js';

/** Environment names of the headless login. Secrets are read from the environment or stdin, never argv. */
export const LOGIN_EMAIL_ENV = 'REDIACC_LOGIN_EMAIL';
const LOGIN_PASSWORD_ENV = 'REDIACC_LOGIN_PASSWORD';
const LOGIN_TOTP_ENV = 'REDIACC_LOGIN_TOTP';
/** The org the login binds to (`--org` wins): a multi-org account otherwise binds to the org of its newest session. */
export const LOGIN_ORG_ENV = 'REDIACC_LOGIN_ORG';

const SESSION_COOKIE = 'access_token';
const API = '/account/api/v1';

/** The scopes a device-code login grants (one list shared with the account server); the privileged ones are dropped when the account is a plain member. */
const BASE_SCOPES = LOGIN_BASE_SCOPES;
// delegation:issue lets `rdc server install` mint the subscription's delegation cert (POST /delegation/issue). Like backup:manage it needs 2FA, so the fallback below drops both together.
const PRIVILEGED_SCOPES = [LOGIN_AUDIT_SCOPE, ...LOGIN_MANAGER_SCOPES] as const;

/** A login token lives this many days; the next login mints a fresh one (PLAN-ui-defect-classes Design 7). */
export const LOGIN_TOKEN_DAYS = 30;

/**
 * The device key a login sends: a SHA-256 over the config's `id` and the token file the login
 * writes, so one config (and a preview overlay, which has its own token file) is one key. The
 * account server revokes the previous live token of the same user and key on each login. Built
 * from identifiers only, never a secret; a config file that cannot be read keys on the token
 * file alone.
 */
export function loginDeviceKey(
  configName = getEffectiveConfigName(),
  configDir = getConfigDir()
): string {
  let configId = '';
  try {
    const parsed = parseJsonText(readFileSync(join(configDir, `${configName}.json`), 'utf8')) as {
      id?: unknown;
    };
    if (typeof parsed.id === 'string') configId = parsed.id;
  } catch {
    // No config file yet, or one that is unreadable, malformed or without an id: the token file still names the slot the login fills.
  }
  const tokenFile = getSubscriptionTokenFile(configName, configDir);
  return createHash('sha256').update(`rdc-login-device-v1|${configId}|${tokenFile}`).digest('hex');
}

export interface PasswordLoginInput {
  email: string;
  password: string;
  totp?: string;
  orgId?: string;
}

/** True when the environment asks for the headless password path. */
export function wantsPasswordLogin(passwordStdin: boolean): boolean {
  return passwordStdin || Boolean(process.env[LOGIN_EMAIL_ENV] && process.env[LOGIN_PASSWORD_ENV]);
}

/** Email from the environment; password from the environment, or stdin under --password-stdin. */
export async function resolvePasswordLoginInput(
  passwordStdin: boolean,
  orgOption?: string
): Promise<PasswordLoginInput> {
  const email = process.env[LOGIN_EMAIL_ENV]?.trim();
  if (!email) {
    throw new ValidationError(
      t('commands.auth.login.passwordMissing', {
        field: LOGIN_EMAIL_ENV,
      })
    );
  }
  const password = passwordStdin ? await readStdinValue() : process.env[LOGIN_PASSWORD_ENV];
  if (!password) {
    throw new ValidationError(
      t('commands.auth.login.passwordMissing', {
        field: passwordStdin ? '--password-stdin' : LOGIN_PASSWORD_ENV,
      })
    );
  }
  const totp = process.env[LOGIN_TOTP_ENV]?.trim();
  const orgId = (orgOption ?? process.env[LOGIN_ORG_ENV])?.trim();
  return { email, password, ...(totp ? { totp } : {}), ...(orgId ? { orgId } : {}) };
}

interface SessionReply<T> {
  status: number;
  body: T;
  cookie?: string;
}
type Reply<T> = SessionReply<T>;

/**
 * One account API call over plain fetch (TLS), carrying the session cookie when given. Plain fetch,
 * not the tunnelled client: the tunnel drops Set-Cookie, and the cookie is this session's only proof.
 */
async function sessionRequest<T>(
  serverUrl: string,
  method: 'GET' | 'POST' | 'PUT',
  path: string,
  body?: unknown,
  cookie?: string
): Promise<SessionReply<T>> {
  const resp = await fetch(`${serverUrl}${API}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return readReply<T>(resp);
}

function post<T>(serverUrl: string, path: string, body: unknown, cookie?: string) {
  return sessionRequest<T>(serverUrl, 'POST', path, body, cookie);
}

async function readReply<T>(resp: Response): Promise<Reply<T>> {
  const text = await resp.text();
  let body = {} as T;
  try {
    body = text ? (JSON.parse(text) as T) : body;
  } catch {
    // Non-JSON error page: the status alone is reported.
  }
  const found = resp.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  return { status: resp.status, body, cookie: found };
}

/** A refusal that names the step and the server's own message, never a submitted value. */
function refusal(step: string, reply: Reply<{ error?: string; code?: string }>): ValidationError {
  const detail = reply.body.error ?? `HTTP ${reply.status}`;
  return new ValidationError(
    t('commands.auth.login.passwordRefused', {
      step,
      status: reply.status,
      error: detail,
    })
  );
}

/** Log in with email and password (plus a 2FA code when required) and return the session cookie. */
async function openSession(serverUrl: string, input: PasswordLoginInput): Promise<string> {
  const login = await post<{
    requiresTwoFactor?: boolean;
    challengeToken?: string;
    error?: string;
  }>(serverUrl, `/auth/login${orgQuery(input.orgId)}`, {
    email: input.email,
    password: input.password,
  });
  if (login.status >= 400) throw refusal('login', login);

  if (login.body.requiresTwoFactor) {
    if (!input.totp) {
      throw new ValidationError(
        t('commands.auth.login.totpRequired', {
          field: LOGIN_TOTP_ENV,
        })
      );
    }
    const verify = await post<{ error?: string }>(
      serverUrl,
      `/auth/2fa/verify${orgQuery(input.orgId)}`,
      {
        challengeToken: login.body.challengeToken,
        code: input.totp,
      }
    );
    if (verify.status >= 400) throw refusal('2fa', verify);
    if (!verify.cookie) throw new ValidationError(t('commands.auth.login.noSession'));
    return verify.cookie;
  }
  if (!login.cookie) throw new ValidationError(t('commands.auth.login.noSession'));
  return login.cookie;
}

interface MintReply {
  token?: string;
  error?: string;
  code?: string;
  twoFactorRequired?: boolean;
}

type Mint = (scopes: readonly string[]) => Promise<{ status: number; body: MintReply }>;

const isMemberRefusal = (reply: { status: number; body: MintReply }) =>
  reply.status === 403 && reply.body.code === 'INSUFFICIENT_ORG_ROLE';

/** Mint with the privileged scopes, falling back as the account allows (plain member, no 2FA). */
async function mintWithScopeFallback(
  mint: Mint,
  serverUrl: string
): Promise<{ status: number; body: MintReply }> {
  const first = await mint([...BASE_SCOPES, ...PRIVILEGED_SCOPES]);
  if (isMemberRefusal(first)) return mint(BASE_SCOPES);
  if (!(first.status === 403 && first.body.twoFactorRequired)) return first;
  // backup:manage needs 2FA on the account: sign in without it and say how to get it.
  let minted = await mint([...BASE_SCOPES, LOGIN_AUDIT_SCOPE]);
  // A plain member is refused audit:write as well: fall back to the base scopes alone.
  if (isMemberRefusal(minted)) minted = await mint(BASE_SCOPES);
  if (minted.status < 400) {
    outputService.warn(
      t('commands.auth.login.backupNeedsTwoFactor', {
        url: `${serverUrl.replace(/\/+$/, '')}/account/settings`,
      })
    );
  }
  return minted;
}

interface MeReply {
  subscription?: { id?: string; status?: string } | null;
  activeTeam?: { id?: string } | null;
  orgSelectionRequired?: boolean;
  /** The org's two-factor deadline suspends the member: the body carries no org data, only the setup page. */
  orgTwoFactorRequired?: { setupUrl?: string };
  /** On a 403 ORG_SESSION_MISMATCH: the org the session is bound to. */
  sessionOrgId?: string;
  error?: string;
}

/** The two-factor suspension a 200 /portal/me reports, in the words of the 403 every other org route answers; undefined without one. */
function twoFactorSuspension(me: Reply<MeReply>, orgId?: string): ValidationError | undefined {
  if (!me.body.orgTwoFactorRequired) return undefined;
  const { setupUrl } = me.body.orgTwoFactorRequired;
  let message: string;
  if (orgId && setupUrl) message = t('errors.orgTwoFactor.required', { orgId, setupUrl });
  else if (orgId) message = t('errors.orgTwoFactor.requiredNoUrl', { orgId });
  else if (setupUrl) message = t('errors.orgTwoFactor.requiredNoOrg', { setupUrl });
  else message = t('errors.orgTwoFactor.requiredBare');
  return Object.assign(new ValidationError(message), {
    code: 'ORG_TWO_FACTOR_REQUIRED',
    details: { ...(orgId ? { orgId } : {}), ...(setupUrl ? { setupUrl } : {}) },
  });
}

/** Why one listed org cannot be the login's: its /portal/me failed, or it suspends the member. */
const orgRefusal = (me: Reply<MeReply>, orgId: string): ValidationError | undefined =>
  me.status >= 400 ? refusal('org', me) : twoFactorSuspension(me, orgId);

const orgQuery = (orgId?: string) => (orgId ? `?orgId=${encodeURIComponent(orgId)}` : '');

/**
 * An account in several orgs gets `orgSelectionRequired` from /portal/me. GET /portal/org/list names
 * the orgs; the first whose /portal/me subscription is `active` wins, and the choice is announced.
 * An org whose /portal/me fails, or that suspends the member for two-factor, is skipped while another
 * is active; the first such org is the refusal when none is.
 */
async function pickActiveOrg(
  serverUrl: string,
  cookie: string,
  meOf: (orgId: string) => Promise<Reply<MeReply>>
): Promise<{ orgId: string; me: Reply<MeReply> } | undefined> {
  const list = await readReply<{
    organizations?: { id: string; name?: string }[];
    error?: string;
  }>(
    await fetch(`${serverUrl}${API}/portal/org/list`, {
      headers: { Cookie: cookie },
    })
  );
  if (list.status >= 400) throw refusal('orgs', list);
  let refused: ValidationError | undefined;
  for (const org of list.body.organizations ?? []) {
    const me = await meOf(org.id);
    refused ??= orgRefusal(me, org.id);
    if (me.body.subscription?.id && me.body.subscription.status === 'active') {
      outputService.info(
        t('commands.auth.login.orgChosen', {
          org: org.name ?? org.id.slice(0, 8),
        })
      );
      return { orgId: org.id, me };
    }
  }
  // An org that could not be read may be the active one: report that, not an account with no subscription.
  if (refused) throw refused;
  return undefined;
}

type MeOf = (cookie: string, orgId: string) => Promise<Reply<MeReply>>;

/**
 * The org the sign-in bound the session to, which a suspended /portal/me does not name: a read naming that org
 * answers the suspension, and one naming another org is refused with the bound org's id.
 */
async function boundOrgId(
  meOf: MeOf,
  cookie: string,
  listedOrgId: string
): Promise<string | undefined> {
  const probe = await meOf(cookie, listedOrgId);
  return probe.body.orgTwoFactorRequired ? listedOrgId : probe.body.sessionOrgId;
}

/**
 * The sign-in bound the session to an org that suspends the member for two-factor: find another org that is active.
 * The server refuses a request that names an org other than the session's, so each one is reached by a switch, which
 * answers the cookie of a session bound to it. An org that cannot be reached is warned about and passed over. With
 * none active the refusal is the two-factor requirement of the org the sign-in landed in, whatever another org
 * answered and however the search failed: it is the one the member can lift.
 */
async function leaveSuspendedOrg(
  serverUrl: string,
  signedIn: string,
  signedInMe: Reply<MeReply>,
  suspended: ValidationError,
  meOf: MeOf
): Promise<{ orgId: string; me: Reply<MeReply>; cookie: string }> {
  let cookie = signedIn;
  let landed: string | undefined;
  const warnUnread = (me: Reply<MeReply>) => outputService.warn(refusal('org', me).message);
  const reach = async (orgId: string): Promise<Reply<MeReply>> => {
    if (cookie === signedIn) landed ??= await boundOrgId(meOf, cookie, orgId);
    const switched = await post<MeReply>(serverUrl, '/portal/org/switch', { orgId }, cookie);
    if (switched.status >= 400) return switched;
    cookie = switched.cookie ?? cookie;
    const me = await meOf(cookie, orgId);
    // A switch that sets no cookie is right only for the org the session is already bound to; another org's read
    // is then refused, and that org may be the active one.
    if (!switched.cookie && me.status >= 400) warnUnread(me);
    return me;
  };
  const picked = await pickActiveOrg(serverUrl, cookie, (orgId) =>
    reach(orgId).catch((error: unknown) => {
      const detail = error instanceof Error ? error.message : String(error);
      const unreached: Reply<MeReply> = { status: 0, body: { error: detail } };
      warnUnread(unreached);
      return unreached;
    })
  ).catch(() => undefined);
  if (!picked) throw twoFactorSuspension(signedInMe, landed) ?? suspended;
  return { ...picked, cookie };
}

/**
 * The org a login mints for, its /portal/me and the session cookie bound to it. A named org (--org or
 * REDIACC_LOGIN_ORG) bound the session at sign-in: it is read, and another is never picked.
 */
async function loginOrg(
  serverUrl: string,
  cookie: string,
  namedOrgId?: string
): Promise<{ orgId?: string; me: Reply<MeReply>; cookie: string }> {
  const meOf = async (session: string, orgId?: string) =>
    readReply<MeReply>(
      await fetch(`${serverUrl}${API}/portal/me${orgQuery(orgId)}`, {
        headers: { Cookie: session },
      })
    );
  const me = await meOf(cookie, namedOrgId);
  if (me.status >= 400) throw refusal('session', me);
  const suspended = twoFactorSuspension(me, namedOrgId);
  if (suspended) {
    if (namedOrgId) throw suspended;
    return leaveSuspendedOrg(serverUrl, cookie, me, suspended, meOf);
  }
  if (namedOrgId || !me.body.orgSelectionRequired) return { orgId: namedOrgId, me, cookie };
  const picked = await pickActiveOrg(serverUrl, cookie, (orgId) => meOf(cookie, orgId));
  if (!picked) throw new ValidationError(t('commands.auth.login.noSubscription'));
  return { ...picked, cookie };
}

/**
 * Mint the CLI api token the way a device-code approval does: a session cookie, the primary
 * subscription from /portal/me, then POST /api-tokens with the device flow's scopes. A plain member
 * is refused the privileged scopes (INSUFFICIENT_ORG_ROLE), so the mint is retried without them.
 */
export async function loginWithPassword(
  serverUrl: string,
  input: PasswordLoginInput
): Promise<string> {
  const signedIn = await openSession(serverUrl, input);
  const { orgId, me: meResp, cookie } = await loginOrg(serverUrl, signedIn, input.orgId);
  const subscriptionId = meResp.body.subscription?.id;
  if (!subscriptionId) throw new ValidationError(t('commands.auth.login.noSubscription'));
  const teamId = meResp.body.activeTeam?.id;

  const deviceKey = loginDeviceKey();
  const mint = (scopes: readonly string[]) =>
    post<MintReply>(
      serverUrl,
      `/api-tokens${orgQuery(orgId)}`,
      {
        subscriptionId,
        name: 'CLI (headless login)',
        scopes,
        deviceKey,
        expiresInDays: LOGIN_TOKEN_DAYS,
        ...(teamId ? { teamId } : {}),
      },
      cookie
    );
  const minted = await mintWithScopeFallback(mint, serverUrl);
  if (minted.status >= 400) throw refusal('token', minted);
  if (!minted.body.token) throw new ValidationError(t('commands.auth.login.noSession'));
  return minted.body.token;
}
