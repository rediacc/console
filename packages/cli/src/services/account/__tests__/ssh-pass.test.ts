/**
 * The member SSH pass store (PLAN-config-unlock-security F4): the pass key generated once per config
 * with private file modes, the certificate refresh rules (missing, expiring, for another key,
 * valid), and the identity a config logs in with (stored key, pass, local default key).
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  formatPublicKeyLine,
  generateEd25519KeyPair,
  MEMBER_PASS_EXTENSIONS,
  parsePublicKeyLine,
  signCertificate,
} from '@rediacc/shared/ssh-ca';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';
import { accountServerFetch } from '../account-client.js';
import { withExecutorPrincipal } from '../executor-principal.js';
import {
  accountPassServer,
  ensurePassKey,
  loadMemberPass,
  type MemberPass,
  PASS_REFRESH_MARGIN_MS,
  type PassResponse,
  type PassServer,
  passDirectory,
  resolveMemberPass,
  resolveSshIdentity,
  SSH_PASS_NONE,
  SshPassUnavailableError,
  usablePassUntil,
} from '../ssh-pass.js';

vi.mock('../account-client.js', () => ({ accountServerFetch: vi.fn() }));
vi.mock('../subscription-auth.js', async (original) => ({
  ...(await original<typeof import('../subscription-auth.js')>()),
  getSubscriptionTokenState: () => ({ kind: 'ready' }),
}));

const posix = process.platform !== 'win32';
const NOW = new Date('2026-12-01T10:00:00Z');
let ca: Awaited<ReturnType<typeof generateEd25519KeyPair>>;
let configDir = '';

beforeAll(async () => {
  ca = await generateEd25519KeyPair();
});
beforeEach(() => {
  configDir = mkdtempSync(join(tmpdir(), 'rdc-ssh-pass-'));
});
afterEach(() => {
  rmSync(configDir, { recursive: true, force: true });
});

async function passFor(
  publicKey: string,
  validBefore: Date,
  issuedAt = NOW
): Promise<PassResponse> {
  const certificate = await signCertificate({
    authorityPrivateKey: ca.privateKey,
    authorityPublicKey: ca.publicKey,
    subjectPublicKey: parsePublicKeyLine(publicKey),
    serial: 9n,
    keyId: 'member:u-1',
    principals: ['member:u-1', 'rediacc-member'],
    validAfter: new Date(issuedAt.getTime() - 60_000),
    validBefore,
    extensions: MEMBER_PASS_EXTENSIONS,
  });
  return {
    certificate,
    validAfter: new Date(issuedAt.getTime() - 60_000).toISOString(),
    validBefore: validBefore.toISOString(),
    authorityPublicKey: formatPublicKeyLine(ca.publicKey),
  };
}

/** A PassServer that signs for whatever key registered at its clock (`clock.now`), recording each call. */
function fakeServer(validForMs = 8 * 3600_000) {
  const calls: string[] = [];
  const clock = { now: NOW };
  let registered = '';
  const server: PassServer = {
    registerKey(publicKey, label) {
      calls.push(`register:${label}`);
      registered = publicKey;
      return Promise.resolve('pk-1');
    },
    fetchPass(passKeyId) {
      calls.push(`fetch:${passKeyId}`);
      return passFor(registered, new Date(clock.now.getTime() + validForMs), clock.now);
    },
  };
  return { server, calls, clock };
}

describe('the pass key', () => {
  it('is generated once per config under ssh-pass/<config>, dir 0700 and key 0600', () => {
    const dir = passDirectory('eu-bench', configDir);
    expect(dir).toBe(join(configDir, 'ssh-pass', 'eu-bench'));
    const first = ensurePassKey(dir);
    expect(first.privateKey).toContain('BEGIN OPENSSH PRIVATE KEY');
    expect(first.publicKey).toMatch(/^ssh-ed25519 AAAA/);
    expect(readFileSync(join(dir, 'id_ed25519.pub'), 'utf8').trim()).toBe(first.publicKey);
    if (posix) {
      expect(statSync(dir).mode & 0o777).toBe(0o700);
      expect(statSync(join(dir, 'id_ed25519')).mode & 0o777).toBe(0o600);
    }
    expect(ensurePassKey(dir)).toEqual(first);
  });

  it('keeps a config name from leaving the pass directory', () => {
    expect(passDirectory('../evil', configDir)).toBe(join(configDir, 'ssh-pass', '__evil'));
    expect(passDirectory('a/b', configDir)).toBe(join(configDir, 'ssh-pass', 'a_b'));
  });
});

