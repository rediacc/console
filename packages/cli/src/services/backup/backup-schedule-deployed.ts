/**
 * What the backup units on a machine really cover, read from their own commands, where that differs from the config:
 *
 * - an app that the config schedules and the timers exclude, because it was a fork when they were made;
 * - a fork that the timers still back up: units made by rdc 4.0.1, or before `--include-forks` was taken off.
 *
 * `backup status` says both while the units stand, and a deploy names the forks that it is about to leave out.
 */

import { parseDurationSeconds } from '@rediacc/shared/backup/duration';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { machineConnections } from '../machine/machine-connection.js';
import { readSSHKey } from '../renet/renet-execution.js';
import { parseStrategyFromPath } from './backup-schedule-reconcile.js';
import { isMadeByThisRun } from './backup-schedule-repo-change.js';
import type { ExpectedScheduleUnit } from './backup-schedule-status.js';
import {
  coverageByGuid,
  knownForks,
  knownForksByDatastore,
  repoRefs,
  type ScheduleUnitSpec,
} from './backup-schedule-targets.js';

const UNITS = '/etc/systemd/system/rediacc-backup-*';
const SNAPSHOT = ' backup snapshot ';
/** Ends a command in the shell line of a unit, where others can follow it: the next destination, or the verify. */
const COMMAND_END = ' ;';
const CALENDAR = 'OnCalendar=';
/** Every setting by which a person can give a timer a time: OnCalendar, OnUnitActiveSec and the others. */
const ANY_TIME = '^[[:space:]]*On[A-Z][A-Za-z]*[[:space:]]*=';
/** The last line of a complete answer. Without it no timers and a read that failed would look the same. */
const COMPLETE = 'read-to-the-end';

/**
 * The snapshot commands of the machine's backup units and the calendars of their timers, one `<unit file>:<line>` per line.
 * Throws unless all were read.
 */
export async function readDeployedSnapshots(machineName: string): Promise<string> {
  const localConfig = await configService.getLocalConfig();
  const machine = localConfig.machines[machineName];
  if (!machine) throw new Error(`Machine "${machineName}" not found`);
  const key = localConfig.sshPrivateKey ?? (await readSSHKey(localConfig.ssh.privateKeyPath));
  const lease = await machineConnections.acquireFor(machine, key);
  try {
    let out = '';
    const exitCode = await lease.sftp.execStreaming(
      `sudo sh -c "grep -H -- '${SNAPSHOT}' ${UNITS}.service 2>/dev/null; grep -H '^${CALENDAR}' ${UNITS}.timer 2>/dev/null; grep -rH '${ANY_TIME}' ${UNITS}.timer.d 2>/dev/null; echo ${COMPLETE}"`,
      {
        onStdout: (data) => {
          out += data.toString();
        },
        onStderr: () => {},
      }
    );
    const end = out.lastIndexOf(COMPLETE);
    if (exitCode !== 0 || end === -1) {
      throw new Error(
        `The backup timers on ${machineName} could not be read (exit ${exitCode}), so nobody can tell what they back up`
      );
    }
    return out.slice(0, end);
  } finally {
    lease.release();
  }
}

export interface DeployedSnapshot {
  unit: string;
  datastore: string | undefined;
  include: Set<string>;
  exclude: Set<string>;
  /** The longest time between two runs, as the command says it to the account server. Undefined: it does not say. */
  gapSeconds: number | undefined;
  /**
   * The calendar lines of its timer, on each of which it runs. Empty: the timer has none that was read, or somebody has
   * set its times by `systemctl edit`, which adds to them or replaces them and stays in force after a deploy.
   */
  calendar: string[];
}

/** Whether a deployed command takes in a repository that is on the datastore mounted at `path`. */
export function takesIn(
  { datastore, include, exclude }: DeployedSnapshot,
  path: string,
  guid: string
): boolean {
  return include.size > 0 ? include.has(guid) : datastore === path && !exclude.has(guid);
}

/** A target of a unit is its gap. Without one the unit has the longest gap of its cron. */
function gapOf(command: string): number | undefined {
  const [said] = [
    ...flagValues(command, '--target'),
    ...flagValues(command, '--expected-interval'),
  ];
  return said === undefined ? undefined : parseDurationSeconds(said);
}

