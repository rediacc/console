import { formatDuration } from '@rediacc/shared/backup/duration';
import { BACKUP_DEFAULTS } from '@rediacc/shared/config';
import { SENSITIVITY_REGISTRY } from '@rediacc/shared/config-schema';
import { type Command, Option } from 'commander';
import { t } from '../i18n/index.js';
import { planName } from '../services/account/plan-name.js';
import {
  registerStrategyReplication,
  removeReplicationRulesFor,
  replicateDestinations,
} from '../services/backup/backup-replication.js';
import {
  type CronCadence,
  hasAccountToken,
  pushStrategyRetention,
  retentionCronMismatches,
} from '../services/backup/backup-retention.js';
import {
  defaultKeepWithin,
  defaultRpoDeps,
  planRpoChange,
  type RpoDeps,
} from '../services/backup/backup-rpo-plan.js';
import {
  cronFloorReason,
  strategyUnschedulableReason,
  uncheckedTargets,
} from '../services/backup/backup-strategy-validate.js';
import { configService } from '../services/config/config-resources.js';
import {
  bindBackupStrategy,
  removeStrategyChecked,
  unbindBackupStrategy,
} from '../services/config/config-strategy-binding.js';
import { outputService } from '../services/core/output.js';
import type { BackupStrategyConfig } from '../types/index.js';
import { excludes, requires, rulesOn } from '../utils/command-rules.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { assertAgentMaySetRetention } from './backup-strategy-guard.js';
import {
  assertReplicaIsNotSelfCopy,
  buildStrategyUpdate,
  resolveEnabledFlag,
  upsertBackupDestination,
} from './backup-strategy-options.js';
import {
  dropReplicationForMachine,
  reportReplication,
  syncReplicationRules,
  syncStrategyEnabledRules,
  withReplication,
} from './backup-strategy-replication.js';
import { machinesCell, strategyBindings, strategyRow } from './backup-strategy-rows.js';

/**
 * Refuse repo names the active config does not know. A typo in --include would otherwise schedule a backup of nothing (or, for exclude, of everything), and surface only as a missing snapshot. Every unknown name is reported at once, and the check runs before anything is written.
 */
async function assertKnownRepoNames(names: string[] | undefined): Promise<void> {
  const unknown: string[] = [];
  for (const name of names ?? []) {
    // `name:*` is the family, known when its bare name is.
    if (!(await configService.getRepository(name.replace(/:\*$/, '')))) unknown.push(name);
  }
  if (unknown.length > 0) {
    throw new ValidationError(
      `Unknown repository ${unknown.length === 1 ? 'name' : 'names'}: ${unknown.map((n) => `"${n}"`).join(', ')}. Names must match repositories in the active config (rdc repo list).`
    );
  }
}

/** The config schema drops a key it does not declare, so a build whose schema (read through its field registry) lacks the switch refuses it: a "saved" would leave the forks without the backup asked for. */
function assertForkSwitchStorable(name: string): void {
  if (!SENSITIVITY_REGISTRY.has('/resources/backupStrategies/*/includeForks')) {
    throw new ValidationError(
      t('commands.backup.strategy.set.includeForksNotStored', { strategy: name })
    );
  }
}

/**
 * Refuse to bind a strategy `backup schedule` could not turn into a unit, through the same rules schedule applies (strategyUnschedulableReason). Disabled destinations are skipped, as the scheduler skips them.
 */
export async function assertStrategyBindable(strategyName: string): Promise<string[]> {
  const strategy = await configService.getBackupStrategy(strategyName);
  if (!strategy) return [];
  const enabled = strategy.destinations.filter((d) => d.enabled !== false);
  const reason = strategyUnschedulableReason(strategy, enabled);
  if (reason) {
    throw new ValidationError(
      `Strategy "${strategyName}" cannot be scheduled, not bound. ${reason}`
    );
  }
  // No store list client exists in the CLI, so registration is not checked offline; the caller says so.
  return uncheckedTargets(enabled, undefined);
}

