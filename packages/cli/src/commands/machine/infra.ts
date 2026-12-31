import { isValidEmail } from '@rediacc/shared/validation';
import type { Command } from 'commander';
import { t } from '../../i18n/index.js';
import { configService } from '../../services/config/config-resources.js';
import { outputService } from '../../services/core/output.js';
import { checkTokenScope } from '../../services/provision/cloudflare-token-scope.js';
import type { InfraConfig, OutputFormat } from '../../types/index.js';
import {
  InfraConfigSchema,
  normalizeDomain,
  normalizeEmail,
  parseConfig,
} from '../../utils/config-schema.js';
import { handleError, ValidationError } from '../../utils/errors.js';
import { readStdinValue } from '../../utils/stdin.js';
import { utcTime } from '../../utils/utc-time.js';
import { addressOf } from './infra-addresses.js';
import { saveInfraChange } from './infra-take-away.js';

interface ParsedInfraOptions {
  infra: Partial<InfraConfig>;
  configLevel: { certEmail?: string; cfDnsApiToken?: string };
}

/** `--cf-dns-token -` reads the token from stdin, which keeps it off argv and out of the process list (review 06a7632e.1); any other value is the token itself. */
export async function withStdinCfDnsToken(
  options: Record<string, string>
): Promise<Record<string, string>> {
  if (options.cfDnsToken !== '-') return options;
  const token = (await readStdinValue()).trim();
  if (token.length === 0) throw new ValidationError(t('commands.auth.login.emptyToken'));
  return { ...options, cfDnsToken: token };
}

function parseInfraOptions(options: Record<string, string>): ParsedInfraOptions {
  const infra: Partial<InfraConfig> = {
    ...addressOf('publicIPv4', options.publicIpv4),
    ...addressOf('publicIPv6', options.publicIpv6),
    ...addressOf('privateAddress', options.privateAddress),
  };
  const configLevel: { certEmail?: string; cfDnsApiToken?: string } = {};

  if (options.baseDomain) infra.baseDomain = normalizeDomain(options.baseDomain);
  if (options.certEmail) configLevel.certEmail = normalizeEmail(options.certEmail);
  if (options.cfDnsToken) configLevel.cfDnsApiToken = options.cfDnsToken.trim();
  if (options.tcpPorts) {
    infra.tcpPorts = options.tcpPorts
      .split(',')
      .map((p: string) => Number.parseInt(p.trim(), 10))
      .sort((a, b) => a - b);
  }
  if (options.udpPorts) {
    infra.udpPorts = options.udpPorts
      .split(',')
      .map((p: string) => Number.parseInt(p.trim(), 10))
      .sort((a, b) => a - b);
  }

  return { infra, configLevel };
}

async function saveInfra(machineName: string, infra: Partial<InfraConfig>): Promise<void> {
  const { infra: before = {} } = await configService.getLocalMachine(machineName);
  await saveInfraChange(machineName, before, infra, () =>
    configService.setMachineInfra(machineName, infra)
  );
}

