import { configService } from '../services/config/config-resources.js';
import { shortName } from '../services/config/short-name.js';

/**
 * Build a resolver that maps repository GUIDs to friendly names.
 * Returns the original value if no mapping exists.
 */
export function createGuidResolver(guidMap: Record<string, string>): (guid: string) => string {
  return (guid: string) => {
    const entry = guidMap[guid];
    if (!entry) return guid;
    return shortName(entry);
  };
}

/**
 * Resolve GUID fields to human-readable names.
 *
 * For guidField='name': renames `name` → `guid`, adds `name` with resolved value.
 * For other fields (e.g. 'repository'): renames field → `{field}_guid`, overwrites field with resolved value.
 */
export function resolveGuids<T>(
  items: T[],
  resolve: (guid: string) => string,
  guidField: keyof T & string = 'name' as keyof T & string
): T[] {
  const guidRename = guidField === 'name' ? 'guid' : `${guidField}_guid`;
  return items.map((item) => {
    const guidValue = String(item[guidField]);
    const spread = { ...item };
    const result = spread as Record<string, unknown>;
    result[guidField] = resolve(guidValue);
    result[guidRename] = guidValue;
    return result as T;
  });
}

/** Where a resolved repository display name came from. */
export type RepoNameSource = 'config' | 'server' | 'guid';

/**
 * Build a resolver that maps a repository GUID to a display name, falling back
 * to the server-provided `repo_name` (from renet) when the local config has no
 * entry, and finally to the bare GUID. Precedence: config > server > guid.
 *
 * Config and server names are said as {@link shortName} says them.
 */
export function createRepoNameResolver(
  guidMap: Record<string, string>
): (guid: string, serverRepoName?: string) => { name: string; source: RepoNameSource } {
  return (guid, serverRepoName) => {
    const entry = guidMap[guid];
    if (entry) return { name: shortName(entry), source: 'config' };
    if (serverRepoName) return { name: shortName(serverRepoName), source: 'server' };
    return { name: guid, source: 'guid' };
  };
}

export async function loadGuidMap(): Promise<Record<string, string>> {
  try {
    return await configService.getRepositoryGuidMap();
  } catch {
    return {};
  }
}
