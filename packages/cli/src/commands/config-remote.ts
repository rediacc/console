import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { getSubscriptionServerUrl } from '../services/account/subscription-auth.js';
import { rdcCommand } from '../services/config/config-name.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import type { OutputFormat, RdcConfig, RemoteConfig } from '../types/index.js';
import { hasRemoteConfig } from '../types/index.js';
import { handleError, ValidationError } from '../utils/errors.js';
import { askConfirm } from '../utils/prompt.js';
import type { SecureStorage } from '../utils/secure-storage.js';
import { withSpinner } from '../utils/spinner.js';
import {
  applyHandoff,
  checkEnablePrerequisites,
  requireLoginToken,
  storageKeyInUseElsewhere,
  storeHandoffCredentials,
} from './config-remote-enable.js';
import { runRelayHandoff, tryOpenBrowser } from './config-remote-relay.js';

/** Default output format when parent program is unavailable */
const DEFAULT_OUTPUT_FORMAT: OutputFormat = 'table';

// ─── Enable Flow ───────────────────────────────────────────────────────── (finalizeEnable / applyHandoff / storeHandoffCredentials live in config-remote-enable.ts; the relay transport lives in config-remote-relay.ts.)

async function enableRelay(
  apiUrl: string,
  configName: string,
  opts: { force?: boolean; configId?: string; name?: string } = {}
): Promise<void> {
  // Before any portal link: no login token, or a missing 2FA, refuses here instead of mid-flow in the browser.
  const { token, email } = await checkEnablePrerequisites(apiUrl);
  const payload = await runRelayHandoff(apiUrl, token, email);
  await applyHandoff(payload, configName, opts);

  outputService.success(
    t('commands.vault.enable.success', { name: configName, apiUrl: payload.apiUrl })
  );
}

// ─── Disable Flow ────────────────────────────────────────────────────────

async function disableRemote(configName: string): Promise<void> {
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  const localConfig = await configFileStorage.load(configName);

  if (!hasRemoteConfig(localConfig)) {
    throw new ValidationError(t('commands.vault.disable.notEnabled'));
  }

  const remote = localConfig.remote;

  // Pull latest to get full config
  const { RemoteConfigAdapter } = await import('../adapters/remote-config-adapter.js');
  const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
  const { getSecureStorage } = await import('../utils/secure-storage.js');
  const secureStorage = getSecureStorage();

  const adapter = new RemoteConfigAdapter(remote, configName, remoteTokenStorage, secureStorage);

  // Disable is deliberately SERVER-ONLY: restoring from the offline cache
  // could silently lose another device's newer writes. Reads may cache-serve;
  // a disable may not. The local-only unlink is its own command (`--local`,
  // config-remote-unlink.ts), named here only when the server path is closed
  // for good, never for a server that is merely unreachable.
  let fullConfig: RdcConfig;
  try {
    ({ config: fullConfig } = await adapter.pull());
  } catch (error) {
    const { RemoteUnreachableError } = await import('../adapters/remote-config-adapter.js');
    if (error instanceof RemoteUnreachableError) {
      throw new ValidationError(
        t('commands.vault.disable.serverRequired', { server: remote.apiUrl })
      );
    }
    const { closedServerPath } = await import('./config-remote-unlink.js');
    throw closedServerPath(error, configName, remote) ?? error;
  }

  // Write the full config to the local file without the remote pointer. The pull carries no host-local sections, so they come from the decrypted local copy through the one overlay: saving the pull as is dropped state.repos networkIds, renetPath, the master-password verifier and unknown keys, and wrote a master-password config back in plaintext (F3/F4/F18 sibling, PLAN-config-sync-hardening T3).
  // `defaults.language` comes from the store like the rest of `defaults` (operator ruling D3, all synced): a remote config
  // holds no device-only language, so preferring the local copy here only brought back a stale cached value.
  const { overlayDeviceLocal } = await import('../services/config/remote-cache.js');
  const { unsealForLocal, releaseSealKey } = await import('../services/config/seal-recovery.js');
  let released: string | undefined;
  await configFileStorage.update(configName, (local) => {
    const restored: RdcConfig = overlayDeviceLocal(fullConfig, local);
    delete restored.remote;
    // The config leaves its store: it is unsealed in this same write (D10), and its keyring entry goes once the write has landed.
    const unsealed = unsealForLocal(restored);
    released = unsealed.released;
    return unsealed.config;
  });
  await releaseSealKey(configName, released);

  // Clean up credentials. The slot secret belongs to the (store, user) enrollment, which another local config may
  // share: it goes only when no other config names it (F17 sibling).
  await remoteTokenStorage.delete(configName);
  if (!(await storageKeyInUseElsewhere(remote.storageKeyId, configName))) {
    await secureStorage.delete(remote.storageKeyId);
  }

  outputService.success(t('commands.vault.disable.success', { name: configName }));
}

