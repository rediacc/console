/**
 * The one write path for the synced part of a config (PLAN-config-sync-hardening T18).
 *
 * A remote-enabled config's local file is a CACHE of the server copy: the next pull overwrites
 * every synced section with what the server holds. An edit that only reached the file was
 * therefore reverted silently on the next command. Every writer of a synced section goes through
 * `updateSyncedConfig`, which pushes the edit (with the version-conflict replay of
 * `RemoteResourceState.updateDocument`) when the config is remote and edits the file otherwise.
 *
 * Only the device-local pointers (DEVICE_LOCAL_POINTERS in packages/shared config-schema) stay on
 * this host; a write aimed at one of them goes to the file even for a remote config.
 * `__tests__/synced-write-guard.test.ts` fails when a new direct file writer appears.
 */

import { DEVICE_LOCAL_POINTERS } from '@rediacc/shared/config-schema';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import type { RdcConfig } from '../../types/index.js';
import { hasRemoteConfig } from '../../types/index.js';
import { currentRequestConfig } from '../core/request-context.js';

type ConfigEdit = (cfg: RdcConfig) => RdcConfig;

/** The config service a remote edit is pushed through (the process-wide `configService` by default). */
interface SyncedWriteService {
  getEffectiveConfigName(): string;
  getResourceState(): Promise<unknown>;
  resetResourceView(): void;
}

/** True when `configName` exists on disk and carries a `remote` pointer. */
export async function isRemoteConfigFile(configName: string): Promise<boolean> {
  // A request-scoped dispatch's config is remote exactly when its scope saves writes to the config store it came from (a container session's writeback); the write then reaches configFileStorage, which pushes it through that writeback.
  const scoped = currentRequestConfig();
  if (scoped) return scoped.writeback !== undefined;
  if (!(await configFileStorage.exists(configName))) return false;
  return hasRemoteConfig(await configFileStorage.load(configName));
}

/** True when `pointer` is (or sits under) a pointer that never leaves this host. */
function isDeviceLocalPointer(pointer: string): boolean {
  return DEVICE_LOCAL_POINTERS.some((p) => pointer === p || pointer.startsWith(`${p}/`));
}

/**
 * Apply `edit` to config `configName`. For a remote config the edit is pushed, and on a version
 * conflict applied again to the fresh server copy, so `edit` must derive its result from the
 * document it is given (never from a copy read earlier). Any other config is edited on disk.
 * `service` is the config service whose store view the push goes through; a ConfigServiceBase
 * passes itself, every other caller the process-wide one.
 */
export async function updateSyncedConfig(
  configName: string,
  edit: ConfigEdit,
  service?: SyncedWriteService
): Promise<void> {
  // A request-scoped config has exactly one store, whatever its name: configFileStorage pushes the edit through the scope's writeback, or refuses it when the scope has none.
  if (currentRequestConfig()) {
    await configFileStorage.update(configName, edit);
    return;
  }
  if (await isRemoteConfigFile(configName)) {
    await pushEdit(configName, edit, service);
    return;
  }
  await configFileStorage.update(configName, edit);
}

/**
 * `updateSyncedConfig` for a write aimed at one JSON pointer: a device-local pointer is edited in
 * the file, anything else is synced.
 */
export async function updateConfigAtPointer(
  configName: string,
  pointer: string,
  edit: ConfigEdit
): Promise<void> {
  if (isDeviceLocalPointer(pointer)) {
    // A device-local pointer names the executor's own copy (its store pointer, its encryption), never the caller's synced config.
    if (currentRequestConfig()) {
      throw new Error(
        `${pointer} is device-local, so a command run through the executor cannot edit it. Run it on the device that holds the config.`
      );
    }
    await configFileStorage.update(configName, edit);
    return;
  }
  await updateSyncedConfig(configName, edit);
}

async function pushEdit(
  configName: string,
  edit: ConfigEdit,
  service?: SyncedWriteService
): Promise<void> {
  // Imported lazily: config-resources imports the cluster and datastore writers that import this module.
  const configService: SyncedWriteService =
    service ?? (await import('./config-resources.js')).configService;
  if (configName !== configService.getEffectiveConfigName()) {
    throw new Error(
      `Config "${configName}" is remote-enabled but is not the active config; select it with --config to edit it`
    );
  }
  const state = await configService.getResourceState();
  const { RemoteResourceState } = await import('./resource-state.js');
  if (!(state instanceof RemoteResourceState)) {
    await configFileStorage.update(configName, edit);
    return;
  }
  // A no-op edit is skipped inside the push (pushOnce), so it bumps no version.
  await state.updateDocument(edit);
  // The memoized snapshot and resource view predate the push; the next read pulls again.
  configService.resetResourceView();
}
