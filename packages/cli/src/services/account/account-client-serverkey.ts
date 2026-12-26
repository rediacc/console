import { CURRENT_SERVER_E2E_KEY, importX25519PublicKey } from '@rediacc/shared/e2e';
import { BAKED_IN_REGIONS } from '@rediacc/shared/regions';
import { getEffectiveConfigName } from '../config/config-name.js';
import { updateConfigAtPointer } from '../config/synced-write.js';
import { type AccountPointer, readAccountPointer } from './account-pointer.js';
import { normalizeServerUrl } from './subscription-auth.js';

type ServerKeyMaterial = {
  key: Awaited<ReturnType<typeof importX25519PublicKey>>;
  keyId: string;
};

/** A server-info read that answered a non-2xx status; `status` lets callers classify it without reading the message. */
export class ServerInfoStatusError extends Error {
  constructor(public readonly status: number) {
    super(`server-info returned ${status}`);
    this.name = 'ServerInfoStatusError';
  }
}

/**
 * No E2E key is known for the server a request goes to: the active config saved none for it, and
 * its server-info either could not be read (`unreachable`, `cause` keeps the failure, so a network
 * error still classifies as unreachable) or was read and advertised no key (`no-key`). Raised
 * instead of sealing with the baked-in key, which only the production regions hold: against any
 * other server that request fails as a bare "Decryption failed" naming nothing (vm:check license
 * drill, 2026-10-21).
 */
export class ServerE2eKeyUnavailableError extends Error {
  readonly serverUrl: string;
  readonly reason: 'unreachable' | 'no-key';
  constructor(serverUrl: string, reason: 'unreachable' | 'no-key', options?: { cause?: unknown }) {
    const cause = options?.cause;
    const why =
      reason === 'no-key'
        ? 'its server-info advertises no E2E key'
        : `its server-info could not be read${cause === undefined ? '' : `: ${cause instanceof Error ? cause.message : String(cause)}`}`;
    const remedy =
      reason === 'no-key'
        ? 'the server is misconfigured; check its X25519 key'
        : `run "rdc auth login --server ${serverUrl}" once the server answers`;
    super(
      `No E2E key for account server ${serverUrl}: the active config holds none for it and ${why}. The baked-in key belongs to the production regions only; ${remedy}.`,
      options
    );
    this.name = 'ServerE2eKeyUnavailableError';
    this.serverUrl = serverUrl;
    this.reason = reason;
  }
}

/** The production regional origins, the only servers the baked-in key belongs to. */
function isProductionServer(serverUrl: string): boolean {
  return BAKED_IN_REGIONS.some((region) => serverUrl === `https://${region.domain}`);
}

/** Imported keys by SPKI: an import happens once per key per process, while WHICH key a request uses is resolved on every call. */
const importedKeys = new Map<string, ReturnType<typeof importX25519PublicKey>>();

function importKeyOnce(publicKeySpki: string): ReturnType<typeof importX25519PublicKey> {
  let imported = importedKeys.get(publicKeySpki);
  if (!imported) {
    imported = importX25519PublicKey(publicKeySpki);
    importedKeys.set(publicKeySpki, imported);
  }
  return imported;
}

/** Keys discovered from each server this process asked, by normalized server URL. */
const discoveredKeys = new Map<string, { keyId: string; publicKeySpki: string }>();

/**
 * The E2E key for the server at `serverUrl`, the server the request is sent to.
 *
 * 1. The active config's `account.e2ePublicKey`, but only when the config's `accountServer` is
 *    this server: a key is the property of the server it was fetched from.
 * 2. Discovery from this server's `.well-known/server-info`.
 * 3. The baked-in key, for a production region only. Any other server without a key is a
 *    ServerE2eKeyUnavailableError.
 *
 * Nothing resolved from the config is cached in the process. A process-wide cache once let a
 * concurrent telemetry call pin a stale key before `auth login` saved the right one, so
 * the login itself then sealed with the stale key.
 */
export async function getServerKeyMaterial(serverUrl: string): Promise<ServerKeyMaterial> {
  const target = normalizeServerUrl(serverUrl);

  const pointer = readAccountPointer();
  if (
    pointer.e2ePublicKey &&
    pointer.accountServer !== undefined &&
    normalizeServerUrl(pointer.accountServer) === target
  ) {
    return { key: await importKeyOnce(pointer.e2ePublicKey), keyId: 'config' };
  }

  let failure: unknown;
  try {
    const discovered = await discoverServerKey(target, pointer);
    if (discovered) {
      return { key: await importKeyOnce(discovered.publicKeySpki), keyId: discovered.keyId };
    }
  } catch (error) {
    failure = error;
  }

  if (isProductionServer(target)) {
    return {
      key: await importKeyOnce(CURRENT_SERVER_E2E_KEY.publicKeySpki),
      keyId: CURRENT_SERVER_E2E_KEY.keyId,
    };
  }
  throw failure === undefined
    ? new ServerE2eKeyUnavailableError(target, 'no-key')
    : new ServerE2eKeyUnavailableError(target, 'unreachable', { cause: failure });
}

