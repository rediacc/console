/**
 * `rdc config prune`, sweep stale leftovers from the local config file.
 * The action layer is intentionally thin: parse flags, call the service,
 * render. All policy lives in `services/config-prune.ts`.
 */

import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import {
  analyzeConfigPrune,
  applyConfigPrune,
  type ConfigPruneAnalysis,
  type ConfigPruneOptions,
} from '../services/config/config-prune.js';
import { configService } from '../services/config/config-resources.js';
import { archiveKeyOf } from '../services/config/config-resources-archive.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { sayLastKeys } from '../services/repo/prune.js';
import { ERROR_CODES } from '../types/errors.js';
import type { ArchivedRepository } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { CliExitError } from '../utils/cli-exit-error.js';
import { oneOf, requires, rulesOn } from '../utils/command-rules.js';
import { handleError, ValidationError } from '../utils/errors.js';
import { personConfirms, personIsHere } from '../utils/person-here.js';
import {
  assertPersonPurgesAll,
  confirmPurgeAll,
  passOverKept,
  purgeRefusal,
} from './repo-archive-purge.js';

interface PruneCommandOptions extends ConfigPruneOptions {
  /** A person gives up the disks that machines still keep. */
  keptDisks?: boolean;
  dryRun?: boolean;
  /** The root program's `-y, --yes`, handed down by cli.ts. */
  yes?: boolean;
}

function renderCerts(analysis: ConfigPruneAnalysis, verb: string): void {
  if (analysis.staleCerts.length === 0) return;
  outputService.info(
    t('commands.config.prune.removedCerts', { count: analysis.staleCerts.length, verb })
  );
  for (const c of analysis.staleCerts) {
    outputService.info(`  ${c.name}  (${c.reason})`);
  }
}

function renderArchives(analysis: ConfigPruneAnalysis, verb: string): void {
  if (analysis.expiredArchives.length > 0) {
    outputService.info(
      t('commands.config.prune.purgedArchives', { count: analysis.expiredArchives.length, verb })
    );
    for (const a of analysis.expiredArchives) {
      outputService.info(
        `  ${a.name}  (${a.repositoryGuid.slice(0, 8)}…, deletedAt ${a.deletedAt})`
      );
    }
  }
  sayLastKeys(analysis.lastKeyArchives);
  if (analysis.graceArchives.length > 0) {
    outputService.info(t('commands.config.prune.keptArchivesInGrace'));
    for (const g of analysis.graceArchives) {
      outputService.info(
        `  ${g.name}  (${g.guid.slice(0, 8)}…, ${g.daysAgo}d ago, ${g.daysRemaining}d remaining)`
      );
    }
  }
}

/**
 * Report repository entries that name no machine.
 *
 * Without --orphan-repos this only warns, and points at `config reconcile`
 * first: an entry with no placement may simply never have been reconciled. With
 * the flag it moves into the archive, where it keeps the key of its disk.
 */
function renderOrphanRepos(analysis: ConfigPruneAnalysis, verb: string, removing: boolean): void {
  if (analysis.orphanRepos.length === 0) return;

  outputService.info(
    removing
      ? t('commands.config.prune.removedOrphanRepos', {
          count: analysis.orphanRepos.length,
          verb,
        })
      : t('commands.config.prune.foundOrphanRepos', { count: analysis.orphanRepos.length })
  );
  for (const r of analysis.orphanRepos) {
    outputService.info(`  ${r.name}${r.guid ? `  (${r.guid.slice(0, 8)}…)` : ''}`);
  }
  if (!removing) {
    outputService.info(t('commands.config.prune.orphanReposHint'));
  }
}

/** Report repository entries placed on a machine the config no longer has (archived only with --gone-machine-repos). */
function renderGoneMachineRepos(
  analysis: ConfigPruneAnalysis,
  verb: string,
  archiving: boolean
): void {
  const count = analysis.goneMachineRepos.length;
  if (count === 0) return;
  outputService.info(
    archiving
      ? t('commands.config.prune.archivedGoneMachineRepos', { count, verb })
      : t('commands.config.prune.foundGoneMachineRepos', { count })
  );
  for (const r of analysis.goneMachineRepos) {
    const guid = r.guid ? `, ${r.guid.slice(0, 8)}…` : '';
    outputService.info(`  ${r.name}  (${r.machine}${guid})`);
  }
  if (!archiving) outputService.info(t('commands.config.prune.goneMachineReposHint'));
}

