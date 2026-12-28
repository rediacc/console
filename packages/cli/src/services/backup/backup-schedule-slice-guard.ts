/** A schedule is not rendered from a config slice that lacks an entry the units need. */

import { t } from '../../i18n/index.js';
import { machineConnections } from '../machine/machine-connection.js';
import type { LocalMachine } from './backup-schedule.js';
import { readUncarriedDatastores, scheduleSliceOf } from './backup-schedule-slice.js';

/** The entries that a slice lacks, as a person knows them: an app by its name, never a path of the config. */
export function missingInWords(missing: readonly string[]): string {
  // The whole list says it for each app of it.
  const isWhole = missing.includes('/repositories');
  const told = missing.filter((path) => !(isWhole && path.startsWith('/repositories/')));
  const words = told.map((path) => {
    const [, kind, name] = path.split('/');
    if (kind === 'repositories') return name ?? t('commands.backup.schedule.sliceAllApps');
    if (kind === 'datastores' && name)
      return t('commands.backup.schedule.sliceDatastore', { name });
    return path;
  });
  return [...new Set(words)].join(', ');
}

/** A hosted run whose config slice lacks entries the machine's units are rendered from. */
export class ScheduleSliceError extends Error {
  constructor(
    machineName: string,
    readonly missing: string[]
  ) {
    super(
      t('commands.backup.schedule.sliceRefused', {
        machine: machineName,
        missing: missingInWords(missing),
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
