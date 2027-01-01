/**
 * Single snapshots deleted one by one, a rule that keeps one day, a shorter wait before a delete: for an original each of
 * them ends where `backup purge` does. An agent that may not purge its backups may not do these either.
 *
 * The one who is judged is the repository whose history it is, not the one that was named: a fork stores its backups with
 * those of its original and shares the rules about keeping them. This comes on top of the root hook, which has judged the
 * typed command already.
 */
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { CMD, enforceResolvedTarget } from '../../utils/command-policy.js';
import { configService } from '../config/config-resources.js';

/** Refuse an agent what it may not purge: the backups of `lineage`, or those of every repository without one. */
export async function assertAgentMayTakeBackups(lineage?: string): Promise<void> {
  if (!isAgentEnvironment()) return;
  if (lineage === undefined) {
    await enforceResolvedTarget(CMD.BACKUP_PURGE, { onAccount: true });
    return;
  }
  const repos = await configService.listRepositories();
  const owner = repos.find(({ config }) => config.repositoryGuid === lineage);
  // A history that no repository here is named after counts as an original.
  await enforceResolvedTarget(CMD.BACKUP_PURGE, { ref: owner?.name ?? lineage, onAccount: true });
}