/** Report the runtime records naming a machine the config no longer has (always dropped). */
function renderGoneMachineState(analysis: ConfigPruneAnalysis, verb: string): void {
  const count = analysis.goneMachineState.length;
  if (count === 0) return;
  outputService.info(t('commands.config.prune.droppedGoneMachineState', { count, verb }));
  for (const path of analysis.goneMachineState) outputService.info(`  ${path}`);
}

function renderRefs(analysis: ConfigPruneAnalysis, verb: string): void {
  for (const { path, from, to } of analysis.followedRefs) {
    outputService.info(`${path}: "${from}" ${verb} changed to "${to}", the name its app has now`);
  }
  if (analysis.droppedRefs.length === 0) return;
  outputService.info(
    t('commands.config.prune.droppedRefs', { count: analysis.droppedRefs.length, verb })
  );
  for (const d of analysis.droppedRefs) {
    outputService.info(`  ${d.path}: "${d.value}"  (${d.reason})`);
  }
}

function renderStateRepos(analysis: ConfigPruneAnalysis, verb: string): void {
  if (analysis.orphanStateRepos.length === 0) return;
  outputService.info(
    t('commands.config.prune.droppedStateRepos', {
      count: analysis.orphanStateRepos.length,
      verb,
    })
  );
  for (const name of analysis.orphanStateRepos) {
    outputService.info(`  ${name}`);
  }
}

/**
 * What the run changes. Orphan and gone-machine repos count only when actually being removed;
 * otherwise their list is informational and must not make an empty run look busy.
 */
function countChanges(
  analysis: ConfigPruneAnalysis,
  removingOrphanRepos: boolean,
  archivingGoneMachineRepos: boolean
): number {
  return (
    analysis.staleCerts.length +
    analysis.expiredArchives.length +
    analysis.droppedRefs.length +
    analysis.followedRefs.length +
    analysis.orphanStateRepos.length +
    analysis.goneMachineState.length +
    (archivingGoneMachineRepos ? analysis.goneMachineRepos.length : 0) +
    (removingOrphanRepos ? analysis.orphanRepos.length : 0)
  );
}

function renderAnalysis(
  analysis: ConfigPruneAnalysis,
  dryRun: boolean,
  removingOrphanRepos: boolean,
  archivingGoneMachineRepos: boolean
): void {
  const verb = dryRun ? 'would be' : 'were';
  renderCerts(analysis, verb);
  renderArchives(analysis, verb);
  renderRefs(analysis, verb);
  renderOrphanRepos(analysis, verb, removingOrphanRepos);
  renderGoneMachineRepos(analysis, verb, archivingGoneMachineRepos);
  renderGoneMachineState(analysis, verb);
  renderStateRepos(analysis, verb);
  for (const w of analysis.warnings) {
    outputService.warn(w);
  }

  const totalChanges = countChanges(analysis, removingOrphanRepos, archivingGoneMachineRepos);
  if (totalChanges === 0) {
    outputService.success(t('commands.config.prune.nothingToPrune'));
  } else if (dryRun) {
    outputService.warn(t('commands.config.prune.dryRun', { count: totalChanges }));
  } else {
    outputService.success(t('commands.config.prune.completed', { count: totalChanges }));
  }
}

/**
 * `--purge-archived` destroys the disk keys of the whole archive, so it is held like `repo admin archive purge --all`: refused
 * to an AI before any machine is asked, and a person types the number of the records (`confirmPurgeAll`). Inside an executor
 * request it is refused for everyone: `config prune` takes a click there, while a disk key takes a security-key tap.
 */
function assertMayPurge(): void {
  assertPersonPurgesAll();
  if (currentRequestContext() === undefined) return;
  throw purgeRefusal('rdc repo admin archive purge --all');
}

