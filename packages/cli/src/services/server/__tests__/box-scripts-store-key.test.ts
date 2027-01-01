/**
 * ACCOUNT_BACKUP_STORE_KEK on a customer's own server: made on the box, never made anew, passed to
 * the server and named in the recovery bundle. The scripts run for real against a temporary directory.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

vi.mock('../../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../../config/config-resources.js', async () => {
  const { WK_DATASTORE_PATH } = await import('@rediacc/shared/config/well-known.generated');
  return {
    configService: {
      getRepository: vi.fn().mockResolvedValue({ repositoryGuid: 'guid-1', networkId: 64 }),
      getLocalMachine: vi
        .fn()
        .mockResolvedValue({ ip: '203.0.113.10', datastore: WK_DATASTORE_PATH }),
    },
  };
});
vi.mock('../../repo/networks-on.js', () => ({ networksOf: () => Promise.resolve([2816]) }));
vi.mock('../../../utils/repo-executor.js', () => ({
  recordedDatastoreMount: vi.fn().mockResolvedValue(undefined),
}));

import { outputService } from '../../core/output.js';
import { ensureBackupStoreKey, readBundle } from '../box.js';
import { BUNDLE_KEYS, ENSURE_STORE_KEY, KEYGEN, parseEnvLines } from '../box-scripts.js';
import { backupToBws, bwsName } from '../bws-backup.js';
import type { ServerDeps } from '../types.js';
import { serverUpgrade } from '../verbs.js';
import { makeFake } from './fakes.js';

const KEY = 'ACCOUNT_BACKUP_STORE_KEK';
const HELD = 'a-key-that-already-seals-stored-rows-1234';
const WHERE = { machine: 'm1', repo: 'elite', guid: 'g1', dir: '/box' };

let dir: string;
const envFile = () => join(dir, 'secrets.env');
const env = () => parseEnvLines(readFileSync(envFile(), 'utf-8'));
const run = (script: string) =>
  spawnSync('sh', ['-c', script, 'server', dir], { encoding: 'utf-8' });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'store-key-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('the install makes the key on the box', () => {
  it('writes one the server accepts, and prints nothing of it', () => {
    const result = run(KEYGEN);
    expect(result.status).toBe(0);
    const key = env()[KEY] ?? '';
    // private/account/src/types/env.ts takes 32 characters or more; the env file takes no quoting.
    expect(key).toMatch(/^[A-Za-z0-9+/=]{44}$/);
    expect(result.stdout + result.stderr).not.toContain(key);
    expect(key).not.toBe(env().ACCOUNT_CONFIG_SERVER_KEY);
  });

  it('a rerun keeps the key', () => {
    run(KEYGEN);
    const first = env()[KEY];
    expect(first).toBeTruthy();
    expect(run(KEYGEN).status).toBe(0);
    expect(env()[KEY]).toBe(first);
    expect(readFileSync(envFile(), 'utf-8').match(new RegExp(`^${KEY}=`, 'gm'))).toHaveLength(1);
  });
});

describe('the upgrade of a box that has none', () => {
  it('adds the key, says so, and leaves every other line alone', () => {
    writeFileSync(envFile(), 'RUSTFS_ACCESS_KEY=a\nTAG=v1\n');
    const result = run(ENSURE_STORE_KEY);
    expect(result.status).toBe(0);
    expect(result.stdout.trim()).toBe('store_key=created');
    expect(env()).toMatchObject({ RUSTFS_ACCESS_KEY: 'a', TAG: 'v1' });
    expect(env()[KEY]).toMatch(/^[A-Za-z0-9+/=]{44}$/);
    expect(statSync(envFile()).mode & 0o777).toBe(0o600);
  });

  it('keeps a key that is there', () => {
    writeFileSync(envFile(), `${KEY}=${HELD}\nTAG=v1\n`);
    const result = run(ENSURE_STORE_KEY);
    expect(result.stdout.trim()).toBe('store_key=kept');
    expect(readFileSync(envFile(), 'utf-8')).toBe(`${KEY}=${HELD}\nTAG=v1\n`);
  });

  it('refuses a box without secrets.env and makes no file', () => {
    expect(run(ENSURE_STORE_KEY).status).toBe(3);
    expect(existsSync(envFile())).toBe(false);
  });

  it('a failing generator writes no key and reports the failure', () => {
    writeFileSync(envFile(), 'TAG=v1\n');
    const result = run(`openssl() { return 1; }\n${ENSURE_STORE_KEY}`);
    expect(result.status).not.toBe(0);
    expect(readFileSync(envFile(), 'utf-8')).toBe('TAG=v1\n');
  });

  it('runs after the rollback fork and before the restart, and asks for a new recovery bundle once', async () => {
    const warn = vi.spyOn(outputService, 'warn').mockImplementation(() => undefined);
    const said = () => warn.mock.calls.map(([text]) => text).join('\n');
    const fake = makeFake();
    delete fake.secrets[KEY];
    const loc = { domain: 'acme.example.com', machine: 'm1' };
    await serverUpgrade(fake.deps, loc, {});
    const at = (part: string) => fake.calls.findIndex((c) => c.includes(part));
    expect(at('store-key')).toBeGreaterThan(at('repo fork'));
    expect(at('store-key')).toBeLessThan(at('repo up'));
    expect(said()).toContain('commands.server.upgrade.storeKeyMade');

    warn.mockClear();
    await serverUpgrade(fake.deps, loc, {});
    expect(said()).not.toContain('storeKeyMade');
    warn.mockRestore();
  });

  it('an answer that is neither made nor kept stops the upgrade', async () => {
    const deps = {
      ssh: () => Promise.resolve({ code: 0, stdout: '', stderr: '' }),
    } as unknown as ServerDeps;
    await expect(ensureBackupStoreKey(deps, WHERE)).rejects.toThrow(/storeKeyNoAnswer/);
  });
});

describe('the copies kept off the box', () => {
  it('the recovery bundle names the key', async () => {
    expect(BUNDLE_KEYS).toContain(KEY);
    const bundle = await readBundle(makeFake().deps, WHERE, 'acme.example.com');
    expect(parseEnvLines(bundle)[KEY]).toBe('storekek');
  });

  it('a box from before the key still gives its bundle, with a line that says what is missing', async () => {
    const fake = makeFake();
    delete fake.secrets[KEY];
    const bundle = await readBundle(fake.deps, WHERE, 'acme.example.com');
    expect(parseEnvLines(bundle)).toMatchObject({ ACCOUNT_CONFIG_SERVER_KEY: 'cfgkey' });
    expect(parseEnvLines(bundle)[KEY]).toBeUndefined();
    expect(bundle).toMatch(/^# commands\.server\.bundle\.noStoreKey/m);
  });

  it('any other missing key still refuses the bundle', async () => {
    const fake = makeFake();
    delete fake.secrets.ACCOUNT_CONFIG_SERVER_KEY;
    await expect(readBundle(fake.deps, WHERE, 'acme.example.com')).rejects.toThrow(
      /bundleIncomplete.*ACCOUNT_CONFIG_SERVER_KEY/
    );
  });

  it('the Bitwarden copy carries the key, and passes over a box without one', async () => {
    const opts = { domain: 'acme.example.com', projectId: 'p', rotate: false };
    const name = bwsName(opts.domain, KEY);
    const written = async (fake: ReturnType<typeof makeFake>) => {
      await backupToBws(fake.deps, WHERE, opts);
      return fake.bwsWrites.map((w) => w.key);
    };
    expect(await written(makeFake())).toContain(name);

    const old = makeFake();
    delete old.secrets[KEY];
    const names = await written(old);
    expect(names.length).toBeGreaterThan(0);
    expect(names).not.toContain(name);
  });
});

describe('the server receives the key', () => {
  const root = new URL('../../../../../../', import.meta.url);

  it.each(['packages/cli/templates/elite/docker-compose.yml', 'private/elite/docker-compose.yml'])(
    '%s passes it, and starts without it',
    (path) => {
      const doc = parse(readFileSync(new URL(path, root), 'utf-8')) as {
        services: { web: { environment: string[] } };
      };
      expect(doc.services.web.environment).toContain(`${KEY}=\${${KEY}:-}`);
    }
  );
});
