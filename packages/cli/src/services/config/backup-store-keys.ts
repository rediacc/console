/**
 * The delete keys of a customer's own backup stores: `credentials.backupStores.<storeId>` of the active
 * config (PLAN-own-storage-cleanup Design 1). They are secrets of the config like any other, so they are
 * sealed at rest, travel only inside the end-to-end encrypted config and are masked in every output.
 */

import type { BackupStoreDeleteKey, RdcConfig } from '../../types/index.js';
import { omitKey } from '../../utils/omit-key.js';
import { configService } from './config-resources.js';
import { updateSyncedConfig } from './synced-write.js';

const keysOf = (config: RdcConfig | null) => config?.credentials?.backupStores ?? {};

/** Whether the active config holds a delete key for the store. Reads no secret, so it asks for no password. */
export async function holdsStoreKey(storeId: string): Promise<boolean> {
  return Object.hasOwn(keysOf(await configService.getCurrent()), storeId);
}

/** Save the key of one store in place of an earlier one; true when there was one. */
export async function saveStoreKey(storeId: string, key: BackupStoreDeleteKey): Promise<boolean> {
  let replaced = false;
  await updateSyncedConfig(configService.getEffectiveConfigName(), (config) => {
    replaced = Object.hasOwn(keysOf(config), storeId);
    return {
      ...config,
      credentials: {
        ...config.credentials,
        backupStores: { ...keysOf(config), [storeId]: key },
      },
    };
  });
  return replaced;
}

/** Take the key of one store out of the config; the last one takes the section with it. */
export async function dropStoreKey(storeId: string): Promise<void> {
  await updateSyncedConfig(configService.getEffectiveConfigName(), (config) => {
    const left = omitKey(keysOf(config), storeId);
    const others = omitKey(config.credentials ?? {}, 'backupStores');
    return {
      ...config,
      credentials: Object.keys(left).length > 0 ? { ...others, backupStores: left } : others,
    };
  });
}
