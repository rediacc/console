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

import { registerSSHCommands } from '../config-ssh.js';

function genKey(kind: 'ed25519' | 'rsa'): { privateKey: string; blob: Buffer; type: string } {
  const pair =
    kind === 'ed25519'
      ? ssh2.utils.generateKeyPairSync('ed25519')
      : ssh2.utils.generateKeyPairSync('rsa', { bits: 2048 });
  const parsed = ssh2.utils.parseKey(pair.private);
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  if (key instanceof Error) throw key;
  return { privateKey: pair.private, blob: key.getPublicSSH(), type: key.type };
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
});
