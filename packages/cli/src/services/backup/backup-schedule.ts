/**
 * Backup Schedule Service
 *
 * Pushes backup schedule configuration to remote machines via SSH.
 * Each strategy becomes one systemd service + timer pair per datastore of the
 * machine it reaches, plus one pair per per-repo cadence override
 * (backup-schedule-targets.ts). A run takes one snapshot whatever the number
 * of destinations.
 *
 * Deploy strategy: state-based reconciliation. Read remote state (existing
 * unit files + SHA-256 hashes + systemd status), diff against desired, only
 * touch what changed. In-flight backups are detected and block updates/
 * removes by default (`--force` to override). The mutation phase runs on the
 * machine as one `backup-schedule` job: writes are staged to `<path>.new` and
 * renamed, so a dropped connection never leaves a half-deployed unit, and
 * post-deploy the timers are re-queried to confirm they actually loaded.
 *
 * Implementation is split across:
 * - backup-schedule/unit-generator.ts, pure content generators
 * - backup-schedule/reconcile.ts     , read + diff + in-flight gate
 * - backup-schedule/execute.ts       , the job's payload + summary
 */

import { t } from '../../i18n/index.js';
import type { SFTPClient } from '../../remote/sftp/index.js';
import { refreshRepoLicensesBatch } from '../account/license.js';
import { configService } from '../config/config-resources.js';
import { machineNotFoundError } from '../config/machine-lookup.js';
import { outputService } from '../core/output.js';
import { setExitCode } from '../core/request-context.js';
import { pendingExitCode, runCommandJob } from '../jobs/command-job.js';
import { type PlannedStep, planStep } from '../jobs/steps.js';
import { machineConnections } from '../machine/machine-connection.js';
import { acquireRemoteRenet, readSSHKey } from '../renet/renet-execution.js';
import { REMOTE_RENET_PATH } from '../renet/renet-provisioner.js';
import {
  mayOfferReplacement,
  renetHoldReason,
  renetMayUpload,
} from '../renet/renet-upload-decision.js';
import { envFilePath, generateEnvFile } from './backup-env-file.js';
import { planToClear, planToLeave, sayNothingRuns } from './backup-schedule-clear.js';
import { guardOriginalsCover } from './backup-schedule-cover.js';
import { warnOfForksLeftOut } from './backup-schedule-deployed.js';
import { coversOwn, isUnscheduled, withoutEmptyDatastores } from './backup-schedule-empty.js';
import {
  buildSchedulePayload,
  emitPlanSummary,
  printDryRunUnitBodies,
  type SchedulePayload,
} from './backup-schedule-execute.js';
import { reportExpectations } from './backup-schedule-expectation.js';
import { assertOriginUnchanged, ownerRefusalOn } from './backup-schedule-owner.js';
import {
  accountServerForRenet,
  applyInFlightGate,
  computeDesiredUnits,
  computeReconcilePlan,
  parseStrategyFromPath,
  parseSystemctlShow,
  type ReconcileOptions,
  type ReconcilePlan,
  readRemoteState,
  resolveMachineCpuCount,
} from './backup-schedule-reconcile.js';
import { readUncarriedDatastores, scheduleSliceOf } from './backup-schedule-slice.js';
import type { ExpectedScheduleUnit } from './backup-schedule-status.js';
import {
  machineUnitSpecs,
  type ScheduledStrategy,
  type ScheduleUnitSpec,
  specRepoGuids,
} from './backup-schedule-targets.js';
import {
  syncTocKeys,
  type TocKeyTransport,
  tocKeyTargetsFor,
  tocKeyWarnings,
} from './backup-schedule-toc-key.js';
import {
  buildBackupCommands,
  cronToOnCalendar,
  generateServiceUnit,
  generateTimerUnit,
  sanitizeBackupOutput,
  sha256Hex,
} from './backup-schedule-unit-generator.js';
import { expectedAccountServerOrigin, storeFlagForRenet } from './backup-store-universe.js';

