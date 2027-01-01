/**
 * `rdc backup store key set|remove`: the delete key of a customer's own backup store goes into the config and
 * nowhere else. The config file is a real one under the throwaway home of the test run; only the account server,
 * the terminal and the word that an AI is asking are played.
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createEmptyRdcConfig } from '@rediacc/shared/config-schema';
import {
  checkWriteIntents,
  documentFromSections,
  mergeWriteIntents,
  resolveSlice,
  wireSections,
} from '@rediacc/shared/config-slices';
import { getConfigDir } from '@rediacc/shared/paths';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  fetch: vi.fn(),
  stdin: vi.fn(),
  password: vi.fn(),
  confirm: vi.fn(),
  agent: false,
  format: 'table',
}));

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key} ${JSON.stringify(vars)}` : key,
}));
vi.mock('../../services/account/account-client.js', () => ({ accountServerFetch: m.fetch }));
vi.mock('../../services/account/free-license.js', () => ({
  assertHostedBackupAccount: () => undefined,
}));
vi.mock('../../utils/stdin.js', () => ({ readStdinValue: m.stdin }));
vi.mock('../../utils/prompt.js', () => ({ askPassword: m.password, askConfirm: m.confirm }));
vi.mock('../../utils/agent-guard.js', () => ({ isAgentEnvironment: () => m.agent }));
vi.mock('../../utils/errors.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../utils/errors.js')>()),
  getOutputFormat: () => m.format,
  handleError: (error: unknown) => {
    throw error;
  },
}));

import { configFileStorage } from '../../adapters/config-file-storage.js';
import { configService } from '../../services/config/config-resources.js';
import { outputService } from '../../services/core/output.js';
import {
  createOutputState,
  createRequestConfigScope,
  type RequestProof,
  runInRequestContext,
} from '../../services/core/request-context.js';
import { SliceIntentRecorder } from '../../services/serve/sliced-config.js';
import type { RdcConfig } from '../../types/index.js';
import { registerBackupStoreKey } from '../backup-store-key.js';

const ID = 'AKIA-DELETE-ID-0001';
const SECRET = 'delete-secret-0002/+=';
const TOKEN = 'cloudflare-token-0003';
const NAME = 'store-key-test';

const customer = (id: string, endpoint: string, status = 'active') => ({
  ...{ id, kind: 'customer-s3', endpoint, bucket: 'b', status, region: null },
});
const STORES = [
  { id: 'home', kind: 'hosted-r2', endpoint: null, bucket: null, status: 'active' },
  customer('office', 'https://s3.example.com'),
  customer('cloud', 'https://0123456789abcdef.eu.r2.cloudflarestorage.com'),
  customer('waiting', 'https://s3.example.com', 'suspended'),
  customer('gone', 'https://s3.example.com', 'retired'),
];

let said: string[];

async function rdc(...argv: string[]): Promise<void> {
  const program = new Command().exitOverride();
  registerBackupStoreKey(program.command('backup'));
  await program.parseAsync(['backup', 'store', 'key', ...argv], { from: 'user' });
}

const saved = async () =>
  (await configFileStorage.loadDecrypted(NAME)).credentials?.backupStores ?? {};
const pair = { accessKeyId: ID, secretAccessKey: SECRET };
const onStdin = (value: unknown) => m.stdin.mockResolvedValue(JSON.stringify(value));

/** Everything a person, a log or the account server could have seen. */
const seen = () => JSON.stringify([said, m.fetch.mock.calls, m.confirm.mock.calls]);

beforeEach(async () => {
  vi.clearAllMocks();
  m.agent = false;
  m.format = 'table';
  m.fetch.mockResolvedValue({ stores: STORES });
  said = [];
  for (const way of ['info', 'success', 'warn', 'print'] as const) {
    vi.spyOn(outputService, way).mockImplementation((text: unknown) => {
      said.push(JSON.stringify(text));
    });
  }
  Object.defineProperty(process.stdin, 'isTTY', { value: true, configurable: true });
  vi.spyOn(configService, 'getEffectiveConfigName').mockReturnValue(NAME);
  vi.spyOn(configService, 'getCurrent').mockImplementation(() => configFileStorage.load(NAME));
  await configFileStorage.save(
    { ...createEmptyRdcConfig(), credentials: { cfDnsApiToken: 'other-secret' } } as RdcConfig,
    NAME
  );
});

