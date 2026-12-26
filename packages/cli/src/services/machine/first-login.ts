/**
 * One ssh2 login that is pinned to ONE host key fingerprint, for the first contact with a machine
 * (`machine add` with a password).
 *
 * THE PIN IS CHECKED IN THE HANDSHAKE ITSELF. `hostVerifier` compares the SHA-256 of the key this very
 * connection offers with the fingerprint a person confirmed, and ssh2 checks the server's signature with
 * that key before it sends the first authentication message. No scan decides anything here: a scan ends
 * before the server has proved that it owns the key it showed.
 *
 * A server holds several host keys and shows one per connection, so the pinned one may not be the first
 * it offers. The login asks for one key family after the other until the pinned key appears; a server
 * that shows another key in every family is another server, and nothing was sent to it.
 *
 * THE PASSWORD is a Buffer that is filled with zeros as soon as the login is decided, and it is sent at
 * most once per call. (`keyboard-interactive` needs a string for the length of one answer.)
 */

import ssh2, { type AnyAuthMethod, type Prompt, type ServerHostKeyAlgorithm } from 'ssh2';
import type { FirstLoginErrorCode } from '../../types/errors.js';
import { fingerprint } from '../../utils/host-keys.js';

const READY_TIMEOUT_MS = 15_000;
/** The key rewrite waits up to 30 s for its lock; a command that takes twice as long has hung. */
const EXEC_TIMEOUT_MS = 60_000;

/** The host key families a server may hold, strongest first. */
export type HostKeyFamily = readonly ServerHostKeyAlgorithm[];
const FAMILIES: readonly HostKeyFamily[] = [
  ['ssh-ed25519'],
  ['ecdsa-sha2-nistp256', 'ecdsa-sha2-nistp384', 'ecdsa-sha2-nistp521'],
  ['rsa-sha2-512', 'rsa-sha2-256', 'ssh-rsa'],
];

export interface LoginTarget {
  host: string;
  port: number;
  user: string;
  /** The one confirmed fingerprint, `SHA256:<base64 without padding>`. */
  hostKey: string;
}

export type LoginAuth =
  { kind: 'key'; privateKey: string } | { kind: 'password'; password: Buffer };

export interface ExecResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface LoginSession {
  exec(command: string, stdin?: string): Promise<ExecResult>;
  close(): void;
}

export type LoginResult =
  | {
      ok: true;
      session: LoginSession;
      /** The base64 blob of the pinned host key, as this handshake proved it. */
      hostKeyBlob: string;
      family: HostKeyFamily;
    }
  | {
      ok: false;
      /** `KEY_REFUSED` is the answer to a key login only; every other code is one the person reads. */
      code: FirstLoginErrorCode | 'KEY_REFUSED';
      detail: string;
      /** The methods the server offered, when it named them. */
      methods: readonly string[];
      family?: HostKeyFamily;
    };

type Failure = Extract<LoginResult, { ok: false }>;
/** `other-key`: the server did not prove the pinned key in this family. */
type AttemptResult = LoginResult | 'other-key';

/** What a server writes when it wants a new password before anything else. */
export function asksForNewPassword(text: string): boolean {
  return /new password|current password|password (?:has |is )?expired|password change required|change your password/i.test(
    text
  );
}

/** The decision of one password login: which method carries the password, and what a refusal means. */
class PasswordAuth {
  private step: 'none' | 'offered' | 'tried' = 'none';
  private asked: string | undefined;
  methods: readonly string[] = [];

  constructor(
    private readonly user: string,
    private readonly password: Buffer,
    private readonly stop: (code: FirstLoginErrorCode, detail: string) => void
  ) {}

  /** Whether the one attempt is spent. */
  get spent(): boolean {
    return this.step === 'tried';
  }

  next(left: readonly string[] | null, partial: boolean | null): AnyAuthMethod | false {
    if (this.step === 'none') {
      // `none` never logs in on a normal server; its refusal names what the server offers.
      this.step = 'offered';
      return { type: 'none', username: this.user };
    }
    if (this.step === 'tried') {
      this.stop(partial ? 'SECOND_FACTOR' : 'PASSWORD_REFUSED', 'the server refused the login');
      return false;
    }
    this.methods = left ?? [];
    if (this.methods.includes('password')) {
      this.step = 'tried';
      return { type: 'password', username: this.user, password: this.password as never };
    }
    if (this.methods.includes('keyboard-interactive')) {
      this.step = 'tried';
      return {
        type: 'keyboard-interactive',
        username: this.user,
        prompt: (name, instructions, _lang, prompts, finish) =>
          this.answer(`${name} ${instructions}`, prompts, finish),
      };
    }
    this.stop('PASSWORD_LOGIN_OFF', 'the server offers no login by password');
    return false;
  }

  /** One question, not echoed, gets the password. Anything else ends the login unanswered. */
  private answer(about: string, prompts: Prompt[], finish: (answers: string[]) => void): void {
    const text = `${about} ${prompts.map((p) => p.prompt).join(' ')}`;
    if (this.asked === undefined) {
      if (prompts.length !== 1 || prompts[0]?.echo !== false) {
        this.stop('SECOND_FACTOR', 'the server asks for more than one hidden answer');
        return;
      }
      this.asked = text;
      finish([this.password.toString('utf8')]);
      return;
    }
    if (asksForNewPassword(text)) this.stop('PASSWORD_EXPIRED', 'the server wants a new password');
    // The same question again is the server's way of saying that the answer was wrong.
    else if (text === this.asked) this.stop('PASSWORD_REFUSED', 'the server asked again');
    else this.stop('SECOND_FACTOR', 'the server asked a second question');
  }
}

