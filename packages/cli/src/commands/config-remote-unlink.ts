/**
 * `rdc vault disable --local`: unlink a config on THIS device without the server, and the
 * guidance that leads there.
 *
 * `disable` is server-only by ruling: it pulls the newest server copy first, so a disable from a
 * stale cache cannot lose another device's writes. That leaves no way out once the server path is
 * closed for good: the store no longer holds the config, or this account left the store. The
 * local-only unlink is the explicit, separate way out (operator ruling 2026-10-13).
 *
 * The contract:
 *
 * - It never contacts the server. Newer server data, if any exists, is not fetched; the question
 *   it asks says so. A run with no terminal is refused with the same statement unless `--yes`
 *   (or REDIACC_YES=1) answered it, and the success line repeats what was not done.
 * - It writes the copy this device already holds. The local file of a linked config is the cache
 *   of the last pull or push, with this device's own sections already overlaid by the one cache
 *   merge (`overlayDeviceLocal`), so the unlinked file is that file without its `remote` pointer:
 *   what the server-backed disable writes when the server holds the cached version.
 * - It refuses, with the file untouched, when there is nothing whole to keep: a pointer that was
 *   never cache-stamped (or whose copy was removed), or a cache encrypted with a master password
 *   that cannot be supplied. An empty or partial config is never written.
 * - On success this device's token file goes, and its slot secret when no other local config
 *   names it. The key slot and the config on the server are not touched.
 *
 * The server-backed commands name `--local` only from the states where the server path cannot
 * work (`closedServerPath`, `storeCopyGone`), never as a shortcut around an unreachable server.
 */

import { isBenchServer } from '@rediacc/shared/regions';
import type { RemoteConfigAdapter } from '../adapters/remote-config-adapter.js';
import { t } from '../i18n/index.js';
import {
  ServerE2eKeyUnavailableError,
  ServerInfoStatusError,
} from '../services/account/account-client.js';
import { rdcCommand } from '../services/config/config-name.js';
import { ConfigServerError } from '../services/config/config-server-client.js';
import { RemoteTokenRefreshError } from '../services/config/device-token-refresh.js';
import { isUnusableOldCopy } from '../services/config/remote-cache.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { isLoopbackHost } from '../services/serve/bind.js';
import type { RdcConfig, RemoteConfig } from '../types/index.js';
import { hasRemoteConfig } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { ValidationError } from '../utils/errors.js';
import { personOnlyValue } from '../utils/person-only.js';
import { askConfirm } from '../utils/prompt.js';
import { storageKeyInUseElsewhere } from './config-remote-enable.js';

/**
 * The store answered that it holds no such config. The adapter maps the team's own 404
 * (`team_not_found`) to RemoteTeamNotFoundError before this is reached, so a bare 404 is the config's.
 */
export function isStoreCopyGone(error: unknown): boolean {
  return error instanceof ConfigServerError && error.status === 404;
}

/** The refusal for a linked config whose store copy is gone: it names the local-only unlink. */
export function storeCopyGone(configName: string, remote: RemoteConfig): ValidationError {
  return new ValidationError(
    t('commands.vault.storeCopyGone', {
      name: configName,
      configId: remote.configId,
      storeId: remote.storeId,
      cmd: rdcCommand('vault disable --local', configName),
    })
  );
}

/** The server-info statuses that mean the stored host refuses or no longer knows this store; another status (a 400, a 429, a 5xx) is not classified and is raised as it came. */
const SERVER_GONE_STATUS: ReadonlySet<number> = new Set([401, 403, 404]);

/** The server-info of the stored server answered 401, 403 or 404, so no key can be learned from it. */
function isServerGone(error: unknown): error is ServerE2eKeyUnavailableError {
  if (!(error instanceof ServerE2eKeyUnavailableError) || error.reason !== 'unreachable') {
    return false;
  }
  const cause = error.cause;
  return cause instanceof ServerInfoStatusError && SERVER_GONE_STATUS.has(cause.status);
}

/** Renewal refusals that say this device's account is no longer in the store. */
const ACCOUNT_LEFT_STORE: ReadonlySet<string> = new Set(['not_store_member', 'store_mismatch']);

