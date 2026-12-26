/**
 * Key-loss recovery and unsealing of a sealed config (PLAN-config-sealed-local.md D7, D10).
 *
 * - `recoverSealKey` is the handler the storage layer calls when the keyring key of a sealed config is
 *   gone: it pulls the config from its store, writes the cache from an at-rest view with every sealed leaf
 *   dropped (no sealed pointer is device-local, so the pull restores them all), seals under a new key,
 *   deletes the old entry, and prints one notice. A stacked config keeps its password and kdf salt. When
 *   the store cannot be reached the secret read fails with `keyLostOffline`, while public reads keep
 *   serving from the stubs. A slot secret that is gone too surfaces its own re-enroll error from the pull.
 * - `unsealForLocal` and `releaseSealKey` turn a config that leaves its store (disable, unlink) back into
 *   a local one: plaintext, or `master-password` when a password is stacked, with the keyring entry deleted
 *   and one notice printed.
 */

import { configFileStorage } from '../../adapters/config-file-storage.js';
import { dropKey, type SealKeyLostError } from '../../adapters/config-seal-key.js';
import { t } from '../../i18n/index.js';
import type { RdcConfig } from '../../types/index.js';
import { hasRemoteConfig } from '../../types/index.js';
import { ValidationError } from '../../utils/errors.js';
import { hasApiTokenSealedUnder } from '../account/subscription-auth.js';
import { outputService } from '../core/output.js';
import { pullOrPurge, writeRemoteCache } from './remote-cache.js';

/** Config names whose recovery notice was already printed by this process. */
const noticed = new Set<string>();

/** Forget which recoveries were announced (tests). */
export function resetSealRecoveryNotices(): void {
  noticed.clear();
}

/** The D7 handler: re-pull `name` and seal it under a new key. Throws when it cannot. */
export async function recoverSealKey(name: string, error: SealKeyLostError): Promise<void> {
  const config = await configFileStorage.load(name);
  if (!hasRemoteConfig(config)) {
    throw new ValidationError(t('errors.sealKeyLost', { name }));
  }

  const { RemoteConfigAdapter, RemoteUnreachableError } = await import(
    '../../adapters/remote-config-adapter.js'
  );
  const { remoteTokenStorage } = await import('../../adapters/remote-token-storage.js');
  const { getSecureStorage } = await import('../../utils/secure-storage.js');
  const adapter = new RemoteConfigAdapter(
    config.remote,
    name,
    remoteTokenStorage,
    getSecureStorage()
  );

  let pulled: Awaited<ReturnType<typeof pullOrPurge>>;
  try {
    pulled = await pullOrPurge(adapter, name);
  } catch (pullError) {
    if (pullError instanceof RemoteUnreachableError) {
      throw new ValidationError(t('commands.config.seal.keyLostOffline', { name }));
    }
    throw pullError;
  }
  await writeRemoteCache(name, pulled.config, pulled.version, undefined, { discardSealed: true });

  if (noticed.has(name)) return;
  noticed.add(name);
  outputService.warn(t('commands.config.seal.keyLostResealed', { name }));
  if (hasApiTokenSealedUnder(name, error.keyringId)) {
    outputService.warn(t('commands.config.seal.keyLostApiToken'));
  }
}

/** Install the recovery on the shared config storage. */
export function registerSealRecovery(): void {
  configFileStorage.setSealKeyLostHandler(recoverSealKey);
}

/**
 * `config` as a config that no longer lives in a store: `keyring` becomes `plaintext`,
 * `keyring+master-password` becomes `master-password`. `released` is the keyring entry the write must
 * delete once it has landed (`releaseSealKey`). A config with no keyring part is returned unchanged.
 */
export function unsealForLocal(config: RdcConfig): { config: RdcConfig; released?: string } {
  const encryption = config.encryption;
  const released = encryption?.keyringId;
  if (!encryption || !released) return { config };
  const next = { ...encryption };
  delete next.keyringId;
  if (next.mode === 'keyring+master-password') next.mode = 'master-password';
  else if (next.mode === 'keyring') {
    next.mode = 'plaintext';
    delete next.kdf;
  }
  return { config: { ...config, encryption: next }, released };
}

/** Delete the keyring entry an unsealing write released, and say so. A no-op when nothing was sealed. */
export async function releaseSealKey(name: string, keyringId: string | undefined): Promise<void> {
  if (!keyringId) return;
  await dropKey(keyringId).catch(() => undefined);
  outputService.info(t('commands.config.seal.unsealedOnDisable', { name }));
}
