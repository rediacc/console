/** Whether two machine names mean one server: by the address and the SSH port, and by the machine code that the config has of them. */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';

export interface Server {
  machine: string;
  ip?: string;
  port: number;
  /** Every machine code that the config has of it, the current one first. None until rdc has got a license for it. */
  codes: readonly string[];
}

const SSH_PORT = 22;

/** Every machine code that a config has of a machine, the current one first. */
export function codesOf(config: RdcConfig | null, machine: string): string[] {
  const has = config?.state?.machines?.[machine];
  return [has?.machineCode, ...(has?.earlierCodes ?? [])].filter(
    (code): code is string => code !== undefined
  );
}

/** A machine as the config has it. One without a port has the usual one. */
export function serverOf(config: RdcConfig | null, machine: string): Server {
  const has = config?.resources?.machines?.[machine];
  return { machine, ip: has?.ip, port: has?.port ?? SSH_PORT, codes: codesOf(config, machine) };
}

/** Two servers can share an address with a port for each. Without an address the names decide. */
export const isSameServer = (one: Server, other: Server): boolean =>
  one.machine === other.machine ||
  (one.ip !== undefined && one.ip === other.ip && one.port === other.port);

/**
 * Whether both have a machine code in common. The address of a server can be written in several ways, so a command that stops or
 * deletes a disk on one of them takes this for the same server as well. Two servers made from one image can have one code, so a
 * command that only sends something does not ask for it.
 */
export const sharesCode = (one: Server, other: Server): boolean =>
  one.codes.some((code) => other.codes.includes(code));

/** Why rdc takes two machines with different addresses for one. Whoever has cloned a server knows by it where to look. */
export const sameCodeText = (home: string, machine: string): string =>
  t('commands.repo.delete.pushed.sameCode', { home, machine });