type PushScheduleOptions = ReconcileOptions & {
  /** Client-side steps the apply job carries on its ticket (they run after it, whoever observes it). */
  steps?: PlannedStep[];
  /** A repository has come or gone: a unit for a datastore that has none any more goes too. */
  afterChange?: boolean;
};

/**
 * What a push did: `removed` took the timers off a machine that nothing is bound to, or that has nothing to back up, without `options.steps`;
 * `dry-run` and `unchanged` made no job; `applied` ran the job to its end with `options.steps` run
 * after it; `pending` handed the ticket back, so the steps run when the job is observed finished.
 */
export type PushScheduleResult = 'dry-run' | 'unchanged' | 'applied' | 'removed' | 'pending';

/** The bound strategies that are on. A destination belongs to its strategy, so two of them may use one name for it. */
async function loadStrategies(
  strategyNames: string[]
): Promise<{ name: string; config: ScheduledStrategy }[]> {
  const strategies: { name: string; config: ScheduledStrategy }[] = [];
  for (const stratName of strategyNames) {
    const config = await configService.getBackupStrategy(stratName);
    if (!config) {
      throw new Error(`Backup strategy "${stratName}" not found in config`);
    }
    if (config.enabled === false) continue;
    strategies.push({ name: stratName, config });
  }
  return strategies;
}

export interface LocalMachine {
  ip: string;
  user: string;
  port?: number;
  datastore?: string;
}

/**
 * Provision renet + refresh licenses. Skipped in dry-run so the command
 * is purely read-only against the remote.
 */
export async function preDeployProvisioning(
  machineName: string,
  localConfig: Awaited<ReturnType<typeof configService.getLocalConfig>>,
  machine: LocalMachine,
  sshPrivateKey: string,
  options: PushScheduleOptions,
  needsLicence = true
): Promise<string> {
  if (options.dryRun) {
    // The stable `current` path, the same one a real deploy writes, so the
    // dry-run's expected ExecStart= hashes match the deployed unit files.
    return REMOTE_RENET_PATH;
  }
  if (renetMayUpload('provision')) {
    outputService.info(`Provisioning renet to ${machine.ip}...`);
  } else if (!mayOfferReplacement('provision')) {
    outputService.info(`Using the installed renet on ${machine.ip} (${renetHoldReason()}).`);
  }
  const { remotePath } = await acquireRemoteRenet(
    'provision',
    { renetPath: localConfig.renetPath },
    machine,
    sshPrivateKey,
    { debug: options.debug, machineName }
  );
  const repoRefresh = await refreshRepoLicensesBatch(
    machineName,
    machine,
    sshPrivateKey,
    remotePath
  );
  if (needsLicence && repoRefresh.scanned > 0 && repoRefresh.valid === 0) {
    throw new Error(
      'Backup deployment aborted: no valid repo licenses are available on target machine'
    );
  }
  if (repoRefresh.scanned > 0) {
    outputService.info(
      `Repo licenses refreshed: scanned ${repoRefresh.scanned}, issued ${repoRefresh.issued}, refreshed ${repoRefresh.refreshed}, unchanged ${repoRefresh.unchanged}, failed ${repoRefresh.failed}`
    );
  }
  // Units name the stable `current` path, never the versioned slot remotePath points at: a
  // versioned ExecStart= keeps running the replaced binary after an upgrade (2026-11-23,
  // hostinger stale_binary). remotePath stays the binary the license refresh above ran.
  return REMOTE_RENET_PATH;
}

/**
 * Warn about enabled strategies that no machine binds.
 *
 * The silent case this exists for is PARTIAL binding: with one strategy bound
 * and another orphaned, the deploy reported "unchanged" for the bound one and
 * exited 0, never mentioning that the other was configured but would never run.
 * The operator's only clue was a backup that silently did not happen.
 *
 * A warning rather than an error on purpose, a strategy staged before its
 * machine exists is legitimate, and throwing here would block deploys to
 * unrelated machines over a strategy that has nothing to do with them.
 */
