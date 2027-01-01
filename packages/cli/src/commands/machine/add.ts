/**
 * `rdc machine add <name>`: register a machine that exists and answers SSH. Without a password it
 * writes the record and pins the scanned host keys (services/machine/add-existing.ts). With one, it
 * logs in once, puts the config's public key on the machine and saves the machine after a login with
 * that key (services/machine/add-with-password.ts).
 *
 * WHERE A PASSWORD MAY COME FROM. A terminal names a variable or answers a hidden prompt. The value
 * itself, `--password`, is accepted only from a sealed request that a person approved; a command line can be
 * read by every program on the computer, so there it is refused while it is parsed, before the
 * command, the proxy or a hook does anything.
 */

import { type Command, Option } from 'commander';
import { t } from '../../i18n/index.js';
import { assertUniqueName } from '../../services/config/config-cluster-logic.js';
import { configService } from '../../services/config/config-resources.js';
import { outputService } from '../../services/core/output.js';
import { currentRequestContext } from '../../services/core/request-context.js';
import { addExistingMachine } from '../../services/machine/add-existing.js';
import {
  addMachineWithPassword,
  type ConfigKey,
  configKeyOf,
} from '../../services/machine/add-with-password.js';
import { reachableAddress } from '../../services/machine/public-address.js';
import type { FirstLoginErrorCode } from '../../types/errors.js';
import type { OutputFormat } from '../../types/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { rules } from '../../utils/command-rules.js';
import { assertResourceName, MachineConfigSchema, parseConfig } from '../../utils/config-schema.js';
import { handleError, ValidationError } from '../../utils/errors.js';
import {
  fingerprint,
  identityFingerprint,
  parseKnownHosts,
  scanHostKeys,
} from '../../utils/host-keys.js';
import { askInPerson, askPassword } from '../../utils/prompt.js';
import { portOf } from './fingerprint.js';

interface AddOptions {
  ip: string;
  user: string;
  port: string;
  password?: string;
  passwordEnv?: string;
  askPassword?: boolean;
  hostKey?: string;
}

const FINGERPRINT = /^SHA256:[A-Za-z0-9+/]{43}$/;

const refusal = (message: string): ValidationError => new ValidationError(message);

/** The sentence of each failure of the login (AddWithPasswordDeps.message). */
const FAILURES: Record<
  FirstLoginErrorCode | 'NOT_SAVED' | 'NOT_WRITTEN',
  (params: Record<string, string>) => string
> = {
  HOST_KEY_CHANGED: (params) => t('commands.machine.add.refused.HOST_KEY_CHANGED', params),
  PASSWORD_REFUSED: (params) => t('commands.machine.add.refused.PASSWORD_REFUSED', params),
  PASSWORD_LOGIN_OFF: (params) => t('commands.machine.add.refused.PASSWORD_LOGIN_OFF', params),
  SECOND_FACTOR: (params) => t('commands.machine.add.refused.SECOND_FACTOR', params),
  PASSWORD_EXPIRED: (params) => t('commands.machine.add.refused.PASSWORD_EXPIRED', params),
  KEY_NOT_ACCEPTED: (params) => t('commands.machine.add.refused.KEY_NOT_ACCEPTED', params),
  UNREACHABLE: (params) => t('commands.machine.add.refused.UNREACHABLE', params),
  NOT_WRITTEN: (params) => t('commands.machine.add.refused.NOT_WRITTEN', params),
  NOT_SAVED: (params) => t('commands.machine.add.refused.NOT_SAVED', params),
};

/** The parser of `--password`: only a sealed request that a person approved carries one. The refusal never quotes the value. */
function sealedOnly(value: string): string {
  const request = currentRequestContext();
  if (request === undefined)
    handleError(refusal(t('commands.machine.add.refused.passwordOnCommandLine')));
  if (!request.proof?.sealed)
    handleError(refusal(t('commands.machine.add.refused.passwordNotSealed')));
  if (!request.proof.approved)
    handleError(refusal(t('commands.machine.add.refused.passwordNotApproved')));
  return value;
}

/** Whether this run logs in with a password; refuses the option combinations that make no sense. */
function wantsPassword(options: AddOptions): boolean {
  const inTerminal = options.askPassword === true || options.passwordEnv !== undefined;
  // An executor must never read ITS environment for a caller, and has nobody to ask.
  if (inTerminal && currentRequestContext())
    throw refusal(t('commands.machine.add.refused.terminalOnly'));
  if (inTerminal || options.password !== undefined) return true;
  if (options.hostKey !== undefined)
    throw refusal(t('commands.machine.add.refused.hostKeyWithoutPassword'));
  return false;
}

/** The confirmed fingerprint: the option, else the one a person at this terminal says yes to. `--yes` does not say it. */
async function confirmedHostKey(options: AddOptions, port: number): Promise<string> {
  const { ip } = options;
  if (options.hostKey !== undefined) {
    const given = options.hostKey.trim().replace(/=$/, '');
    if (!FINGERPRINT.test(given)) throw refusal(t('commands.machine.add.refused.hostKeyFormat'));
    return given;
  }
  if (currentRequestContext() || process.stdin.isTTY !== true) {
    throw refusal(t('commands.machine.add.refused.hostKeyNeeded', { ip }));
  }
  const scanned = await scanHostKeys(ip, port).catch((error: unknown) => {
    throw new CliExitError('UNREACHABLE', FAILURES.UNREACHABLE({ ip }), {
      retryable: false,
      details: [error instanceof Error ? error.message : String(error)],
    });
  });
  const seen = identityFingerprint(scanned) ?? '';
  const type = parseKnownHosts(scanned).find(({ key }) => fingerprint(key) === seen)?.type ?? '';
  const question = t('commands.machine.add.confirmHostKey', { type, ip, fingerprint: seen });
  if (!(await askInPerson(question))) {
    throw new ValidationError(t('commands.machine.add.hostKeyNotConfirmed'));
  }
  return seen;
}

