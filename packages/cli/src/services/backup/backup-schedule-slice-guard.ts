/** A schedule is not rendered from a config slice that lacks an entry the units need. */

import { t } from '../../i18n/index.js';
import { machineConnections } from '../machine/machine-connection.js';
import type { LocalMachine } from './backup-schedule.js';
import { readUncarriedDatastores, scheduleSliceOf } from './backup-schedule-slice.js';

/** A hosted run whose config slice lacks entries the machine's units are rendered from. */
export class ScheduleSliceError extends Error {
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
export async function assertSliceHoldsSchedule(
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
