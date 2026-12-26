/**
 * The login for the telemetry endpoint, and what the organization allows.
 *
 * Fetched at most once per process, and only while usage data is on (telemetry-switch.ts): a device that never said yes
 * makes no request for it.
 *
 * - A device that is signed in asks `GET /telemetry/device` with its own login. The answer names the organization, says
 *   whether its owner allows the agent on the servers to send, and holds no login when the owner switched all devices off.
 * - A device without a sign-in, a command that names another server than the login's (`auth login --server`), and the
 *   container of the hosted console ask `GET /telemetry/login`, which names no organization.
 *
 * Default-deny: no login, a failed request or an answer of another shape all mean that nothing is sent. The login lives in
 * memory only, never on disk.
 */

import type { Command } from 'commander';
import { accountServerFetch } from '../account/account-client.js';
import {
  getConfiguredServerUrl,
  getSubscriptionTokenState,
  normalizeServerUrl,
} from '../account/subscription-auth.js';
import { currentRequestTelemetry } from './request-telemetry.js';
import { isOwnContainer, isTelemetryDisabled } from './telemetry-switch.js';

export interface OtlpCredentials {
  endpoint: string;
  user: string;
  pass: string;
}

/** The login with the organization it is used for. */
export interface TelemetryAccess extends OtlpCredentials {
  orgId?: string;
  /** The owner allows usage data from the organization's servers. */
  servers: boolean;
}

interface LoginResponse {
  otlp: OtlpCredentials | null;
  orgId?: string | null;
  servers?: boolean;
}

const DEVICE_PATH = '/account/api/v1/telemetry/device';
const LOGIN_PATH = '/account/api/v1/telemetry/login';

/** In-process cache, `undefined` = not yet fetched, `null` = fetched, nothing may be sent. */
let cached: TelemetryAccess | null | undefined;

/** One round-trip for concurrent callers: the telemetry chain in cli.ts races an executor's launch of renet. */
let inflight: Promise<TelemetryAccess | null> | undefined;

/** Whether the stored login belongs to `server`: it is never sent to a server that did not issue it. */
function signedInTo(server: string): boolean {
  // The container holds a placeholder in place of a login.
  if (isOwnContainer()) return false;
  try {
    const state = getSubscriptionTokenState();
    return state.kind === 'ready' && normalizeServerUrl(state.serverUrl) === server;
  } catch {
    return false;
  }
}

/**
 * How the login that names no organization is asked for: through the sealed tunnel, or as a plain GET by the container
 * executor, whose egress admits `GET telemetry/login` and refuses the tunnel, since it cannot see the route inside it
 * (workers/proxy/src/egress.ts).
 */
type LoginFetch = (server: string) => Promise<LoginResponse>;

const PLAIN_FETCH_TIMEOUT_MS = 10_000;

const tunnelledLogin: LoginFetch = (server) =>
  accountServerFetch<LoginResponse>(LOGIN_PATH, { noAuth: true, serverUrl: server });

export const plainTelemetryLogin: LoginFetch = async (server) => {
  const response = await fetch(`${server}${LOGIN_PATH}`, {
    signal: AbortSignal.timeout(PLAIN_FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`the telemetry login answered HTTP ${response.status}`);
  return (await response.json()) as LoginResponse;
};

async function load(server: string, fetchLogin: LoginFetch): Promise<TelemetryAccess | null> {
  const answer = signedInTo(server)
    ? // Never prompts for an authenticator code: a refused login just means nothing is sent.
      await accountServerFetch<LoginResponse>(DEVICE_PATH, { serverUrl: server, ipRebind: false })
    : await fetchLogin(server);
  if (!answer.otlp) return null;
  return {
    ...answer.otlp,
    ...(answer.orgId ? { orgId: answer.orgId } : {}),
    servers: answer.servers === true,
  };
}

/**
 * The login, or null when nothing may be sent. `serverUrl` is the server the running command names (`config init
 * --server`, `auth login --server`); without one, the server the active config names. With neither, nothing is fetched: the
 * production default is never asked on a config that names no server yet, so a dev universe never contacts production.
 *
 * Never throws: telemetry must never interfere with the user's command.
 */
export function fetchOtlpCredentials(
  serverUrl?: string,
  fetchLogin: LoginFetch = tunnelledLogin
): Promise<TelemetryAccess | null> {
  if (isTelemetryDisabled()) return Promise.resolve(null);
  if (cached !== undefined) return Promise.resolve(cached);
  inflight ??= (async () => {
    try {
      const target = serverUrl ?? getConfiguredServerUrl();
      cached = target ? await load(normalizeServerUrl(target), fetchLogin) : null;
    } catch {
      cached = null;
    }
    return cached;
  })();
  return inflight;
}

/** The login for the command about to run, from the server it names with `--server`, else from the config's server. */
export function fetchCommandOtlpCredentials(command: Command): Promise<TelemetryAccess | null> {
  return fetchOtlpCredentials(serverOptionOf(command));
}

/** What renet on a server is handed: the login and the organization, or null for the off signal. */
export type AgentTelemetry = { user: string; pass: string; orgId: string } | null;

/**
 * The login for renet on a server of the customer. It collects there, so it needs the yes of the organization, whoever
 * starts it: inside an executor request the one the account server reported for it, on a device the one its login names. On a
 * device its own switch must be on as well.
 */
export async function agentTelemetry(): Promise<AgentTelemetry> {
  const scope = currentRequestTelemetry();
  if (scope && scope.org?.servers !== true) return null;
  const access = await fetchOtlpCredentials();
  if (!access) return null;
  const orgId = scope ? scope.org?.orgId : access.orgId;
  const allowed = scope ? true : access.servers;
  if (!orgId || !allowed) return null;
  return { user: access.user, pass: access.pass, orgId };
}

/** The `--server` a command was given, if it takes one: telemetry for that command goes to that server. */
export function serverOptionOf(command: Command): string | undefined {
  const server: unknown = command.opts().server;
  return typeof server === 'string' && server !== '' ? server : undefined;
}

/** Reset the in-process cache. Used only in tests: each CLI invocation is a fresh process. */
export function resetOtlpCredentialsCache(): void {
  cached = undefined;
  inflight = undefined;
}

/** The base64 `Basic <...>` token of the login. */
export function credentialsToBasicAuthToken(creds: Pick<OtlpCredentials, 'user' | 'pass'>): string {
  return Buffer.from(`${creds.user}:${creds.pass}`).toString('base64');
}
