/**
 * Who may change how long backups are kept by way of a strategy. The rule deletes what it does not keep, so it is judged like a purge
 * of every history it is written to, before anything is saved or sent:
 *
 *   a person            nothing is asked here
 *   an AI agent         judged for each history
 *   a served request    refused: `backup retention set` is not served either, and nobody there reads what a rule deletes
 */

import { strategyLineages } from '../services/backup/backup-retention.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { assertAgentMayTakeBackups } from '../services/policy/lineage-owner.js';
import type { BackupStrategyConfig } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { ValidationError } from '../utils/errors.js';

function refuseServedRequest(): void {
  if (!currentRequestContext()) return;
  throw new ValidationError(
    'A rule about how long backups are kept deletes the others, so a person sets it at a terminal: rdc backup strategy set <strategy> --retention <rule>. The rule was not set'
  );
}

/**
 * Before a strategy is saved with a retention: of the strategy as it will be, since the same command can change what it covers. A served
 * request is refused even when it covers nothing yet, because a later bind would put the rule to work.
 */
export async function assertAgentMaySetRetention(
  strategy: Partial<Pick<BackupStrategyConfig, 'include' | 'exclude'>>
): Promise<void> {
  refuseServedRequest();
  if (!isAgentEnvironment()) return;
  const config = await configService.getCurrent();
  for (const lineage of config ? strategyLineages(strategy, config) : []) {
    await assertAgentMayTakeBackups(lineage);
  }
}

/**
 * A served request that sets how often a repository is backed up, and names no retention: the window that is filled in otherwise is a
 * rule too. It is left out with a word about it, and the rest is saved.
 */
export function isWindowLeftOut(strategy: string): boolean {
  if (!currentRequestContext()) return false;
  outputService.warn(
    `Strategy "${strategy}" has no rule of its own about how long backups are kept, so the default of the account applies. A person sets one at a terminal: rdc backup strategy set ${strategy} --retention <rule>`
  );
  return true;
}

/**
 * Before the rule of a saved strategy is written to histories that have none, at a schedule or a run: what the strategy covers can have
 * changed since its retention was judged. All of them are judged before the first is written.
 */
export async function assertAgentMayFillRetention(lineages: readonly string[]): Promise<void> {
  if (lineages.length === 0) return;
  refuseServedRequest();
  for (const lineage of lineages) await assertAgentMayTakeBackups(lineage);
}