async function warnAboutUnboundStrategies(
  machines: Record<string, { backupStrategies?: string[] } | undefined>
): Promise<void> {
  const bound = new Set<string>();
  for (const machine of Object.values(machines)) {
    for (const name of machine?.backupStrategies ?? []) bound.add(name);
  }

  const strategies = await configService.listBackupStrategies();
  const orphaned = Object.entries(strategies)
    .filter(([name, strategy]) => strategy.enabled !== false && !bound.has(name))
    .map(([name]) => name);

  for (const name of orphaned) {
    outputService.warn(
      `Backup strategy "${name}" is enabled but bound to no machine, so it will never run. ` +
        `Bind it with: rdc backup strategy bind ${name} -m <machine>`
    );
  }
}

/**
 * The unit specs for a machine's bound strategies, resolved through the active config: names become
 * GUIDs, only repositories placed on each datastore reach that datastore's unit, and per-repo cadence
 * overrides get units of their own.
 */
async function resolveUnitSpecs(
  machineName: string,
  strategies: { name: string; config: ScheduledStrategy }[]
): Promise<ScheduleUnitSpec[]> {
  const config = await configService.getCurrent();
  if (!config) throw new Error('No active config to resolve backup strategy repositories from');
  return machineUnitSpecs(strategies, config, machineName);
}

/**
 * The commands one strategy runs on a machine, resolved the way `backup schedule` resolves them.
 * For an on-demand run of a strategy that has no deployed unit. `onlyRepoGuid` narrows the run to one repository.
 */
export async function buildStrategyCommandsForMachine(
  machineName: string,
  strategyName: string,
  strategy: ScheduledStrategy,
  remoteRenetPath: string,
  accountServer?: string,
  renetHasStoreFlag = false,
  onlyRepoGuid?: string
): Promise<string[]> {
  const allSpecs = await resolveUnitSpecs(machineName, [{ name: strategyName, config: strategy }]);
  // One repo on demand: keep the units whose scope reaches it and narrow each to it alone.
  const specs =
    onlyRepoGuid === undefined
      ? allSpecs
      : allSpecs
          .filter((spec) =>
            spec.scope.include
              ? spec.scope.include.includes(onlyRepoGuid)
              : !spec.scope.exclude.includes(onlyRepoGuid)
          )
          .map((spec) => ({ ...spec, scope: { include: [onlyRepoGuid], exclude: [] } }));
  const commands: string[] = [];
  for (const spec of specs) {
    const enabled = spec.strategy.destinations.filter((d) => d.enabled !== false);
    commands.push(
      ...buildBackupCommands(
        spec.strategy,
        enabled,
        spec.datastore.path,
        remoteRenetPath,
        spec.scope,
        undefined,
        spec.strategy.schedule,
        undefined,
        accountServer,
        renetHasStoreFlag
      ).commands
    );
  }
  return commands;
}

/**
 * Re-render a machine's backup units after a repository was created, deleted, forked or renamed.
 *
 * A strategy that names a family covers its forks, and include/exclude lists resolve to GUIDs at
 * render time, so the unit text moves when the repository set does. The reconciler redeploys only
 * what changed (hash diff). Best-effort: the repository operation already happened, so a failure here
 * is reported, never thrown, and a backup running right now keeps its unit until the next attempt.
 *
 * Only the schedule's owner re-renders it (backup-schedule-repo-change.ts): the deployed units' recorded
 * account server is read first, in one exec, before renet is provisioned or a licence refreshed, and a
 * schedule another config owns, or one recording no owner, is left as it is.
 *
 * A run through the hosted executor holds a slice of the config (backup-schedule-slice.ts). When no bound strategy
 * names a repository it carries, the change moves no unit and nothing is read or said; when one does and the slice
 * lacks another entry the render needs, the warning names that entry and the command that has it.
 */