// ─── Status Flow ─────────────────────────────────────────────────────────

function statusLabel(accessLoss: AccessLoss, connected: boolean): string {
  if (accessLoss === 'key-missing') return 'device-key-missing';
  if (accessLoss === 'rejected') return 'device-cannot-open';
  return connected ? 'connected' : 'error';
}

/** The message for an access loss; a missing key reads as lost only when this device enrolled the config. */
function accessLossKey(accessLoss: 'key-missing' | 'rejected', enrolledHere: boolean) {
  if (accessLoss === 'rejected') return 'commands.vault.status.deviceCannotOpen';
  return enrolledHere
    ? 'commands.vault.status.deviceKeyMissing'
    : 'commands.vault.status.deviceNotEnrolled';
}

type AccessLoss = 'key-missing' | 'rejected' | null;

async function openRemoteAdapter(
  remote: RemoteConfig,
  configName: string,
  secureStorage: SecureStorage
) {
  const { RemoteConfigAdapter } = await import('../adapters/remote-config-adapter.js');
  const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
  return new RemoteConfigAdapter(remote, configName, remoteTokenStorage, secureStorage);
}

async function testRemoteServer(
  remote: RemoteConfig,
  configName: string,
  secureStorage: SecureStorage
): Promise<boolean> {
  try {
    return await (await openRemoteAdapter(remote, configName, secureStorage)).testConnection();
  } catch {
    return false;
  }
}

/** The server's head of this config: one list request, 'unknown' when it cannot be had (status stays a read). */
async function fetchServerHead(
  remote: RemoteConfig,
  configName: string,
  secureStorage: SecureStorage
): Promise<Record<string, unknown>> {
  try {
    const entry = (
      await (await openRemoteAdapter(remote, configName, secureStorage)).listConfigs()
    ).find((candidate) => candidate.configId === remote.configId);
    if (!entry) return { serverVersion: 'unknown' };
    return {
      serverVersion: entry.version,
      serverUpdatedAt: entry.lastModified,
      serverUpdatedBy: entry.updatedBy ?? '-',
    };
  } catch {
    return { serverVersion: 'unknown' };
  }
}

interface RemoteProbe {
  connected: boolean;
  /** null: unknown, the server could not be asked (status stays a read and reports what is known locally). */
  deviceCanOpen: boolean | null;
  accessLoss: AccessLoss;
  head: Record<string, unknown>;
}

async function probeRemote(
  remote: RemoteConfig,
  configName: string,
  secureStorage: SecureStorage
): Promise<RemoteProbe> {
  let connected = false;
  let deviceCanOpen: boolean | null = null;
  let accessLoss: AccessLoss = null;
  try {
    // The same question `enable` asks before it re-enrolls this device; it never prompts or unlocks.
    const { deviceAccessLoss } = await import('./config-remote-reenroll.js');
    accessLoss = await deviceAccessLoss(remote, configName);
    deviceCanOpen = accessLoss === null;
    // Reachability is its own proof: a healthy local key says nothing about the server.
    if (deviceCanOpen) connected = await testRemoteServer(remote, configName, secureStorage);
  } catch {
    // Server unreachable, or an error that says nothing about this device's credentials: fall back to a plain connection test.
    connected = await testRemoteServer(remote, configName, secureStorage);
  }
  // A device that cannot open the store asks the server nothing more; an unreachable server has no head to show.
  let head: Record<string, unknown> = {};
  if (accessLoss === null) {
    head = connected
      ? await fetchServerHead(remote, configName, secureStorage)
      : { serverVersion: 'unknown' };
  }
  return { connected, deviceCanOpen, accessLoss, head };
}

