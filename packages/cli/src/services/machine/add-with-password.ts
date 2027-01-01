/**
 * `machine add` for a new server that so far has only a login password (operator order
 * ASKED:2026-12-25T18:24Z): one password login puts the config's PUBLIC key on the machine, a second
 * login with that key alone proves it, and only then the machine is saved.
 *
 * Every login is pinned to the one fingerprint a person confirmed (first-login.ts), and only that host
 * key is saved. The config's key is tried first: when it works already, the password is not even taken.
 *
 * The password is taken once, turned into a Buffer the login zeroes, and held by nothing afterwards.
 *
 * Every effect is a dependency, so the flow is testable without a config.
 */

import ssh2 from 'ssh2';
import type { FirstLoginErrorCode } from '../../types/errors.js';
import type { MachineConfig } from '../../types/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { keyBlobAlgorithm, knownHostsFileContent } from '../../utils/host-keys.js';
import { buildAuthorizedKeysRewrite } from './authorized-keys-rewrite.js';
import {
  asksForNewPassword,
  type ExecResult,
  type LoginAuth,
  type LoginResult,
  type LoginSession,
  type LoginTarget,
  loginPinned,
} from './first-login.js';

/** Where the key goes, as the answer names it. */
export const AUTHORIZED_KEYS_PATH = '~/.ssh/authorized_keys';
/** The comment of a key that carries none, so a person finds its line again. */
const DEFAULT_COMMENT = 'rediacc';

export interface ConfigKey {
  privateKey: string;
  /** The key in authorized_keys form: type, blob and comment, on one line. */
  publicKey: string;
  comment: string;
}

/** The public half is always read out of the private key, so a stale stored line is never installed; that line only lends its comment. */
export function configKeyOf(privateKey: string, storedPublicKey?: string): ConfigKey | undefined {
  const parsed = ssh2.utils.parseKey(privateKey);
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  if (key === undefined || key instanceof Error || !key.isPrivateKey()) return undefined;
  const blob = key.getPublicSSH().toString('base64');
  const [, storedBlob, ...words] = (storedPublicKey ?? '').trim().split(/\s+/);
  const stored = storedBlob === blob ? words.join(' ').replaceAll(/[^\x20-\x7e]/g, '') : '';
  const comment = stored || DEFAULT_COMMENT;
  return { privateKey, publicKey: `${keyBlobAlgorithm(blob)} ${blob} ${comment}`, comment };
}

/**
 * Add the key line read from stdin, unless a line that is not a comment holds the same key already.
 * The text is the same for every key and every machine: nothing is put into it.
 */
export const INSTALL_KEY_COMMAND = [
  'IFS= read -r RDC_KEY_LINE || [ -n "$RDC_KEY_LINE" ] || exit 1',
  'export RDC_KEY_LINE',
  buildAuthorizedKeysRewrite({
    awk: 'BEGIN { split(ENVIRON["RDC_KEY_LINE"], key, " ") } { print } !/^[ \\t]*#/ { for (i = 1; i <= NF; i++) if ($i == key[2]) found = 1 } END { if (!found) print ENVIRON["RDC_KEY_LINE"] }',
    env: {},
    create: true,
  }),
].join('\n');

/** `root`, `ok` or `needs-password`. The login password is never offered to sudo. */
export const SUDO_COMMAND =
  'if [ "$(id -u)" = 0 ]; then echo root; elif sudo -n true >/dev/null 2>&1; then echo ok; else echo needs-password; fi';

export type SudoState = 'root' | 'ok' | 'needs-password';

export interface AddWithPasswordInput {
  name: string;
  /** The address as the person gave it, which is saved. */
  ip: string;
  /** The address every login goes to: `ip`, or the one it was checked to stand for. */
  connectTo: string;
  user: string;
  port: number;
  /** The confirmed fingerprint, `SHA256:...`. */
  hostKey: string;
}

export interface AddWithPasswordAnswer {
  name: string;
  ip: string;
  user: string;
  keyInstalled: boolean;
  alreadyHadKey: boolean;
  hostKeyPinned: true;
  sudo: SudoState;
  passwordLoginStillOn: true | null;
}

export interface AddWithPasswordDeps {
  key: ConfigKey;
  /** Hand over the password. Called at most once, and only when the key does not work yet. */
  takePassword(): Promise<string>;
  save(name: string, machine: MachineConfig & { knownHosts: string }): Promise<void>;
  /** The sentence of a failure. */
  message(
    code: FirstLoginErrorCode | 'NOT_SAVED' | 'NOT_WRITTEN',
    params: Record<string, string>
  ): string;
  login?: typeof loginPinned;
}

type Failed = Extract<LoginResult, { ok: false }>;
type LoggedIn = Extract<LoginResult, { ok: true }>;

function isUserCode(code: Failed['code']): code is FirstLoginErrorCode {
  return code !== 'KEY_REFUSED';
}

class FirstContact {
  private readonly target: LoginTarget;
  private readonly login: typeof loginPinned;
  /** Where the key line stands, once this run wrote it. */
  private keyLine: { file: string; comment: string } | undefined;

