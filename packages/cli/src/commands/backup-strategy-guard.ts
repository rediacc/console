/** What an agent is asked before a backup strategy is saved. */

import { strategyLineages } from '../services/backup/backup-retention.js';
import { configService } from '../services/config/config-resources.js';
import { assertAgentMayTakeBackups } from '../services/policy/lineage-owner.js';
import type { BackupStrategyConfig } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';

/**
 * A strategy's retention replaces the rule of every repository the strategy covers, as `backup retention set` does for one.
 * Asked before anything is written, of the strategy as it will be: the same command can change what it covers.
 */
export async function assertAgentMaySetRetention(
  strategy: Partial<Pick<BackupStrategyConfig, 'include' | 'exclude'>>
): Promise<void> {
  if (!isAgentEnvironment()) return;
  const config = await configService.getCurrent();
  for (const lineage of config ? strategyLineages(strategy, config) : []) {
    await assertAgentMayTakeBackups(lineage);
  }
}
