/**
 * renet refuses to start an app while its old copy runs in its place (`old_copy_serves`, since a promote up to version 4.0.1). It knows no name
 * of a repository but the GUID, so the refusal is said with the names of this config in the place of every GUID that the config knows. A copy
 * without an entry keeps its GUID: `--take-network-back` takes either.
 */

import { configService } from '../config/config-resources.js';
import type { ExecuteResult } from '../executor/executor-factory.js';

const CODE = 'old_copy_serves';
const GUIDS = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;

/** What the machine says in a line that is this refusal, undefined for any other line. */
function refusalIn(line: string): string | undefined {
  const start = line.indexOf('{');
  const end = line.lastIndexOf('}');
  if (!line.includes(`"${CODE}"`) || start === -1 || end <= start) return undefined;
  try {
    const { code, message } = JSON.parse(line.slice(start, end + 1)) as Record<string, unknown>;
    return code === CODE && typeof message === 'string' ? message : undefined;
  } catch {
    return undefined;
  }
}

/** The refusal in the words of this config, undefined when the failure is another one. */
export async function oldCopyRefusal(
  result: Pick<ExecuteResult, 'stderr' | 'stdout' | 'error'>
): Promise<string | undefined> {
  const text = [result.stderr, result.stdout, result.error].filter(Boolean).join('\n');
  const refusal = text
    .split('\n')
    .map(refusalIn)
    .find((found) => found !== undefined);
  if (refusal === undefined) return undefined;
  // Without a readable config the refusal is still said, with the GUIDs.
  const repos = await configService.listRepositories().catch(() => []);
  return refusal.replaceAll(
    GUIDS,
    (guid) => repos.find(({ config }) => config.repositoryGuid === guid)?.name ?? guid
  );
}
