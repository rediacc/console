/**
 * `rdc machine fingerprint --ip <address>`: the SSH host key fingerprints of an address, before it is a
 * machine of the config. It reads and changes nothing; a person compares the answer with what their
 * provider shows.
 */

import type { Command } from 'commander';
import { t } from '../../i18n/index.js';
import { outputService } from '../../services/core/output.js';
import { currentRequestContext } from '../../services/core/request-context.js';
import { publicAddressOf, servedByHostedExecutor } from '../../services/machine/public-address.js';
import { ERROR_CODES } from '../../types/errors.js';
import type { OutputFormat } from '../../types/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { handleError, ValidationError } from '../../utils/errors.js';
import { fingerprint, parseKnownHosts, scanHostKeys } from '../../utils/host-keys.js';

interface FingerprintAnswer {
  ip: string;
  port: number;
  keys: { type: string; fingerprint: string }[];
}

/** A port number, or the refusal of anything else. */
export function portOf(value: string): number {
  const port = /^\d{1,5}$/.test(value) ? Number(value) : 0;
  if (port < 1 || port > 65_535) {
    throw new ValidationError(t('commands.machine.fingerprint.badPort'));
  }
  return port;
}

/** The address to connect to. The hosted executor answers for public addresses only, and connects to the very address it checked. */
async function addressToRead(ip: string, port: number): Promise<string> {
  if (!servedByHostedExecutor()) return ip;
  const address = await publicAddressOf(ip, port);
  if (address === undefined) {
    throw new ValidationError(t('commands.machine.fingerprint.notPublic'));
  }
  return address;
}

async function readFingerprints(ip: string, port: number): Promise<FingerprintAnswer> {
  const address = await addressToRead(ip, port);
  let scanned: string;
  try {
    scanned = await scanHostKeys(address, port);
  } catch (error) {
    const why = error instanceof Error ? error.message : String(error);
    throw new CliExitError(
      ERROR_CODES.NETWORK_ERROR,
      `${t('commands.machine.fingerprint.unreachable', { ip })}: ${why}`,
      { retryable: true }
    );
  }
  const keys = parseKnownHosts(scanned).map(({ type, key }) => ({
    type,
    fingerprint: fingerprint(key),
  }));
  return { ip, port, keys };
}

export function registerFingerprint(machine: Command, program: Command): void {
  machine
    .command('fingerprint')
    .summary(t('commands.machine.fingerprint.descriptionShort'))
    .description(t('commands.machine.fingerprint.description'))
    .requiredOption('--ip <address>', t('commands.machine.fingerprint.optionIp'))
    .option('--port <port>', t('options.sshPort'), '22')
    .action(async (options: { ip: string; port: string }) => {
      try {
        // No tool offers this command to an AI; a request that says it comes from one is refused as well.
        if (currentRequestContext()?.agent) {
          throw new ValidationError(t('commands.machine.fingerprint.personOnly'));
        }
        const answer = await readFingerprints(options.ip.trim(), portOf(options.port));
        const format = program.opts().output as OutputFormat;
        if (format === 'table') outputService.print(answer.keys, format);
        else outputService.print(answer, format);
      } catch (error) {
        handleError(error);
      }
    });
}
