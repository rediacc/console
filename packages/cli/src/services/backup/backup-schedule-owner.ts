/**
 * Whose backup units are on a machine: each records the account server it was deployed for, and a push or a re-render from a config of
 * another server would take them away from it.
 */

import type { SFTPClient } from '../../remote/sftp/index.js';
import type { configService } from '../config/config-resources.js';
import { machineConnections } from '../machine/machine-connection.js';
import { readSSHKey } from '../renet/renet-execution.js';
import type { LocalMachine } from './backup-schedule.js';
import { listRemoteUnitPaths, parseStrategyFromPath } from './backup-schedule-reconcile.js';
import {
  readRecordedScheduleOrigins,
  scheduleOwnerRefusal,
} from './backup-schedule-repo-change.js';
import { expectedAccountServerOrigin } from './backup-store-universe.js';

/** An env file alone runs nothing. */
const hasUnits = async (sftp: SFTPClient): Promise<boolean> =>
  (await listRemoteUnitPaths(sftp)).some((path) => {
    const type = parseStrategyFromPath(path)?.type;
    return type === 'service' || type === 'timer';
  });

/**
 * Why a push from this config would re-point deployed units at another account server, or undefined when it may go on.
 * A machine with no deployed units, or units recording no origin (older renet), has nothing to protect.
 */
export function originMismatchRefusal(
  machineName: string,
  recorded: string[],
  expected: string | undefined
): string | undefined {
  const foreign = recorded.filter((origin) => origin !== expected);
  if (foreign.length === 0) return undefined;
  return `Refusing to push the backup schedule to ${machineName}: its deployed units are held to ${foreign.join(', ')}, but this config's account server is ${expected ? expected : 'unset'}, and renet would then refuse the licenses those units run with. Re-run with --adopt-origin to move the units to this config's account server on purpose: rdc backup schedule -m ${machineName} --adopt-origin`;
}

/** Read the deployed units' recorded origins and refuse a push that would change them, before anything touches the machine. */
export async function assertOriginUnchanged(
  machineName: string,
  machine: LocalMachine,
  sshPrivateKey: string
): Promise<void> {
  const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
  try {
    const recorded = await readRecordedScheduleOrigins(lease.sftp);
    const refusal = originMismatchRefusal(machineName, recorded, expectedAccountServerOrigin());
    if (refusal !== undefined) throw new Error(refusal);
  } finally {
    lease.release();
  }
}

/** Why this config may not re-render the machine's schedule, read from the units the machine holds; undefined when it may. `no units`: there is nothing to render. */
export async function ownerRefusalOn(
  machine: LocalMachine,
  localConfig: Awaited<ReturnType<typeof configService.getLocalConfig>>
): Promise<string | undefined> {
  const sshPrivateKey =
    localConfig.sshPrivateKey ?? (await readSSHKey(localConfig.ssh.privateKeyPath));
  const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
  try {
    const recorded = await readRecordedScheduleOrigins(lease.sftp);
    if (recorded.length === 0 && !(await hasUnits(lease.sftp))) return 'no units';
    return scheduleOwnerRefusal(recorded, expectedAccountServerOrigin());
  } finally {
    lease.release();
  }
}
