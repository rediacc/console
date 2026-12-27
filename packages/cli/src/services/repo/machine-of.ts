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
