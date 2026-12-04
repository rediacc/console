/**
 * Config Server Client
 *
 * Lightweight E2E-encrypted HTTP client for config storage API calls.
 * Uses X-Config-Token authentication instead of Bearer token.
 * Token rotation is handled transparently -- every response includes a new token.
 */

import { ENVELOPE_VERSION } from '@rediacc/shared/config-crypto';
import {
  E2E_CONTENT_TYPE,
  type E2eResponseEnvelope,
  openResponse,
  sealRequest,
} from '@rediacc/shared/e2e';
import { VERSION } from '../../version.js';
import { getServerKeyMaterial } from '../account/account-client.js';

export interface ConfigServerFetchOptions {
  /** HTTP method (default: GET) */
  method?: string;
  /** Request body (will be JSON-serialized) */
  body?: unknown;
  /** Rotating config token (X-Config-Token header) */
  configToken: string;
  /** Account server URL (e.g., 'https://account.rediacc.com') */
  serverUrl: string;
  /**
   * Test seam: the fetch that carries the tunnel request. Production passes nothing and the global
   * fetch is used. The round-trip harness routes each device through its own fetch so two devices
   * in one process can call from different client addresses.
   */
  fetchImpl?: typeof fetch;
  /** Test seam: the server's E2E key. Production passes nothing and getServerKeyMaterial(serverUrl) resolves it. */
  serverKey?: { key: CryptoKey; keyId: string };
}

export interface ConfigServerResponse<T> {
  /** Parsed response body */
  data: T;
  /** Rotated token from the server (must be persisted immediately) */
  newServerToken?: string;
}

/** The server's head of a config as a version 409 reports it. */
export interface ConfigConflictHead {
  currentVersion: number;
  lastModified: string;
  updatedBy: string | null;
}

/** A 409 `config_moved`: where the isolation ceremony moved the config, and whether this account holds a passkey slot there. */
export interface ConfigMovedTarget {
  storeId: string;
  configId: string;
  teamId: string | null;
  slot: boolean;
}

export class ConfigServerError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
    /**
     * The token the server rotated to before it failed the request. The request still spent the
     * old token, so the caller must persist this one (F9); absent when the server rotated nothing
     * (a tunnel-level failure, or a rejection before the token was accepted).
     */
    public readonly newServerToken?: string,
    /** A 409 `precondition_failed`: the commitment keys the server refused (blinded in envelope v3). */
    public readonly mismatchedPaths?: string[],
    /** A 409 `config_exists_for_team` or `config_name_taken`: the config the team already holds, or the one holding the name. */
    public readonly existingConfigId?: string,
    /** A 409 version conflict: the server's current version, its time and its author. */
    public readonly head?: ConfigConflictHead,
    /** A 409 `config_moved`: the store the config now lives in. */
    public readonly moved?: ConfigMovedTarget
  ) {
    super(message);
    this.name = 'ConfigServerError';
  }
}

/** The head a 409 body names, or undefined when it names none or a malformed one. */
function conflictHeadFrom(parsed: {
  currentVersion?: unknown;
  lastModified?: unknown;
  updatedBy?: unknown;
}): ConfigConflictHead | undefined {
  if (typeof parsed.currentVersion !== 'number' || typeof parsed.lastModified !== 'string') {
    return undefined;
  }
  return {
    currentVersion: parsed.currentVersion,
    lastModified: parsed.lastModified,
    updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : null,
  };
}

/** The ConfigServerError for an inner status of 400 or more, carrying what the error body names. */
function serverErrorFrom(
  status: number,
  parsed: {
    error?: string;
    code?: string;
    newServerToken?: string;
    mismatchedPaths?: unknown;
    configId?: unknown;
    storeId?: unknown;
    teamId?: unknown;
    slot?: unknown;
    currentVersion?: unknown;
    lastModified?: unknown;
    updatedBy?: unknown;
  }
): ConfigServerError {
  const msg = parsed.error ?? `Config server returned HTTP ${status}`;
  const paths = Array.isArray(parsed.mismatchedPaths)
    ? parsed.mismatchedPaths.filter((p): p is string => typeof p === 'string')
    : undefined;
  const existingConfigId =
    (parsed.code === 'config_exists_for_team' || parsed.code === 'config_name_taken') &&
    typeof parsed.configId === 'string'
      ? parsed.configId
      : undefined;
  const moved =
    parsed.code === 'config_moved' &&
    typeof parsed.storeId === 'string' &&
    typeof parsed.configId === 'string'
      ? {
          storeId: parsed.storeId,
          configId: parsed.configId,
          teamId: typeof parsed.teamId === 'string' ? parsed.teamId : null,
          slot: parsed.slot === true,
        }
      : undefined;
  return new ConfigServerError(
    msg,
    status,
    parsed.code,
    parsed.newServerToken,
    paths,
    existingConfigId,
    conflictHeadFrom(parsed),
    moved
  );
}

/** Default HTTP method for config server requests. */
const DEFAULT_HTTP_METHOD = 'GET';

/**
 * Send an E2E-encrypted request to the config storage API.
 *
 * Uses the same tunnel as accountServerFetch but with X-Config-Token
 * instead of Authorization header. Every response includes a rotated token.
 */
export async function configServerFetch<T = unknown>(
  path: string,
  options: ConfigServerFetchOptions
): Promise<ConfigServerResponse<T>> {
  const method = options.method ?? DEFAULT_HTTP_METHOD;

  // Build inner request headers with config token
  const headers: Record<string, string> = {
    'X-Config-Token': options.configToken,
    // What this client is and the newest envelope it reads: a server holding a newer one refuses
    // the pull with a 426 that names the gap, instead of serving a blob this client misreads.
    'x-cli-version': VERSION,
    'x-config-envelope': String(ENVELOPE_VERSION),
  };
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  // Encrypt the request via E2E tunnel
  const { key: serverKey, keyId } =
    options.serverKey ?? (await getServerKeyMaterial(options.serverUrl));
  const { envelope, aesKey } = await sealRequest(
    serverKey,
    keyId,
    method,
    path,
    headers,
    options.body ?? null
  );

  // Send through the tunnel
  const tunnelUrl = `${options.serverUrl}/account/api/v1/tunnel`;
  const resp = await (options.fetchImpl ?? fetch)(tunnelUrl, {
    method: 'POST',
    headers: { 'Content-Type': E2E_CONTENT_TYPE },
    body: JSON.stringify(envelope),
  });

  // Tunnel-level errors
  if (!resp.ok) {
    const errorBody = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
    const msg = (errorBody as { error?: string }).error ?? `HTTP ${resp.status}`;
    throw new ConfigServerError(msg, resp.status);
  }

  // Decrypt the response
  const responseEnvelope = (await resp.json()) as E2eResponseEnvelope;
  const { status, body } = await openResponse(aesKey, responseEnvelope);

  // Parse the decrypted response
  const parsed = (body ? JSON.parse(body) : {}) as T & {
    error?: string;
    code?: string;
    newServerToken?: string;
    mismatchedPaths?: unknown;
    configId?: unknown;
    currentVersion?: unknown;
    lastModified?: unknown;
    updatedBy?: unknown;
  };

  // Check the inner HTTP status
  if (status >= 400) throw serverErrorFrom(status, parsed);

  return {
    data: parsed,
    newServerToken: parsed.newServerToken,
  };
}
