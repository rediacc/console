/**
 * The rule of a strategy about old backups goes to every repository that the strategy covers and that has none, with the next schedule
 * or run of a person. So an agent that widens what such a strategy covers brings the rule there, by whichever way it changes the
 * config: `backup strategy set`, `config field set`, a restore of an old version, an import, an archived repository that comes back.
 * This is the one question for all of them.
 *
 *   a person, also in the web console   nothing is asked
 *   an AI agent at a terminal           judged for each history
 *   an AI agent in a served request     refused, since nobody can be asked there (request-context.ts says who counts as one)
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { configService } from '../config/config-resources.js';
import { currentRequestContext } from '../core/request-context.js';
import { assertAgentMayTakeBackups } from '../policy/lineage-owner.js';
import { ruleConflicts, ruleLineages } from './strategy-lineages.js';

/** The histories that the rule of this strategy goes to. One where another strategy has a different rule gets neither. */
function rulesOf(name: string, config: RdcConfig): string[] {
  const strategy = config.resources?.backupStrategies?.[name];
  if (!strategy?.retention) return [];
  const contested = new Set(ruleConflicts(name, strategy, config).map(({ lineage }) => lineage));
  return ruleLineages(strategy, config).lineages.filter((lineage) => !contested.has(lineage));
}

/**
 * The histories that a rule reaches after the change and did not before. One that is new to the config counts too: only a repository
 * that was just made has no backups, and none of these ways makes one.
 */
function newlyCovered(before: RdcConfig, after: RdcConfig): string[] {
  const strategies = after.resources?.backupStrategies ?? {};
  return Object.keys(strategies).flatMap((name) => {
    const had = new Set(rulesOf(name, before));
    return rulesOf(name, after).filter((lineage) => !had.has(lineage));
  });
}

/** Judges the change again on the config that is written, and throws. */
export type Recheck = (before: RdcConfig, after: RdcConfig) => void;

export const changedMeanwhile = (): ValidationError =>
  new ValidationError(
    'The config was changed by somebody else meanwhile, and a rule about old backups would reach more repositories now. Nothing was changed. Repeat the command'
  );

/** Whether an AI agent makes this change, at a terminal or in a served request. */
export const isAgentCaller = (): boolean =>
  isAgentEnvironment() || currentRequestContext()?.agent === true;

/**
 * Judge an agent for each history that a rule newly reaches. The answer checks the change again on the config that is written, which
 * another device can have changed since: what nobody was asked about then is refused.
 */
export async function assertAgentMayCoverMore(
  before: RdcConfig,
  after: RdcConfig
): Promise<Recheck> {
  if (!isAgentCaller()) return () => undefined;
  const asked = new Set(newlyCovered(before, after));
  if (asked.size > 0 && currentRequestContext()?.agent) {
    throw new ValidationError(
      'A strategy with a rule about old backups would cover more repositories, and the rule deletes backups there. Nothing was changed. A person changes it at a terminal: rdc backup strategy set <strategy> --include <repos> or --exclude <repos>'
    );
  }
  for (const lineage of asked) await assertAgentMayTakeBackups(lineage);
  return (was, is) => {
    if (newlyCovered(was, is).every((lineage) => asked.has(lineage))) return;
    throw changedMeanwhile();
  };
}

/**
 * The same before an archived repository comes back, whose backups are there, under a name that a strategy can cover. It is judged
 * before the write only: a strategy that another device widens in that moment is not looked at again.
 */
export async function assertAgentMayBringBack(guid: string, name?: string): Promise<void> {
  if (!isAgentCaller()) return;
  const config = await configService.getCurrent();
  const archived = (await configService.listArchivedRepositories()).find(
    (record) => record.repositoryGuid === guid
  );
  if (!config || !archived) return;
  const [family, tag = archived.tag ?? 'latest'] = (name ?? archived.name).split(':');
  const repositories = config.resources?.repositories ?? {};
  const old = repositories[family] ?? { tags: {} };
  const back = { ...old, tags: { ...old.tags, [tag]: archived } } as typeof old;
  await assertAgentMayCoverMore(config, {
    ...config,
    resources: { ...config.resources, repositories: { ...repositories, [family]: back } },
  });
}