/**
 * The config's own key. A served request uses only the key stored in the caller's config, never a key
 * file of the executor. A member pass is no key to install: it expires, its public line would not.
 */
async function configKey(): Promise<ConfigKey> {
  const stored = (await configService.getResourceState()).getSSH() ?? undefined;
  let key = stored?.privateKey ? configKeyOf(stored.privateKey, stored.publicKey) : undefined;
  if (!stored?.privateKey && !currentRequestContext()) {
    const { readDefaultSshKey, resolveSshIdentity } = await import(
      '../../services/account/ssh-pass.js'
    );
    const identity = await resolveSshIdentity({
      configName: configService.getEffectiveConfigName(),
      stored,
      defaultKey: readDefaultSshKey,
    });
    if (identity.privateKey && !identity.certificate) {
      key = configKeyOf(identity.privateKey, identity.publicKey);
    }
  }
  if (!key) throw refusal(t('commands.machine.add.refused.noConfigKey'));
  return key;
}

/**
 * Hands the password over once. The value leaves its place at once, whether it is needed later or not:
 * `options` is Commander's own store of the parsed values, and every child process of this run would
 * inherit the variable.
 */
function passwordSource(options: AddOptions): () => Promise<string> {
  const { passwordEnv } = options;
  let held = passwordEnv === undefined ? options.password : process.env[passwordEnv];
  delete options.password;
  if (passwordEnv !== undefined) delete process.env[passwordEnv];
  return async () => {
    if (passwordEnv !== undefined && !held) {
      throw refusal(t('commands.machine.add.refused.passwordEnvEmpty', { name: passwordEnv }));
    }
    const value = held ?? (await askPassword(t('commands.machine.add.passwordPrompt')));
    held = undefined;
    if (!value) throw refusal(t('commands.machine.add.refused.passwordEmpty'));
    return value;
  };
}

/** Refuse a name that cannot be saved before the server hears anything. */
async function assertFreeName(name: string): Promise<void> {
  assertResourceName(name);
  assertUniqueName(await configService.getCurrent(), name);
}

async function addWithPassword(
  name: string,
  options: AddOptions,
  takePassword: () => Promise<string>,
  format: OutputFormat
): Promise<void> {
  await assertFreeName(name);
  const machine = parseConfig(
    MachineConfigSchema,
    { ip: options.ip.trim(), user: options.user.trim(), port: portOf(options.port) },
    'machine config'
  );
  const port = portOf(options.port);
  const connectTo = await reachableAddress(machine.ip, port);
  if (connectTo === undefined) {
    throw refusal(t('commands.machine.add.refused.addressNotPublic'));
  }
  const key = await configKey();
  const hostKey = await confirmedHostKey({ ...options, ip: machine.ip }, port);
  const answer = await addMachineWithPassword(
    { name, ip: machine.ip, connectTo, user: machine.user, port, hostKey },
    {
      key,
      takePassword,
      save: (machineName, record) => configService.addMachine(machineName, record),
      message: (code, params) => FAILURES[code](params),
    }
  );
  if (format !== 'table') {
    outputService.print(answer, format);
    return;
  }
  outputService.success(
    t('commands.machine.add.success', { name, user: answer.user, ip: answer.ip })
  );
  outputService.info(
    answer.alreadyHadKey
      ? t('commands.machine.add.keyAlreadyThere')
      : t('commands.machine.add.keyInstalled')
  );
  if (answer.sudo === 'needs-password') {
    outputService.warn(t('commands.machine.add.sudoNeedsPassword', { user: answer.user, name }));
  }
}

export function registerAdd(machine: Command, program: Command): void {
  const add = machine
    .command('add')
    .argument('<name>', t('options.name'))
    .summary(t('commands.machine.add.descriptionShort'))
    .description(t('commands.machine.add.description'))
    .requiredOption('--ip <address>', t('options.machineIp'))
    .requiredOption('--user <username>', t('options.sshUser'))
    .option('--port <port>', t('options.sshPort'), '22')
    .option('--ask-password', t('commands.machine.add.optionAskPassword'))
    .option('--password-env <var>', t('commands.machine.add.optionPasswordEnv'))
    .addOption(
      new Option('--password <value>', t('commands.machine.add.optionPassword')).argParser(
        sealedOnly
      )
    )
    .option('--host-key <fingerprint>', t('commands.machine.add.optionHostKey'))
    .action(async (name: string, options: AddOptions) => {
      try {
        if (!wantsPassword(options)) {
          await addExistingMachine(name, options);
          return;
        }
        const takePassword = passwordSource(options);
        const format = program.opts().output as OutputFormat;
        await addWithPassword(name, options, takePassword, format);
      } catch (error) {
        handleError(error);
      }
    });
  rules(add, [
    { kind: 'oneOf', names: ['password', 'password-env', 'ask-password'], required: false },
  ]);
}
