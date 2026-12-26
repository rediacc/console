/**
 * The pinned login against an ssh server in this process, which records every authentication message:
 * what reaches a server that is not the confirmed one, how often a password is sent, and which code
 * each kind of refusal gets. The same flow against OpenSSH is add-with-password-sshd.test.ts.
 */
import { randomBytes } from 'node:crypto';
import type { KeyboardAuthContext, PasswordAuthContext } from 'ssh2';
import { afterEach, describe, expect, it } from 'vitest';
import { fingerprint, parseKnownHosts, scanHostKeys } from '../../../utils/host-keys.js';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';
import { type LoginAuth, type LoginTarget, loginPinned } from '../first-login.js';
import {
  type AuthRule,
  type FakeSshd,
  newHostKey,
  passwordRule,
  startFakeSshd,
  stolenFace,
} from './fake-sshd.js';

const PASSWORD = `pw-${randomBytes(9).toString('hex')}`;
const KEY = generateSSHKeyPair().privateKey;
const host = newHostKey();

let running: FakeSshd[] = [];
const start = async (...args: Parameters<typeof startFakeSshd>): Promise<FakeSshd> => {
  const server = await startFakeSshd(...args);
  running.push(server);
  return server;
};
const stop = async () => {
  await Promise.all(running.map((server) => server.close()));
  running = [];
};
afterEach(stop);

const target = (server: { port: number }, hostKey = host.fingerprint): LoginTarget => ({
  host: '127.0.0.1',
  port: server.port,
  user: 'root',
  hostKey,
});
const password = (value = PASSWORD): Extract<LoginAuth, { kind: 'password' }> => ({
  kind: 'password',
  password: Buffer.from(value),
});
const keyboard =
  (ask: (ctx: KeyboardAuthContext, seen: FakeSshd) => void): AuthRule =>
  (ctx, seen) =>
    ctx.method === 'keyboard-interactive' ? ask(ctx, seen) : ctx.reject(['keyboard-interactive']);

describe('the pin', () => {
  it('logs in to the confirmed server and hands back its key', async () => {
    const server = await start(host.key, passwordRule(PASSWORD));
    const result = await loginPinned(target(server), password());
    if (!result.ok) throw new Error(result.detail);
    expect(fingerprint(result.hostKeyBlob)).toBe(host.fingerprint);
    expect((await result.session.exec('true')).stdout).toBe('ran\n');
    result.session.close();
    expect(server.secrets).toEqual([PASSWORD]);
  });

  it('sends no authentication message to a server with another key', async () => {
    const server = await start(newHostKey().key, passwordRule(PASSWORD));
    const result = await loginPinned(target(server), password());
    expect(result).toMatchObject({ ok: false, code: 'HOST_KEY_CHANGED' });
    expect(server.connections).toBeGreaterThan(0);
    expect(server.attempts).toEqual([]);
  });

  it('sends nothing when the server changed between the fingerprint and the login', async () => {
    const first = await start(host.key, passwordRule(PASSWORD));
    const [shown] = parseKnownHosts(await scanHostKeys('127.0.0.1', first.port));
    const confirmed = fingerprint(shown.key);
    await stop();
    const second = await start(newHostKey().key, passwordRule(PASSWORD), first.port);
    const result = await loginPinned(target(second, confirmed), password());
    expect(result).toMatchObject({ ok: false, code: 'HOST_KEY_CHANGED' });
    expect(second.attempts).toEqual([]);
  });

  it('sends nothing to a server that shows the confirmed key and cannot sign with it', async () => {
    const server = await start(stolenFace(host), passwordRule(PASSWORD));
    // The scan is fooled: it ends before the server has to prove anything.
    const [shown] = parseKnownHosts(await scanHostKeys('127.0.0.1', server.port));
    expect(fingerprint(shown.key)).toBe(host.fingerprint);
    const result = await loginPinned(target(server), password());
    expect(result).toMatchObject({ ok: false, code: 'HOST_KEY_CHANGED' });
    expect(server.attempts).toEqual([]);
  });
});