export async function reconcileSchedulesAfterRepoChange(
  machineName: string,
  options: { debug?: boolean } = {}
): Promise<boolean> {
  try {
    const localConfig = await configService.getLocalConfig();
    const machine = localConfig.machines[machineName];
    if (!machine?.backupStrategies?.length) return false;
    const slice = await scheduleSliceOf(machineName);
    if (slice && !slice.mayMove) return false;
    if (slice && slice.missing.length > 0) throw new ScheduleSliceError(machineName, slice.missing);
    const refusal = await ownerRefusalOn(machine, localConfig);
    if (refusal === 'no units') {
      if (await isUnscheduled(machineName)) {
        outputService.warn(t('commands.backup.schedule.noTimers', { machine: machineName }));
      }
      return false;
    }
    if (refusal !== undefined) {
      outputService.warn(
        `Backup schedule on ${machineName} was not re-rendered after the repository change: ${refusal}. Re-render it from the config that owns it: rdc backup schedule -m ${machineName}`
      );
      return false;
    }
    // A repository that comes or goes changes what is backed up. It never ends the schedule, which is a decision of its own.
    if (await isAllDisabled(machine.backupStrategies)) return false;
    await pushBackupSchedule(machineName, { debug: options.debug, afterChange: true });
    return true;
  } catch (error) {
    if (error instanceof ScheduleSliceError) {
      outputService.warn(
        t('commands.backup.schedule.sliceAfterChange', {
          machine: machineName,
          missing: error.missing.join(', '),
        })
      );
      return false;
    }
    outputService.warn(
      `Backup schedule on ${machineName} was not re-rendered after the repository change: ${error instanceof Error ? error.message : String(error)}. Re-run: rdc backup schedule -m ${machineName}`
    );
    return false;
  }
}

async function isAllDisabled(names: string[]): Promise<boolean> {
  const strategies = await Promise.all(names.map((name) => configService.getBackupStrategy(name)));
  return strategies.every((strategy) => strategy?.enabled === false);
}

/** A hosted run whose config slice lacks entries the machine's units are rendered from. */
class ScheduleSliceError extends Error {
  constructor(
    machineName: string,
    readonly missing: string[]
  ) {
    super(
      t('commands.backup.schedule.sliceRefused', {
        machine: machineName,
        missing: missing.join(', '),
      })
    );
    this.name = 'ScheduleSliceError';
  }
}

/** Refuse a push from a slice that lacks an entry the units are rendered from: the reconcile would drop those units. */
async function assertSliceHoldsSchedule(
  machineName: string,
  machine: LocalMachine,
  sshPrivateKey: () => Promise<string>
): Promise<void> {
  const slice = await scheduleSliceOf(machineName);
  if (!slice) return;
  if (slice.missing.length > 0) throw new ScheduleSliceError(machineName, slice.missing);
  const lease = await machineConnections.acquireFor(machine, await sshPrivateKey());
  try {
    const datastores = await readUncarriedDatastores(slice, lease.sftp);
    if (datastores.length > 0) throw new ScheduleSliceError(machineName, datastores);
  } finally {
    lease.release();
  }
}

/**
 * The units the config expects on a machine: its bound, enabled strategies rendered to unit specs.
 * A bound strategy whose specs cannot be resolved (an unknown repo name) is still listed under its
 * own name, so status reports it as not scheduled instead of dropping it.
 */
