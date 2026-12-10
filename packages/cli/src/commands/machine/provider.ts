import { DEFAULTS } from '@rediacc/shared/config';
import { type Command, Option } from 'commander';
import { t } from '../../i18n/index.js';
import { configService } from '../../services/config/config-resources.js';
import { outputService } from '../../services/core/output.js';
import type { CloudProviderConfig, OutputFormat, ProviderSSHKeyConfig } from '../../types/index.js';
import { assertResourceName } from '../../utils/config-schema.js';
import { handleError } from '../../utils/errors.js';

/** Apply custom provider fields from CLI options to a config object. */
function applyCustomProviderFields(
  config: CloudProviderConfig,
  options: Record<string, string | undefined>
): void {
  if (options.resource) config.resource = options.resource;
  if (options.labelAttr) config.labelAttr = options.labelAttr;
  if (options.regionAttr) config.regionAttr = options.regionAttr;
  if (options.sizeAttr) config.sizeAttr = options.sizeAttr;
  if (options.imageAttr) config.imageAttr = options.imageAttr;
  if (options.ipv4Output) config.ipv4Output = options.ipv4Output;
  if (options.ipv6Output) config.ipv6Output = options.ipv6Output;
  if (options.sshKeyAttr) {
    config.sshKey = {
      attr: options.sshKeyAttr,
      format:
        (options.sshKeyFormat as ProviderSSHKeyConfig['format'] | undefined) ??
        DEFAULTS.CLOUD.SSH_KEY_FORMAT,
      keyResource: options.sshKeyResource,
    };
  }
}

/**
 * Read the provider API token from the environment variable --token-env names. This keeps the token
 * off argv, which every local user can read from /proc/<pid>/cmdline; --token is the sensitive
 * alternative, masked wherever the command line is recorded.
 */
function readTokenFromEnv(varName: string): string {
  const value = process.env[varName];
  if (!value?.trim()) {
    throw new Error(t('commands.provider.add.tokenEnvEmpty', { name: varName }));
  }
  return value.trim();
}

/** The API token from --token or, failing that, from the variable --token-env names. */
function resolveApiToken(options: Record<string, string | undefined>): string {
  if (options.token !== undefined && options.tokenEnv !== undefined) {
    throw new Error(t('commands.provider.add.tokenConflict'));
  }
  if (options.token !== undefined) {
    if (!options.token.trim()) throw new Error(t('commands.provider.add.tokenEmpty'));
    return options.token.trim();
  }
  if (options.tokenEnv === undefined) throw new Error(t('commands.provider.add.tokenRequired'));
  return readTokenFromEnv(options.tokenEnv);
}

/** Build a CloudProviderConfig from CLI options. */
function buildProviderConfig(options: Record<string, string | undefined>): CloudProviderConfig {
  const config: CloudProviderConfig = { apiToken: resolveApiToken(options) };

  if (options.provider) config.provider = options.provider;
  if (options.source) config.source = options.source;
  if (options.region) config.region = options.region;
  if (options.type) config.instanceType = options.type;
  if (options.image) config.image = options.image;
  if (options.sshUser) config.sshUser = options.sshUser;

  applyCustomProviderFields(config, options);
  return config;
}

/** Register `provider add/remove/list`: the cloud providers machine provisioning draws on. */
export function registerProviderCommands(program: Command): void {
  const provider = program
    .command('provider')
    .summary(t('commands.provider.descriptionShort'))
    .description(t('commands.provider.description'));

  provider
    .command('add')
    .argument('<name>', t('options.name'))
    .summary(t('commands.provider.add.descriptionShort'))
    .description(t('commands.provider.add.description'))
    .option('--provider <source>', t('commands.provider.add.optionProvider'))
    .option('--source <source>', t('commands.provider.add.optionSource'))
    .option('--token <token>', t('commands.provider.add.optionToken'))
    .option('--token-env <var>', t('commands.provider.add.optionTokenEnv'))
    .option('--region <region>', t('commands.provider.add.optionRegion'))
    .option('--type <type>', t('commands.provider.add.optionInstanceType'))
    .option('--image <image>', t('commands.provider.add.optionImage'))
    .option('--ssh-user <user>', t('commands.provider.add.optionSshUser'))
    .option('--resource <type>', t('commands.provider.add.optionResource'))
    .option('--label-attr <attr>', t('commands.provider.add.optionLabelAttr'))
    .option('--region-attr <attr>', t('commands.provider.add.optionRegionAttr'))
    .option('--size-attr <attr>', t('commands.provider.add.optionSizeAttr'))
    .option('--image-attr <attr>', t('commands.provider.add.optionImageAttr'))
    .option('--ipv4-output <attr>', t('commands.provider.add.optionIpv4Output'))
    .option('--ipv6-output <attr>', t('commands.provider.add.optionIpv6Output'))
    .option('--ssh-key-attr <attr>', t('commands.provider.add.optionSshKeyAttr'))
    .addOption(
      // Closed set: backed by z.enum(['inline_list', 'resource_id']) in the provider schema.
      new Option(
        '--ssh-key-format <format>',
        t('commands.provider.add.optionSshKeyFormat')
      ).choices(['inline_list', 'resource_id'])
    )
    .option('--ssh-key-resource <type>', t('commands.provider.add.optionSshKeyResource'))
    .action(async (name: string, options) => {
      try {
        assertResourceName(name);

        if (!options.provider && !options.source) {
          throw new Error(
            'Either --provider (known provider) or --source (custom provider) is required'
          );
        }

        const providerConfig = buildProviderConfig(options);
        await configService.addCloudProvider(name, providerConfig);
        outputService.success(
          t('commands.provider.add.success', {
            name,
            provider: options.provider ?? options.source,
          })
        );
      } catch (error) {
        handleError(error);
      }
    });

  provider
    .command('remove')
    .argument('<name>', t('options.name'))
    .summary(t('commands.provider.remove.descriptionShort'))
    .description(t('commands.provider.remove.description'))
    .action(async (name: string) => {
      try {
        await configService.removeCloudProvider(name);
        outputService.success(t('commands.provider.remove.success', { name }));
      } catch (error) {
        handleError(error);
      }
    });

  provider
    .command('list')
    .summary(t('commands.provider.list.descriptionShort'))
    .description(t('commands.provider.list.description'))
    .action(async () => {
      try {
        const providers = await configService.listCloudProviders();
        const format = program.opts().output as OutputFormat;

        if (providers.length === 0 && format === 'table') {
          outputService.info(t('commands.provider.list.noProviders'));
          return;
        }

        const displayData = providers.map((p) => ({
          name: p.name,
          provider: p.config.provider ?? p.config.source ?? DEFAULTS.CLOUD.DISPLAY_PLACEHOLDER,
          region: p.config.region ?? DEFAULTS.CLOUD.DISPLAY_PLACEHOLDER,
          instanceType: p.config.instanceType ?? DEFAULTS.CLOUD.DISPLAY_PLACEHOLDER,
          sshUser: p.config.sshUser ?? DEFAULTS.CLOUD.SSH_USER,
        }));

        outputService.print(displayData, format);
      } catch (error) {
        handleError(error);
      }
    });
}