/**
 * The refusal `disable` raises when its pull failed for a reason that retrying does not cure: the
 * store copy is gone, or the server refuses this account. Undefined for every other failure, which
 * is raised as it came. A team refusal (`team_forbidden`) is not one of them: the read path removes
 * the offline copy for it (ruling E4), so there is no cached copy the unlink could keep.
 */
export function closedServerPath(
  error: unknown,
  configName: string,
  remote: RemoteConfig
): ValidationError | undefined {
  if (isStoreCopyGone(error)) return storeCopyGone(configName, remote);
  // A config whose stored server moved: its pull cannot even seal a request, because server-info of the old host answers 401, 403 or 404 and the config holds no key for it. That is a closed path (the host refuses or no longer knows this store), not a transient outage, so it names `--local`. Disable stays server-only by ruling: a stale-cache write is never done implicitly.
  if (isServerGone(error)) {
    return new ValidationError(
      t('commands.vault.disable.accessLost', {
        name: configName,
        error: error.message,
        cmd: rdcCommand('vault disable --local', configName),
      })
    );
  }
  const refused =
    (error instanceof ConfigServerError && error.status === 403) ||
    (error instanceof RemoteTokenRefreshError && ACCOUNT_LEFT_STORE.has(error.code));
  if (!refused) return undefined;
  return new ValidationError(
    t('commands.vault.disable.accessLost', {
      name: configName,
      error: error.message,
      cmd: rdcCommand('vault disable --local', configName),
    })
  );
}

/**
 * Remove this device's slot secret for the unlinked config, unless another local config names it
 * (F17). A device whose secure storage cannot be used still unlinks: that state is one of the
 * reasons to be here, so it is reported and not raised.
 */
async function removeSlotSecret(storageKeyId: string, configName: string): Promise<void> {
  const { getSecureStorage, SecureStorageUnavailableError } = await import(
    '../utils/secure-storage.js'
  );
  if (await storageKeyInUseElsewhere(storageKeyId, configName)) return;
  try {
    const { deleteSlotSecret } = await import('../services/approval/device-half-store.js');
    await deleteSlotSecret(storageKeyId, getSecureStorage());
  } catch (error) {
    if (!(error instanceof SecureStorageUnavailableError)) throw error;
    outputService.warn(t('commands.vault.disable.localSecretLeft', { error: error.message }));
  }
}

/** What the guard below reads of the adapter. */
type PolicySource = Pick<RemoteConfigAdapter, 'policyContext' | 'cachedPolicyContext'>;

/**
 * Whether what a stored config holds may leave the store without a person: only on bench or on a server of this computer,
 * and not where a policy governs it. `local` reads what this device recorded and needs no server; otherwise the server is
 * asked. A device that recorded nothing, as right after `vault enable`, cannot say that there is no policy: `unrecorded`
 * is the answer then.
 */
async function mayLeaveStore(
  serverUrl: string,
  local: boolean,
  open: () => Promise<PolicySource>,
  unrecorded: boolean
): Promise<boolean> {
  if (!URL.canParse(serverUrl)) return false;
  // A server on this computer may be a self-hosted one that people work on.
  if (!isBenchServer(serverUrl) && !isLoopbackHost(new URL(serverUrl).hostname)) return false;
  const adapter = await open();
  const context = await (local ? adapter.cachedPolicyContext() : adapter.policyContext());
  if (context === undefined) return unrecorded;
  return !context.policy?.org && !context.policy?.team;
}

async function adapterOf(remote: RemoteConfig, configName: string): Promise<RemoteConfigAdapter> {
  const { RemoteConfigAdapter: Adapter } = await import('../adapters/remote-config-adapter.js');
  const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
  const { getSecureStorage } = await import('../utils/secure-storage.js');
  return new Adapter(remote, configName, remoteTokenStorage, getSecureStorage());
}

/**
 * Refuse an agent and a served request the unlink of a stored config. The local copy holds its credentials without the
 * seal of the store, no policy governs it, and it takes any account server.
 */
export async function assertAgentMayUnlink(
  configName: string,
  serverUrl: string,
  local: boolean,
  open: () => Promise<PolicySource>
): Promise<void> {
  if (!isAgentEnvironment() && !currentRequestContext()) return;
  // Bench is known by its name, and login:bench clears away its old configs, of which a device may have no record.
  if (await mayLeaveStore(serverUrl, local, open, isBenchServer(serverUrl))) return;
  const cmd = rdcCommand(local ? 'vault disable --local' : 'vault disable', configName);
  throw personOnlyValue(t('errors.agent.vaultDisable', { name: configName, cmd }));
}