describe('the refresh rules', () => {
  const key = generateSSHKeyPair('refresh');

  it('fetches again when the certificate is missing or unparsable', async () => {
    expect(await usablePassUntil(undefined, key.publicKey, NOW)).toBeUndefined();
    expect(await usablePassUntil('garbage', key.publicKey, NOW)).toBeUndefined();
  });

  it('fetches again within 15 minutes of the end, and keeps a pass valid past that', async () => {
    const expiring = await passFor(key.publicKey, new Date(NOW.getTime() + PASS_REFRESH_MARGIN_MS));
    expect(await usablePassUntil(expiring.certificate, key.publicKey, NOW)).toBeUndefined();
    const end = new Date(NOW.getTime() + PASS_REFRESH_MARGIN_MS + 60_000);
    const valid = await passFor(key.publicKey, end);
    expect((await usablePassUntil(valid.certificate, key.publicKey, NOW))?.getTime()).toBe(
      end.getTime()
    );
  });

  it('fetches again for a certificate of another key', async () => {
    const other = generateSSHKeyPair('other');
    const pass = await passFor(other.publicKey, new Date(NOW.getTime() + 3600_000));
    expect(await usablePassUntil(pass.certificate, key.publicKey, NOW)).toBeUndefined();
  });

  it('loadMemberPass registers once, caches the pass, and refreshes it near its end', async () => {
    const { server, calls, clock } = fakeServer();
    const first = await loadMemberPass({
      configName: 'c1',
      server,
      now: NOW,
      configDir,
      label: 'h',
    });
    expect(calls).toEqual(['register:h', 'fetch:pk-1']);
    const certPath = join(first.directory, 'id_ed25519-cert.pub');
    expect(readFileSync(certPath, 'utf8').trim()).toBe(first.certificate);
    if (posix) expect(statSync(certPath).mode & 0o777).toBe(0o600);
    expect(JSON.parse(readFileSync(join(first.directory, 'pass.json'), 'utf8'))).toEqual({
      passKeyId: 'pk-1',
      publicKey: first.publicKey,
    });

    // Valid and far from its end: served from the cache, no server call.
    const again = await loadMemberPass({ configName: 'c1', server, now: NOW, configDir });
    expect(again.certificate).toBe(first.certificate);
    expect(calls).toHaveLength(2);

    // Within the refresh margin: fetched again under the cached pass key id, not re-registered.
    const late = new Date(first.validBefore.getTime() - PASS_REFRESH_MARGIN_MS + 1000);
    clock.now = late;
    const renewed = await loadMemberPass({ configName: 'c1', server, now: late, configDir });
    expect(renewed.validBefore.getTime()).toBeGreaterThan(first.validBefore.getTime());
    clock.now = NOW;
    expect(calls).toEqual(['register:h', 'fetch:pk-1', 'fetch:pk-1']);

    // A missing certificate file is fetched again too.
    rmSync(certPath);
    await loadMemberPass({ configName: 'c1', server, now: NOW, configDir });
    expect(calls).toHaveLength(4);
    expect(existsSync(certPath)).toBe(true);
  });

  it('re-registers when the pass key changed under the cached id', async () => {
    const { server, calls } = fakeServer();
    const first = await loadMemberPass({
      configName: 'c2',
      server,
      now: NOW,
      configDir,
      label: 'h',
    });
    writeFileSync(
      join(first.directory, 'pass.json'),
      JSON.stringify({ passKeyId: 'pk-old', publicKey: 'ssh-ed25519 AAAAother' })
    );
    rmSync(join(first.directory, 'id_ed25519-cert.pub'));
    await loadMemberPass({ configName: 'c2', server, now: NOW, configDir, label: 'h' });
    expect(calls).toEqual(['register:h', 'fetch:pk-1', 'register:h', 'fetch:pk-1']);
  });

  it('refuses a pass that does not certify the pass key or is already expiring', async () => {
    const stranger = generateSSHKeyPair('stranger');
    const wrongKey: PassServer = {
      registerKey: async () => 'pk-1',
      fetchPass: async () => passFor(stranger.publicKey, new Date(NOW.getTime() + 3600_000)),
    };
    await expect(
      loadMemberPass({ configName: 'c3', server: wrongKey, now: NOW, configDir })
    ).rejects.toThrow(/does not certify/);
    const { server } = fakeServer(PASS_REFRESH_MARGIN_MS - 1000);
    await expect(loadMemberPass({ configName: 'c4', server, now: NOW, configDir })).rejects.toThrow(
      /expires within 15 minutes/
    );
  });
});