/**
 * Fetch the E2E public key of the server at `serverUrl` (normalized) from its .well-known
 * endpoint. Resolves null when the server answers without a key; a fetch that fails rejects.
 */
async function discoverServerKey(
  serverUrl: string,
  pointer: AccountPointer
): Promise<{
  keyId: string;
  publicKeySpki: string;
} | null> {
  const known = discoveredKeys.get(serverUrl);
  if (known) {
    // The config may name this server only now (a login saved it after an earlier call discovered the key), so a remembered key is offered for saving too.
    await saveDiscoveredKey(serverUrl, known.publicKeySpki, pointer);
    return known;
  }

  const resp = await fetch(`${serverUrl}/account/api/v1/.well-known/server-info`, {
    signal: AbortSignal.timeout(5000),
  });
  if (!resp.ok) throw new ServerInfoStatusError(resp.status);
  const info = (await resp.json()) as {
    e2e?: { keys?: { keyId: string; publicKeySpki: string }[] };
  };
  const key = info.e2e?.keys?.[0];
  if (!key?.publicKeySpki) return null;
  discoveredKeys.set(serverUrl, key);

  await saveDiscoveredKey(serverUrl, key.publicKeySpki, pointer);
  return key;
}

/** True when `account` names `serverUrl` as its server and holds no key yet. */
function acceptsDiscoveredKey(
  account: { accountServer?: string; e2ePublicKey?: string } | undefined,
  serverUrl: string
): boolean {
  return (
    !account?.e2ePublicKey &&
    account?.accountServer !== undefined &&
    normalizeServerUrl(account.accountServer) === serverUrl
  );
}

/**
 * Servers whose discovered key needs no further save in this process: the save wrote it, the locked
 * config already held a key, or the write failed (the discovered key still serves this process).
 * A remembered key is then reused without taking the config lock again on every request.
 */
const keySaveSettled = new Set<string>();

/**
 * Save a discovered key into the active config, for the next startup: only when that config's
 * server IS the one the key came from and it holds no key yet, and that is checked again inside
 * the locked write. A check outside the lock alone let a discovery that started while `config
 * init` was still writing (its telemetry call resolves before the config names any server, so it
 * asks the production default) overwrite the key init had just saved with the production one;
 * every later request to the dev gateway then failed "Decryption failed" (reproduced 2026-10-21).
 * The key is device-local (DEVICE_LOCAL_POINTERS), so this writes this device's file even for a
 * remote config: no push, and so no pull re-entering this lookup. A failed save leaves the
 * discovered key in use for this process. `pointer` is the one the caller already read, so a
 * request reads the config once; a config that does not name this server yet is checked again on
 * the next request, since a login may name it later in the process.
 */
async function saveDiscoveredKey(
  serverUrl: string,
  publicKeySpki: string,
  pointer: AccountPointer
): Promise<void> {
  if (keySaveSettled.has(serverUrl)) return;
  // readAccountPointer stands `remote.apiUrl` in for a missing accountServer; only a saved accountServer owns a key.
  if (pointer.e2ePublicKey || pointer.accountServer === undefined) return;
  if (normalizeServerUrl(pointer.accountServer) !== serverUrl) return;
  // What the locked write found: `settled` when it wrote the key or a key was already there, `pending` when the config had come to name another server (checked again on a later request).
  let outcome: 'settled' | 'pending' = 'settled';
  try {
    await updateConfigAtPointer(getEffectiveConfigName(), '/account/e2ePublicKey', (cfg) => {
      if (acceptsDiscoveredKey(cfg.account, serverUrl)) {
        return { ...cfg, account: { ...(cfg.account ?? {}), e2ePublicKey: publicKeySpki } };
      }
      if (!cfg.account?.e2ePublicKey) outcome = 'pending';
      return cfg;
    });
  } catch {
    // The config may be gone or locked; the discovered key still serves this process.
  }
  if (outcome === 'settled') keySaveSettled.add(serverUrl);
}