export async function applyBackupStrategyOptions(
  name: string,
  options: {
    destination?: string;
    target?: string;
    replicateFrom?: string;
    cron?: string;
    mode?: string;
    bwlimit?: string;
    readBwlimit?: string;
    cpuLimit?: string;
    include?: string;
    exclude?: string;
    includeForks?: boolean;
    retention?: string;
    rpo?: string;
    repoRpo?: string[];
    repoCellSize?: string[];
    /** `--no-estimate` makes this false; undefined and true both estimate. */
    estimate?: boolean;
    dryRun?: boolean;
    enable?: boolean;
    disable?: boolean;
  },
  deps: RpoDeps = defaultRpoDeps
): Promise<RetentionFill | undefined> {
  const enabled = resolveEnabledFlag(options.enable, options.disable);
  const targetsDestination = Boolean(options.destination);
  if (!targetsDestination && options.target !== undefined) {
    throw new ValidationError(t('commands.backup.strategy.set.targetNeedsDestination'));
  }
  if (!targetsDestination && options.replicateFrom !== undefined) {
    throw new ValidationError(t('commands.backup.strategy.set.replicateFromNeedsDestination'));
  }
  if (targetsDestination && options.readBwlimit !== undefined) {
    throw new ValidationError(t('commands.backup.strategy.set.readBwlimitStrategyOnly'));
  }

  if (targetsDestination && options.cpuLimit !== undefined) {
    throw new ValidationError(t('commands.backup.strategy.set.cpuLimitStrategyOnly'));
  }

  if (options.destination) {
    await assertReplicaIsNotSelfCopy({
      strategyName: name,
      destinationName: options.destination,
      target: options.target,
      replicateFrom: options.replicateFrom,
    });
  }

  // Strategy fields and destination fields are applied in the SAME call. This used to be an either/or, so creating a strategy with a destination took two invocations, and the first one, `set <new> --destination …`, silently produced a strategy with an empty schedule.
  //
  // `--bwlimit` and `--enable/--disable` stay scoped to the destination when one is named, which is what they have always meant there: `set s --destination d --disable` disables that destination, not the whole strategy.
  const update = buildStrategyUpdate(
    { ...options, bwlimit: targetsDestination ? undefined : options.bwlimit },
    targetsDestination ? undefined : enabled
  );

  if (options.includeForks) assertForkSwitchStorable(name);
  await assertKnownRepoNames(update.include);
  await assertKnownRepoNames(update.exclude);

  // A cron under the 5-minute floor is refused where it is typed, not when the unit is rendered.
  if (options.cron !== undefined) {
    const floor = cronFloorReason(options.cron, 'Schedule');
    if (floor) throw new ValidationError(floor);
  }
  const fill = await applyTargetOptions(name, options, update, deps);
  if (options.dryRun) return undefined;

  // The rules the server holds follow the stored destinations, so the strategy as it stood is kept to find what a change leaves stale.
  const previous = await configService.getBackupStrategy(name);
  if (update.retention !== undefined) await assertAgentMaySetRetention({ ...previous, ...update });

  // Order matters: upsertBackupDestination reads the stored strategy to merge destination defaults, so the strategy has to exist before the destination is attached. These cannot run in parallel.
  if (!targetsDestination || Object.keys(update).length > 0) {
    await configService.setBackupStrategy(name, update);
  }

  if (options.destination) {
    await upsertBackupDestination({
      strategyName: name,
      destinationName: options.destination,
      enabled,
      bwlimit: options.bwlimit,
      target: options.target,
      replicateFrom: options.replicateFrom,
    });
    if (
      enabled !== undefined ||
      options.replicateFrom !== undefined ||
      options.target !== undefined
    ) {
      await syncReplicationRules(name, previous);
    }
  } else if (enabled !== undefined) {
    await syncStrategyEnabledRules(name, enabled);
    if (!enabled) await sayTimersRunOn(name);
  }

  // Warn after the write, from the stored result: `--cron` alone can invalidate a retention set earlier.
  if (options.retention !== undefined || options.cron !== undefined) {
    await warnRetentionCronMismatch(name);
  }
  return fill;
}

/** A retention filled in because a target was declared with none, so the caller pushes it like an explicit one. */
interface RetentionFill {
  seconds: number;
}

/**
 * The target options of one `strategy set`: fold them into `update`, gate them on the churn estimate,
 * fill the default window, and report. Throws before anything is written. A dry run goes through all
 * of it, estimate included, and the caller stops short of the write.
 */
