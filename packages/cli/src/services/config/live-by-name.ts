import { isValidGuid } from '@rediacc/shared/validation';
import type { RepositoryConfig } from '../../types/index.js';
import { configService } from './config-resources.js';

/**
 * The live repository that `ref` names exactly: a GUID, `name:tag`, or a bare name for the original. A family whose original is
 * deleted still has its forks, and none of them is what the bare name means.
 */
export async function liveNamed(ref: string): Promise<RepositoryConfig | undefined> {
  return ref.includes(':') || isValidGuid(ref)
    ? await configService.getRepository(ref)
    : await configService.getLiveGrand(ref);
}