/** `machine infra set|show|push <machine>`. */
function registerInfraCore(infra: Command, program: Command): void {
  infra
    .command('set')
    .argument('<machine>', t('options.machine'))
    .summary(t('commands.machine.infra.set.descriptionShort'))
    .description(t('commands.machine.infra.set.description'))
    .option('--public-ipv4 <ip>', t('commands.machine.infra.set.optionPublicIPv4'))
    .option('--public-ipv6 <ip>', t('commands.machine.infra.set.optionPublicIPv6'))
    .option('--private-address <ip>', t('commands.machine.infra.set.optionPrivateAddress'))
    .option('--base-domain <domain>', t('commands.machine.infra.set.optionBaseDomain'))
    .option('--cert-email <email>', t('commands.machine.infra.set.optionCertEmail'))
    .option('--cf-dns-token <token>', t('commands.machine.infra.set.optionCfDnsToken'))
    .option('--tcp-ports <ports>', t('commands.machine.infra.set.optionTcpPorts'))
    .option('--udp-ports <ports>', t('commands.machine.infra.set.optionUdpPorts'))
    .option('-y, --yes', t('options.yes'))
    .action(async (machineName: string, rawOptions) => {
      try {
        const { infra: infraOpts, configLevel } = parseInfraOptions(
          await withStdinCfDnsToken(rawOptions)
        );

        if (Object.keys(infraOpts).length === 0 && Object.keys(configLevel).length === 0) {
          outputService.warn(t('commands.machine.infra.set.noOptions'));
          return;
        }

        if (Object.keys(infraOpts).length > 0) {
          parseConfig(InfraConfigSchema, infraOpts, 'infra config');
        }

        if (configLevel.certEmail && !isValidEmail(configLevel.certEmail)) {
          throw new ValidationError(
            t('errors.config.invalidEmail', { value: configLevel.certEmail })
          );
        }

        // Before anything is saved, so a refused token leaves the config as it was.
        if (configLevel.cfDnsApiToken) await checkTokenScope(configLevel.cfDnsApiToken);

        if (Object.keys(infraOpts).length > 0) {
          await saveInfra(machineName, infraOpts);
        }

        if (Object.keys(configLevel).length > 0) {
          await configService.updateConfigFields(configLevel);
        }

        outputService.success(t('commands.machine.infra.set.success', { name: machineName }));
        if (
          'privateAddress' in infraOpts ||
          Object.values(infraOpts).some((value) => value === undefined)
        ) {
          outputService.info(t('commands.machine.infra.set.pushNext', { name: machineName }));
        }
      } catch (error) {
        handleError(error);
      }
    });

  infra
    .command('show')
    .argument('<machine>', t('options.machine'))
    .summary(t('commands.machine.infra.show.descriptionShort'))
    .description(t('commands.machine.infra.show.description'))
    .action(async (machineName: string) => {
      try {
        const machine = await configService.getLocalMachine(machineName);
        const localConfig = await configService.getLocalConfig();
        const format = program.opts().output as OutputFormat;

        if (!machine.infra) {
          if (format === 'table')
            outputService.info(t('commands.machine.infra.show.noInfra', { name: machineName }));
          else outputService.print(null, format);
          return;
        }

        const columns = [
          { key: 'machine', header: 'Machine' },
          { key: 'publicIPv4', header: 'Public IPv4' },
          { key: 'publicIPv6', header: 'Public IPv6' },
          { key: 'privateAddress', header: 'Private Address' },
          { key: 'baseDomain', header: 'Base Domain' },
          { key: 'certEmail', header: 'Cert Email' },
          { key: 'cfDnsApiToken', header: 'CF DNS API Token' },
          { key: 'tcpPorts', header: 'TCP Ports' },
          { key: 'udpPorts', header: 'UDP Ports' },
        ];

        const display: Record<string, unknown> = {
          machine: machineName,
          publicIPv4: machine.infra.publicIPv4 ?? '-',
          publicIPv6: machine.infra.publicIPv6 ?? '-',
          privateAddress: machine.infra.privateAddress ?? '-',
          baseDomain: machine.infra.baseDomain ?? '-',
          certEmail: localConfig.certEmail ?? '-',
          cfDnsApiToken: localConfig.cfDnsApiToken ? '***' : '-',
          tcpPorts: machine.infra.tcpPorts?.join(', ') ?? '-',
          udpPorts: machine.infra.udpPorts?.join(', ') ?? '-',
        };

        const output = outputService.format(display, format, columns);
        outputService.print(output);
      } catch (error) {
        handleError(error);
      }
    });

  infra
    .command('push')
    .argument('<machine>', t('options.machine'))
    .summary(t('commands.machine.infra.push.descriptionShort'))
    .description(t('commands.machine.infra.push.description'))
    .option('--debug', t('options.debug'))
    .option('-y, --yes', t('options.yes'))
    .action(async (machineName: string, options) => {
      try {
        const { pushInfraConfig } = await import('../../services/provision/infra-provision.js');
        const finished = await pushInfraConfig(machineName, { debug: options.debug });
        if (finished) {
          outputService.success(t('commands.machine.infra.push.success', { name: machineName }));
        }
      } catch (error) {
        handleError(error);
      }
    });
}

