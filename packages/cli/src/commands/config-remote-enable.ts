/**
 * Enable/seed flow for `vault enable` (split from config-remote.ts;
 * the one transport, the server relay, lives in config-remote-relay.ts).
 *
 * Validate the enrollment by pulling, seed a fresh store, and turn the local
 * file into a full-content cache (D1/D5):
 *
 * - 404 → a fresh store ONLY when the store lists no config this token can see:
 *   push the local config at version 0 (server inserts at v1), pull it back as
 *   round-trip proof, then write the cache. A 404 beside a non-empty list is an
 *   enroll that addressed nothing visible (bench 2026-10-28: a token whose
 *   enroll could not see the org-wide config seeded a second one beside it), so
 *   it attaches to the single visible config the handoff did not name, and
 *   refuses otherwise; a headless enable never seeds there. Only an operator's
 *   interactive "create new" pick seeds beside listed configs.
 * - pull succeeds but the store's synced content differs from non-empty local
 *   synced content → confirm before replacing it (`--force` skips; non-TTY
 *   aborts naming --force).
 * - that store copy is still empty and local content is not → offer to upload the local config into it
 *   (config-remote-upload.ts).
 * - any other error → abort with the local file untouched (the cache write is
 *   the LAST step).
 */

import { deviceHalfSlotValue } from '../adapters/remote-config-adapter.js';
import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import {
  getSubscriptionTokenState,
  normalizeServerUrl,
} from '../services/account/subscription-auth.js';
import {
  deleteSlotSecret,
  deviceHalfOf,
  storeStepKey,
} from '../services/approval/device-half-store.js';
import { rdcCommand } from '../services/config/config-name.js';
import { outputService } from '../services/core/output.js';
import { type RdcConfig, type RemoteConfig } from '../types/index.js';
import { ValidationError } from '../utils/errors.js';
import { askConfirm } from '../utils/prompt.js';
import type { SecureStorage } from '../utils/secure-storage.js';
import { nextPreEnableBackupName, writePreEnableBackup } from './config-remote-backup.js';
import { addressAndPull, type PendingRemoteConfig } from './config-remote-enable-address.js';
import {
  canonicalJson,
  countResources,
  PREFERENCE_SECTIONS,
  syncedContent,
} from './config-remote-enable-content.js';
import { type DeviceCredentials, handoffStepKeyOf } from './config-remote-handoff.js';
import { uploadIntoEmpty } from './config-remote-upload.js';

export { type PendingRemoteConfig, seed } from './config-remote-enable-address.js';

/** GET /configs/enable-requirements (api-token auth, subscription:read) for the token's own user. */
export interface EnableRequirements {
  email: string;
  totpEnabled: boolean;
  configServiceAvailable: boolean;
}

/**
 * This config's login token when it belongs to `apiUrl`. The relay binds the handoff to the token's user, so
 * without one there is nothing to bind to and enable refuses (operator ruling D1, 2026-09-25).
 */
export function requireLoginToken(apiUrl: string): string {
  const state = getSubscriptionTokenState();
  if (
    state.kind !== 'ready' ||
    normalizeServerUrl(state.serverUrl) !== normalizeServerUrl(apiUrl)
  ) {
    throw new ValidationError(
      t('commands.vault.enable.loginRequired', {
        apiUrl: normalizeServerUrl(apiUrl),
        cmd: rdcCommand('auth login'),
      })
    );
  }
  return state.token.token;
}

/**
 * The prerequisites the portal page enforces, read with the login token.
 * Null when the server cannot answer (an older server without the route, a revoked token): the CLI then only states the prerequisites.
 */
async function fetchEnableRequirements(
  apiUrl: string,
  token: string
): Promise<EnableRequirements | null> {
  try {
    return await accountServerFetch<EnableRequirements>(
      '/account/api/v1/configs/enable-requirements',
      { serverUrl: apiUrl, token }
    );
  } catch {
    return null;
  }
}

/** What the relay needs once the prerequisites pass: the login token, and the approving account when the server named it. */
export interface EnablePrerequisites {
  token: string;
  email?: string;
}

/**
 * Pre-flight for the relay enable: runs BEFORE any portal link is printed or opened.
 * No login token for `apiUrl` refuses with `loginRequired`. With one, the 2FA and server-availability
 * requirements are checked and a missing one refuses with the exact portal step; a server that cannot answer
 * gets the requirements stated instead. The page itself asks for the recently verified session.
 */