describe('set', () => {
  it('asks two hidden questions for an S3 store and saves the pair in the config only', async () => {
    m.password.mockResolvedValueOnce(ID).mockResolvedValueOnce(SECRET);
    await rdc('set', 'office');
    expect(await saved()).toEqual({ office: pair });
    expect(m.password).toHaveBeenCalledTimes(2);
    expect(m.fetch.mock.calls).toEqual([['/account/api/v1/backups/stores']]);
    for (const value of [ID, SECRET]) expect(seen()).not.toContain(value);
  });

  it('asks for the Cloudflare token as well when the store is an R2 bucket', async () => {
    m.password.mockResolvedValueOnce(ID).mockResolvedValueOnce(SECRET).mockResolvedValueOnce(TOKEN);
    await rdc('set', 'cloud');
    expect(await saved()).toEqual({ cloud: { ...pair, apiToken: TOKEN } });
    expect(seen()).not.toContain(TOKEN);
  });

  it('reads the values from standard input, and replaces an earlier key whole', async () => {
    onStdin({ ...pair, apiToken: TOKEN });
    await rdc('set', 'cloud', '--stdin');
    onStdin({ accessKeyId: 'new-id', secretAccessKey: 'new-secret', apiToken: 'new-token' });
    m.format = 'json';
    await rdc('set', 'cloud', '--stdin');
    expect(await saved()).toEqual({
      cloud: { accessKeyId: 'new-id', secretAccessKey: 'new-secret', apiToken: 'new-token' },
    });
    expect(said.at(-1)).toBe(JSON.stringify({ store: 'cloud', saved: true, replaced: true }));
    expect(m.password).not.toHaveBeenCalled();
  });

  it('a suspended store takes a key, and the other secrets of the config stay', async () => {
    onStdin(pair);
    await rdc('set', 'waiting', '--stdin');
    await rdc('set', 'office', '--stdin');
    expect(await saved()).toEqual({ office: pair, waiting: pair });
    expect((await configFileStorage.loadDecrypted(NAME)).credentials?.cfDnsApiToken).toBe(
      'other-secret'
    );
  });

  it.each([
    ['one the server does not list', 'nowhere', /refused\.unknown .*office, cloud, waiting/],
    ['the storage of Rediacc', 'home', /refused\.hosted/],
    ['a retired one', 'gone', /refused\.unknown/],
  ])('refuses %s before it asks for anything', async (_what, store, words) => {
    await expect(rdc('set', store)).rejects.toThrow(words);
    await expect(rdc('set', store, '--stdin')).rejects.toThrow(words);
    expect(m.password).not.toHaveBeenCalled();
    expect(m.stdin).not.toHaveBeenCalled();
    expect(await saved()).toEqual({});
  });

  it.each([
    ['an R2 bucket without the token', 'cloud', pair, /refused\.r2Token/],
    ['a token for another kind of store', 'office', { ...pair, apiToken: TOKEN }, /tokenNotR2/],
    [
      'a value with a line break',
      'office',
      { ...pair, secretAccessKey: 'a\nb' },
      /secretAccessKey/,
    ],
    ['an empty value', 'office', { ...pair, accessKeyId: ' ' }, /refused\.value .*accessKeyId/],
    ['a field nobody knows', 'office', { ...pair, SecretAccesKey: SECRET }, /refused\.stdinForm/],
    ['no object', 'office', [ID, SECRET], /refused\.stdinForm/],
  ])('refuses %s and saves nothing', async (_what, store, value, words) => {
    onStdin(value);
    const failed = rdc('set', store, '--stdin');
    await expect(failed).rejects.toThrow(words);
    await expect(failed).rejects.not.toThrow(SECRET);
    expect(await saved()).toEqual({});
  });

  it('a text that is no JSON is refused without a word of it', async () => {
    m.stdin.mockResolvedValue(`${ID} ${SECRET}`);
    const failed = rdc('set', 'office', '--stdin').catch((error: Error) => error.message);
    expect(await failed).toBe('commands.backup.store.key.refused.stdinForm');
  });

  it('without a terminal it names --stdin', async () => {
    Object.defineProperty(process.stdin, 'isTTY', { value: false, configurable: true });
    await expect(rdc('set', 'office')).rejects.toThrow(/refused\.noTerminal/);
  });

  it.each(['--key-id', '--secret', '--api-token'])(
    'refuses %s on a command line, and does not repeat the value',
    async (option) => {
      const failed = rdc('set', 'office', option, SECRET).catch((error: Error) => error.message);
      expect(await failed).toBe('commands.backup.store.key.refused.onCommandLine');
      expect(m.fetch).not.toHaveBeenCalled();
    }
  );
});

