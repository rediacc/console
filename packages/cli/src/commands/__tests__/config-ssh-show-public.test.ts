/**
 * `rdc config ssh show` prints the config's SSH public key and fingerprint:
 * the stored `publicKey` when present, else derived in-process from the
 * embedded private key. No private-key text may reach the output.
 */

import { createHash } from 'node:crypto';
import { Command } from 'commander';
import ssh2 from 'ssh2';
import { describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ ssh: undefined as unknown, printed: [] as unknown[] }));

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getCurrent: async () => ({ id: 'x' }),
    getResourceState: async () => ({ getSSH: () => state.ssh }),
  },
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    print: (data: unknown) => state.printed.push(data),
    info: vi.fn(),
    success: vi.fn(),
  },
}));

import { generateSSHKeyPair } from '../../utils/ssh-keygen.js';
import { registerSSHCommands } from '../config-ssh.js';

function genKey(kind: 'ed25519' | 'rsa'): { privateKey: string; blob: Buffer; type: string } {
  // The ed25519 key comes from generateSSHKeyPair, which retries ssh2's mis-padded ed25519 output (about 1 in 200 draws, ssh-keygen.ts); a raw ssh2 draw made this test fail at that rate.
  const privateKey =
    kind === 'ed25519'
      ? generateSSHKeyPair().privateKey
      : ssh2.utils.generateKeyPairSync('rsa', { bits: 2048 }).private;
  const parsed = ssh2.utils.parseKey(privateKey);
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  if (key instanceof Error) throw key;
  return { privateKey, blob: key.getPublicSSH(), type: key.type };
}

const fp = (blob: Buffer) =>
  `SHA256:${createHash('sha256').update(blob).digest('base64').replace(/=+$/, '')}`;

async function runShow(): Promise<Record<string, string>> {
  state.printed = [];
  const program = new Command();
  program.option('--output <f>', 'format', 'json');
  const config = program.command('config');
  registerSSHCommands(config, program);
  await program.parseAsync(['node', 'rdc', 'config', 'ssh', 'show']);
  return state.printed[0] as Record<string, string>;
}

describe('config ssh show public key', () => {
  it('prints a stored publicKey with its fingerprint', async () => {
    const k = genKey('ed25519');
    const line = `${k.type} ${k.blob.toString('base64')} me@host`;
    state.ssh = { privateKey: k.privateKey, publicKey: line };
    const out = await runShow();
    expect(out.embedded).toBe('yes');
    expect(out.publicKey).toBe(line);
    expect(out.fingerprint).toBe(fp(k.blob));
  });

  for (const kind of ['ed25519', 'rsa'] as const) {
    it(`derives the public line from an embedded ${kind} private key`, async () => {
      const k = genKey(kind);
      state.ssh = { privateKey: k.privateKey };
      const out = await runShow();
      expect(out.publicKey).toBe(`${k.type} ${k.blob.toString('base64')}`);
      expect(out.fingerprint).toBe(fp(k.blob));
      const text = JSON.stringify(out);
      expect(text).not.toMatch(/BEGIN [A-Z ]*PRIVATE KEY/);
      const body = k.privateKey.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
      expect(text).not.toContain(body.slice(40, 120));
    });
  }

  it('reports unavailable for an unparseable key without leaking it', async () => {
    state.ssh = {
      privateKey: '-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----',
    };
    const out = await runShow();
    expect(out.publicKey).toBe('unavailable');
    expect(JSON.stringify(out)).not.toContain('BEGIN');
  });
  it('never prints a stored publicKey that holds private-key PEM', async () => {
    const k = genKey('ed25519');
    state.ssh = { privateKey: k.privateKey, publicKey: k.privateKey };
    const out = await runShow();
    const text = JSON.stringify(out);
    expect(text).not.toMatch(/PRIVATE KEY/);
    const body = k.privateKey.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
    expect(text).not.toContain(body.slice(40, 120));
    expect(out.publicKey).toBe(`${k.type} ${k.blob.toString('base64')}`);
    expect(out.fingerprint).toBe(fp(k.blob));
  });

  it('reports unavailable when private-key PEM is stored and the embedded key cannot be parsed', async () => {
    const pem =
      '-----BEGIN OPENSSH PRIVATE KEY-----\nAAAAAAAAAAAAAAAA\n-----END OPENSSH PRIVATE KEY-----';
    state.ssh = { privateKey: pem, publicKey: pem };
    const out = await runShow();
    expect(out.publicKey).toBe('unavailable');
    expect(out.fingerprint).toBe('unavailable');
    expect(JSON.stringify(out)).not.toContain('PRIVATE KEY');
  });

  it('falls back to derivation for a malformed stored publicKey', async () => {
    const k = genKey('ed25519');
    for (const bad of ['ssh-ed25519 !!!notbase64!!!', 'garbage line', 'ssh-ed25519 AAAA']) {
      state.ssh = { privateKey: k.privateKey, publicKey: bad };
      const out = await runShow();
      expect(out.publicKey).toBe(`${k.type} ${k.blob.toString('base64')}`);
      expect(out.fingerprint).toBe(fp(k.blob));
    }
  });

  it('reports unavailable for a passphrase-protected embedded key', async () => {
    const pair = ssh2.utils.generateKeyPairSync('ed25519', {
      passphrase: 'secret',
      cipher: 'aes256-ctr',
      rounds: 4,
    });
    state.ssh = { privateKey: pair.private };
    const out = await runShow();
    expect(out.publicKey).toBe('unavailable');
    expect(out.fingerprint).toBe('unavailable');
    expect(JSON.stringify(out)).not.toContain('PRIVATE KEY');
  });

  it('reports unavailable, not an empty record, when derivation throws', async () => {
    state.ssh = { privateKey: { not: 'a string' } };
    const out = await runShow();
    expect(out.embedded).toBe('yes');
    expect(out.publicKey).toBe('unavailable');
    expect(out.fingerprint).toBe('unavailable');
  });
});