/** Every value of one flag in a command. */
function flagValues(command: string, flag: string): string[] {
  const words = command.split(/[\s'"]+/);
  return words.flatMap((word, i) => (word === flag && i + 1 < words.length ? [words[i + 1]] : []));
}

/** Every snapshot command of {@link readDeployedSnapshots}. A unit with several destinations has them in one line. */
export function parseSnapshots(output: string): DeployedSnapshot[] {
  const calendars = new Map<string, string[]>();
  const edited = new Set<string>();
  for (const line of output.split('\n')) {
    const [, file, calendar] = /^(\S+\.timer):OnCalendar=(.*)$/.exec(line) ?? [];
    const unit = file === undefined ? undefined : parseStrategyFromPath(file)?.strategy;
    const [, editedUnit] = /\/rediacc-backup-(\S+)\.timer\.d\/[^:]*:\s*On[A-Z]/.exec(line) ?? [];
    if (editedUnit !== undefined) edited.add(editedUnit);
    if (unit !== undefined) calendars.set(unit, [...(calendars.get(unit) ?? []), calendar.trim()]);
  }
  return output.split('\n').flatMap((line) => {
    const colon = line.indexOf(':');
    const unit = parseStrategyFromPath(line.slice(0, colon))?.strategy;
    if (colon === -1 || unit === undefined) return [];
    return line
      .slice(colon + 1)
      .split(SNAPSHOT)
      .slice(1)
      .map((rest) => rest.split(COMMAND_END)[0])
      .map((command) => ({
        unit,
        datastore: flagValues(command, '--datastore').at(0),
        include: new Set(flagValues(command, '--repo')),
        exclude: new Set(flagValues(command, '--exclude-repo')),
        gapSeconds: gapOf(command),
        calendar: edited.has(unit) ? [] : (calendars.get(unit) ?? []),
      }));
  });
}

/** A fork that the units on the machine back up and the config does not, with the units that do. */
export interface LeavingFork {
  ref: string;
  guid: string;
  units: string[];
}

/** The known forks that the deployed `snapshots` back up and that are not among the `covered` GUIDs of the config. */
export function leavingForks(
  snapshots: string,
  covered: ReadonlySet<string>,
  config: RdcConfig,
  machineName: string
): LeavingFork[] {
  const deployed = parseSnapshots(snapshots);
  const refs = new Map(repoRefs(config).map(({ ref, guid }) => [guid, ref]));
  return knownForksByDatastore(config, machineName).flatMap(({ path, guids }) =>
    guids.flatMap((guid) => {
      const by = deployed.filter((snapshot) => takesIn(snapshot, path, guid));
      if (covered.has(guid) || by.length === 0) return [];
      return [{ ref: refs.get(guid) ?? guid, guid, units: [...new Set(by.map((d) => d.unit))] }];
    })
  );
}

/**
 * The known forks that the deployed `snapshots` provably leave out: a unit runs on the fork's datastore, and no unit of
 * the machine takes it in. A datastore without any command in the answer proves nothing.
 */
export function forksOutOfTimers(
  snapshots: string,
  config: RdcConfig,
  machineName: string
): Set<string> {
  const deployed = parseSnapshots(snapshots);
  const taken = new Set(
    leavingForks(snapshots, new Set(), config, machineName).map(({ guid }) => guid)
  );
  return new Set(
    knownForksByDatastore(config, machineName)
      .filter(({ path }) => deployed.some(({ datastore }) => datastore === path))
      .flatMap(({ guids }) => guids.filter((guid) => !taken.has(guid)))
  );
}

/** An app that the config schedules and a deployed timer leaves out. */
export interface LeftOutApp {
  name: string;
  strategy: string;
}

/** The originals that a unit excludes although its strategy, which cannot be resolved any more, does not name them for that. */
function excludedOriginals(
  excluded: Set<string>,
  strategyName: string,
  config: RdcConfig
): string[] {
  const named = config.resources?.backupStrategies?.[strategyName]?.exclude ?? [];
  const onPurpose = new Set(named.map((ref) => ref.split(':')[0]));
  const forks = knownForks(config);
  return repoRefs(config)
    .filter(
      ({ ref, guid }) => excluded.has(guid) && !forks.has(guid) && !onPurpose.has(ref.split(':')[0])
    )
    .map(({ guid }) => guid);
}

/**
 * What the timers on the machine do not cover of what the config schedules, unit by unit. A fork that became the
 * original of its app stays excluded until the next deploy, and nothing else shows that. `unseen` are the units whose
 * command is not in the answer, about which nothing is known.
 */
export function leftOutOfTimers(
  snapshots: string,
  expected: ExpectedScheduleUnit[],
  config: RdcConfig
): { leftOut: LeftOutApp[]; unseen: string[] } {
  const deployed = parseSnapshots(snapshots);
  const refs = new Map(repoRefs(config).map(({ ref, guid }) => [guid, ref]));
  const leftOut = new Map<string, LeftOutApp>();
  const unseen: string[] = [];
  for (const { unitName, strategyName, repoGuids } of expected) {
    const commands = deployed.filter(({ unit }) => unit === unitName);
    if (commands.length === 0) unseen.push(unitName);
    const lacks = (guid: string): boolean =>
      commands.some(({ include, exclude }) =>
        include.size > 0 ? !include.has(guid) : exclude.has(guid)
      );
    const excluded = new Set(commands.flatMap(({ exclude }) => [...exclude]));
    const missing = repoGuids?.filter(lacks) ?? excludedOriginals(excluded, strategyName, config);
    for (const guid of missing) {
      const app = { name: refs.get(guid) ?? guid, strategy: strategyName };
      leftOut.set(`${app.name}\n${strategyName}`, app);
    }
  }
  return { leftOut: [...leftOut.values()], unseen };
}

/**
 * Before a deploy: the forks that were backed up until now and no longer are, and the others that a timer excludes for
 * the first time. Another config can have such a repository as an original, and this one cannot know it, so each is
 * named with its GUID. A fork that this run has made is no news to anybody. Timers that cannot be read throw, so that
 * nothing is written in silence. Warnings, so that a JSON answer has them in `warnings`.
 */
export async function warnOfForksLeftOut(
  machineName: string,
  strategies: { name: string }[],
  specs: ScheduleUnitSpec[]
): Promise<void> {
  const config = await configService.getCurrent();
  if (!config) return;
  const covered = new Set(coverageByGuid(specs, config, machineName).keys());
  const forks = new Set(
    knownForksByDatastore(config, machineName)
      .flatMap(({ guids }) => guids)
      .filter((guid) => !covered.has(guid) && !isMadeByThisRun(guid))
  );
  if (forks.size === 0) return;
  const snapshots = await readDeployedSnapshots(machineName);
  const leaving = leavingForks(snapshots, covered, config, machineName).filter(({ guid }) =>
    forks.has(guid)
  );
  const already = new Set([
    ...leaving.map(({ guid }) => guid),
    ...parseSnapshots(snapshots).flatMap(({ exclude }) => [...exclude]),
  ]);
  const excluded = new Set(specs.flatMap(({ scope }) => scope.exclude));
  const first = repoRefs(config).filter(
    ({ guid }) => forks.has(guid) && excluded.has(guid) && !already.has(guid)
  );
  const units = leaving.flatMap((fork) => fork.units);
  const from = strategies.filter(({ name }) =>
    units.some((unit) => unit === name || unit.startsWith(`${name}.`))
  );
  const keep = (from.length > 0 ? from : strategies)
    .map(({ name }) => `rdc backup strategy set ${name} --include-forks`)
    .join(', ');
  const named = (repos: { ref: string; guid: string }[]) => ({
    machine: machineName,
    repos: repos.map(({ ref, guid }) => `${ref} (${guid})`).join(', '),
    keep,
  });
  if (leaving.length > 0) {
    outputService.warn(t('commands.backup.schedule.forksLeave', named(leaving)));
  }
  if (first.length > 0) {
    outputService.warn(t('commands.backup.schedule.forksExcludedFirst', named(first)));
  }
}
