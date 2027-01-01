import { DEFAULTS } from '@rediacc/shared/config';
import { Command } from 'commander';
import { CONFIG_DEFAULT_KEYS, type ConfigDefaultField } from '../config/config-default-keys.js';
import { t } from '../i18n/index.js';
import { assertAgentKeepsServer } from '../services/account/server-change-guard.js';
import { normalizeServerUrl } from '../services/account/subscription-auth.js';
import { mayDeleteConfig } from '../services/config/config-delete-guard.js';
import { configService } from '../services/config/config-resources.js';
import { assertAgentKeepsLimits, assertPersonRecovers } from '../services/config/field-gate.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { askTelemetryAtSetup } from '../services/telemetry/telemetry-question.js';
import type { OutputFormat, RdcConfig } from '../types/index.js';
import { excludes, rulesOn } from '../utils/command-rules.js';
import { handleError, ValidationError } from '../utils/errors.js';
import { readStdinValue } from '../utils/stdin.js';
import { registerAuditCommands } from './config/audit.js';
import { registerCurrentCommand } from './config/current.js';
import { registerEditCommands, stubRepoSecretValues } from './config/edit.js';
import { registerFieldCommands } from './config/field.js';
import { registerAccessCommands } from './config-access.js';
import { registerImportMachineCommand } from './config-import-machine.js';
import { registerMasterPasswordCommands } from './config-master-password.js';
import { registerPruneCommand as registerConfigPruneCommand } from './config-prune-cmd.js';
import { type ReconcileCliOptions, runReconcile } from './config-reconcile.js';
import { registerSealCommands } from './config-seal.js';
import { registerSSHCommands } from './config-ssh.js';

/** The encryption mode of a config file that carries no encryption block. */
const PLAINTEXT_MODE = 'plaintext';

/** Build display data for a self-hosted config. */
async function buildSelfHostedDisplay(
  config: RdcConfig,
  name: string
): Promise<Record<string, unknown>> {
  let machineCount = 0;
  let repoCount = 0;
  try {
    const state = await configService.getResourceState();
    machineCount = Object.keys(state.getMachines()).length;
    repoCount = Object.keys(state.getRepositories()).length;
  } catch {
    machineCount = Object.keys(config.resources?.machines ?? {}).length;
    repoCount = Object.keys(config.resources?.repositories ?? {}).length;
  }

  const display: Record<string, unknown> = {
    name,
    id: config.id,
    version: config.version,
    adapter: 'local',
    encrypted: config.encryption?.mode ?? PLAINTEXT_MODE,
    sshKey: config.credentials?.ssh?.privateKey ? '(inline)' : '-',
    renetPath: config.renetPath ?? DEFAULTS.CONTEXT.RENET_PATH,
    machines: machineCount,
    repositories: repoCount,
  };
  if (config.remote) {
    display.remoteUrl = config.remote.apiUrl;
    display.dataRegion = config.remote.dataRegion ?? '-';
  }
  return display;
}

/**
 * The master-password pieces of `config init` (D8): the password from `--master-password` or from
 * `--master-password-file` (a path, or `-` for stdin), as a v2 verifier under a fresh 600k kdf. The
 * password is remembered for that verifier so the write seals under it.
 */
export async function handleMasterPasswordSetup(
  options: { masterPassword?: string; masterPasswordFile?: string },
  loadConfigId: () => Promise<string>
): Promise<Partial<RdcConfig>> {
  let password = options.masterPassword === '-' ? await readStdinValue() : options.masterPassword;
  if (options.masterPasswordFile !== undefined) {
    if (options.masterPasswordFile === '-') {
      password = await readStdinValue();
    } else {
      const { readFile } = await import('node:fs/promises');
      password = (await readFile(options.masterPasswordFile, 'utf-8')).replace(/\r?\n$/, '');
    }
  }
  if (password === undefined) return {};
  if (password === '') throw new ValidationError(t('commands.config.masterPassword.empty'));
  const { newPasswordRecord, rememberMasterPassword } = await import(
    '../services/core/master-password.js'
  );
  const configId = await loadConfigId();
  const record = await newPasswordRecord(configId, password);
  rememberMasterPassword(configId, record.verifier, password);
  return {
    credentials: { masterPasswordVerifier: record.verifier },
    encryption: { mode: 'master-password', kdf: record.kdf },
  };
}