describe('one attempt', () => {
  it('a wrong password is sent once and is PASSWORD_REFUSED', async () => {
    const server = await start(host.key, passwordRule('another'));
    const result = await loginPinned(target(server), password());
    expect(result).toMatchObject({ ok: false, code: 'PASSWORD_REFUSED' });
    expect(server.secrets).toEqual([PASSWORD]);
  });

  it('a server that hangs up on the attempt has refused it', async () => {
    const server = await start(host.key, (ctx, _seen, hangUp) =>
      ctx.method === 'none' ? ctx.reject(['password']) : hangUp()
    );
    expect(await loginPinned(target(server), password())).toMatchObject({
      code: 'PASSWORD_REFUSED',
    });
    expect(await loginPinned(target(server), { kind: 'key', privateKey: KEY })).toMatchObject({
      code: 'KEY_REFUSED',
    });
  });

  it('the reason a server gives for hanging up is not quoted', async () => {
    const server = await start(host.key, (ctx, _seen, hangUp) =>
      ctx.method === 'password' ? hangUp(`no: ${ctx.password}`) : ctx.reject(['password'])
    );
    const result = await loginPinned(target(server), password());
    expect(result).toMatchObject({
      code: 'PASSWORD_REFUSED',
      detail: 'the server ended the connection',
    });
    expect(JSON.stringify(result)).not.toContain(PASSWORD);
  });

  it('a server that hangs up before the attempt is UNREACHABLE', async () => {
    const server = await start(host.key, (_ctx, _seen, hangUp) => hangUp());
    expect(await loginPinned(target(server), password())).toMatchObject({ code: 'UNREACHABLE' });
    expect(server.attempts).toEqual(['none']);
  });

  it.each([
    ['accepted', PASSWORD],
    ['refused', 'another'],
  ])('the buffer holds nothing after a login that was %s', async (_name, right) => {
    const server = await start(host.key, passwordRule(right));
    const auth = password();
    const result = await loginPinned(target(server), auth);
    if (result.ok) result.session.close();
    expect(server.secrets).toEqual([PASSWORD]);
    expect(auth.password.every((byte) => byte === 0)).toBe(true);
  });
});

describe('what the server offers', () => {
  it('no password method: PASSWORD_LOGIN_OFF, and the password is not sent', async () => {
    const server = await start(host.key, (ctx) => ctx.reject(['publickey']));
    const result = await loginPinned(target(server), password());
    expect(result).toMatchObject({ code: 'PASSWORD_LOGIN_OFF', methods: ['publickey'] });
    expect(server.attempts).toEqual(['none']);
  });

  it('a password and then something else: SECOND_FACTOR', async () => {
    const server = await start(host.key, (ctx) => {
      if (ctx.method === 'password') ctx.reject(['keyboard-interactive'], true);
      else ctx.reject(['password']);
    });
    expect(await loginPinned(target(server), password())).toMatchObject({ code: 'SECOND_FACTOR' });
    expect(server.attempts).toEqual(['none', 'password']);
  });

  it('a request for a new password: PASSWORD_EXPIRED', async () => {
    const server = await start(host.key, (ctx) => {
      if (ctx.method !== 'password') return ctx.reject(['password']);
      (ctx as PasswordAuthContext).requestChange('Your password has expired', () => undefined);
    });
    expect(await loginPinned(target(server), password())).toMatchObject({
      code: 'PASSWORD_EXPIRED',
    });
  });

  it('a refused key: KEY_REFUSED with the methods that are left', async () => {
    const server = await start(host.key, passwordRule(PASSWORD));
    const result = await loginPinned(target(server), { kind: 'key', privateKey: KEY });
    expect(result).toMatchObject({ code: 'KEY_REFUSED', methods: ['publickey', 'password'] });
    expect(server.secrets).toEqual([]);
  });

  it('nobody listening: UNREACHABLE', async () => {
    const server = await start(host.key, passwordRule(PASSWORD));
    await stop();
    expect(await loginPinned(target(server), password())).toMatchObject({ code: 'UNREACHABLE' });
  });
});

describe('keyboard-interactive', () => {
  const hidden = { prompt: 'Password: ', echo: false };

  it('one hidden question gets the password', async () => {
    const server = await start(
      host.key,
      keyboard((ctx, seen) =>
        ctx.prompt([hidden], (answers) => {
          seen.secrets.push(...answers);
          ctx.accept();
        })
      )
    );
    const result = await loginPinned(target(server), password());
    expect(result.ok).toBe(true);
    if (result.ok) result.session.close();
    expect(server.secrets).toEqual([PASSWORD]);
  });

  it.each([
    ['two questions', [hidden, { prompt: 'Code: ', echo: false }]],
    ['a question whose answer is shown', [{ prompt: 'Login: ', echo: true }]],
  ])('%s: SECOND_FACTOR, and nothing is answered', async (_name, prompts) => {
    const server = await start(
      host.key,
      keyboard((ctx, seen) => ctx.prompt(prompts, (answers) => void seen.secrets.push(...answers)))
    );
    expect(await loginPinned(target(server), password())).toMatchObject({ code: 'SECOND_FACTOR' });
    expect(server.secrets).toEqual([]);
  });

  it.each([
    ['another question', 'Verification code: ', 'SECOND_FACTOR'],
    ['a new password', 'New password: ', 'PASSWORD_EXPIRED'],
    ['the same question', 'Password: ', 'PASSWORD_REFUSED'],
  ])('%s after the password: the password is not sent again', async (_name, prompt, code) => {
    const server = await start(
      host.key,
      keyboard((ctx, seen) =>
        ctx.prompt([hidden], (answers) => {
          seen.secrets.push(...answers);
          ctx.prompt([{ prompt, echo: false }], (more) => void seen.secrets.push(...more));
        })
      )
    );
    expect(await loginPinned(target(server), password())).toMatchObject({ code });
    expect(server.secrets).toEqual([PASSWORD]);
  });
});
