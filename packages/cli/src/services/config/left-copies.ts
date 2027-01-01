/**
 * The copies of apps that rdc has left on a machine and that no entry of the config names. Each list is there only while something
 * stands in it. They stand at the top of the config and not in its state: an older rdc keeps what it does not know there.
 */

import type { RdcConfig } from '../../types/index.js';
import { updateSyncedConfig } from './synced-write.js';

type LeftCopies = NonNullable<RdcConfig['leftCopies']>;
type ListKey = 'pushBases' | 'temporaryForks';

/** Change one of the lists. It throws when the config cannot be written. */
export async function editLeftCopies<K extends ListKey>(
  configName: string,
  key: K,
  change: (list: NonNullable<LeftCopies[K]>, config: RdcConfig) => NonNullable<LeftCopies[K]>
): Promise<void> {
  await updateSyncedConfig(configName, (config) => {
    const { leftCopies, ...rest } = config;
    const { [key]: list, ...others } = leftCopies ?? {};
    const next = change((list ?? {}) as NonNullable<LeftCopies[K]>, config);
    const left = { ...others, ...(Object.keys(next).length > 0 && { [key]: next }) };
    return { ...rest, ...(Object.keys(left).length > 0 && { leftCopies: left }) } as RdcConfig;
  });
}