export async function checkEnablePrerequisites(apiUrl: string): Promise<EnablePrerequisites> {
  const token = requireLoginToken(apiUrl);
  const base = normalizeServerUrl(apiUrl);
  const settingsUrl = `${base}/account/settings`;
  const reqs = await fetchEnableRequirements(apiUrl, token);

  if (reqs) {
    const missing: string[] = [];
    if (!reqs.configServiceAvailable) {
      missing.push(t('commands.vault.enable.prereqUnavailable', { apiUrl: base }));
    }
    if (!reqs.totpEnabled) {
      missing.push(t('commands.vault.enable.prereqTotpMissing', { url: settingsUrl }));
    }
    if (missing.length > 0) {
      throw new ValidationError(
        [
          t('commands.vault.enable.prereqMissing', { email: reqs.email }),
          ...missing.map((line) => `  - ${line}`),
          t('commands.vault.enable.prereqRetry', {
            cmd: rdcCommand('vault enable'),
          }),
        ].join('\n')
      );
    }
    outputService.info(t('commands.vault.enable.prereqChecked', { email: reqs.email }));
    outputService.info(`  - ${t('commands.vault.enable.prereqElevated')}`);
    outputService.info('');
    return { token, email: reqs.email };
  }

  outputService.info(t('commands.vault.enable.prereqHeader'));
  outputService.info(
    `  - ${t('commands.vault.enable.prereqSignedIn', { url: `${base}/account/login` })}`
  );
  outputService.info(`  - ${t('commands.vault.enable.prereqTotp', { url: settingsUrl })}`);
  outputService.info(`  - ${t('commands.vault.enable.prereqElevated')}`);
  outputService.info('');
  return { token };
}

/**
 * The keyring value of an enrollment. A split handoff names its device half in `device_half`: the
 * keyring keeps that half, tagged as a device half (deviceHalfSlotValue), and never `passkey_secret`,
 * so the key opens only once a PRF half refreshed on the approve page joins it. An unsplit handoff
 * carries no `device_half`, and the keyring keeps its whole slot secret, `passkey_secret`. An empty
 * device half is refused before anything is stored.
 */
export function keyringValueOf(payload: DeviceCredentials): string {
  if (payload.device_half === undefined) return payload.passkey_secret;
  if (payload.device_half === '') {
    throw new ValidationError(
      t('commands.vault.enable.handoffUnreadable', { cmd: rdcCommand('vault enable') })
    );
  }
  return deviceHalfSlotValue(payload.device_half);
}

/**
 * Cache the step key a split handoff carries beside its device half (services/approval/device-half-store.ts), so the
 * device can raise its first tap before it holds a PRF half. A handoff with no step key, or an unsplit one, stores
 * nothing. Called once the slot is written; the key bytes are zeroed after.
 */
export async function storeHandoffStepKey(
  storage: SecureStorage,
  payload: DeviceCredentials
): Promise<void> {
  const stepKey = handoffStepKeyOf(payload);
  if (!stepKey) return;
  const device = deviceHalfOf(keyringValueOf(payload));
  try {
    if (device) await storeStepKey(storage, payload.storageKeyId, device, stepKey);
  } finally {
    stepKey.key.fill(0);
    device?.fill(0);
  }
}

export async function storeHandoffCredentials(
  payload: DeviceCredentials,
  configName: string
): Promise<PendingRemoteConfig> {
  const keyringValue = keyringValueOf(payload);
  const { getSecureStorage } = await import('../utils/secure-storage.js');
  const secureStorage = getSecureStorage();
  await secureStorage.set(payload.storageKeyId, keyringValue);
  await storeHandoffStepKey(secureStorage, payload);

  const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
  await remoteTokenStorage.set(configName, {
    token: payload.token,
    wrappedCek: payload.wrappedCek,
  });
  // Proof that this device enrolled the config: a later missing-key message tells a lost key from a config copied here. Best effort, since the enrollment itself succeeded.
  await remoteTokenStorage.recordEnrollment(configName).catch(() => {});

  return {
    apiUrl: payload.apiUrl,
    storeId: payload.storeId,
    // Absent for a fresh store; finalizeEnable mints it from the local
    // config's id (this function never loads the config file).
    configId: payload.configId,
    storageKeyId: payload.storageKeyId,
    teamId: payload.teamId,
  };
}

/**
 * True when a local config other than `configName` points at `storageKeyId`. The id names the
 * (store, user) enrollment, not one local config, so two local configs enrolled to the same store by
 * the same member share one slot secret (F17). A config file that cannot be read counts as a user:
 * a leftover keyring entry costs nothing, a deleted one locks that config out.
 */
export async function storageKeyInUseElsewhere(
  storageKeyId: string,
  configName: string
): Promise<boolean> {
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  for (const name of await configFileStorage.list()) {
    if (name === configName) continue;
    try {
      const other = await configFileStorage.load(name);
      if (other.remote?.storageKeyId === storageKeyId) return true;
    } catch {
      return true;
    }
  }
  return false;
}

/**
 * Best-effort removal of stored handoff credentials after a failed enable. The slot secret goes only
 * when this enable wrote it (it was absent before) and no other local config uses it (F17): a failed
 * enable of a second local config for the same store must not lock the first one out.
 */
