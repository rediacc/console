import { isValidGuid } from '@rediacc/shared/validation';
import type { RepositoryConfig } from '../../types/index.js';
import { configService } from './config-resources.js';

/**
 * The live repository that `ref` names exactly: a GUID, `name:tag`, or a bare name for the original. A family whose original is
 * deleted still has its forks, and none of them is what the bare name means.
 */
export async function liveNamed(ref: string): Promise<RepositoryConfig | undefined> {
  if (ref.includes(':')) return await configService.getRepository(ref);
  if (!isValidGuid(ref)) return await configService.getLiveGrand(ref);
  // A commit is a family that has its GUID for a name. Of every other one the GUID is no key.
  const named = await configService.getRepository(ref);
  if (named) return named;
  const guid = ref.toLowerCase();
  return (await configService.listRepositories()).find(
    ({ config }) => config.repositoryGuid.toLowerCase() === guid
  )?.config;
}