/** Refuses a file that holds no copy to keep: nothing cached, or a copy whose version the load dropped. */
function assertUsableCopy(remote: RemoteConfig, configName: string): void {
  if (isUnusableOldCopy(remote)) {
    throw new ValidationError(
      t('commands.vault.disable.localOldCopy', {
        name: configName,
        cmd: rdcCommand('vault refresh', configName),
      })
    );
  }
  // A pointer with no cache stamp holds no copy of the config: never pulled here, or removed when the account lost its team.
  if (remote.cachedVersion === undefined) {
    throw new ValidationError(
      t('commands.vault.disable.localNoCache', {
        name: configName,
        cmd: rdcCommand('vault enable', configName),
      })
    );
  }
}

/**
 * Refuse an agent and a served request a copy of a machine out of a config that a policy limits: in a config without one
 * the limits would be gone. A config of a test server is judged as for an unlink, by what this device recorded.
 */
export async function assertAgentMayImport(
  source: RdcConfig,
  from: string,
  open: (remote: RemoteConfig) => Promise<PolicySource> = (remote) => adapterOf(remote, from)
): Promise<void> {
  if (!isAgentEnvironment() && !currentRequestContext()) return;
  const { remote } = source;
  if (source.policy === undefined) {
    if (remote === undefined) return;
    if (await mayLeaveStore(remote.apiUrl, true, () => open(remote), false)) return;
  }
  throw personOnlyValue(t('errors.agent.importLimited', { name: from }));
}

/** `vault disable --local`. See the module doc for the contract. */
export async function disableLocal(configName: string, opts: { yes?: boolean }): Promise<void> {
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  const linked = await configFileStorage.load(configName);
  if (!hasRemoteConfig(linked)) {
    throw new ValidationError(t('commands.vault.disable.notEnabled'));
  }
  const remote = linked.remote;
  await assertAgentMayUnlink(configName, remote.apiUrl, true, () => adapterOf(remote, configName));

  assertUsableCopy(remote, configName);
  const version = String(remote.cachedVersion);

  // The cache is opened before the question is asked, so a copy that cannot be read is refused with nothing changed and nothing confirmed.
  try {
    await configFileStorage.loadDecrypted(configName);
  } catch (error) {
    throw new ValidationError(
      t('commands.vault.disable.localUnreadable', {
        name: configName,
        version,
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }

  // askConfirm ends the process on a stdin that is no terminal, with a line that does not say what was being confirmed. The refusal here says it (REDIACC_YES=1 still confirms, as it does for every prompt).
  if (opts.yes !== true && process.stdin.isTTY !== true && process.env.REDIACC_YES !== '1') {
    throw new ValidationError(
      t('commands.vault.disable.localNeedsYes', { name: configName, version })
    );
  }

  const confirmed =
    opts.yes === true ||
    (await askConfirm(
      t('commands.vault.disable.localConfirm', {
        name: configName,
        server: remote.apiUrl,
        version,
        cachedAt: remote.cachedAt ?? '-',
      }),
      false
    ));
  if (!confirmed) {
    outputService.info(t('prompts.cancelled'));
    return;
  }

  const { unsealForLocal, releaseSealKey } = await import('../services/config/seal-recovery.js');
  let released: string | undefined;
  await configFileStorage.update(configName, (cache) => {
    if (!hasRemoteConfig(cache)) {
      throw new ValidationError(t('commands.vault.disable.notEnabled'));
    }
    const unlinked: RdcConfig = { ...cache };
    delete unlinked.remote;
    // Unsealed in the same write (D10); the keyring entry goes once the write has landed.
    const unsealed = unsealForLocal(unlinked);
    released = unsealed.released;
    return unsealed.config;
  });
  await releaseSealKey(configName, released);

  const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
  await remoteTokenStorage.delete(configName);
  await removeSlotSecret(remote.storageKeyId, configName);

  outputService.success(t('commands.vault.disable.localSuccess', { name: configName, version }));
}