async function applyTargetOptions(
  name: string,
  options: {
    rpo?: string;
    repoRpo?: string[];
    repoCellSize?: string[];
    estimate?: boolean;
    dryRun?: boolean;
    retention?: string;
  },
  update: Partial<BackupStrategyConfig>,
  deps: RpoDeps
): Promise<RetentionFill | undefined> {
  const stored = await configService.getBackupStrategy(name);
  const change = planRpoChange(stored, options);
  if (change.asks.length === 0 && change.summary.length === 0) return undefined;
  Object.assign(update, change.update);

  if (change.asks.length > 0 && options.estimate !== false) {
    const report = await deps.estimate(change.asks);
    if (!report) {
      const refs = change.asks.map((a) => a.ref ?? name).join(', ');
      throw new ValidationError(t('commands.backup.strategy.set.noMeasurement', { refs }));
    }
    for (const line of report.lines) outputService.report(line);
  }
  for (const { ref, size } of change.reseeds) {
    outputService.warn(t('commands.backup.strategy.set.reseedWarning', { ref, size }));
  }

  let fill: RetentionFill | undefined;
  if (change.asks.length > 0 && !stored?.retention && options.retention === undefined) {
    fill = await fillDefaultWindow(name, update, deps);
  }
  if (options.dryRun) {
    outputService.info(
      t('commands.backup.strategy.set.dryRun', {
        strategy: name,
        changes: change.summary.join('; '),
      })
    );
  }
  return fill;
}

/** No retention is declared and a target is: keep every snapshot within the plan's default window, and say so. */
async function fillDefaultWindow(
  name: string,
  update: Partial<BackupStrategyConfig>,
  deps: RpoDeps
): Promise<RetentionFill | undefined> {
  const window = defaultKeepWithin(await deps.planCode());
  if (window.kind === 'window') {
    update.retention = { keepWithinSeconds: window.seconds };
    outputService.info(
      t('commands.backup.strategy.set.retentionDefaulted', {
        strategy: name,
        window: formatDuration(window.seconds),
        plan: planName(window.plan),
      })
    );
    return { seconds: window.seconds };
  }
  outputService.warn(
    window.kind === 'no-storage'
      ? t('commands.backup.strategy.set.retentionDefaultNoStorage', { plan: planName(window.plan) })
      : t('commands.backup.strategy.set.retentionDefaultNoPlan')
  );
  return undefined;
}

function cadenceLabel(cadence: CronCadence): string {
  switch (cadence) {
    case 'weekly':
      return t('commands.backup.strategy.set.cadence.weekly');
    case 'monthly':
      return t('commands.backup.strategy.set.cadence.monthly');
    default:
      return t('commands.backup.strategy.set.cadence.daily');
  }
}

/** A change of the config stops nothing on a machine. */
const timersRunOn = (strategy: string, machines: string[]): string =>
  `Timers of "${strategy}" that are on a machine already run on until the schedule is deployed again: ${machines.map((name) => `rdc backup schedule -m ${name}`).join(', ')}`;

async function sayTimersRunOn(strategy: string): Promise<void> {
  const { machines } = await configService.getLocalConfig();
  const bound = Object.keys(machines).filter((name) =>
    machines[name]?.backupStrategies?.includes(strategy)
  );
  if (bound.length > 0) outputService.info(timersRunOn(strategy, bound));
}

/** F7: a retention knob the strategy's cron can never fill is saved but called out. */
async function warnRetentionCronMismatch(name: string): Promise<void> {
  const strategy = await configService.getBackupStrategy(name);
  if (!strategy?.schedule) return;
  for (const { knob, cadence } of retentionCronMismatches(strategy.retention, strategy.schedule)) {
    outputService.warn(
      t('commands.backup.strategy.set.retentionCronMismatch', {
        strategy: name,
        knob,
        cron: strategy.schedule,
        cadence: cadenceLabel(cadence),
      })
    );
  }
}

/**
 * Apply a just-saved strategy retention to the lineages the strategy covers. The config write has
 * already happened, so a server that cannot be reached is a warning, not a failed command.
 */
async function applyRetentionNow(name: string): Promise<void> {
  const strategy = await configService.getBackupStrategy(name);
  if (!strategy?.retention) return;
  if (!hasAccountToken()) {
    outputService.warn(t('commands.backup.strategy.set.retentionNotPushed', { strategy: name }));
    return;
  }
  try {
    const { pushed } = await pushStrategyRetention(strategy, { overwrite: true });
    outputService.info(t('commands.backup.strategy.set.retentionPushed', { count: pushed }));
  } catch (error) {
    // A 4xx is the server's verdict on this retention (plan limits, bad values): retrying cannot help, so it fails the command with the server's message. A 408 or 429 is not a verdict, a later run succeeds, so it warns like every other failure (an unreachable server, a 5xx, or a local error with no HTTP status).
    const status = (error as { status?: unknown } | null)?.status;
    const transient = status === 408 || status === 429;
    if (typeof status === 'number' && status >= 400 && status < 500 && !transient) throw error;
    outputService.warn(
      t('commands.backup.strategy.set.retentionPushFailed', {
        strategy: name,
        reason: error instanceof Error ? error.message : String(error),
      })
    );
  }
}

