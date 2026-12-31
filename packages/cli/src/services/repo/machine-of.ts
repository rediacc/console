import type { RepositoryConfig } from '../../types/index.js';
import { configService } from '../config/config-resources.js';

/** The machine that has a placement now, or undefined when nobody has written it down. */
export async function machineOf(
  placement: RepositoryConfig['placement']
): Promise<string | undefined> {
  if (!placement) return undefined;
  if ('machine' in placement) return placement.machine;
  return (await configService.getCurrent())?.state?.datastores?.[placement.datastore]?.attachedTo;
}

/**
 * Whether the config has a repository on this machine. The network ID and the datastore of a record are those of that place, so a call
 * that takes them from the record is for this machine alone.
 */
export async function isPlacedOn(
  { placement }: Pick<RepositoryConfig, 'placement'>,
  machine: string
): Promise<boolean> {
  return (await machineOf(placement)) === machine;
}