export async function expectedScheduleUnits(machineName: string): Promise<ExpectedScheduleUnit[]> {
  const config = await configService.getCurrent();
  const machine = config?.resources?.machines?.[machineName];
  if (!config || !machine) throw new Error(`Machine "${machineName}" not found`);
  const all = config.resources?.backupStrategies ?? {};
  const expected: ExpectedScheduleUnit[] = [];
  for (const name of machine.backupStrategies ?? []) {
    if (!(name in all)) continue;
    const strategy: ScheduledStrategy = all[name];
    if (strategy.enabled === false) continue;
    let specs: ScheduleUnitSpec[] | undefined;
    try {
      specs = machineUnitSpecs([{ name, config: strategy }], config, machineName);
    } catch {
      // It cannot be resolved, so nobody knows what it covers. One that covers nothing here is known to.
    }
    if (!specs || specs.length === 0) {
      expected.push({
        ...{ unitName: name, strategyName: name, schedule: strategy.schedule },
        ...(specs && { repoGuids: [] }),
      });
      continue;
    }
    for (const spec of specs) {
      expected.push({
        ...{ unitName: spec.unitName, strategyName: name, schedule: spec.schedule },
        repoGuids: specRepoGuids(spec, config, machineName),
      });
    }
  }
  return expected;
}

/**
 * The units `backup status` reads: the machine's expected scheduled units, narrowed to one strategy. A named
 * strategy with no unit spec is still listed under its own name, so status reports it as not scheduled.
 */
export async function expectedStatusUnits(
  machineName: string,
  strategyFilter?: string
): Promise<ExpectedScheduleUnit[]> {
  const localConfig = await configService.getLocalConfig();
  if (!localConfig.machines[machineName]) throw new Error(`Machine "${machineName}" not found`);
  const expected = (await expectedScheduleUnits(machineName)).filter(
    (u) => strategyFilter === undefined || u.strategyName === strategyFilter
  );
  if (strategyFilter !== undefined && expected.length === 0) {
    const strategy = await configService.getBackupStrategy(strategyFilter);
    expected.push({
      unitName: strategyFilter,
      strategyName: strategyFilter,
      schedule: strategy?.schedule ?? '',
    });
  }
  return expected;
}

function sftpTocKeyTransport(sftp: SFTPClient): TocKeyTransport {
  return {
    async run(command, stdin) {
      let stdout = '';
      const exitCode = await sftp.execStreaming(command, {
        ...(stdin === undefined ? {} : { stdin }),
        onStdout: (data) => {
          stdout += data.toString();
        },
        onStderr: () => {},
      });
      return { exitCode, stdout };
    },
  };
}

/**
 * Install the browse-listing public key of every repository the deploy covers. Best-effort: the schedule is the
 * deliverable, so a failure here is a warning, never a thrown deploy. A dry run reads and writes nothing.
 */
