/** `list` starts a new reading of the configs: a caller that deletes by it must see neither an empty answer nor an old copy. */

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createEmptyRdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const failing = vi.hoisted(() => ({ readdir: false }));
vi.mock('node:fs', async (original) => {
  const real = await original<typeof import('node:fs')>();
  const readdir = (path: string) =>
    failing.readdir ? Promise.reject(new Error('EACCES')) : real.promises.readdir(path);
  return { ...real, promises: { ...real.promises, readdir } };
});

import { ConfigFileStorage } from '../config-file-storage.js';

let dir: string;
const write = (version: number) =>
  writeFile(join(dir, 'work.json'), JSON.stringify({ ...createEmptyRdcConfig(), version }));

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'rdc-list-'));
  await write(1);
});
afterEach(async () => {
  failing.readdir = false;
  await rm(dir, { recursive: true, force: true });
});

describe('ConfigFileStorage.list', () => {
  it('throws when the directory cannot be read', async () => {
    const storage = new ConfigFileStorage(dir);
    expect(await storage.list()).toEqual(['work']);
    failing.readdir = true;
    await expect(storage.list()).rejects.toThrow('EACCES');
  });

  it('makes the next load read the file another process wrote', async () => {
    const storage = new ConfigFileStorage(dir);
    expect((await storage.load('work')).version).toBe(1);
    await write(2);
    // Control: without a listing the copy of this process answers.
    expect((await storage.load('work')).version).toBe(1);
    await storage.list();
    expect((await storage.load('work')).version).toBe(2);
  });
});
