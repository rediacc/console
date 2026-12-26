/**
 * `rdc config master-password set|change|remove [name]` (PLAN-config-sealed-local.md D8).
 *
 * The password never travels on argv: it is typed at a prompt (twice, compared), or read from a file
 * (`--password-file <path>`) or from stdin (`--password-file -`). Every verb re-seals the config in
 * one locked write (config-base `setMasterPassword`). `change` and `remove` open the config with the
 * current password first, through the usual resolution (REDIACC_MASTER_PASSWORD, then a prompt).
 */

import { readFile } from 'node:fs/promises';
import { usesKeyring } from '@rediacc/shared/config-schema';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { assertPersonSeals } from '../services/config/field-gate.js';
import { outputService } from '../services/core/output.js';
import { handleError, ValidationError } from '../utils/errors.js';
import { askPassword } from '../utils/prompt.js';
import { readStdinValue } from '../utils/stdin.js';

interface PasswordOptions {
  passwordFile?: string;
  yes?: boolean;
}

/** The new password: a file or stdin (`-`) when `--password-file` is given, else a prompt asked twice. */
async function readNewPassword(passwordFile: string | undefined): Promise<string> {
  let password: string;
  if (passwordFile === undefined) {
    password = await askPassword(t('commands.config.masterPassword.promptNew'));
    const again = await askPassword(t('commands.config.masterPassword.promptConfirm'));
    if (password !== again) {
      throw new ValidationError(t('commands.config.masterPassword.mismatch'));
    }
  } else if (passwordFile === '-') {
    password = await readStdinValue();
  } else {
    password = (await readFile(passwordFile, 'utf-8')).replace(/\r?\n$/, '');
  }
  if (password === '') throw new ValidationError(t('commands.config.masterPassword.empty'));
  return password;
}

async function requireConfig(name: string): Promise<{ hasPassword: boolean; keyring: boolean }> {
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  if (!(await configFileStorage.exists(name))) {
    throw new ValidationError(t('errors.config.missingNamed', { name }));
  }
  const config = await configFileStorage.load(name);
  return {
    hasPassword: Boolean(config.credentials?.masterPasswordVerifier),
    keyring: usesKeyring(config.encryption?.mode),
  };
}

/** Open the config with its current password (env, cache or prompt), so a wrong one fails before a new one is asked. */
async function unlock(name: string): Promise<void> {
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  await configFileStorage.loadDecrypted(name);
}

async function runSet(name: string, options: PasswordOptions): Promise<void> {
  const state = await requireConfig(name);
  if (state.hasPassword) {
    throw new ValidationError(t('commands.config.masterPassword.alreadySet', { name }));
  }
  const password = await readNewPassword(options.passwordFile);
  await configService.setMasterPassword(password, name);
  outputService.success(t('commands.config.masterPassword.setDone', { name }));
}

async function runChange(name: string, options: PasswordOptions): Promise<void> {
  const state = await requireConfig(name);
  if (!state.hasPassword) {
    throw new ValidationError(t('commands.config.masterPassword.notSet', { name }));
  }
  await unlock(name);
  const password = await readNewPassword(options.passwordFile);
  await configService.setMasterPassword(password, name);
  outputService.success(t('commands.config.masterPassword.changed', { name }));
}

async function runRemove(name: string, options: PasswordOptions): Promise<void> {
  const state = await requireConfig(name);
  if (!state.hasPassword) {
    throw new ValidationError(t('commands.config.masterPassword.notSet', { name }));
  }
  // Without a keyring key the secrets fall back to plaintext on disk, which needs the operator's word.
  if (!state.keyring && options.yes !== true && process.env.REDIACC_YES !== '1') {
    throw new ValidationError(t('commands.config.masterPassword.removeNeedsYes', { name }));
  }
  await unlock(name);
  await configService.setMasterPassword(null, name);
  outputService.success(t('commands.config.masterPassword.removed', { name }));
}

export function registerMasterPasswordCommands(config: Command): void {
  const group = config
    .command('master-password')
    .summary(t('commands.config.masterPassword.descriptionShort'))
    .description(t('commands.config.masterPassword.description'));

  const verb = (
    command: 'set' | 'change' | 'remove',
    summary: string,
    run: (name: string, options: PasswordOptions) => Promise<void>
  ) => {
    const cmd = group
      .command(command)
      .argument('[name]', t('options.name'))
      .summary(summary)
      .description(summary);
    if (command === 'remove') {
      cmd.option('--yes', t('options.yes'));
    } else {
      cmd.option('--password-file <path>', t('commands.config.masterPassword.optionPasswordFile'));
    }
    cmd.action(async (name: string | undefined, options: PasswordOptions) => {
      try {
        assertPersonSeals();
        await run(name ?? configService.getEffectiveConfigName(), options);
      } catch (error) {
        handleError(error);
      }
    });
  };

  verb('set', t('commands.config.masterPassword.set.descriptionShort'), runSet);
  verb('change', t('commands.config.masterPassword.change.descriptionShort'), runChange);
  verb('remove', t('commands.config.masterPassword.remove.descriptionShort'), runRemove);
}
