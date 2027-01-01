/** The private key file made here is read by `ssh-keygen` itself, and its public half is read back without the private one. */
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  exportEd25519Seed,
  formatOpenSshPrivateKey,
  formatPublicKeyLine,
  generateEd25519KeyPair,
  publicLineOfPrivateKey,
} from '../keys.js';

const dir = mkdtempSync(join(tmpdir(), 'openssh-key-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

async function made(comment: string) {
  const pair = await generateEd25519KeyPair(true);
  const seed = await exportEd25519Seed(pair.privateKey);
  const file = formatOpenSshPrivateKey(seed, pair.publicKey, comment);
  return { file, line: formatPublicKeyLine(pair.publicKey, comment) };
}

const keygen = (args: string[]) => execFileSync('ssh-keygen', args, { encoding: 'utf8' }).trim();

describe('an OpenSSH private key file', () => {
  // Every length of the padding, 0 to 7.
  it.each(Array.from({ length: 8 }, (_, i) => 'c'.repeat(i + 1)))(
    'ssh-keygen reads it with the comment %s and signs with it',
    async (comment) => {
      const { file, line } = await made(comment);
      const path = join(dir, comment);
      writeFileSync(path, file);
      chmodSync(path, 0o600);
      expect(keygen(['-y', '-f', path])).toBe(line);
      writeFileSync(`${path}.txt`, 'signed');
      expect(() => keygen(['-Y', 'sign', '-n', 'test', '-f', path, `${path}.txt`])).not.toThrow();
      expect(publicLineOfPrivateKey(file)).toBe(line.split(' ').slice(0, 2).join(' '));
    }
  );

  it('answers nothing for another form or a damaged file', async () => {
    const { file } = await made('x');
    for (const text of [
      '',
      'ssh-ed25519 AAAA',
      file.slice(40),
      file.replace(/^b3Blb.{20}/m, 'AAAA'),
    ]) {
      expect(publicLineOfPrivateKey(text)).toBeUndefined();
    }
  });
});
