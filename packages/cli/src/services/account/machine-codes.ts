/**
 * The machine code of each machine, kept in the settings (`state.machines`): the account server knows a machine by this
 * code alone, and a machine that is gone can no longer be asked for it. After a reinstall the machine has a new code; the
 * earlier ones stay beside it, since the plan may still count them.
 */

import { configFileStorage } from '../../adapters/config-file-storage.js';
import { configService } from '../config/config-resources.js';
import { telemetryService } from '../telemetry/telemetry.js';

/** Remember the code a machine was licensed under. A settings file that cannot be written never fails the license. */
export async function rememberMachineCode(machineName: string, code: string): Promise<void> {
  try {
    const known = (await configService.getCurrent())?.state?.machines?.[machineName];
    if (known?.machineCode === code) return;
    await configFileStorage.updateState(configService.getEffectiveConfigName(), (config) => {
      const machines = config.state?.machines ?? {};
      const entry = machines[machineName] ?? {};
      const earlier = [entry.machineCode, ...(entry.earlierCodes ?? [])].filter(
        (c): c is string => c !== undefined && c !== code
      );
      return {
        ...config,
        state: {
          ...(config.state ?? {}),
          machines: {
            ...machines,
            [machineName]: {
              ...entry,
              machineCode: code,
              ...(earlier.length > 0 ? { earlierCodes: [...new Set(earlier)] } : {}),
            },
          },
        },
      };
    });
  } catch (error) {
    telemetryService.trackError(error, { operation: 'license.remember_machine_code' });
  }
}

/** Every code the settings hold for a machine, the current one first. */
export async function machineCodesOf(machineName: string): Promise<string[]> {
  const entry = (await configService.getCurrent())?.state?.machines?.[machineName];
  return [entry?.machineCode, ...(entry?.earlierCodes ?? [])].filter(
    (c): c is string => c !== undefined
  );
}

/** The names of the settings by machine code. */
export async function machineNamesByCode(): Promise<Map<string, string>> {
  const machines = (await configService.getCurrent())?.state?.machines ?? {};
  const names = new Map<string, string>();
  for (const [name, entry] of Object.entries(machines)) {
    for (const code of [entry.machineCode, ...(entry.earlierCodes ?? [])]) {
      if (code) names.set(code, name);
    }
  }
  return names;
}
