import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isForkConfig, isMadeByFork, isRestoredOriginal } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { coverage } from '../services/core/outside-names.js';
import type { RepositoryConfig } from '../types/index.js';
import { namesAtHand } from '../utils/names-at-hand.js';
import { addedLines } from './repo-policy-egress.js';

/** What the machine says a repository is. A renet that is older reports no `lineage`, only the mark. */
export interface LineageFacts {
  guid: string;
  name?: string;
  isFork: boolean;
  lineage?: string;
  lineageBy?: string;
  grandGuid?: string;
  /** The network policy in force, and whether mailers and workers are held back. */
  egress?: string;
  parked?: boolean;
  /** Who said whether the workers run; renet itself, where nobody has ruled. */
  workersBy?: string;
  /** Who let the fork reach which address, and when. */
  egressAdded?: unknown;
}

type Names = { name: string; parent: string };

/** The line for a repository that only carries a lineage: an upload or a restore, or one this config does not know. */
function printUnprovenLine(repo: LineageFacts, marked: boolean, vars: Names): void {
  if (repo.lineage === 'unproven' && repo.parked) {
    // Its record is lost, or nothing could judge it: it does not run like an app now.
    const limits = { ...vars, egress: repo.egress ?? '-' };
    outputService.warn(t('commands.repo.list.unprovenHeld', limits));
  } else if (repo.lineage === 'unproven')
    outputService.warn(t('commands.repo.list.unprovenFork', vars));
  else if (marked) outputService.warn(t('commands.repo.list.unclearFork', vars));
  else outputService.info(t('commands.repo.list.unclearOriginal', vars));
}

/**
 * An original by its record needs no answer: the next start tells the machine. That undoes no proof, so what the machine
 * holds for a certain fork is said.
 */
function printOriginalLine(repo: LineageFacts, config: RepositoryConfig, vars: Names): void {
  const held = repo.lineage === 'fork' && repo.lineageBy !== 'person';
  if (held && isRestoredOriginal(config)) printUnprovenLine(repo, true, vars);
}

/** A fork that nobody has ruled on since renet began to limit forks, by what renet did with it then. */
const UNRULED: Readonly<Record<string, (vars: Names) => string>> = {
  'found-running': (vars) => t('commands.repo.list.unruledOpen', vars),
  nobody: (vars) => t('commands.repo.list.unruledSealed', vars),
  'old-copy': (vars) => t('commands.repo.list.unruledOldCopy', vars),
};

/** What of a certain fork a person may want to change: that nobody has ruled on it, and the addresses it may reach. */
function printForkSettings(repo: LineageFacts, vars: Names): void {
  if (repo.lineage !== 'fork') return;
  const unruled = UNRULED[repo.workersBy ?? ''] as ((v: Names) => string) | undefined;
  if (unruled) outputService.info(unruled(vars));
  for (const line of addedLines(repo.egressAdded)) outputService.info(`${vars.name}: ${line}`);
}

function printLine(repo: LineageFacts, config: RepositoryConfig | undefined, vars: Names): void {
  const marked = repo.lineage === undefined ? repo.isFork : repo.lineage === 'fork';
  if (config && isMadeByFork(config)) {
    if (!marked) outputService.warn(t('commands.repo.list.lostForkMark', vars));
    return;
  }
  if (config && !isForkConfig(config)) {
    printOriginalLine(repo, config, vars);
    return;
  }
  const asked = config !== undefined && repo.lineageBy !== 'person';
  if (asked || repo.lineage === 'unproven') printUnprovenLine(repo, marked, vars);
}

/**
 * Say where the config and the machine may disagree about what a repository is. A record made by `repo fork` that the
 * machine treats as an original is wrong, and the line names the command that puts it right. A repository that only
 * carries a lineage came from an upload or a restore: it can be a real app or a copy, so the line names both. What a
 * person has stated is settled.
 */
export async function reportLineage(onMachine: readonly LineageFacts[]): Promise<void> {
  if (onMachine.length === 0) return;
  const repos = await configService.listRepositories().catch(() => []);
  const known = new Map(repos.map((r) => [r.config.repositoryGuid, r]));
  // A connection with limits hears the id of an app that it does not cover.
  const isCovered = coverage();
  for (const repo of onMachine) {
    const entry = known.get(repo.guid);
    const grand = entry?.config.grandGuid ?? repo.grandGuid ?? '';
    const vars = {
      name: (isCovered(repo.guid) ? (entry?.name ?? repo.name) : undefined) ?? repo.guid,
      parent: (isCovered(grand) ? known.get(grand)?.name : undefined) ?? grand,
    };
    printLine(repo, entry?.config, vars);
    printForkSettings(repo, vars);
  }
}

/** The lineage facts of one repository of a machine listing. */
export function lineageFacts(repo: {
  name: string;
  repo_name?: string;
  is_fork?: boolean;
  lineage?: string;
  lineage_by?: string;
  grand_guid?: string;
  egress?: string;
  parked?: boolean;
  workers?: { by?: string };
  egress_added?: unknown;
}): LineageFacts {
  return {
    guid: repo.name,
    name: repo.repo_name,
    isFork: repo.is_fork === true,
    lineage: repo.lineage,
    lineageBy: repo.lineage_by,
    grandGuid: repo.grand_guid,
    egress: repo.egress,
    parked: repo.parked,
    workersBy: repo.workers?.by,
    egressAdded: repo.egress_added,
  };
}

/** A repository of the machine listing, as far as its unattended start is concerned. */
interface StartFacts {
  name: string;
  repo_name?: string;
  record_error?: string;
  start_error?: string;
  start_failures?: number;
}

/**
 * Say which repositories do not come up by themselves, with the reason and the command that puts it right.
 */
export function reportStartProblems(
  repositories: readonly StartFacts[],
  nameOf: (guid: string, serverName?: string) => string
): void {
  for (const repo of repositories) {
    const name = nameOf(repo.name, repo.repo_name);
    if (repo.start_error) {
      const vars = { name, count: repo.start_failures ?? 1, error: namesAtHand(repo.start_error) };
      outputService.warn(t('commands.repo.list.startFailed', vars));
    } else if (repo.record_error) {
      outputService.warn(
        t('commands.repo.list.recordUnreadable', { name, error: namesAtHand(repo.record_error) })
      );
    }
  }
}