/**
 * Read an SSH key file + optional .pub sibling for `config init --ssh-key <path>`.
 * Returns the `credentials.ssh` sub-shape that gets merged into the config.
 *
 * Exported so the regression test can exercise the read without driving
 * Commander / configFileStorage.
 */
export async function readSshKeyForInit(
  keyPath: string
): Promise<{ privateKey: string; publicKey?: string }> {
  const { readSSHKey, readOptionalSSHKey } = await import('../services/renet/renet-execution.js');
  const privateKey = (await readSSHKey(keyPath)).trim();
  const publicKey = (await readOptionalSSHKey(`${keyPath}.pub`)).trim() || undefined;
  return { privateKey, publicKey };
}

/**
 * One row of `config list`.
 *
 * An unparseable file must not abort the whole listing, so it degrades to a
 * status:"invalid" row and the walk continues (same tolerant-read stance as
 * configFileStorage.getBackupInfo).
 */
async function buildConfigListRow(
  name: string,
  currentName: string
): Promise<{ name: string; active: string; machines: string; status: string }> {
  const active = name === currentName ? '*' : '';
  const { configFileStorage } = await import('../adapters/config-file-storage.js');
  try {
    const cfg = await configFileStorage.load(name);
    return {
      name,
      active,
      machines: Object.keys(cfg.resources?.machines ?? {}).length.toString(),
      status: 'ok',
    };
  } catch {
    return { name, active, machines: '-', status: 'invalid' };
  }
}

/**
 * Build the `account` patch for `config init --server <url>`.
 *
 * Writing only `accountServer` leaves the config with no `e2ePublicKey`, so
 * every tunnelled request first has to discover the key from server-info
 * (getServerKeyMaterial tier 2), and a non-production server that cannot
 * answer then refuses with ServerE2eKeyUnavailableError. Seeding the key here
 * is what makes the first real command need no discovery.
 *
 * An unreachable server is not fatal: discovery still heals the config on a
 * later run, so this warns and writes the server URL alone.
 */
