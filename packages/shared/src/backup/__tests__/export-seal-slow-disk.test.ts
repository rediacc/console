import * as realFs from 'node:fs';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { afterAll, expect, it, vi } from 'vitest';

// A disk that creates files slowly: the open is still running when the input is already refused.
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof realFs>();
  const open = (...args: Parameters<typeof fs.open>) => setTimeout(() => fs.open(...args), 80);
  return {
    ...fs,
    createWriteStream: (path: string, options: object) =>
      fs.createWriteStream(path, { ...options, fs: { ...fs, open } } as never),
  };
});

const { generateKeyPairSync } = await import('node:crypto');
const { openFile } = await import('../export-seal.js');

const dir = mkdtempSync(join(tmpdir(), 'rdx-slow-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

it('removes the temporary file also when it is created late', async () => {
  const input = join(dir, 'empty.rdx');
  writeFileSync(input, '');
  const privateKey = generateKeyPairSync('x25519')
    .privateKey.export({ type: 'pkcs8', format: 'pem' })
    .toString();
  await expect(openFile(input, join(dir, 'never.sql'), { privateKey })).rejects.toThrow();
  await sleep(200);
  expect(readdirSync(dir)).toEqual(['empty.rdx']);
});