/** An app that nobody can find leaves its backup strategy only when a person says so. Without one it stays, and that is said. */
async function mayDropIncludes(options: PruneCommandOptions): Promise<boolean> {
  // A run narrowed to other buckets changes no strategy (selectBuckets in config-prune.ts).
  const others = [options.certsOnly, options.archivesOnly, options.goneMachineRepos];
  if ((others.some(Boolean) && !options.refsOnly) || !personIsHere()) return false;
  const { keptRefs } = await analyzeConfigPrune({ ...options, dropIncludes: false });
  // One that is alone in its list stays in any case, so there is nothing to ask about it.
  const { keptRefs: always } = await analyzeConfigPrune({ ...options, dropIncludes: true });
  const isAlways = (ref: (typeof always)[number]) =>
    always.some(({ strategy, value }) => strategy === ref.strategy && value === ref.value);
  const asked = keptRefs.filter((ref) => !isAlways(ref));
  if (asked.length === 0) return false;
  const names = asked.map(({ strategy, value }) => `"${value}" (${strategy})`).join(', ');
  const answer = await personConfirms(
    `Backup strategies name apps that are not in this config any more: ${names}. If one was renamed, answer no and give the strategy its new name; without that it is not backed up. Take them out of the strategies?`
  );
  return answer === true;
}

/** The records that a run drops. One that it would drop and leaves is named: a machine keeps its disk, or nobody was asked. */
async function goingRecords(options: PruneCommandOptions): Promise<ArchivedRepository[]> {
  // Without the flag only the expired ones go, and then no machine is asked for the others.
  const all = options.purgeArchived
    ? await configService.listArchivedRepositories()
    : (await configService.expiredArchives()).expired;
  return options.keptDisks ? all : await passOverKept(all, options.purgeArchived);
}

/**
 * An entry of an app leaves the config with a person's yes alone. An agent at a terminal is refused, whatever it passes; the tool
 * of an assistant runs in a request, and there a person has approved this very run with a click (command-reversibility).
 */
function assertPersonArchives(): void {
  if (currentRequestContext() !== undefined || !isAgentEnvironment()) return;
  throw new CliExitError(
    ERROR_CODES.PERMISSION_DENIED,
    t('commands.config.prune.orphanReposAgent', { command: 'rdc config prune --orphan-repos' }),
    { details: ['AGENT_BLOCKED'] }
  );
}

async function handlePrune(options: PruneCommandOptions): Promise<void> {
  const onlyFlags = [options.certsOnly, options.archivesOnly, options.refsOnly].filter(Boolean);
  if (onlyFlags.length > 1) {
    throw new ValidationError(t('commands.config.prune.tooManyOnlyFlags'));
  }
  const dryRun = Boolean(options.dryRun);
  if (options.orphanRepos && !dryRun) assertPersonArchives();
  const purges = Boolean(options.purgeArchived) && !dryRun;
  if (purges) assertMayPurge();
  const going = await goingRecords(options);
  if (purges && going.length > 0 && !(await confirmPurgeAll(going, options))) return;
  outputService.info(t('commands.config.prune.scanning'));

  const run = { ...options, mayGo: new Set(going.map(archiveKeyOf)) };
  const analysis = dryRun
    ? await analyzeConfigPrune(run)
    : await applyConfigPrune({ ...run, dropIncludes: await mayDropIncludes(options) });
  renderAnalysis(analysis, dryRun, Boolean(options.orphanRepos), Boolean(options.goneMachineRepos));
}

export function registerPruneCommand(config: Command): void {
  config
    .command('prune')
    .summary(t('commands.config.prune.descriptionShort'))
    .description(t('commands.config.prune.description'))
    .option('--dry-run', t('commands.config.prune.dryRunOption'))
    .option('--certs-only', t('commands.config.prune.certsOnlyOption'))
    .option('--archives-only', t('commands.config.prune.archivesOnlyOption'))
    .option('--refs-only', t('commands.config.prune.refsOnlyOption'))
    .option('--purge-archived', t('commands.config.prune.purgeArchivedOption'))
    .option('--kept-disks', t('commands.repo.admin.archive.purge.keptDisksOption'))
    .option('--orphan-repos', t('commands.config.prune.orphanReposOption'))
    .option('--gone-machine-repos', t('commands.config.prune.goneMachineReposOption'))
    .action(async (options: PruneCommandOptions) => {
      try {
        await handlePrune(options);
      } catch (error) {
        handleError(error);
      }
    });
  rulesOn(config, 'prune', [
    oneOf(['certs-only', 'archives-only', 'refs-only']),
    requires('kept-disks', 'purge-archived'),
  ]);
}