/** `machine infra tls pull|push|status|clear`: the cached TLS certificates of the infra proxy. */
function registerCertCache(infra: Command, program: Command): void {
  const cert = infra.command('tls').description(t('commands.machine.infra.tls.description'));

  cert
    .command('pull')
    .argument('<machine>', t('options.machine'))
    .summary(t('commands.machine.infra.tls.pull.descriptionShort'))
    .description(t('commands.machine.infra.tls.pull.description'))
    .option('--no-prune', t('commands.machine.infra.tls.pull.optionNoPrune'))
    .option('--debug', t('options.debug'))
    .action(async (machineName: string, options) => {
      try {
        const { downloadCertCache } = await import('../../services/account/cert-cache.js');
        await downloadCertCache(machineName, {
          noPrune: options.prune === false,
          debug: options.debug,
        });
      } catch (error) {
        handleError(error);
      }
    });

  cert
    .command('push')
    .argument('<machine>', t('options.machine'))
    .summary(t('commands.machine.infra.tls.push.descriptionShort'))
    .description(t('commands.machine.infra.tls.push.description'))
    .option('--debug', t('options.debug'))
    .action(async (machineName: string, options) => {
      try {
        const { uploadCertCache } = await import('../../services/account/cert-cache.js');
        await uploadCertCache(machineName, { debug: options.debug });
      } catch (error) {
        handleError(error);
      }
    });

  cert
    .command('status')
    .summary(t('commands.machine.infra.tls.status.descriptionShort'))
    .description(t('commands.machine.infra.tls.status.description'))
    .action(async () => {
      try {
        const { getCertStatus } = await import('../../services/account/cert-cache.js');
        const entries = await getCertStatus();
        const format = program.opts().output as OutputFormat;

        if (entries.length === 0) {
          outputService.info(t('commands.machine.infra.tls.status.noCache'));
        }
        // One document for all domains, also when there is none.
        if (format !== 'table') {
          outputService.print(certificateRows(entries), format);
          return;
        }

        for (const entry of entries) {
          outputService.info(
            t('commands.machine.infra.tls.status.header', { baseDomain: entry.baseDomain })
          );
          outputService.info(
            t('commands.machine.infra.tls.status.updatedAt', {
              date: utcTime(entry.updatedAt),
              machine: entry.sourceMachine,
            })
          );
          outputService.info(
            t('commands.machine.infra.tls.status.certCount', {
              count: entry.certCount,
              size: entry.compressedSize,
            })
          );
          outputService.info('');

          const certData = Object.entries(entry.certs)
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([domain, expiry]) => ({
              domain,
              expires: utcTime(expiry),
            }));

          const columns = [
            { key: 'domain', header: 'Domain' },
            { key: 'expires', header: 'Expires' },
          ];

          const output = outputService.format(certData, format, columns);
          outputService.print(output);
        }
      } catch (error) {
        handleError(error);
      }
    });

  cert
    .command('clear')
    .summary(t('commands.machine.infra.tls.clear.descriptionShort'))
    .description(t('commands.machine.infra.tls.clear.description'))
    .action(async () => {
      try {
        const { clearCertCache } = await import('../../services/account/cert-cache.js');
        const cleared = await clearCertCache();
        if (cleared) {
          outputService.success(t('commands.machine.infra.tls.clear.cleared'));
        } else {
          outputService.info(t('commands.machine.infra.tls.clear.noCache'));
        }
      } catch (error) {
        handleError(error);
      }
    });
}

type CertStatus = Awaited<
  ReturnType<typeof import('../../services/account/cert-cache.js').getCertStatus>
>;

/** Every cached certificate name with its expiry, and where the cache of its domain comes from. */
function certificateRows(entries: CertStatus): object[] {
  return entries.flatMap(({ baseDomain, updatedAt, sourceMachine, certs }) =>
    Object.entries(certs)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([domain, expiry]) => ({
        ...{ domain, expires: utcTime(expiry), baseDomain },
        ...{ updatedAt: utcTime(updatedAt), machine: sourceMachine },
      }))
  );
}

/** Register `machine infra {set,show,push}` + `machine infra tls {pull,push,status,clear}`. */
export function registerInfraCommands(machine: Command, program: Command): void {
  const infra = machine.command('infra').description(t('commands.machine.infra.description'));
  registerInfraCore(infra, program);
  registerCertCache(infra, program);
}
