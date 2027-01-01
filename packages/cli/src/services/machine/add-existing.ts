/**
 * Register a machine that already exists and answers SSH: the config record plus a host-key scan.
 *
 * Shared by `rdc machine add` and the machine step of `rdc server install`, which registers a
 * brought server or LAN device from `--ip --user [--port] [--name]` before it touches it.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import { t } from '../../i18n/index.js';
import type { MachineConfig } from '../../types/index.js';
import { assertResourceName, MachineConfigSchema, parseConfig } from '../../utils/config-schema.js';
import { knownHostsFileContent, scanHostKeys } from '../../utils/host-keys.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { reachableAddress } from './public-address.js';

export interface ExistingMachineInput {
  ip: string;
  user: string;
  port?: number | string;
}

/** Write the machine record, then pin its host keys; a failed scan is not fatal, as in `machine add`. */
export async function addExistingMachine(
  name: string,
  input: ExistingMachineInput
): Promise<MachineConfig> {
  assertResourceName(name);
  const port =
    typeof input.port === 'number'
      ? input.port
      : Number.parseInt(input.port ?? String(DEFAULTS.SSH.PORT), 10);
  const machineConfig = parseConfig(
    MachineConfigSchema,
    { ip: input.ip.trim(), user: input.user.trim(), port },
    'machine config'
  ) as MachineConfig;

  await configService.addMachine(name, machineConfig);
  outputService.success(
    t('commands.machine.add.success', { name, user: machineConfig.user, ip: machineConfig.ip })
  );

  const sshPort = machineConfig.port ?? DEFAULTS.SSH.PORT;
  const connectTo = await reachableAddress(machineConfig.ip, sshPort);
  if (connectTo === undefined) {
    // Non-fatal like a failed scan: the record stands, and a terminal in that network reads the keys.
    outputService.warn(t('commands.machine.add.hostKeysNotRead', { name }));
    return machineConfig;
  }
  try {
    const scanned = await scanHostKeys(connectTo, sshPort);
    // The lines name the address of the record, also when the scan went to the address it was checked to stand for.
    const keyscan =
      connectTo === machineConfig.ip
        ? scanned
        : knownHostsFileContent(scanned, { host: machineConfig.ip, port: sshPort }).trimEnd();
    await configService.updateMachine(name, { knownHosts: keyscan });
    outputService.info(t('commands.machine.scanKeys.keysScanned', { name }));
  } catch (error) {
    // Non-fatal: the record stands, and `machine scan-keys` can pin the keys later. The reason is printed so the gap is not silent.
    outputService.warn(
      `${t('commands.machine.scanKeys.noKeys', { name })}: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  return machineConfig;
}