async function showStatus(configName: string, format: OutputFormat): Promise<void> {
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  const config = await configFileStorage.load(configName);

  if (!hasRemoteConfig(config)) {
    outputService.print({ config: configName, status: 'disconnected' }, format);
    return;
  }

  const remote = config.remote;
  // Outside the probe: a device with no usable secure storage is told so, with the remedy, instead of reading "error".
  const { getSecureStorage } = await import('../utils/secure-storage.js');
  const { connected, deviceCanOpen, accessLoss, head } = await probeRemote(
    remote,
    configName,
    getSecureStorage()
  );
  const status = statusLabel(accessLoss, connected);

  outputService.print(
    {
      config: configName,
      status,
      ...(deviceCanOpen === null ? {} : { deviceCanOpen }),
      apiUrl: remote.apiUrl,
      storeId: remote.storeId,
      configId: remote.configId,
      teamId: remote.teamId ?? '-',
      cachedVersion: remote.cachedVersion ?? '-',
      cachedAt: remote.cachedAt ?? '-',
      ...head,
    },
    format
  );
  if (accessLoss !== null && format !== 'json') {
    const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
    const enrolledHere = await remoteTokenStorage.enrolledHere(configName);
    outputService.warn(
      t(accessLossKey(accessLoss, enrolledHere), {
        cmd: rdcCommand('vault enable', configName),
      })
    );
  }
}

// ─── Refresh Flow ────────────────────────────────────────────────────────

async function refreshRemote(configName: string): Promise<void> {
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  const config = await configFileStorage.load(configName);

  if (!hasRemoteConfig(config)) {
    throw new ValidationError(t('commands.vault.refresh.notEnabled'));
  }

  // Clear cached remote config in configService
  configService.setRuntimeConfig(configService.getCurrentName());

  const { RemoteConfigAdapter } = await import('../adapters/remote-config-adapter.js');
  const { remoteTokenStorage } = await import('../adapters/remote-token-storage.js');
  const { getSecureStorage } = await import('../utils/secure-storage.js');

  const adapter = new RemoteConfigAdapter(
    config.remote,
    configName,
    remoteTokenStorage,
    getSecureStorage()
  );

  const { pullOrPurge, writeRemoteCache } = await import('../services/config/remote-cache.js');
  const pulled = await withSpinner(
    t('commands.vault.refresh.pulling'),
    () => pullOrPurge(adapter, configName),
    t('commands.vault.refresh.pulled')
  );
  const { config: pulledConfig, version } = pulled;

  // Refresh is the explicit "take the server copy": it replaces what the local file holds, and names what it replaced.
  const { localEditsAgainst } = await import('../services/config/local-edit-guard.js');
  const replaced = localEditsAgainst(await configFileStorage.loadDecrypted(configName), pulled);
  await writeRemoteCache(configName, pulledConfig, version);
  if (replaced) {
    outputService.warn(
      t('commands.vault.refresh.replacedLocal', {
        config: configName,
        version: String(version),
        changes: replaced,
      })
    );
  }

  outputService.success(t('commands.vault.refresh.success', { version: String(version) }));
}

// ─── Versions and Restore (T16) ─────────────────────────────────────────

/** The active config's remote adapter; refuses a config that is not remote. */
async function activeRemoteAdapter() {
  const adapter = await configService.getActiveRemoteAdapter();
  if (!adapter) throw new ValidationError(t('commands.vault.refresh.notEnabled'));
  return adapter;
}

async function showVersions(
  configName: string,
  format: OutputFormat,
  explain = false
): Promise<void> {
  const adapter = await activeRemoteAdapter();
  const { listRemoteVersions } = await import('../services/config/remote-restore.js');
  const versions = await listRemoteVersions(adapter);
  if (explain && versions.length > 0) {
    const { explainVersions } = await import('../services/config/push-visibility.js');
    const rows = await explainVersions(adapter, versions);
    // A machine-readable run keeps the raw fields (`changes` null, `unreadable` the reason); the
    // localized placeholders are for the table.
    if (format === 'json') {
      outputService.print(rows, format);
      return;
    }
    outputService.print(
      rows.map(({ unreadable, ...row }) => ({
        ...row,
        changes: unreadable
          ? t('commands.vault.versions.explainUnreadable', { reason: unreadable })
          : (row.changes ?? t('commands.vault.versions.explainFirst')),
      })),
      format
    );
    return;
  }
  if (versions.length === 0 && format === DEFAULT_OUTPUT_FORMAT) {
    outputService.info(t('commands.vault.versions.empty', { config: configName }));
    return;
  }
  outputService.print(versions, format);
}

