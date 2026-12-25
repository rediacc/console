/**
 * The rule of a strategy about old backups goes to every repository that the strategy covers and that has none, with the next schedule
 * or run of a person. So an agent that widens what such a strategy covers brings the rule there, by whichever way it changes the
 * config: `backup strategy set`, `config field set`, a restore of an old version, an import. This is the one question for all of them.
 * A served request is not asked, since no rule is new, and the schedule that it deploys fills none (backup-strategy-guard.ts).
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { assertAgentMayTakeBackups } from '../policy/lineage-owner.js';
import { strategyLineages } from './backup-retention.js';

/** The histories that a rule reaches after the change and did not before. One that is new to the config had none. */
function newlyCovered(before: RdcConfig, after: RdcConfig): string[] {
  const known = new Set(strategyLineages({}, before));
  const strategies = after.resources?.backupStrategies ?? {};
  return Object.entries(strategies).flatMap(([name, strategy]) => {
    if (!strategy.retention) return [];
    const old = before.resources?.backupStrategies?.[name];
    const had = new Set(old ? strategyLineages(old, before) : []);
    return strategyLineages(strategy, after).filter((l) => known.has(l) && !had.has(l));
  });
}

/**
 * Judge an agent for each history that a rule newly reaches. The answer checks the change again on the config that is written, which
 * another device can have changed since: what nobody was asked about then is refused.
 */
export async function assertAgentMayCoverMore(
  before: RdcConfig,
  after: RdcConfig
): Promise<(before: RdcConfig, after: RdcConfig) => void> {
  if (!isAgentEnvironment()) return () => undefined;
  const asked = new Set(newlyCovered(before, after));
  for (const lineage of asked) await assertAgentMayTakeBackups(lineage);
  return (was, is) => {
    if (newlyCovered(was, is).every((lineage) => asked.has(lineage))) return;
    throw new ValidationError(
      'The config was changed by somebody else meanwhile, and a rule about old backups would reach more repositories now. Nothing was changed. Repeat the command'
    );
  };
}
