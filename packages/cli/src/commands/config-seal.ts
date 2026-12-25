/**
 * `rdc config seal status|on|off [name]` (PLAN-config-sealed-local.md D5, D6, D10).
 *
 * A remote-enabled config is sealed on its next write unless it opted out. `status` reports the mode,
 * `on` clears the opt-out and seals now, and `off` opts the config out and unseals it. `on` refuses a
 * local-only config (no keyring seal is offered for one) and a file secret store (a seal there would
 * protect nothing), both with exit 2.
 */

import { hasRemoteConfig, usesKeyring } from '@rediacc/shared/config-schema';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { assertPersonSeals } from '../services/config/field-gate.js';
import { releaseSealKey, unsealForLocal } from '../services/config/seal-recovery.js';
import { outputService } from '../services/core/output.js';
import type { OutputFormat } from '../types/index.js';
import { handleError, ValidationError } from '../utils/errors.js';

/** The encryption mode of a config file that carries no encryption block. */
const PLAINTEXT_MODE = 'plaintext';

async function storage() {
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  return configFileStorage;
}

async function requireExisting(name: string) {
  const files = await storage();
  if (!(await files.exists(name))) {
    throw new ValidationError(t('errors.config.missingNamed', { name }));
  }
  return files;
}

async function runStatus(name: string, format: OutputFormat): Promise<void> {
  const files = await requireExisting(name);
  const encryption = (await files.load(name)).encryption;
  const mode = encryption?.mode ?? PLAINTEXT_MODE;
  const optedOut = encryption?.sealOptOut === true;
  if (format !== 'table') {
    outputService.print(
      { name, mode, sealed: usesKeyring(mode), sealOptOut: optedOut } as Record<string, unknown>,
      format
    );
    return;
  }
  outputService.info(t('commands.config.seal.statusLine', { name, mode }));
  if (optedOut) outputService.info(t('commands.config.seal.optedOut', { name }));
}

async function runOn(name: string): Promise<void> {
  const files = await requireExisting(name);
  const config = await files.load(name);
  if (!hasRemoteConfig(config)) {
    throw new ValidationError(t('commands.config.seal.localOnlyRefused', { name }));
  }
  if (process.env.REDIACC_SECRET_STORE === 'file') {
    throw new ValidationError(t('commands.config.seal.fileStoreRefused', { name }));
  }
  // A cache write never bumps the version: sealing is this device's storage choice, not declared intent. The write itself upgrades the config (D5) now that the opt-out is gone.
  await files.updateCache(name, (current) => {
    const encryption = { ...current.encryption } as NonNullable<typeof current.encryption>;
    delete encryption.sealOptOut;
    return { ...current, encryption };
  });
  const mode = (await files.load(name)).encryption?.mode ?? PLAINTEXT_MODE;
  outputService.success(t('commands.config.seal.sealed', { name, mode }));
}

async function runOff(name: string): Promise<void> {
  assertPersonSeals();
  const files = await requireExisting(name);
  let released: string | undefined;
  await files.updateCache(name, (current) => {
    const unsealed = unsealForLocal(current);
    released = unsealed.released;
    return {
      ...unsealed.config,
      encryption: {
        ...(unsealed.config.encryption as NonNullable<typeof current.encryption>),
        sealOptOut: true,
      },
    };
  });
  await releaseSealKey(name, released);
  outputService.success(t('commands.config.seal.optedOut', { name }));
}

export function registerSealCommands(config: Command, program: Command): void {
  const group = config
    .command('seal')
    .summary(t('commands.config.seal.descriptionShort'))
    .description(t('commands.config.seal.description'));

  const verb = (
    command: 'status' | 'on' | 'off',
    summary: string,
    run: (name: string) => Promise<void>
  ) => {
    group
      .command(command)
      .argument('[name]', t('options.name'))
      .summary(summary)
      .description(summary)
      .action(async (name: string | undefined) => {
        try {
          await run(name ?? configService.getEffectiveConfigName());
        } catch (error) {
          handleError(error);
        }
      });
  };

  verb('status', t('commands.config.seal.status.descriptionShort'), (name) =>
    runStatus(name, program.opts().output as OutputFormat)
  );
  verb('on', t('commands.config.seal.on.descriptionShort'), runOn);
  verb('off', t('commands.config.seal.off.descriptionShort'), runOff);
}