async function restoreVersion(
  configName: string,
  rawVersion: string,
  opts: { yes?: boolean }
): Promise<void> {
  const { parseVersionArgument, restoreRemoteVersion } = await import(
    '../services/config/remote-restore.js'
  );
  const version = parseVersionArgument(rawVersion);
  const adapter = await activeRemoteAdapter();
  const confirm = async (current: number) =>
    opts.yes === true ||
    askConfirm(
      t('commands.vault.restore.confirm', {
        version: String(version),
        config: configName,
        current: String(current),
      }),
      false
    );
  const result = await restoreRemoteVersion(adapter, configName, version, confirm);
  if (!result) {
    outputService.info(t('prompts.cancelled'));
    return;
  }
  outputService.success(
    t('commands.vault.restore.success', {
      restored: String(result.restoredFrom),
      config: configName,
      version: String(result.version),
    })
  );
}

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

/** The finalize options the `enable` flags carry. Exported for its test. */
export function enableOptions(
  options: { force?: boolean; configId?: string; name?: string },
  configName: string
): {
  force: boolean;
  configId?: string;
  name: string;
} {
  return {
    force: Boolean(options.force),
    name: options.name ?? configName,
    ...(options.configId ? { configId: options.configId } : {}),
  };
}

/** A first enable: a machine secret (headless) or the portal relay handoff. */
async function enableFirst(
  configName: string,
  options: {
    apiUrl?: string;
    force?: boolean;
    configId?: string;
    name?: string;
    machineSecret?: string;
  }
): Promise<void> {
  const apiUrl = options.apiUrl ?? getSubscriptionServerUrl();
  const opts = enableOptions(options, configName);
  if (options.machineSecret) {
    const { enableMachineSecret } = await import('./config-remote-machine-secret.js');
    await enableMachineSecret(apiUrl, configName, options.machineSecret, opts);
  } else {
    await enableRelay(apiUrl, configName, opts);
  }
}

/**
 * `enable` on a config that is already linked. It is refused only while this device can still open
 * the config. Once its credentials are gone (the keyring that held the slot secret did not outlive a
 * reboot, the token chain died with no login to renew it, the key was rotated), it enrolls THIS
 * device again against the same store: `disable` needs those same credentials, so it was never a way
 * out. A config the server holds in an envelope older than v5 is re-sealed from this device's cache.
 */
async function enableLinked(
  configName: string,
  remote: RemoteConfig,
  options: { apiUrl?: string; configId?: string; machineSecret?: string; reseal?: boolean }
): Promise<void> {
  const { enrollmentUsable, reenroll } = await import('./config-remote-reenroll.js');
  const { RemoteEnvelopeTooOldError } = await import('../adapters/remote-config-errors.js');
  let usable: boolean;
  try {
    usable = await enrollmentUsable(remote, configName);
  } catch (error) {
    // The server holds an envelope older than v5: the credentials work, and the one way forward is re-sealing this device's cache over it.
    if (!(error instanceof RemoteEnvelopeTooOldError)) throw error;
    const { resealOldEnvelope } = await import('./config-remote-reseal.js');
    await resealOldEnvelope(configName, remote, error, { reseal: options.reseal });
    return;
  }
  if (usable) {
    throw new ValidationError(
      t('commands.vault.enable.alreadyEnabled', {
        name: configName,
        cmd: rdcCommand('vault disable', configName),
      })
    );
  }
  await reenroll(configName, remote, {
    machineSecret: options.machineSecret,
    apiUrl: options.apiUrl,
    configId: options.configId,
  });
}