  constructor(
    private readonly input: AddWithPasswordInput,
    private readonly deps: AddWithPasswordDeps
  ) {
    this.target = {
      host: input.connectTo,
      port: input.port,
      user: input.user,
      hostKey: input.hostKey,
    };
    this.login = deps.login ?? loginPinned;
  }

  /**
   * A failure the person reads. Never retried by itself, so none of them is marked retryable. Once the
   * key line is on the machine, every failure names it, so a person can remove it.
   */
  private refusal(code: FirstLoginErrorCode, detail: string): CliExitError {
    const { ip, user } = this.input;
    const { publicKey, comment } = this.deps.key;
    const message = this.deps.message(code, { ip, user, file: AUTHORIZED_KEYS_PATH, comment });
    return new CliExitError(code, message, {
      retryable: false,
      guidance: message,
      ...(detail ? { details: [detail] } : {}),
      ...(code === 'PASSWORD_LOGIN_OFF' ? { data: { publicKey } } : {}),
      ...(this.keyLine ? { data: this.keyLine } : {}),
    });
  }

  private readonly keyAuth = (): LoginAuth => ({
    kind: 'key',
    privateKey: this.deps.key.privateKey,
  });

  /** The one password login, and the key line written over it. */
  private async installKey(family: Failed['family']): Promise<void> {
    const password = Buffer.from(await this.deps.takePassword(), 'utf8');
    const result = await this.login(this.target, { kind: 'password', password }, family);
    if (!result.ok) {
      throw this.refusal(isUserCode(result.code) ? result.code : 'PASSWORD_REFUSED', result.detail);
    }
    const written = await runAndClose(result.session, (session) =>
      session.exec(INSTALL_KEY_COMMAND, `${this.deps.key.publicKey}\n`)
    ).catch(() => undefined);
    if (written?.code === 0) {
      this.keyLine = { file: AUTHORIZED_KEYS_PATH, comment: this.deps.key.comment };
      return;
    }
    // The machine has the password by now, so none of its output is quoted from here on.
    if (written && asksForNewPassword(`${written.stderr}\n${written.stdout}`)) {
      throw this.refusal('PASSWORD_EXPIRED', 'the server wants a new password');
    }
    throw new Error(this.deps.message('NOT_WRITTEN', { file: AUTHORIZED_KEYS_PATH }));
  }

  /** A new connection with the key alone: the only proof that the key is accepted. */
  private async proveKey(family: Failed['family']): Promise<LoggedIn> {
    const result = await this.login(this.target, this.keyAuth(), family);
    if (result.ok) return result;
    const keyRefused = !isUserCode(result.code) || result.code === 'SECOND_FACTOR';
    throw this.refusal(
      keyRefused ? 'KEY_NOT_ACCEPTED' : (result.code as FirstLoginErrorCode),
      result.detail
    );
  }

  private async save(hostKeyBlob: string): Promise<void> {
    const { name, ip, user, port } = this.input;
    const line = `${ip} ${keyBlobAlgorithm(hostKeyBlob)} ${hostKeyBlob}`;
    const knownHosts = knownHostsFileContent(line, { host: ip, port }).trimEnd();
    try {
      await this.deps.save(name, { ip, user, port, knownHosts });
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      const message = this.deps.message('NOT_SAVED', { name, error: why });
      throw new CliExitError('GENERAL_ERROR', message, {
        retryable: false,
        guidance: message,
        ...(this.keyLine ? { data: this.keyLine } : {}),
      });
    }
  }

  async run(): Promise<AddWithPasswordAnswer> {
    const first = await this.login(this.target, this.keyAuth());
    if (!first.ok && first.code !== 'KEY_REFUSED') {
      throw this.refusal(first.code, first.detail);
    }
    const alreadyHadKey = first.ok;
    let login: LoggedIn;
    let passwordLoginStillOn: true | null = null;
    if (first.ok) login = first;
    else {
      await this.installKey(first.family);
      // The password has just logged in, so the server still takes one.
      passwordLoginStillOn = true;
      login = await this.proveKey(first.family);
    }
    const sudo = await runAndClose(login.session, readSudo);
    await this.save(login.hostKeyBlob);
    const { name, ip, user } = this.input;
    return {
      name,
      ip,
      user,
      keyInstalled: !alreadyHadKey,
      alreadyHadKey,
      hostKeyPinned: true,
      sudo,
      passwordLoginStillOn,
    };
  }
}

async function runAndClose<T>(
  session: LoginSession,
  work: (session: LoginSession) => Promise<T>
): Promise<T> {
  try {
    return await work(session);
  } finally {
    session.close();
  }
}

/** Only reported, so a machine that cannot answer counts as one that still needs a password. */
async function readSudo(session: LoginSession): Promise<SudoState> {
  const said = await session.exec(SUDO_COMMAND).then(
    (result: ExecResult) => result.stdout.trim(),
    () => ''
  );
  return said === 'root' || said === 'ok' ? said : 'needs-password';
}

/** Add one machine; see the file header. */
export function addMachineWithPassword(
  input: AddWithPasswordInput,
  deps: AddWithPasswordDeps
): Promise<AddWithPasswordAnswer> {
  return new FirstContact(input, deps).run();
}