async function cleanupHandoffCredentials(
  storageKeyId: string,
  configName: string,
  secretExisted: boolean
): Promise<void> {
  const { getSecureStorage } = await import('../utils/secure-storage.js');
  const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
  const inUse =
    secretExisted || (await storageKeyInUseElsewhere(storageKeyId, configName).catch(() => true));
  if (!inUse) {
    await deleteSlotSecret(storageKeyId, getSecureStorage()).catch(() => {});
  }
  await remoteTokenStorage.delete(configName).catch(() => {});
}

function localContentWouldBeReplaced(local: RdcConfig, pulled: RdcConfig): boolean {
  const mine = syncedContent(local);
  const hasContent = Object.keys(mine).some((key) => !PREFERENCE_SECTIONS.has(key));
  return hasContent && canonicalJson(mine) !== canonicalJson(syncedContent(pulled));
}

/**
 * Existing-store enroll would replace differing local content: confirm, or
 * abort naming --force. askConfirm exits the process on a non-TTY stdin, so
 * the TTY check happens here (REDIACC_YES=1 still auto-confirms).
 */
async function confirmOverwrite(
  configName: string,
  counts: { machines: number; repos: number },
  backupPath: string
): Promise<void> {
  const aborted = new ValidationError(
    t('commands.vault.enable.overwriteAborted', { config: configName })
  );
  if (process.stdin.isTTY !== true && process.env.REDIACC_YES !== '1') {
    throw aborted;
  }
  const confirmed = await askConfirm(
    t('commands.vault.enable.overwriteConfirm', {
      config: configName,
      machines: String(counts.machines),
      repos: String(counts.repos),
      backupPath,
    }),
    false
  );
  if (!confirmed) throw aborted;
}

/** See the module doc for the three-way contract this enforces. */
export async function finalizeEnable(
  remote: PendingRemoteConfig,
  configName: string,
  opts: { force?: boolean; uploadLocal?: boolean; configId?: string; name?: string } = {}
): Promise<void> {
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  const local = await configFileStorage.loadDecrypted(configName);
  if (local.policy !== undefined) {
    const { assertAgentKeepsPolicy } = await import('../services/config/field-gate.js');
    assertAgentKeepsPolicy(local);
  }

  const { RemoteConfigAdapter } = await import('../adapters/remote-config-adapter.js');
  const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
  const { getSecureStorage } = await import('../utils/secure-storage.js');
  const buildAdapter = (p: RemoteConfig) =>
    new RemoteConfigAdapter(p, configName, remoteTokenStorage, getSecureStorage());

  const { pointer, target, pulled, seeded } = await addressAndPull(
    remote,
    local,
    opts,
    buildAdapter
  );

  const counts = countResources(local);
  const configPath = configFileStorage.getConfigPath(configName);
  const startedAt = new Date();
  const mustAsk = !seeded && !opts.force && localContentWouldBeReplaced(local, pulled.config);
  const uploaded = mustAsk
    ? await uploadIntoEmpty({
        ...{ adapter: buildAdapter(pointer), pointer, pulled, local, configName, configPath },
        ...{ startedAt, uploadLocal: opts.uploadLocal === true },
      })
    : null;
  if (mustAsk && !uploaded) {
    await confirmOverwrite(
      configName,
      counts,
      await nextPreEnableBackupName(configPath, startedAt)
    );
  }

  // The generic `.bak` the save below writes is last-save-wins, so a second enable would replace the only record of the config as it stood before the first: keep a copy no later save touches.
  const preEnableCopy = uploaded
    ? uploaded.backup
    : await writePreEnableBackup(configPath, startedAt);

  const current = uploaded?.pulled ?? pulled;
  // The pointer file write IS the cache write: full server content, host-local sections (encryption mode included) preserved from the pre-enable config.
  const { mergeRemoteIntoCache } = await import('../services/config/remote-cache.js');
  const cached = mergeRemoteIntoCache(
    { ...local, remote: pointer },
    current.config,
    current.version
  );
  // An attached config takes the store entry's identity: the local id and remote.configId name the same config.
  if (target) cached.id = target.configId;
  await configFileStorage.save(cached, configName);
  if (preEnableCopy) {
    outputService.info(t('commands.vault.enable.backupKept', { backupPath: preEnableCopy }));
  }
}

/**
 * Store-and-finalize for a first enrollment, relay handoff or machine secret alike. On any
 * finalize failure the stored credentials are removed so a retry starts clean. Exported for the
 * seed tests.
 */
export async function applyHandoff(
  payload: DeviceCredentials,
  configName: string,
  opts: { force?: boolean; uploadLocal?: boolean; configId?: string; name?: string }
): Promise<void> {
  const { getSecureStorage } = await import('../utils/secure-storage.js');
  const secretExisted = (await getSecureStorage().get(payload.storageKeyId)) !== null;
  const remote = await storeHandoffCredentials(payload, configName);
  try {
    await finalizeEnable(remote, configName, opts);
  } catch (error) {
    await cleanupHandoffCredentials(payload.storageKeyId, configName, secretExisted);
    throw error;
  }
}