/** Commander accumulator for a repeatable option. */
function collectRepeated(value: string, previous: string[]): string[] {
  return [...previous, value];
}

/** Register the `backup strategy` subgroup (named backup strategy records). */
export function registerBackupStrategyCommands(backup: Command): void {
  const group = backup.command('strategy').description(t('commands.backup.strategy.description'));

  group
    .command('set')
    .argument('<strategy>', t('options.strategyName'))
    .summary(t('commands.backup.strategy.set.descriptionShort'))
    .description(t('commands.backup.strategy.set.description'))
    .option('--destination <name>', t('commands.backup.strategy.set.optionDestination'))
    .option('--target <storeId>', t('commands.backup.strategy.set.optionTarget'))
    .option('--replicate-from <storeId>', t('commands.backup.strategy.set.optionReplicateFrom'))
    .option('--cron <expression>', t('commands.backup.strategy.set.optionCron'))
    .addOption(
      new Option('--mode <mode>', t('commands.backup.strategy.set.optionMode')).choices([
        'hot',
        'cold',
      ])
    )
    .option('--bwlimit <limit>', t('commands.backup.strategy.set.optionBwlimit'))
    .option('--read-bwlimit <limit>', t('commands.backup.strategy.set.optionReadBwlimit'))
    .option('--cpu-limit <percent>', t('commands.backup.strategy.set.optionCpuLimit'))
    .option('--include <repos>', t('commands.backup.strategy.set.optionInclude'))
    .option('--exclude <repos>', t('commands.backup.strategy.set.optionExclude'))
    .option('--include-forks', t('commands.backup.strategy.set.optionIncludeForks'))
    .option('--no-include-forks', t('commands.backup.strategy.set.optionNoIncludeForks'))
    .option('--retention <spec>', t('commands.backup.strategy.set.optionRetention'))
    .option('--rpo <duration>', t('commands.backup.strategy.set.optionRpo'))
    .option(
      '--repo-rpo <ref=duration>',
      t('commands.backup.strategy.set.optionRepoRpo'),
      collectRepeated,
      []
    )
    .option(
      '--repo-cell-size <ref=size>',
      t('commands.backup.strategy.set.optionRepoCellSize'),
      collectRepeated,
      []
    )
    .option('--no-estimate', t('commands.backup.strategy.set.optionNoEstimate'))
    .option('--dry-run', t('commands.backup.strategy.set.optionDryRun'))
    .option('--enable', t('commands.backup.strategy.set.optionEnable'))
    .option('--disable', t('commands.backup.strategy.set.optionDisable'))
    .action(async (strategy: string, options) => {
      try {
        const fill = await applyBackupStrategyOptions(strategy, options);
        if (options.dryRun) return;
        outputService.success(t('commands.backup.strategy.set.saved'));
        if (options.retention !== undefined || fill) await applyRetentionNow(strategy);
      } catch (error) {
        handleError(error);
      }
    });
  rulesOn(group, 'set', [
    requires('target', 'destination'),
    requires('replicate-from', 'destination'),
    excludes('destination', 'read-bwlimit'),
  ]);

  group
    .command('bind')
    .argument('<strategy>', t('options.strategyName'))
    .requiredOption('-m, --machine <name>', t('commands.repo.machineOption'))
    .summary(t('commands.backup.strategy.bind.descriptionShort'))
    .description(t('commands.backup.strategy.bind.description'))
    .action(async (strategy: string, options: { machine: string }) => {
      try {
        const unchecked = await assertStrategyBindable(strategy);
        if (unchecked.length > 0) {
          outputService.info(
            t('commands.backup.strategy.bind.uncheckedTargets', { targets: unchecked.join(', ') })
          );
        }
        const bound = await bindBackupStrategy(options.machine, strategy);
        // The bind is written; a rule that cannot be registered is a warning, and a later `bind` or `set` retries it.
        await withReplication(await configService.getBackupStrategy(strategy), async (found) => {
          reportReplication(
            await registerStrategyReplication(found, options.machine),
            'registered'
          );
        });
        outputService.success(
          bound
            ? t('commands.backup.strategy.bind.bound', {
                strategy,
                machine: options.machine,
              })
            : t('commands.backup.strategy.bind.alreadyBound', {
                strategy,
                machine: options.machine,
              })
        );
      } catch (error) {
        handleError(error);
      }
    });

  group
    .command('unbind')
    .argument('<strategy>', t('options.strategyName'))
    .requiredOption('-m, --machine <name>', t('commands.repo.machineOption'))
    .summary(t('commands.backup.strategy.unbind.descriptionShort'))
    .description(t('commands.backup.strategy.unbind.description'))
    .action(async (strategy: string, options: { machine: string }) => {
      try {
        const stored = await configService.getBackupStrategy(strategy);
        const removed = await unbindBackupStrategy(options.machine, strategy);
        if (removed) await dropReplicationForMachine(stored, options.machine);
        if (removed) outputService.info(timersRunOn(strategy, [options.machine]));
        outputService.success(
          removed
            ? t('commands.backup.strategy.unbind.unbound', {
                strategy,
                machine: options.machine,
              })
            : t('commands.backup.strategy.unbind.notBound', {
                strategy,
                machine: options.machine,
              })
        );
      } catch (error) {
        handleError(error);
      }
    });

  group
    .command('remove')
    .argument('<strategy>', t('options.strategyName'))
    .summary(t('commands.backup.strategy.remove.descriptionShort'))
    .description(t('commands.backup.strategy.remove.description'))
    .option('--destination <name>', t('commands.backup.strategy.remove.optionDestination'))
    // --unbind applies to removing the whole strategy; with --destination it would be silently ignored.
    .addOption(
      new Option('--unbind', t('commands.backup.strategy.remove.optionUnbind')).conflicts(
        'destination'
      )
    )
    .action(async (strategy: string, options) => {
      try {
        if (options.destination) {
          const stored = await configService.getBackupStrategy(strategy);
          const gone = stored?.destinations.filter((d) => d.name === options.destination);
          await configService.removeBackupDestination(strategy, options.destination);
          if (stored && gone && gone.length > 0) {
            await withReplication({ ...stored, destinations: gone }, async (found) => {
              reportReplication(
                await removeReplicationRulesFor(found, replicateDestinations(found, false)),
                'removed'
              );
            });
          }
        } else {
          const stored = await configService.getBackupStrategy(strategy);
          const unbound = await removeStrategyChecked(strategy, options.unbind === true);
          for (const machine of unbound) await dropReplicationForMachine(stored, machine);
          if (unbound.length > 0) {
            outputService.warn(
              t('commands.backup.strategy.remove.unboundWarn', {
                strategy,
                machines: unbound.join(', '),
              })
            );
          }
        }
        outputService.success(t('commands.backup.strategy.remove.removed'));
      } catch (error) {
        handleError(error);
      }
    });

  group
    .command('list')
    .summary(t('commands.backup.strategy.list.descriptionShort'))
    .description(t('commands.backup.strategy.list.description'))
    .action(async () => {
      try {
        const strategies = await configService.listBackupStrategies();
        const names = Object.keys(strategies);
        // A strategy is only ever deployed to machines that bind it, so a listing without bindings cannot answer "why did this not run?".
        const boundTo = await strategyBindings();
        const rows = names.map((name) => {
          const s = strategies[name];
          return {
            name,
            schedule: s.schedule,
            mode: s.mode ?? BACKUP_DEFAULTS.MODE,
            destinations: s.destinations.length,
            enabled: s.enabled !== false,
            machines: machinesCell(boundTo.get(name)),
          };
        });
        // Rows go to stdout in every format (an empty list is `[]` under -o json); the notice is prose on stderr.
        outputService.print(rows, getOutputFormat());
        if (rows.length === 0) outputService.info(t('commands.backup.strategy.show.notConfigured'));
      } catch (error) {
        handleError(error);
      }
    });

  group
    .command('show')
    .argument('[strategy]', t('options.strategyName'))
    .summary(t('commands.backup.strategy.show.descriptionShort'))
    .description(t('commands.backup.strategy.show.description'))
    .action(async (strategy: string | undefined) => {
      try {
        if (strategy) {
          const found = await configService.getBackupStrategy(strategy);
          if (!found) {
            throw new ValidationError(
              t('commands.backup.strategy.show.notFound', { name: strategy })
            );
          }
          const machines = (await strategyBindings()).get(strategy);
          outputService.print([strategyRow(strategy, found, machines)], getOutputFormat());
          return;
        }
        const strategies = await configService.listBackupStrategies();
        const boundTo = await strategyBindings();
        const rows = Object.entries(strategies).map(([name, s]) =>
          strategyRow(name, s, boundTo.get(name))
        );
        outputService.print(rows, getOutputFormat());
        if (rows.length === 0) outputService.info(t('commands.backup.strategy.show.notConfigured'));
      } catch (error) {
        handleError(error);
      }
    });
}
