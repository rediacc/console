/**
 * The config storage a `--proxy` run's slice is cut from and its write intents are saved to: the
 * active config's remote pointer, through the same RemoteConfigAdapter every other read and write
 * of a remote config goes through. A pull reads the content-key wrap the adapter recorded in the
 * token file's sync record (remote-token-storage.ts), so the content key is unwrapped here, under
 * this device's CEK, and never leaves this process.
 *
 * The slice is cut from the config this device points at. The executor runs the command against the
 * config the session's grant picks for the caller's team (serve/container-config.ts `pickConfig`)
 * and refuses a slice cut for another one, so a pointer at a different config fails loudly there.
 */

import type { RemoteConfigAdapter } from '../../adapters/remote-config-adapter.js';
import type { RdcConfig, RemoteConfig } from '../../types/index.js';
import { rdcCommand } from '../config/config-name.js';
import type { SlicePushResult, SliceStore } from './proxy-slice.js';

/** The active config's remote pointer and its adapter. */
export interface ActiveRemote {
  name: string;
  remote: RemoteConfig;
  adapter: RemoteConfigAdapter;
}

/**
 * The active config's remote pointer, read from the local config POINTER only (the config itself
 * is not pulled here), with an adapter over it.
 */
export async function openActiveRemote(): Promise<ActiveRemote> {
  const { configFileStorage } = await import('../../adapters/config-file-storage.js');
  const { configService } = await import('../config/config-resources.js');
  const { hasRemoteConfig } = await import('../../types/index.js');
  const name = configService.getEffectiveConfigName();
  const config = await configFileStorage.load(name);
  if (!hasRemoteConfig(config)) {
    throw new Error(
      `This executor runs in a container, and it opens your config only through keys cut from config storage. ` +
        `Config "${name}" is not in config storage yet: run "${rdcCommand('vault enable', name)}", then retry.`
    );
  }
  const { RemoteConfigAdapter } = await import('../../adapters/remote-config-adapter.js');
  const { remoteTokenStorage } = await import('../../adapters/remote-token-storage.js');
  const { getSecureStorage } = await import('../../utils/secure-storage.js');
  const adapter = new RemoteConfigAdapter(
    config.remote,
    name,
    remoteTokenStorage,
    getSecureStorage()
  );
  return { name, remote: config.remote, adapter };
}

/** The slice store of the active config. */
export async function activeSliceStore(): Promise<SliceStore> {
  const { name, remote, adapter } = await openActiveRemote();
  const { remoteTokenStorage } = await import('../../adapters/remote-token-storage.js');
  const { RemoteVersionConflictError } = await import('../../adapters/remote-config-adapter.js');
  const teamId = remote.teamId ?? null;
  const binding = `${remote.storeId}/${remote.configId}/${teamId ?? ''}`;

  return {
    storeId: remote.storeId,
    configId: remote.configId,
    teamId,
    async pull() {
      const pulled = await adapter.pull();
      // The pull just recorded what it saw of the envelope, the content-key wrap included.
      const sync = (await remoteTokenStorage.get(name))?.sync;
      const seen = sync?.binding === binding ? sync : undefined;
      return {
        config: pulled.config,
        version: pulled.version,
        leaves: pulled.leaves ?? [],
        wrap: seen?.configKey,
        cekGeneration: seen?.cekGeneration,
      };
    },
    async pullVersion(version) {
      return (await adapter.pullVersion(version)).config;
    },
    async orgConfigId() {
      return (await adapter.listConfigs()).find((entry) => !entry.teamId)?.configId;
    },
    async push(config: RdcConfig, currentVersion: number, base: RdcConfig) {
      try {
        const pushed = await adapter.push(config, currentVersion, { base });
        return { ok: true, version: pushed.version } satisfies SlicePushResult;
      } catch (error) {
        return {
          ok: false,
          conflict: error instanceof RemoteVersionConflictError ? 'version' : 'other',
          message: (error as Error).message,
        } satisfies SlicePushResult;
      }
    },
  };
}
