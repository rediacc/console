import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { hasRemoteConfig, type RemoteConfig } from '../types/index.js';
import { ValidationError } from '../utils/errors.js';
import { askConfirm } from '../utils/prompt.js';
import { withSpinner } from '../utils/spinner.js';
import { requireLoginToken, storeHandoffCredentials } from './config-remote-enable.js';
import { runRelayHandoff, tryOpenBrowser } from './config-remote-relay.js';

// ─── CEK Rotation ────────────────────────────────────────────────────────

/**
 * Rotate the org-wide config encryption key.
 *
 * The rotation itself CANNOT run headlessly. It re-encrypts every config in the
 * organization, so the server gates it behind a 2FA-backed, freshly
 * re-authenticated (elevated) portal session, and the CLI holds config tokens,
 * never a portal session. So this command drives the browser, exactly as
 * `vault enable` already does for the other session-gated config steps.
 *
 * Two browser trips, and both are load-bearing:
 *   1. The wizard, which performs the rotation.
 *   2. The credential handoff over the server relay (config-remote-relay.ts),
 *      because the rotation deliberately revokes this device's wrapped CEK.
 *      Without step 2 the local config still holds the OLD key and every
 *      subsequent pull would fail to decrypt.
 */
/** How long `vault rotate-key` waits for the browser wizard, and how often it asks the server. */
const ROTATION_WAIT_MS = 30 * 60 * 1000;
const ROTATION_POLL_MS = 5000;

/**
 * Poll the store's CEK generation until it passes `before`: true once the rotation is done, false when the wait
 * runs out with nothing rotated. Exported for its test.
 */
export async function waitForGeneration(
  read: () => Promise<number | undefined>,
  before: number,
  options: { timeoutMs?: number; intervalMs?: number; sleep?: (ms: number) => Promise<void> } = {}
): Promise<boolean> {
  const timeoutMs = options.timeoutMs ?? ROTATION_WAIT_MS;
  const intervalMs = options.intervalMs ?? ROTATION_POLL_MS;
  const sleep = options.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  for (let waited = 0; waited < timeoutMs; waited += intervalMs) {
    await sleep(intervalMs);
    if (((await read()) ?? 0) > before) return true;
  }
  return false;
}

export async function rotateCek(configName: string, apiUrl: string): Promise<void> {
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  const config = await configFileStorage.load(configName);

  if (!hasRemoteConfig(config)) {
    throw new ValidationError(t('commands.vault.rotateKey.notEnabled', { name: configName }));
  }
  // The re-link in step 2 needs the login token; refuse before the rotation, not after it revoked this device.
  const loginToken = requireLoginToken(apiUrl);

  outputService.warn(t('commands.vault.rotateKey.warning'));
  const confirmed = await askConfirm(t('commands.vault.rotateKey.confirm'), false);
  if (!confirmed) {
    outputService.info(t('commands.vault.rotateKey.cancelled'));
    return;
  }

  // THE SERVER SAYS WHEN THE ROTATION IS DONE, not the user. This used to ask "Did the browser report the rotation as complete?", and both wrong answers lied: a yes before the rotation re-linked the old key and printed "now encrypted under the new key"; a no after it printed "nothing changed" to a device whose key was already stale (operator, 2026-09-26).
  const { RemoteConfigAdapter } = await import('../adapters/remote-config-adapter.js');
  const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
  const { getSecureStorage } = await import('../utils/secure-storage.js');
  const current = new RemoteConfigAdapter(
    config.remote,
    configName,
    remoteTokenStorage,
    getSecureStorage()
  );
  const before = (await current.storeGeneration()) ?? 0;

  const wizardUrl = `${apiUrl}/account/config-storage/rotate-key`;
  outputService.info(t('commands.vault.rotateKey.openWizard'));
  outputService.info(`  ${wizardUrl}`);
  outputService.info('');
  await tryOpenBrowser(wizardUrl);

  const rotated = await withSpinner(
    t('commands.vault.rotateKey.waiting'),
    () => waitForGeneration(() => current.storeGeneration(), before),
    t('commands.vault.rotateKey.detected')
  );
  if (!rotated) {
    throw new ValidationError(t('commands.vault.rotateKey.timedOut'));
  }

  // The rotation revoked this device's key. Re-acquire it over the same relay `vault enable` uses; the pointer file is already correct, so only the stored token + wrapped CEK are replaced.
  outputService.info(t('commands.vault.rotateKey.resync'));
  const payload = await runRelayHandoff(apiUrl, loginToken, undefined);
  const stored = await storeHandoffCredentials(payload, configName);
  // The pointer file is already correct; a re-handoff may omit configId, so fall back to the enrolled pointer's.
  const remote: RemoteConfig = {
    ...stored,
    configId: stored.configId ?? config.remote.configId,
  };

  // Prove the new key actually decrypts the freshly rotated blob before declaring success, a silent stale key is the whole failure mode here.
  const adapter = new RemoteConfigAdapter(
    remote,
    configName,
    remoteTokenStorage,
    getSecureStorage()
  );
  const { config: verifiedConfig, version } = await withSpinner(
    t('commands.vault.rotateKey.verifying'),
    () => adapter.pull(),
    t('commands.vault.rotateKey.verified')
  );

  // The rotation rewrote every blob server-side; the offline cache must follow, or a later offline read would serve pre-rotation content.
  const { writeRemoteCache } = await import('../services/config/remote-cache.js');
  await writeRemoteCache(configName, verifiedConfig, version);

  outputService.success(
    t('commands.vault.rotateKey.success', { name: configName, version: String(version) })
  );
}

// ─── Command Registration ────────────────────────────────────────────────
