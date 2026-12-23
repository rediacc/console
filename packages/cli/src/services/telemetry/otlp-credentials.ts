/**
 * OTLP credential resolver for runtime telemetry.
 *
 * On the first call of a CLI process, fetches per-region OTLP basicauth
 * credentials from `GET /account/api/v1/telemetry/config` (unauthenticated)
 * and caches the result in memory for the rest of the process lifetime.
 * Subsequent calls are zero-cost.
 *
 * The credentials are used to:
 *   1. Enable the CLI's own OpenTelemetry exporters (see `telemetry.ts`).
 *   2. Inject `REDIACC_OTLP_USER` / `REDIACC_OTLP_PASS` env vars when
 *      spawning renet via SSH (see `local-executor.ts`).
 *
 * Regional routing: each regional account worker holds its own
 * `OBS_OTLP_CREDENTIALS` Worker secret. Clients get the correct
 * credential based on which regional URL their account-server config
 * points to, no per-client logic needed.
 *
 * Default-deny: if the endpoint returns `{otlp: null}`, the network fails,
 * or the account server is unreachable, this function returns `null` and
 * every downstream consumer treats telemetry as disabled. No unauthenticated
 * OTLP requests are ever sent.
 *
 * Security: credentials live in memory for the process lifetime only. They
 * are NEVER persisted to disk on the client side, not to `~/.config/rediacc`,
 * not to any temp file, not anywhere. The only place they can be stored is
 * in the memory of the process that fetched them and, transiently, in the
 * env vars of a spawned renet process (which is also memory-only).
 */

import type { Command } from 'commander';
import { accountServerFetch } from '../account/account-client.js';
import { getConfiguredServerUrl, normalizeServerUrl } from '../account/subscription-auth.js';

export interface OtlpCredentials {
  endpoint: string;
  user: string;
  pass: string;
}

interface TelemetryConfigResponse {
  otlp: OtlpCredentials | null;
}

/** How the telemetry config is asked of a server. */
type TelemetryConfigFetch = (serverUrl: string) => Promise<TelemetryConfigResponse>;

const TELEMETRY_CONFIG_PATH = '/account/api/v1/telemetry/config';
const PLAIN_FETCH_TIMEOUT_MS = 10_000;

const tunnelledConfig: TelemetryConfigFetch = (serverUrl) =>
  accountServerFetch<TelemetryConfigResponse>(TELEMETRY_CONFIG_PATH, { noAuth: true, serverUrl });

/**
 * The same unauthenticated read as a plain GET, for the container executor: its egress admits
 * `GET telemetry/config` and refuses the sealed tunnel, whose inner route it cannot see
 * (workers/proxy/src/egress.ts).
 */
export const plainTelemetryConfig: TelemetryConfigFetch = async (serverUrl) => {
  const response = await fetch(`${serverUrl}${TELEMETRY_CONFIG_PATH}`, {
    signal: AbortSignal.timeout(PLAIN_FETCH_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`the telemetry config answered HTTP ${response.status}`);
  return (await response.json()) as TelemetryConfigResponse;
};

/** In-process cache, `undefined` = not yet fetched, `null` = fetched & disabled. */
let cached: OtlpCredentials | null | undefined;

/**
 * In-flight fetch, memoized so concurrent callers (the deferred telemetry
 * chain in cli.ts racing an executor's renet env injection) share ONE network
 * round-trip instead of each starting their own.
 */
let inflight: Promise<OtlpCredentials | null> | undefined;

/**
 * Fetch the current OTLP credentials from the account server.
 *
 * `serverUrl` is the server the running command names (`config init --server`,
 * `auth login --server`); without one, the server the active config
 * universe names (getConfiguredServerUrl).
 *
 * Returns `null` when:
 *   - No server is named and the config names none (nothing is fetched)
 *   - The endpoint returns `{otlp: null}` (region has no credential configured)
 *   - The request fails (network error, 4xx, 5xx, account server unreachable)
 *   - The response is malformed
 *
 * Never throws. Telemetry failures must never interfere with the user's
 * actual command, the CLI must always degrade to "telemetry disabled"
 * rather than surfacing an error.
 */
export function fetchOtlpCredentials(
  serverUrl?: string,
  fetchConfig: TelemetryConfigFetch = tunnelledConfig
): Promise<OtlpCredentials | null> {
  if (cached !== undefined) return Promise.resolve(cached);
  inflight ??= (async () => {
    // The server the command is about: the one it names (`--server`), else the one its config universe names. With neither, nothing is fetched: the production default is never asked on a config that names no server yet, so a dev universe never contacts production.
    try {
      const target = serverUrl ? normalizeServerUrl(serverUrl) : getConfiguredServerUrl();
      if (!target) {
        cached = null;
        return cached;
      }
      const resp = await fetchConfig(target);
      cached = resp.otlp ?? null;
    } catch {
      cached = null;
    }
    return cached;
  })();
  return inflight;
}

/**
 * The OTLP credentials for the command about to run, as the CLI's preAction hook fetches them: from
 * the server the command names with `--server` (`config init`, `auth login`), else from the
 * server the config names. The command's arguments, anonymized by telemetry.ts, then go to the
 * OTLP endpoint that server hands out: the operator named that server for this command, and a dev
 * universe's telemetry stays off production.
 */
export function fetchCommandOtlpCredentials(command: Command): Promise<OtlpCredentials | null> {
  return fetchOtlpCredentials(serverOptionOf(command));
}

/** The `--server` a command was given, if it takes one: telemetry for that command goes to that server. */
export function serverOptionOf(command: Command): string | undefined {
  const server: unknown = command.opts().server;
  return typeof server === 'string' && server !== '' ? server : undefined;
}

/**
 * Reset the in-process cache. Used only in tests, production code should
 * never need to invalidate the cache since each CLI invocation is a fresh
 * process with a fresh cache.
 */
export function resetOtlpCredentialsCache(): void {
  cached = undefined;
  inflight = undefined;
}

/**
 * Convert `{user, pass}` to the base64 `Basic <...>` token format used by
 * the CLI's OTel exporter and renet's basicauth header builder.
 */
export function credentialsToBasicAuthToken(creds: OtlpCredentials): string {
  return Buffer.from(`${creds.user}:${creds.pass}`).toString('base64');
}
