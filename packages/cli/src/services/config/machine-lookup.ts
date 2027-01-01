/**
 * The failure of a machine lookup.
 *
 * A console run holds the slice of the config its request names (shared config-slices), so its document lists the
 * machines of that slice, not those of the config: a machine the config does not hold leaves it with none, or with
 * another machine it was handed for a different reason. The slice names each asked-for resource the config lacks, so
 * such a run answers that this machine is not in the config. It cannot name the machines that are: the client, which
 * holds the whole config, adds them (private/account/web ResultView).
 */
import { leafPointer, leafSegments } from '@rediacc/shared/config-crypto';
import { notFound } from '../../utils/cli-exit-error.js';
import { currentRequestConfig } from '../core/request-context.js';

/** The machines this run asked for that the config it was cut from does not hold; empty for a run on a whole config. */
async function absentMachines(machines: Record<string, unknown>): Promise<string[]> {
  const config = currentRequestConfig()?.config;
  if (!config) return [];
  // Loaded on the failure path only: a laptop run never opens a slice.
  const { sliceRecorderOf } = await import('../serve/sliced-config.js');
  return [...(sliceRecorderOf(config)?.pointers ?? [])].flatMap((pointer) => {
    const [section, name] = leafSegments(pointer) ?? [];
    return section === 'machines' && name !== undefined && !(name in machines) ? [name] : [];
  });
}

/** `details` carries the config pointer, which the console reads the machine's name from. */
function notInConfig(name: string): Error {
  return notFound(`Machine "${name}" is not in this config.`, {
    details: [leafPointer('machines', name)],
  });
}

/** The error of a run whose document holds no machine: the machine it asked for, or a config without any. */
export async function noMachinesError(configName: string): Promise<Error> {
  const [asked] = await absentMachines({});
  return asked === undefined
    ? new Error(`Config "${configName}" has no machines configured`)
    : notInConfig(asked);
}

/** The error of a name that is not among `machines`. */
export async function machineNotFoundError(
  name: string,
  machines: Record<string, unknown>
): Promise<Error> {
  if ((await absentMachines(machines)).includes(name)) return notInConfig(name);
  return new Error(`Machine "${name}" not found. Available: ${Object.keys(machines).join(', ')}`);
}