function sessionOf(client: ssh2.Client): LoginSession {
  return {
    exec: (command, stdin = '') =>
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          reject(new Error(`the machine did not finish a command within ${EXEC_TIMEOUT_MS} ms`));
          client.destroy();
        }, EXEC_TIMEOUT_MS);
        const settle = (done: () => void) => {
          clearTimeout(timer);
          done();
        };
        client.exec(command, (err, stream) => {
          if (err) return settle(() => reject(err));
          const out: Buffer[] = [];
          const errors: Buffer[] = [];
          stream.on('data', (chunk: Buffer) => out.push(chunk));
          stream.stderr.on('data', (chunk: Buffer) => errors.push(chunk));
          stream.on('error', (error: Error) => settle(() => reject(error)));
          stream.on('close', (code: number | null) =>
            settle(() =>
              resolve({
                code: code ?? 1,
                stdout: Buffer.concat(out).toString('utf8'),
                stderr: Buffer.concat(errors).toString('utf8'),
              })
            )
          );
          stream.end(stdin);
        });
      }),
    close: () => client.end(),
  };
}

/**
 * What a connection that ended without a login means. A server that hangs up with a reason
 * (`Too many authentication failures`, a numeric code) has answered the attempt it was given.
 */
function endCode(error: Error & { code?: unknown }, tried: LoginAuth['kind'] | undefined) {
  if (tried === undefined || typeof error.code !== 'number') return 'UNREACHABLE';
  return tried === 'password' ? 'PASSWORD_REFUSED' : 'KEY_REFUSED';
}

/** Why a connection ended. The text of a disconnect is the server's own, so it is never quoted. */
const endDetail = (error: Error & { code?: unknown }): string =>
  typeof error.code === 'number' ? 'the server ended the connection' : error.message;

/** The server has no host key of the family it was asked for, or it showed one it cannot sign with. */
const provesNoKey = (error: Error): boolean =>
  /no matching host key|signature verification failed/i.test(error.message);

function attempt(
  target: LoginTarget,
  auth: LoginAuth,
  family: HostKeyFamily
): Promise<AttemptResult> {
  return new Promise((resolve) => {
    const client = new ssh2.Client();
    let settled = false;
    let hostKeyBlob: string | undefined;
    let otherKey = false;
    let keyTried = false;

    const settle = (result: AttemptResult): void => {
      if (settled) return;
      settled = true;
      if (result === 'other-key' || !result.ok) client.destroy();
      resolve(result);
    };
    const fail = (code: Failure['code'], detail: string, methods: readonly string[] = []): void =>
      settle({ ok: false, code, detail, methods, family });

    const password =
      auth.kind === 'password'
        ? new PasswordAuth(target.user, auth.password, (code, detail) =>
            fail(code, detail, password?.methods)
          )
        : undefined;

    const nextKeyStep = (
      left: readonly string[] | null,
      partial: boolean | null
    ): AnyAuthMethod | false => {
      if (keyTried) {
        fail(partial ? 'SECOND_FACTOR' : 'KEY_REFUSED', 'the server refused the key', left ?? []);
        return false;
      }
      keyTried = true;
      return {
        type: 'publickey',
        username: target.user,
        key: (auth as Extract<LoginAuth, { kind: 'key' }>).privateKey,
      };
    };

    const onError = (error: Error & { code?: unknown }): void => {
      if (otherKey || provesNoKey(error)) return settle('other-key');
      const tried = keyTried || password?.spent ? auth.kind : undefined;
      fail(endCode(error, tried), endDetail(error), password?.methods);
    };

    client
      .on('ready', () => {
        // `ready` without a verified key cannot happen; without this line it would pass unseen.
        if (hostKeyBlob === undefined) return fail('HOST_KEY_CHANGED', 'no host key was proved');
        settle({ ok: true, session: sessionOf(client), hostKeyBlob, family });
      })
      // Stays attached after the decision, so a late socket error never ends the process.
      .on('error', onError)
      .on('close', () => onError(new Error('the server closed the connection')))
      .on('change password', () =>
        fail('PASSWORD_EXPIRED', 'the server wants a new password', password?.methods)
      );
    try {
      client.connect({
        host: target.host,
        port: target.port,
        username: target.user,
        readyTimeout: READY_TIMEOUT_MS,
        algorithms: { serverHostKey: [...family] },
        hostVerifier: (key: Buffer) => {
          const blob = key.toString('base64');
          if (fingerprint(blob) !== target.hostKey) {
            otherKey = true;
            return false;
          }
          hostKeyBlob = blob;
          return true;
        },
        // ssh2 passes null before the first answer, which its types leave out.
        authHandler: ((left: string[] | null, partial: boolean | null) =>
          password ? password.next(left, partial) : nextKeyStep(left, partial)) as never,
      });
    } catch (error) {
      fail('UNREACHABLE', error instanceof Error ? error.message : String(error));
    }
  });
}

/**
 * Log in once. `family` is the one an earlier login of the same run found the pinned key in; with it
 * there is exactly one connection. A password Buffer is zeroed before this returns.
 */
export async function loginPinned(
  target: LoginTarget,
  auth: LoginAuth,
  family?: HostKeyFamily
): Promise<LoginResult> {
  try {
    for (const candidate of family ? [family] : FAMILIES) {
      const result = await attempt(target, auth, candidate);
      if (result !== 'other-key') return result;
    }
    return {
      ok: false,
      code: 'HOST_KEY_CHANGED',
      detail: 'the server did not show the confirmed host key',
      methods: [],
    };
  } finally {
    if (auth.kind === 'password') auth.password.fill(0);
  }
}
