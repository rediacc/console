/**
 * What the backup units on a machine really cover, read from their own commands, for the forks they still back up
 * though the config leaves them out: units made by rdc 4.0.1, or before `--include-forks` was taken off a strategy.
 * The next render takes those forks out, so they are named before it, and in `backup status` while the units stand.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { machineConnections } from '../machine/machine-connection.js';
import { readSSHKey } from '../renet/renet-execution.js';
import { parseStrategyFromPath } from './backup-schedule-reconcile.js';
import { enabledStrategiesOf, isMadeByThisRun } from './backup-schedule-repo-change.js';
import {
  coverageByGuid,
  knownForksByDatastore,
  machineUnitSpecs,
  repoRefs,
} from './backup-schedule-targets.js';

const SNAPSHOT = ' backup snapshot ';

/** The snapshot commands of the machine's backup units, one `<unit file>:<line>` per line. */
export async function readDeployedSnapshots(machineName: string): Promise<string> {
  const localConfig = await configService.getLocalConfig();
  const machine = localConfig.machines[machineName];
  if (!machine) throw new Error(`Machine "${machineName}" not found`);
  const key = localConfig.sshPrivateKey ?? (await readSSHKey(localConfig.ssh.privateKeyPath));
  const lease = await machineConnections.acquireFor(machine, key);
  try {
    let out = '';
    await lease.sftp.execStreaming(
      `sudo sh -c "grep -H -- '${SNAPSHOT}' /etc/systemd/system/rediacc-backup-*.service 2>/dev/null; true"`,
      {
        onStdout: (data) => {
          out += data.toString();
        },
        onStderr: () => {},
      }
    );
    return out;
  } finally {
    lease.release();
  }
}

interface DeployedSnapshot {
  unit: string;
  datastore: string | undefined;
  include: Set<string>;
  exclude: Set<string>;
}

/** Every value of one flag in a command. */
function flagValues(command: string, flag: string): string[] {
  const words = command.split(/[\s'"]+/);
  return words.flatMap((word, i) => (word === flag && i + 1 < words.length ? [words[i + 1]] : []));
}

/** Every snapshot command of {@link readDeployedSnapshots}. A unit with several destinations has them in one line. */
function parseSnapshots(output: string): DeployedSnapshot[] {
  return output.split('\n').flatMap((line) => {
    const colon = line.indexOf(':');
    const unit = parseStrategyFromPath(line.slice(0, colon))?.strategy;
    if (colon === -1 || unit === undefined) return [];
    return line
      .slice(colon + 1)
      .split(SNAPSHOT)
      .slice(1)
      .map((command) => ({
        unit,
        datastore: flagValues(command, '--datastore').at(0),
        include: new Set(flagValues(command, '--repo')),
        exclude: new Set(flagValues(command, '--exclude-repo')),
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
      const by = deployed.filter(({ datastore, include, exclude }) =>
        include.size > 0 ? include.has(guid) : datastore === path && !exclude.has(guid)
      );
      if (covered.has(guid) || by.length === 0) return [];
      return [{ ref: refs.get(guid) ?? guid, guid, units: [...new Set(by.map((d) => d.unit))] }];
    })
  );
}

/**
 * Before a repository change re-renders a schedule: one line with the forks that leave it and the commands that keep
 * them. A fork that this run has made had no backup to lose. A machine that cannot be read throws, so that the
 * schedule is not re-rendered in silence.
 */
export async function sayWhichForksLeave(machineName: string): Promise<void> {
  const config = await configService.getCurrent();
  const strategies = await enabledStrategiesOf(machineName);
  if (!config || strategies.length === 0) return;
  const specs = machineUnitSpecs(strategies, config, machineName);
  const covered = new Set(coverageByGuid(specs, config, machineName).keys());
  const atRisk = knownForksByDatastore(config, machineName)
    .flatMap(({ guids }) => guids)
    .filter((guid) => !covered.has(guid) && !isMadeByThisRun(guid));
  if (atRisk.length === 0) return;
  const forks = leavingForks(
    await readDeployedSnapshots(machineName),
    covered,
    config,
    machineName
  ).filter(({ guid }) => atRisk.includes(guid));
  if (forks.length === 0) return;
  const units = forks.flatMap((fork) => fork.units);
  const from = strategies.filter(({ name }) =>
    units.some((unit) => unit === name || unit.startsWith(`${name}.`))
  );
  const keep = (from.length > 0 ? from : strategies)
    .map(({ name }) => `rdc backup strategy set ${name} --include-forks`)
    .join(', ');
  // A warning, so that it is also in the `warnings` of a JSON answer.
  outputService.warn(
    t('commands.backup.schedule.forksLeave', {
      machine: machineName,
      repos: forks.map(({ ref }) => ref).join(', '),
      keep,
    })
  );
}