describe('remove', () => {
  beforeEach(async () => {
    onStdin(pair);
    await rdc('set', 'office', '--stdin');
    await rdc('set', 'waiting', '--stdin');
    m.fetch.mockClear();
  });

  it('asks once, and takes the key of this store alone', async () => {
    m.confirm.mockResolvedValue(true);
    await rdc('remove', 'office');
    expect(m.confirm).toHaveBeenCalledTimes(1);
    expect(await saved()).toEqual({ waiting: pair });
    // The store may be gone from the account server; its key can be removed all the same.
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it('the last key takes its section with it and leaves the other secrets', async () => {
    m.confirm.mockResolvedValue(true);
    await rdc('remove', 'office');
    await rdc('remove', 'waiting');
    expect((await configFileStorage.loadDecrypted(NAME)).credentials).toEqual({
      cfDnsApiToken: 'other-secret',
    });
  });

  it('a no leaves everything', async () => {
    m.confirm.mockResolvedValue(false);
    await rdc('remove', 'office');
    expect(Object.keys(await saved())).toEqual(['office', 'waiting']);
    expect(said.at(-1)).toContain('remove.kept');
  });

  it('refuses a store without a key, and asks nothing', async () => {
    await expect(rdc('remove', 'cloud')).rejects.toThrow(/refused\.none/);
    expect(m.confirm).not.toHaveBeenCalled();
  });
});

describe('who may do it', () => {
  it('an AI at a terminal is refused both, before the server is asked', async () => {
    onStdin(pair);
    await rdc('set', 'office', '--stdin');
    m.fetch.mockClear();
    m.agent = true;
    await expect(rdc('set', 'office', '--stdin')).rejects.toThrow(/refused\.person/);
    await expect(rdc('remove', 'office')).rejects.toThrow(/refused\.person/);
    expect(m.fetch).not.toHaveBeenCalled();
    expect(await saved()).toEqual({ office: pair });
  });

  /**
   * One served request on the slice the web console cuts for it from a config with other secrets: what the config
   * holds after the client has checked and applied what the run changed.
   */
  async function served(
    argv: string[],
    proof: RequestProof | undefined,
    { agent, held = {} }: { agent?: boolean; held?: object } = {}
  ) {
    const whole = wireSections({
      ...createEmptyRdcConfig(),
      credentials: { cfDnsApiToken: 'other-secret', backupStores: { other: pair, ...held } },
    } as RdcConfig);
    const pathKey = `backup store key ${argv[0]}`;
    const entry = { pathKey, plane: 'config', positionals: [], options: [] } as const;
    const request = { pathKey, params: {}, positionals: { store: argv[1] } };
    const { pointers } = resolveSlice(entry, request, whole);
    expect(pointers).toEqual([`/backupStores/${argv[1]}`]);
    const recorder = new SliceIntentRecorder(
      documentFromSections(Object.keys(held).length > 0 ? { backupStores: held } : {}, {
        id: 'cfg',
        version: 4,
      }),
      { storeId: 's', configId: 'cfg', teamId: null },
      4,
      {} as EffectivePolicy
    );
    await runInRequestContext(
      {
        output: createOutputState(),
        stdout: [],
        stderr: [],
        config: createRequestConfigScope(recorder.config),
        ...(proof ? { proof } : {}),
        ...(agent === undefined ? {} : { agent }),
      },
      () => rdc(...argv)
    );
    const intents = recorder.intents()?.intents ?? [];
    checkWriteIntents(intents, new Set(pointers), whole);
    const { sections: after } = mergeWriteIntents(whole, intents, whole);
    expect(after.cfDnsApiToken).toBe('other-secret');
    return after.backupStores;
  }

  const SET = ['set', 'office', '--key-id', ID, '--secret', SECRET];
  const TAPPED = { sealed: true, approved: true };

  it('the web console saves the key with a sealed request that a person has approved', async () => {
    expect(await served(SET, TAPPED)).toEqual({ other: pair, office: pair });
    expect(m.password).not.toHaveBeenCalled();
  });

  it('the passkey is the answer to the question of remove', async () => {
    expect(await served(['remove', 'office'], TAPPED, { held: { office: pair } })).toEqual({
      other: pair,
    });
    expect(m.confirm).not.toHaveBeenCalled();
  });

  it.each([
    ['without an approval', { sealed: true, approved: false }, undefined, /refused\.person/],
    ['made by an AI', TAPPED, true, /refused\.person/],
    ['that came in the clear', { sealed: false, approved: true }, undefined, /onCommandLine/],
    ['with no proof at all', undefined, undefined, /onCommandLine/],
  ])('refuses a request %s', async (_what, proof, agent, words) => {
    await expect(served(SET, proof, { agent })).rejects.toThrow(words);
    expect(m.fetch).not.toHaveBeenCalled();
  });

  it('says that a passkey would do, to a person alone', async () => {
    const open = { sealed: true, approved: false };
    for (const [agent, code] of [
      [false, 'PASSKEY_REQUIRED'],
      [true, 'VALIDATION_ERROR'],
    ] as const) {
      await expect(served(SET, open, { agent })).rejects.toMatchObject({ code });
    }
  });

  it('refuses --stdin of a request, which would read the input of the executor', async () => {
    await expect(served(['set', 'office', '--stdin'], TAPPED)).rejects.toThrow(/stdinServed/);
    expect(m.stdin).not.toHaveBeenCalled();
  });
});

it('the file on disk never holds a value of a sealed config in the clear', async () => {
  const { mintKey } = await import('../../adapters/config-seal-key.js');
  vi.stubEnv('REDIACC_SECRET_STORE', 'file');
  const keyringId = await mintKey();
  await configFileStorage.save(
    { ...createEmptyRdcConfig(), encryption: { mode: 'keyring', keyringId } } as RdcConfig,
    NAME
  );
  onStdin(pair);
  await rdc('set', 'office', '--stdin');
  const text = readFileSync(join(getConfigDir(), `${NAME}.json`), 'utf-8');
  for (const value of [ID, SECRET]) expect(text).not.toContain(value);
  expect(await saved()).toEqual({ office: pair });
  vi.unstubAllEnvs();
});