describe('the identity a config logs in with', () => {
  const stored = generateSSHKeyPair('stored');
  const local = generateSSHKeyPair('local');
  const pass: MemberPass = {
    privateKey: 'PASS-PRIVATE',
    publicKey: 'ssh-ed25519 AAAApass',
    certificate: 'ssh-ed25519-cert-v01@openssh.com AAAAcert',
    validBefore: new Date(NOW.getTime() + 3600_000),
    directory: '/x',
  };
  const defaultKey = async () => ({ privateKey: local.privateKey, publicKey: local.publicKey });

  it('uses a stored privateKey as itself, without asking for a pass', async () => {
    let asked = false;
    const identity = await resolveSshIdentity({
      configName: 'c',
      stored: { privateKey: stored.privateKey, publicKey: stored.publicKey },
      pass: () => {
        asked = true;
        return Promise.resolve(pass);
      },
      defaultKey,
    });
    expect(identity).toEqual({ privateKey: stored.privateKey, publicKey: stored.publicKey });
    expect(asked).toBe(false);
  });

  it('without a stored privateKey, logs in with the member pass and its certificate', async () => {
    for (const storedSsh of [undefined, {}, { privateKey: '' }]) {
      const identity = await resolveSshIdentity({
        configName: 'c',
        stored: storedSsh,
        pass: async () => pass,
        defaultKey,
      });
      // The pass public key is never handed out as an installable key.
      expect(identity).toEqual({ privateKey: pass.privateKey, certificate: pass.certificate });
    }
  });

  it('falls back to the local default key when no token is held, or names the pass failure', async () => {
    expect(
      await resolveSshIdentity({ configName: 'c', pass: async () => undefined, defaultKey })
    ).toEqual({ privateKey: local.privateKey, publicKey: local.publicKey, passFailure: undefined });
    const refused = await resolveSshIdentity({
      configName: 'c',
      pass: () =>
        Promise.reject(new Error('an org admin must sign in to the portal to issue passes')),
      defaultKey: async () => undefined,
    });
    expect(refused.privateKey).toBeUndefined();
    expect(refused.passFailure).toMatch(/org admin must sign in/);
  });
});

describe('who gets a member pass', () => {
  it('a command that is served for somebody else asks for none; the same command on a laptop does', async () => {
    const { server, calls, clock } = fakeServer();
    const ask = () => resolveMemberPass('served', server, clock.now);
    expect(await withExecutorPrincipal({ tokenId: 't-1' }, ask)).toBeUndefined();
    expect(calls).toEqual([]);
    await ask().catch(() => undefined);
    expect(calls).not.toEqual([]);
  });
});

describe('the account pass routes', () => {
  const fetchMock = vi.mocked(accountServerFetch);
  afterEach(() => fetchMock.mockReset());

  it('registers the key and fetches the pass on the configs routes', async () => {
    fetchMock.mockResolvedValueOnce({ passKeyId: 'pk-9' });
    fetchMock.mockResolvedValueOnce({
      certificate: 'ssh-ed25519-cert-v01@openssh.com AAAA',
      authorityPublicKey: 'ssh-ed25519 AAAA',
      validAfter: 'a',
      validBefore: 'b',
    });
    const server = accountPassServer();
    expect(await server.registerKey('ssh-ed25519 AAAAkey', 'host-1')).toBe('pk-9');
    expect((await server.fetchPass('pk 9')).certificate).toMatch(/^ssh-ed25519-cert-v01/);
    expect(fetchMock.mock.calls).toEqual([
      [
        '/account/api/v1/configs/ssh/cli/pass-key',
        { method: 'PUT', body: { publicKey: 'ssh-ed25519 AAAAkey', label: 'host-1' } },
      ],
      ['/account/api/v1/configs/ssh/cli/pass?passKeyId=pk%209'],
    ]);
  });

  it('names an unissued pass and a refused member', async () => {
    fetchMock.mockRejectedValueOnce(
      Object.assign(new Error('none'), { status: 404, code: SSH_PASS_NONE })
    );
    const none = await accountPassServer()
      .fetchPass('pk-1')
      .catch((e: unknown) => e);
    expect(none).toBeInstanceOf(SshPassUnavailableError);
    expect((none as SshPassUnavailableError).code).toBe(SSH_PASS_NONE);
    expect((none as Error).message).toMatch(/not available in this version/);

    fetchMock.mockRejectedValueOnce(Object.assign(new Error('not a member'), { status: 403 }));
    await expect(accountPassServer().fetchPass('pk-1')).rejects.toThrow(
      /refused an SSH pass: not a member/
    );
  });
});
