/**
 * Which lineages a strategy covers, and to which of them its rule about old backups may go. A lineage is the history of an
 * original and of all its forks.
 */

import type { RdcConfig, RepoFamily } from '@rediacc/shared/config-schema';
import type { BackupStrategyConfig } from '../../types/index.js';

/** Whether a repo ref list names `name` (every tag) or `name:tag` exactly. */
function namesRepo(list: string[] | undefined, name: string, tag: string): boolean {
  return (list ?? []).some((ref) => ref === name || ref === `${name}:${tag}`);
}

/** A family placed on another machine is out of scope; one with no machine placement is always in. */
function onMachine(family: RepoFamily, machineName: string | undefined): boolean {
  if (!machineName || !family.placement || !('machine' in family.placement)) return true;
  return family.placement.machine === machineName;
}

type Filters = Pick<BackupStrategyConfig, 'include' | 'exclude'>;

/** A repository as a person names it, and the lineage that its backups are in. */
export interface SharedRepo {
  ref: string;
  lineage: string;
}

interface CoveredRepo extends SharedRepo {
  isOriginal: boolean;
}

const byRef = (a: SharedRepo, b: SharedRepo): number => a.ref.localeCompare(b.ref);

function coveredRepos(strategy: Filters, config: RdcConfig, machineName?: string): CoveredRepo[] {
  const families: Record<string, RepoFamily> = config.resources?.repositories ?? {};
  const covered = (name: string, tag: string): boolean =>
    (!strategy.include?.length || namesRepo(strategy.include, name, tag)) &&
    !namesRepo(strategy.exclude, name, tag);
  return Object.entries(families)
    .filter(([, family]) => onMachine(family, machineName))
    .flatMap(([name, family]) =>
      Object.entries(family.tags)
        .filter(([tag]) => covered(name, tag))
        .map(([tag, { repositoryGuid, grandGuid }]) => ({
          ref: tag === family.grand ? name : `${name}:${tag}`,
          lineage: grandGuid ?? repositoryGuid,
          isOriginal: (grandGuid ?? repositoryGuid) === repositoryGuid,
        }))
    );
}

const sorted = (values: Iterable<string>): string[] =>
  [...new Set(values)].sort((x, y) => x.localeCompare(y));

/**
 * The lineage (grand) GUIDs a strategy covers, resolved from the config's include/exclude names. A fork brings in the
 * lineage of its original, which is right for what copies a lineage. A rule that deletes takes ruleLineages.
 */
export function strategyLineages(
  strategy: Filters,
  config: RdcConfig,
  machineName?: string
): string[] {
  return sorted(coveredRepos(strategy, config, machineName).map(({ lineage }) => lineage));
}

/**
 * The lineages whose old backups the rule of a strategy may delete: those whose original it covers. A fork shares the
 * backups of its original, and so does an app that 4.0.1 restored, under any name: neither brings a rule to an original
 * that the strategy leaves out, or that this config does not have, so that nobody here can say. `leftOut` names these.
 */
export function ruleLineages(
  strategy: Filters,
  config: RdcConfig,
  machineName?: string
): { lineages: string[]; leftOut: SharedRepo[] } {
  const originals = coveredRepos(strategy, config).filter(({ isOriginal }) => isOriginal);
  const anywhere = new Set(originals.map(({ lineage }) => lineage));
  const here = coveredRepos(strategy, config, machineName);
  return {
    lineages: sorted(here.filter((repo) => repo.isOriginal).map(({ lineage }) => lineage)),
    leftOut: here.filter(({ lineage }) => !anywhere.has(lineage)).sort(byRef),
  };
}

type Rule = NonNullable<BackupStrategyConfig['retention']>;
type RuleRow = { [Knob in keyof Rule]?: number | null };

const KNOBS = [
  'keepLast',
  'keepHourly',
  'keepDaily',
  'keepWeekly',
  'keepMonthly',
  'keepYearly',
  'keepWithinSeconds',
] as const;

/** Whether two rules keep the same. The server says null, and a config says nothing, for what a rule does not name. */
export const isSameRule = (a: RuleRow, b: RuleRow): boolean =>
  KNOBS.every((knob) => (a[knob] ?? 0) === (b[knob] ?? 0));

/** A lineage to which two strategies would bring different rules, and the names of both or more. */
export interface RuleConflict {
  lineage: string;
  strategies: string[];
}

/**
 * The lineages where another strategy that is in use has a different rule. The one that was sent last would win and delete
 * what the other keeps, so neither is sent. A strategy without a rule is no conflict, and neither is an equal rule, one that
 * is switched off, or one that no machine with the original is bound to.
 *
 * `withUnbound` is for `strategy set`: one that no machine is bound to yet counts there. The usual order is to set two
 * strategies and to bind them afterwards, and the rule that the second set had sent would stay on the server.
 */
export function ruleConflicts(
  name: string,
  strategy: Filters & Pick<BackupStrategyConfig, 'retention'>,
  config: RdcConfig,
  { withUnbound = false } = {}
): RuleConflict[] {
  const { retention } = strategy;
  if (!retention) return [];
  const machines = Object.entries(config.resources?.machines ?? {});
  const others = Object.entries(config.resources?.backupStrategies ?? {})
    .filter(([other, { enabled }]) => other !== name && enabled !== false)
    .filter(([, other]) => other.retention && !isSameRule(other.retention, retention))
    .map(([other, filters]) => {
      const bound: (string | undefined)[] = machines
        .filter(([, machine]) => machine.backupStrategies?.includes(other))
        .map(([machine]) => machine);
      const where = bound.length === 0 && withUnbound ? [undefined] : bound;
      const reached = where.flatMap((machine) => ruleLineages(filters, config, machine).lineages);
      return { other, reached: new Set(reached) };
    });
  return ruleLineages(strategy, config).lineages.flatMap((lineage) => {
    const names = others.filter(({ reached }) => reached.has(lineage)).map(({ other }) => other);
    return names.length > 0 ? [{ lineage, strategies: sorted([name, ...names]) }] : [];
  });
}

/** The forks whose backups lie in one of these lineages, and so go by its rule. */
export function forksIn(lineages: readonly string[], config: RdcConfig): string[] {
  const forks = coveredRepos({}, config).filter(({ isOriginal }) => !isOriginal);
  return sorted(forks.filter(({ lineage }) => lineages.includes(lineage)).map(({ ref }) => ref));
}
