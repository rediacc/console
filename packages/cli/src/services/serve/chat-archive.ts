/**
 * A chat's turn gets the config without the record of deleted repositories (the account web's run-slicer.ts `ai()`).
 * A command that judges by that record would take what it does not see for something nobody needs, so it is refused
 * here, before anything is asked or run. A turn whose slice does carry the record runs it as before.
 */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { sliceRecorderOf } from './sliced-config.js';

const ARCHIVE = '/deletedRepositories';

/** The commands that need the record for what may go, what is listed or what comes back, and for which requests. */
const JUDGES_BY_ARCHIVE: Readonly<Record<string, (params: Record<string, unknown>) => boolean>> = {
  'machine prune': () => true,
  'config prune': () => true,
  'repo delete': (params) => params['purge-backups'] === true,
  'repo deleted list': () => true,
  'repo undelete': () => true,
};

/** Why a chat cannot run this command on the config it was handed, or undefined when it can. */
export function archiveRefusal(
  config: RdcConfig,
  pathKey: string,
  params: Record<string, unknown>
): string | undefined {
  const carried = sliceRecorderOf(config)?.pointers;
  if (carried === undefined || carried.has(ARCHIVE)) return undefined;
  if (JUDGES_BY_ARCHIVE[pathKey]?.(params) !== true) return undefined;
  const line = pathKey === 'repo delete' ? 'repo delete --purge-backups' : pathKey;
  return `"rdc ${line}" decides by the record of deleted repositories, which a chat does not get. Nothing ran. The person runs it in a terminal.`;
}
