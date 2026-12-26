/**
 * What `machine add` with a password says when the machine misbehaves after it has the password: none of
 * its output is quoted, whatever it writes. The logins are replaced; add-with-password-sshd.test.ts runs
 * the flow against OpenSSH.
 */
import { describe, expect, it } from 'vitest';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';
import { addMachineWithPassword, type ConfigKey, configKeyOf } from '../add-with-password.js';
import type { ExecResult, LoginResult } from '../first-login.js';

const PASSWORD = 'pw-3f9a1c77';
const KEY = configKeyOf(generateSSHKeyPair().privateKey) as ConfigKey;

const refusedKey: LoginResult = { ok: false, code: 'KEY_REFUSED', detail: '', methods: [] };
const loggedIn = (exec: () => Promise<ExecResult>): LoginResult => ({
  ok: true,
  session: { exec, close: () => undefined },
  hostKeyBlob: 'AAAA',
  family: ['ssh-ed25519'],
});

async function failureOf(exec: () => Promise<ExecResult>): Promise<string> {
  const error = await addMachineWithPassword(
    {
      name: 'web1',
      ip: '203.0.113.10',
      connectTo: '203.0.113.10',
      user: 'root',
      port: 22,
      hostKey: 'SHA256:x',
    },
    {
      key: KEY,
      takePassword: () => Promise.resolve(PASSWORD),
      save: () => Promise.reject(new Error('never reached')),
      message: (code) => `message of ${code}`,
      login: (_target, auth) => Promise.resolve(auth.kind === 'key' ? refusedKey : loggedIn(exec)),
    }
  ).then(
    () => undefined,
    (e: Error) => e
  );
  if (!error) throw new Error('the run succeeded');
  return JSON.stringify([error.message, error.stack, error]);
}

describe('a machine that answers with the password', () => {
  it.each([
    ['on stderr', { code: 1, stdout: '', stderr: `refused: ${PASSWORD}` }],
    ['on stdout', { code: 1, stdout: PASSWORD, stderr: '' }],
  ])('%s: the failure is named and does not quote it', async (_name, result) => {
    const failure = await failureOf(() => Promise.resolve(result));
    expect(failure).toContain('message of NOT_WRITTEN');
    expect(failure).not.toContain(PASSWORD);
  });

  it('in a request for a new password: PASSWORD_EXPIRED, not quoted', async () => {
    const stderr = `Password expired (${PASSWORD}). Change your password now.`;
    const failure = await failureOf(() => Promise.resolve({ code: 1, stdout: '', stderr }));
    expect(failure).toContain('PASSWORD_EXPIRED');
    expect(failure).not.toContain(PASSWORD);
  });

  it('in the reason of a refused channel: not quoted', async () => {
    const failure = await failureOf(() => Promise.reject(new Error(`open failed: ${PASSWORD}`)));
    expect(failure).toContain('message of NOT_WRITTEN');
    expect(failure).not.toContain(PASSWORD);
  });
});
