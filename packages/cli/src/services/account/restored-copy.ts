/**
 * Own data that came back as an uploaded image. The upload gives the image a GUID of its own and writes the GUID it was
 * copied from into the config record (`restoredFrom`), because its first licence can be asked for days later, on another
 * computer. That licence is a restore, which the machine rule never holds back. The record forgets the origin with it,
 * so that a later move or copy counts as what it is.
 */
import type { RepositoryConfig } from '../../types/index.js';
import { configService } from '../config/config-resources.js';
import { telemetryService } from '../telemetry/telemetry.js';

type Entry = { name: string; config: RepositoryConfig };

/** What a licence request says about an image that came back; nothing for every other repository. */
export function requestOf(
  entry: Entry | undefined
): { purpose: 'restore'; restoredFrom: string } | undefined {
  const restoredFrom = entry?.config.restoredFrom;
  return restoredFrom ? { purpose: 'restore', restoredFrom } : undefined;
}

export async function restoredCopy(repositoryGuid: string): Promise<Entry | undefined> {
  const repos = await configService.listRepositories();
  return repos.find(
    ({ config }) => config.repositoryGuid === repositoryGuid && config.restoredFrom !== undefined
  );
}

/** The first licence is out. A record that cannot be written costs no licence: the next request says "restore" again. */
export async function forgetOrigin(entry: Entry | undefined): Promise<void> {
  if (!entry?.config.restoredFrom) return;
  const config = { ...entry.config };
  delete config.restoredFrom;
  try {
    await configService.addRepository(entry.name, config);
  } catch (error) {
    telemetryService.trackError(error, { operation: 'license.forget_restore_origin' });
  }
}

/** The same for a batch, for each repository the server did not refuse. */
export async function forgetOrigins(
  entries: Map<string, Entry>,
  results: { repositoryGuid: string; status: string }[]
): Promise<void> {
  for (const { repositoryGuid, status } of results) {
    if (status !== 'failed') await forgetOrigin(entries.get(repositoryGuid));
  }
}