/** `rdc vault enable|disable|status|versions|restore|refresh|rotate-key`: the encrypted config store synced through the account server. */
export function registerVaultCommands(program: Command): void {
  const vault = program
    .command('vault')
    .summary(t('commands.vault.descriptionShort'))
    .description(t('commands.vault.description'));

  // vault enable
  vault
    .command('enable')
    .summary(t('commands.vault.enable.descriptionShort'))
    .description(t('commands.vault.enable.description'))
    .option('--machine-secret <id>', t('commands.vault.enable.optionMachineSecret'))
    .option('--api-url <url>', t('commands.vault.enable.optionApiUrl'))
    .option('--force', t('commands.vault.enable.optionForce'))
    .option('--reseal', t('commands.vault.enable.optionReseal'))
    .option('--config-id <id>', t('commands.vault.enable.optionConfigId'))
    .option('--name <name>', t('commands.vault.enable.optionName'))
    .action(async (options) => {
      try {
        // The machine secret's scope names the config; a second selector could only disagree with it.
        if (options.machineSecret && options.configId) {
          throw new ValidationError(t('commands.vault.enable.machineSecretConfigIdConflict'));
        }
        const configName = configService.getEffectiveConfigName();
        const { configFileStorage } = await import('../adapters/config-file-storage.js');
        const config = await configFileStorage.load(configName);

        // Before any portal link or secret prompt: an enrollment ends by storing this device's slot secret, so a device with nowhere to keep it is refused here and not after the browser ceremony.
        const { getSecureStorage } = await import('../utils/secure-storage.js');
        getSecureStorage();

        if (hasRemoteConfig(config)) {
          await enableLinked(configName, config.remote, options);
          return;
        }

        await enableFirst(configName, options);
      } catch (error) {
        handleError(error);
      }
    });

  // vault disable
  vault
    .command('disable')
    .summary(t('commands.vault.disable.descriptionShort'))
    .description(t('commands.vault.disable.description'))
    .option('--local', t('commands.vault.disable.optionLocal'))
    .option('-y, --yes', t('options.yes'))
    .action(async (options: { local?: boolean; yes?: boolean }) => {
      try {
        const configName = configService.getEffectiveConfigName();
        if (options.local) {
          const { disableLocal } = await import('./config-remote-unlink.js');
          await disableLocal(configName, { yes: options.yes });
          return;
        }
        await disableRemote(configName);
      } catch (error) {
        handleError(error);
      }
    });

  // vault status
  vault
    .command('status')
    .summary(t('commands.vault.status.descriptionShort'))
    .description(t('commands.vault.status.description'))
    .action(async () => {
      try {
        const configName = configService.getEffectiveConfigName();
        const format = (program.opts().output ?? DEFAULT_OUTPUT_FORMAT) as OutputFormat;
        await showStatus(configName, format);
      } catch (error) {
        handleError(error);
      }
    });

  // vault versions
  vault
    .command('versions')
    .summary(t('commands.vault.versions.descriptionShort'))
    .description(t('commands.vault.versions.description'))
    .option('--explain', t('commands.vault.versions.optionExplain'))
    .action(async (options: { explain?: boolean }) => {
      try {
        const configName = configService.getEffectiveConfigName();
        const format = (program.opts().output ?? DEFAULT_OUTPUT_FORMAT) as OutputFormat;
        await showVersions(configName, format, options.explain === true);
      } catch (error) {
        handleError(error);
      }
    });

  // vault restore
  vault
    .command('restore')
    .summary(t('commands.vault.restore.descriptionShort'))
    .description(t('commands.vault.restore.description'))
    .argument('<version>', t('commands.vault.restore.argVersion'))
    .option('-y, --yes', t('options.yes'))
    .action(async (version: string, options: { yes?: boolean }) => {
      try {
        const configName = configService.getEffectiveConfigName();
        await restoreVersion(configName, version, options);
      } catch (error) {
        handleError(error);
      }
    });

  // vault refresh
  vault
    .command('refresh')
    .summary(t('commands.vault.refresh.descriptionShort'))
    .description(t('commands.vault.refresh.description'))
    .action(async () => {
      try {
        const configName = configService.getEffectiveConfigName();
        await refreshRemote(configName);
      } catch (error) {
        handleError(error);
      }
    });

  // vault rotate-key, destructive, org-wide (Q3): it rotates the ORGANIZATION's key, not this device's link.
  vault
    .command('rotate-key')
    .summary(t('commands.vault.rotateKey.descriptionShort'))
    .description(t('commands.vault.rotateKey.description'))
    .option('--api-url <url>', t('commands.vault.rotateKey.optionApiUrl'))
    .action(async (options: { apiUrl?: string }) => {
      try {
        const configName = configService.getEffectiveConfigName();
        const apiUrl = options.apiUrl ?? getSubscriptionServerUrl();
        await rotateCek(configName, apiUrl);
      } catch (error) {
        handleError(error);
      }
    });
}