export async function buildInitAccountUpdate(
  server: string | undefined
): Promise<Partial<NonNullable<RdcConfig['account']>> | undefined> {
  if (!server) return undefined;
  const accountServer = normalizeServerUrl(server);
  try {
    const { fetchServerInfo } = await import('../services/account/account-client.js');
    const info = await fetchServerInfo(accountServer);
    const e2ePublicKey = info.e2e?.keys?.[0]?.publicKeySpki;
    if (e2ePublicKey) return { accountServer, e2ePublicKey };
    outputService.warn(t('commands.config.init.serverKeyMissing', { server: accountServer }));
  } catch (error) {
    outputService.warn(
      t('commands.config.init.serverKeyUnreachable', {
        server: accountServer,
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }
  return { accountServer };
}

/**
 * Merge the pieces an `init` action collects into a single RdcConfig ready
 * for `configFileStorage.save`. Pure, no I/O, so unit tests can drive it
 * and assert the resulting shape, which is where the v1→v2 regression hid.
 */
export function mergeInitUpdates(
  newConfig: RdcConfig,
  parts: {
    renetPath?: string;
    accountUpdate?: Partial<NonNullable<RdcConfig['account']>>;
    sshContent?: { privateKey: string; publicKey?: string; knownHosts?: string };
    mpUpdate: Partial<RdcConfig>;
  }
): RdcConfig {
  const account = { ...(newConfig.account ?? {}), ...(parts.accountUpdate ?? {}) };
  // A key belongs to the server it came from: a new server whose key could not be fetched keeps no key of the old one.
  const previousServer = newConfig.account?.accountServer;
  if (
    parts.accountUpdate?.accountServer !== undefined &&
    parts.accountUpdate.e2ePublicKey === undefined &&
    previousServer !== undefined &&
    normalizeServerUrl(previousServer) !== normalizeServerUrl(parts.accountUpdate.accountServer)
  ) {
    delete account.e2ePublicKey;
  }
  return {
    ...newConfig,
    ...(parts.renetPath ? { renetPath: parts.renetPath } : {}),
    ...parts.mpUpdate,
    account,
    credentials:
      parts.mpUpdate.credentials || parts.sshContent
        ? {
            ...(newConfig.credentials ?? {}),
            ...(parts.mpUpdate.credentials ?? {}),
            ...(parts.sshContent ? { ssh: parts.sshContent } : {}),
          }
        : newConfig.credentials,
    encryption: parts.mpUpdate.encryption ?? newConfig.encryption,
  };
}

/**
 * `config set`/`clear` accept CONFIG_DEFAULT_KEYS (spec/03 §5.1). `team`,
 * `region` and `machine` are DELETED keys (R2-F9 residue sweep): they get a
 * teaching error naming the valid keys, never a silent write.
 */
const RETIRED_KEYS = new Set(['team', 'region', 'machine']);

function resolveDefaultKey(key: string): ConfigDefaultField {
  if (!Object.hasOwn(CONFIG_DEFAULT_KEYS, key)) {
    const valid = Object.keys(CONFIG_DEFAULT_KEYS).join(', ');
    if (RETIRED_KEYS.has(key)) {
      throw new ValidationError(t('errors.config.retiredKey', { key, keys: valid }));
    }
    throw new ValidationError(t('errors.invalidKey', { keys: valid }));
  }
  return CONFIG_DEFAULT_KEYS[key as keyof typeof CONFIG_DEFAULT_KEYS];
}

/** Check whether the user passed any config-init flags beyond --name. */
function hasInitFlags(options: {
  sshKey?: string;
  renetPath?: string;
  masterPassword?: string;
  masterPasswordFile?: string;
  server?: string;
}): boolean {
  return !!(
    options.sshKey ??
    options.renetPath ??
    options.masterPassword ??
    options.masterPasswordFile ??
    options.server
  );
}

/** Gate --reveal: refuse agents and non-TTY; emit audit log. */
async function applyRevealGate(cfg: RdcConfig): Promise<void> {
  // The executor answers a remote caller, who has no terminal to confirm at: it never reveals, whatever the executor process's own stdout is.
  if (currentRequestContext()) throw new ValidationError(t('errors.agent.showReveal'));
  const { isAgentEnvironment } = await import('../utils/agent-guard.js');
  const { auditLog } = await import('../services/core/audit-log.js');
  const xdg = process.env.XDG_CONFIG_HOME ?? `${process.env.HOME ?? ''}/.config`;
  const auditDir = `${xdg}/rediacc`;

  if (isAgentEnvironment()) {
    try {
      auditLog(auditDir, {
        command: 'config show --reveal',
        paths: [],
        outcome: 'refused',
        configId: cfg.id,
        configVersion: cfg.version,
        reason: 'agent environment',
      });
    } catch {
      /* best-effort */
    }
    throw new ValidationError(t('errors.agent.showReveal'));
  }

  // Use process.stdout.isTTY, not isatty(fd): the fd can be undefined in worker threads or stream wrappers, where isatty() would throw a TypeError.
  if (!process.stdout.isTTY) {
    throw new ValidationError(t('errors.agent.showRevealRequiresTty'));
  }

  try {
    auditLog(auditDir, {
      command: 'config show --reveal',
      paths: [],
      outcome: 'reveal_granted',
      configId: cfg.id,
      configVersion: cfg.version,
    });
  } catch {
    /* best-effort */
  }
}

export function registerConfigCommands(program: Command): void {
  const config = program
    .command('config')
    .summary(t('commands.config.descriptionShort'))
    .description(t('commands.config.description'));

  config.addHelpText(
    'after',
    `
${t('help.examples')}
  $ rdc config init production --ssh-key ~/.ssh/id_ed25519          ${t('help.config.init')}
  $ rdc machine add server-1 --ip 10.0.0.1 --user deploy            ${t('help.config.addMachine')}
  $ rdc machine setup server-1                                      ${t('help.config.setupMachine')}
`
  );

  // config init [name] - Create a named config file
  config
    .command('init')
    .argument('[name]', t('options.name'))
    .summary(t('commands.config.init.descriptionShort'))
    .description(t('commands.config.init.description'))
    .option('--ssh-key <path>', t('options.sshKey'))
    .option('--renet-path <path>', t('options.renetPath'))
    .option('--master-password <password>', t('commands.config.init.optionMasterPassword'))
    .option('--master-password-file <path>', t('commands.config.init.optionMasterPasswordFile'))
    .option('--server <url>', t('options.serverUrl'))
    .action(async (name: string | undefined, options) => {
      try {
        const configName = name ?? configService.getEffectiveConfigName();

        // The default config auto-creates on first use; `config init` is for
        // named configs. A bare, flagless invocation teaches that and exits 2.
        if (!name && !hasInitFlags(options)) {
          throw new ValidationError(t('commands.config.init.bareForm'));
        }

        const { configFileStorage } = await import('../adapters/config-file-storage.js');
        const exists = await configFileStorage.exists(configName);

        // Named configs must not already exist
        if (exists && name) {
          throw new ValidationError(t('commands.config.init.alreadyExists', { name: configName }));
        }

        if (!exists) await configService.init(configName);

        const sshContent = options.sshKey ? await readSshKeyForInit(options.sshKey) : undefined;

        if (options.server) {
          await assertAgentKeepsServer(configName, normalizeServerUrl(options.server));
        }
        const accountUpdate = await buildInitAccountUpdate(options.server);

        const mpUpdate = await handleMasterPasswordSetup(
          options,
          async () => (await configFileStorage.load(configName)).id
        );
        const parts = { renetPath: options.renetPath, accountUpdate, sshContent, mpUpdate };
        const merged = (cfg: RdcConfig) => {
          const next = mergeInitUpdates(cfg, parts);
          return exists ? assertAgentKeepsLimits(cfg, next) : next;
        };
        const { isRemoteConfigFile, updateSyncedConfig } = await import(
          '../services/config/synced-write.js'
        );
        if (exists && (await isRemoteConfigFile(configName))) {
          // Re-initializing a remote config edits the store, not only this host's cache of it.
          await updateSyncedConfig(configName, merged);
        } else {
          // A read-modify-write inside the lock: a `load` here and a `save` later wrote the earlier read back over anything another process stored in between.
          await configFileStorage.update(configName, merged);
        }
        outputService.success(t('commands.config.init.success', { name: configName }));
        await askTelemetryAtSetup();
      } catch (error) {
        handleError(error);
      }
    });

  // config list
  config
    .command('list')
    .alias('ls')
    .summary(t('commands.config.list.descriptionShort'))
    .description(t('commands.config.list.description'))
    .action(async () => {
      try {
        const configs = await configService.list();
        const format = program.opts().output as OutputFormat;
        const currentName = configService.getCurrentName();

        if (configs.length === 0 && format === 'table') {
          outputService.info(t('commands.config.list.noConfigs'));
          return;
        }

        const displayData = [];
        for (const name of configs) {
          displayData.push(await buildConfigListRow(name, currentName));
        }

        outputService.print(displayData, format);
      } catch (error) {
        handleError(error);
      }
    });

  // config show
  config
    .command('show')
    .summary(t('commands.config.show.descriptionShort'))
    .description(t('commands.config.show.description'))
    .option('--reveal', t('commands.config.show.optionReveal'))
    .action(async (options: { reveal?: boolean }) => {
      try {
        const cfg = await configService.getCurrent();
        const format = program.opts().output as OutputFormat;
        const name = configService.getCurrentName();

        if (!cfg) {
          // Same contract as the list commands: a machine-readable format gets an explicit null payload, never an empty stdout.
          if (format === 'table') outputService.info(t('commands.config.show.noConfig', { name }));
          else outputService.print(null, format);
          return;
        }

        // Default: redact sensitive values. --reveal opts in (humans only). The redactor is schema-driven (packages/shared/src/config-schema/walker.ts).
        if (options.reveal) {
          await applyRevealGate(cfg);
          // A reveal never shows a repo secret value (ruling F12', PLAN-fu-secrets.md FK1).
          Object.assign(cfg as Record<string, unknown>, stubRepoSecretValues(cfg));
        } else {
          const { redactClone } = await import('../schema/fingerprint.js');
          const redacted = redactClone(cfg);
          Object.assign(cfg as Record<string, unknown>, redacted);
        }

        const display: Record<string, unknown> = await buildSelfHostedDisplay(cfg, name);

        outputService.print(display, format);
      } catch (error) {
        handleError(error);
      }
    });

  // config current
  registerCurrentCommand(config, program);

  // config master-password set|change|remove, config seal status|on|off
  registerMasterPasswordCommands(config);
  registerSealCommands(config, program);

  // config delete <name>
  config
    .command('delete')
    .alias('rm')
    .argument('<name>', t('options.name'))
    .summary(t('commands.config.delete.descriptionShort'))
    .description(t('commands.config.delete.description'))
    .action(async (name: string) => {
      try {
        if (!(await mayDeleteConfig(name))) {
          outputService.info(t('status.cancelled'));
          return;
        }
        await configService.delete(name);
        outputService.success(t('commands.config.delete.success', { name }));
      } catch (error) {
        handleError(error);
      }
    });

  // config set <key> <value>
  config
    .command('set')
    .argument('<key>', t('options.configKey'))
    .argument('<value>', t('options.configValue'))
    .summary(t('commands.config.set.descriptionShort'))
    .description(t('commands.config.set.description'))
    .action(async (key: string, value: string) => {
      try {
        const field = resolveDefaultKey(key);
        await configService.setDefault(field, value);
        outputService.success(t('commands.config.set.success', { key, value }));
      } catch (error) {
        handleError(error);
      }
    });

  // config clear [key]
  config
    .command('clear')
    .argument('[key]', t('options.configKey'))
    .summary(t('commands.config.clear.descriptionShort'))
    .description(t('commands.config.clear.description'))
    .action(async (key: string | undefined) => {
      try {
        if (key) {
          const field = resolveDefaultKey(key);
          await configService.clearDefault(field);
          outputService.success(t('commands.config.clear.keyCleared', { key }));
        } else {
          await configService.clearDefaults();
          outputService.success(t('commands.config.clear.allCleared'));
        }
      } catch (error) {
        handleError(error);
      }
    });

  // config recover
  config
    .command('recover')
    .summary(t('commands.config.recover.descriptionShort'))
    .description(t('commands.config.recover.description'))
    .argument('[name]', t('options.name'))
    .option('-y, --yes', t('options.yes'))
    .action(async (name: string | undefined, options) => {
      try {
        const { configFileStorage } = await import('../adapters/config-file-storage.js');
        const configName = name ?? configService.getCurrentName();
        assertPersonRecovers();

        const backupInfo = await configFileStorage.getBackupInfo(configName);
        if (!backupInfo) {
          outputService.info(t('commands.config.recover.noBackup', { name: configName }));
          return;
        }

        const format = program.opts().output as OutputFormat;
        outputService.print(
          {
            config: configName,
            backupVersion: backupInfo.version,
            backupId: backupInfo.id,
            backupDate: backupInfo.modifiedAt.toISOString(),
            backupPath: backupInfo.path,
          },
          format
        );

        if (!options.yes) {
          const { askConfirm } = await import('../utils/prompt.js');
          const confirmed = await askConfirm(
            t('commands.config.recover.confirm', { name: configName })
          );
          if (!confirmed) {
            outputService.info(t('prompts.cancelled'));
            return;
          }
        }

        const recovered = await configFileStorage.recover(configName);
        if (!recovered) {
          outputService.error(t('commands.config.recover.failed', { name: configName }));
          return;
        }

        outputService.success(
          t('commands.config.recover.success', {
            name: configName,
            version: String(recovered.version),
          })
        );
      } catch (error) {
        handleError(error);
      }
    });

  registerConfigPruneCommand(config);

  // config reconcile, rebuild the state bucket from machine truth (R2-F2).
  config
    .command('reconcile')
    .summary(t('commands.config.reconcile.descriptionShort'))
    .description(t('commands.config.reconcile.description'))
    .option('--machine <m...>', t('commands.config.reconcile.optionMachine'))
    .option('--dry-run', t('options.dryRun'))
    .option('--accept-observed', t('commands.config.reconcile.optionAcceptObserved'))
    .action((options: ReconcileCliOptions) => runReconcile(options));
  rulesOn(config, 'reconcile', [excludes('accept-observed', 'machine')]);

  // Register nested sub-command groups
  registerSSHCommands(config, program);
  registerAccessCommands(config, program);
  registerFieldCommands(config, program);
  registerEditCommands(config, program);
  registerAuditCommands(config, program);
  registerImportMachineCommand(config, program);
}
