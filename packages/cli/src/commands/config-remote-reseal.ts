/**
 * The re-seal of a config the server holds in an envelope older than v5 (`vault enable` on a
 * linked config whose pull fails with RemoteEnvelopeTooOldError).
 *
 * Envelope v5 is a clean break (PLAN-config-unlock-security Design E5): no client opens an older
 * envelope and none is migrated in code. A stored older copy is moved by hand, from a device whose
 * local cache still holds it in plaintext:
 *
 * - The cache's stamp (`remote.cachedVersion`) must equal the version the server holds. A cache at
 *   any other version is refused naming both versions, and one with no stamp (a purged cache) is
 *   refused naming the stored version beside `-`: the server's copy is not the one this device
 *   holds, and pushing over it would lose a newer edit.
 * - The push is compare-and-swap on that version: it is sent as the next version, and the server
 *   refuses it with a version conflict when another push landed first.
 * - It asks first. A non-interactive run aborts unless `--reseal` (or REDIACC_YES=1) confirms, the
 *   way `--force` confirms an overwrite.
 * - The re-sealed copy is pulled back as proof and written through the one cache writer. Config
 *   content is never printed, only versions.
 */

import type { RemoteEnvelopeTooOldError } from '../adapters/remote-config-errors.js';
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import type { RemoteConfig } from '../types/index.js';
import { ValidationError } from '../utils/errors.js';
import { askConfirm } from '../utils/prompt.js';

/** Refuse a cache that is not the copy the server holds. */
function assertSameVersion(
  configName: string,
  cachedVersion: number | undefined,
  storedVersion: number
): void {
  if (cachedVersion === storedVersion) return;
  throw new ValidationError(
    t('commands.vault.enable.resealVersionGap', {
      name: configName,
      stored: String(storedVersion),
      cached: cachedVersion === undefined ? '-' : String(cachedVersion),
    })
  );
}

/** Confirm the re-seal, or abort naming --reseal. askConfirm exits on a non-TTY stdin, so the TTY check comes first. */
async function confirmReseal(configName: string, version: number, confirmed: boolean) {
  if (confirmed || process.env.REDIACC_YES === '1') return;
  const aborted = new ValidationError(
    t('commands.vault.enable.resealAborted', { name: configName })
  );
  if (process.stdin.isTTY !== true) throw aborted;
  const yes = await askConfirm(
    t('commands.vault.enable.resealConfirm', { name: configName, version: String(version) }),
    false
  );
  if (!yes) throw aborted;
}

/**
 * Re-seal this device's cached copy of `configName` as envelope v5 and push it over the older
 * envelope the server holds. See the module doc for the contract. Returns the version now stored.
 */
export async function resealOldEnvelope(
  configName: string,
  linked: RemoteConfig,
  refusal: RemoteEnvelopeTooOldError,
  options: { reseal?: boolean }
): Promise<number> {
  const { storedVersion } = refusal;
  assertSameVersion(configName, linked.cachedVersion, storedVersion);
  await confirmReseal(configName, storedVersion, options.reseal === true);
  // Said after the confirmation, so a declined or aborted run never announces a push.
  outputService.info(
    t('commands.vault.enable.resealing', {
      name: configName,
      envelope: String(refusal.envelopeVersion),
      version: String(storedVersion),
    })
  );

  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  const local = await configFileStorage.loadDecrypted(configName);
  // The stamp read above came from the same file; a write in between would make the push a guess.
  assertSameVersion(configName, local.remote?.cachedVersion, storedVersion);

  const { RemoteConfigAdapter } = await import('../adapters/remote-config-adapter.js');
  const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
  const { getSecureStorage } = await import('../utils/secure-storage.js');
  const adapter = new RemoteConfigAdapter(
    linked,
    configName,
    remoteTokenStorage,
    getSecureStorage()
  );

  // Compare-and-swap: pushed as storedVersion + 1, so a push that landed since the pull is a version conflict, never overwritten.
  await adapter.push(local, storedVersion);
  const pulled = await adapter.pull();

  const { writeRemoteCache } = await import('../services/config/remote-cache.js');
  await writeRemoteCache(configName, pulled.config, pulled.version);

  outputService.success(
    t('commands.vault.enable.resealSuccess', {
      name: configName,
      version: String(pulled.version),
    })
  );
  return pulled.version;
}