async function installTocKeys(
  sftp: SFTPClient,
  machineName: string,
  specs: ScheduleUnitSpec[],
  remoteRenetPath: string,
  options: PushScheduleOptions
): Promise<void> {
  try {
    const config = await configService.getCurrent();
    if (!config) return;
    const targets = tocKeyTargetsFor(config, machineName, specs);
    if (targets.length === 0) return;
    if (options.dryRun) {
      outputService.info(
        `Dry-run: would compare the TOC key of ${targets.length} repositor${targets.length === 1 ? 'y' : 'ies'}; nothing was read or written`
      );
      return;
    }
    const results = await syncTocKeys(sftpTocKeyTransport(sftp), remoteRenetPath, targets, {});
    for (const line of tocKeyWarnings(results)) outputService.warn(line);
  } catch (error) {
    outputService.warn(
      `TOC keys were not checked on ${machineName}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

/** Take every timer off a machine that has no enabled strategy. It needs no licence, and none of the steps of a deployed schedule. */
async function clearSchedule(
  machineName: string,
  machine: LocalMachine,
  sshPrivateKey: string,
  reason: string,
  options: PushScheduleOptions
): Promise<PushScheduleResult> {
  const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
  let plan: ReconcilePlan;
  try {
    plan = await planToClear(machineName, lease.sftp, reason, options);
  } finally {
    lease.release();
  }
  if (options.dryRun) return 'dry-run';
  const payload = buildSchedulePayload(plan, options);
  const result = await applyScheduleJob(machineName, payload, { ...options, steps: [] });
  if (result !== 'applied') return result;
  sayNothingRuns(machineName);
  return 'removed';
}

/** Take the units of this config off a machine that has nothing of its schedule any more. It needs no licence and no newer renet. */
async function leaveSchedule(
  machineName: string,
  machine: LocalMachine,
  sshPrivateKey: string,
  options: PushScheduleOptions
): Promise<PushScheduleResult> {
  const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
  let plan: ReconcilePlan | undefined;
  try {
    plan = await planToLeave(lease.sftp, options);
  } finally {
    lease.release();
  }
  const about = { machine: machineName };
  if (!plan) {
    outputService.info(t('commands.backup.schedule.nothingHere', about));
    return options.dryRun ? 'dry-run' : 'unchanged';
  }
  if (options.dryRun) return 'dry-run';
  const payload = buildSchedulePayload(plan, options);
  const result = await applyScheduleJob(machineName, payload, { ...options, steps: [] });
  if (result !== 'applied') return result;
  outputService.warn(t('commands.backup.schedule.left', about));
  return 'removed';
}

/** What the config wants on a machine. */
interface Wanted {
  bound: string[];
  strategies: { name: string; config: ScheduledStrategy }[];
  specs: ScheduleUnitSpec[];
}

/** Take the units off a machine that is to have none, for either reason. Undefined: it is to have some. */
async function clearWhenNone(
  machineName: string,
  machine: LocalMachine,
  sshPrivateKey: string,
  { bound, strategies, specs }: Wanted,
  options: PushScheduleOptions
): Promise<PushScheduleResult | undefined> {
  if (specs.length > 0) return undefined;
  if (strategies.length > 0) {
    // An app that is still here and that no strategy names any more is asked about as ever.
    await guardOriginalsCover(machineName, specs, options);
    return leaveSchedule(machineName, machine, sshPrivateKey, options);
  }
  const reason =
    bound.length > 0
      ? `All backup strategies bound to machine "${machineName}" are disabled`
      : `No backup strategies bound to machine "${machineName}". Bind with: rdc backup strategy bind <name> -m ${machineName}`;
  return clearSchedule(machineName, machine, sshPrivateKey, reason, options);
}

/** The units of the bound strategies. Throws for one that cannot be resolved. */
async function wantedUnits(
  machineName: string,
  strategies: Wanted['strategies'],
  options: PushScheduleOptions
): Promise<ScheduleUnitSpec[]> {
  if (strategies.length === 0) return [];
  const specs = await resolveUnitSpecs(machineName, strategies);
  return options.afterChange ? await withoutEmptyDatastores(machineName, specs) : specs;
}

/**
 * Push backup schedule to a remote machine.
 *
 * Reads machine.backupStrategies[] to determine which strategies to deploy.
 * See the module header for reconciliation semantics.
 */
export async function pushBackupSchedule(
  machineName: string,
  options: PushScheduleOptions = {}
): Promise<PushScheduleResult> {
  const localConfig = await configService.getLocalConfig();
  const machine = localConfig.machines[machineName];
  if (!machine) {
    throw await machineNotFoundError(machineName, localConfig.machines);
  }

  const strategyNames = machine.backupStrategies ?? [];
  const readKey = async (): Promise<string> =>
    localConfig.sshPrivateKey ?? (await readSSHKey(localConfig.ssh.privateKeyPath));
  await assertSliceHoldsSchedule(machineName, machine, readKey);

  const strategies = await loadStrategies(strategyNames);
  await warnAboutUnboundStrategies(localConfig.machines);
  // Resolved BEFORE anything touches the machine: an unknown repo name or a placement-less repo fails the deploy here, not inside a timer at 03:00.
  const specs = await wantedUnits(machineName, strategies, options);
  const sshPrivateKey = await readKey();

  // Before renet is provisioned or a licence refreshed: a mismatched origin must change nothing.
  if (!options.adoptOrigin) await assertOriginUnchanged(machineName, machine, sshPrivateKey);

  const wanted = { bound: strategyNames, strategies, specs };
  const cleared = await clearWhenNone(machineName, machine, sshPrivateKey, wanted, options);
  if (cleared) return cleared;
  await guardOriginalsCover(machineName, specs, options);
  await warnOfForksLeftOut(machineName, strategies, specs);

  const remoteRenetPath = await preDeployProvisioning(
    machineName,
    localConfig,
    machine,
    sshPrivateKey,
    options,
    // The repositories of others can be all that a unit for a whole datastore still covers. Their licences are not this config's.
    await coversOwn(machineName, specs)
  );

  const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
  const sftp = lease.sftp;
  let released = false;

  try {
    const cpuCount = await resolveMachineCpuCount(sftp);
    await installTocKeys(sftp, machineName, specs, remoteRenetPath, options);
    const desired = computeDesiredUnits(
      specs,
      remoteRenetPath,
      cpuCount,
      await accountServerForRenet(sftp, remoteRenetPath, expectedAccountServerOrigin()),
      await storeFlagForRenet(sftp, remoteRenetPath)
    );
    const remote = await readRemoteState(sftp, Array.from(desired.keys()));
    const plan = computeReconcilePlan(desired, remote);
    applyInFlightGate(plan, options.force ?? false);

    if (options.dryRun) {
      outputService.info(`Dry-run: plan for ${machineName}`);
      emitPlanSummary(plan);
      if (options.debug) printDryRunUnitBodies(plan);
      return 'dry-run';
    }

    emitPlanSummary(plan);
    if (!plan.daemonReloadNeeded) {
      outputService.info(`No changes needed on ${machineName}`);
      await reportExpectations(machineName);
      return 'unchanged';
    }

    // The reads are done: release the connection before the job opens its own.
    lease.release();
    released = true;
    const payload = buildSchedulePayload(plan, options);
    // On the ticket, so that whoever sees the job finished reports, also after a start that handed it back.
    const steps = [...(options.steps ?? []), planStep('reportBackupExpectations')];
    return await applyScheduleJob(machineName, payload, { ...options, steps });
  } finally {
    if (!released) lease.release();
  }
}

/**
 * Apply the plan as ONE `backup-schedule` job. The unit bodies (env files carry credentials) ride the job's stdin
 * payload, never an argument or a step param.
 */
async function applyScheduleJob(
  machineName: string,
  payload: SchedulePayload,
  options: PushScheduleOptions
): Promise<PushScheduleResult> {
  const outcome = await runCommandJob(
    'backup schedule',
    {
      functionName: 'backup-schedule',
      machineName,
      commandKind: { name: 'backup-schedule', payload: JSON.stringify(payload) },
      debug: options.debug,
      captureOutput: true,
    },
    options.steps ?? []
  );
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return 'pending';
  }
  if (!outcome.result.success) {
    const detail = outcome.result.error ?? outcome.result.stderr?.trim() ?? '';
    throw new Error(
      `Applying the backup schedule on ${machineName} failed${detail ? `: ${detail}` : ''}`
    );
  }
  if (options.debug && outcome.result.stdout) outputService.info(outcome.result.stdout.trimEnd());
  return 'applied';
}

/** @internal Exported for unit tests and ad-hoc backup execution. */
export const _testing = {
  generateServiceUnit,
  generateTimerUnit,
  cronToOnCalendar,
  buildBackupCommands,
  generateEnvFile,
  envFilePath,
  sha256Hex,
  computeReconcilePlan,
  applyInFlightGate,
  parseStrategyFromPath,
  parseSystemctlShow,
  preDeployProvisioning,
};
export { renderBackupScheduleStatus } from './backup-schedule-status-view.js';
export { sanitizeBackupOutput };
