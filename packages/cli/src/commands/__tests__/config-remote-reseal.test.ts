/**
 * `rdc vault enable` on a linked config the server holds in an envelope older than v5.
 *
 * Envelope v5 shipped as a clean break: no client opens an older envelope, and the few stored
 * records are moved by hand. Before the re-seal there was no hand move: every read refused with
 * "re-enroll the config from a device that holds it", and a re-enrollment only pulls, so it hit the
 * same refusal. `enable` now re-seals this device's cache as v5 and pushes it with compare-and-swap,
 * only when the cache is at the version the server holds.
 *
 * Real here: the config file storage, the token file storage (in the throwaway config home of
 * isolate-config-home.ts), the cache merge, the command registration, the failure classification
 * (`classifyDecryptFailure`) and the re-seal flow. Faked: the OS secure storage, the portal relay,
 * the account API, and the adapter, which answers the way the real one does for a stored envelope
 * of the version the test sets. The real adapter's v5 push over a stored older envelope is in
 * services/config/__tests__/envelope-v5.test.ts.
 */

import { promises as fs } from 'node:fs';
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { assertThrowawayDir } from '../../__tests__/throwaway-dir.js';
import type { RdcConfig } from '../../types/index.js';

const { server, secureMem, relay, pushSpy, messages, active } = vi.hoisted(() => ({
  /** The config server's side: the stored version, its envelope version and content. */
  server: {
    version: 0,
    envelopeVersion: 5,
    config: {} as Record<string, unknown>,
    failure: null as (() => Error) | null,
  },
  secureMem: new Map<string, string>(),
  relay: { runs: 0 },
  pushSpy: vi.fn(),
  messages: [] as string[],
  active: { name: '' },
}));

// These cases are a person's; what an agent is refused is in agent-config-commands.test.ts.
vi.mock('../../utils/agent-guard.js', async (actual) => ({
  ...(await actual<typeof import('../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));
vi.mock('../../utils/secure-storage.js', () => ({
  getSecureStorage: () => ({
    type: 'mem',
    get: (k: string) => Promise.resolve(secureMem.get(k) ?? null),
    set: (k: string, v: string) => {
      secureMem.set(k, v);
      return Promise.resolve();
    },
    delete: (k: string) => {
      secureMem.delete(k);
      return Promise.resolve();
    },
  }),
}));

vi.mock('../../adapters/remote-config-adapter.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../adapters/remote-config-adapter.js')>();
  const { classifyDecryptFailure } = await import('../../adapters/remote-config-support.js');
  const { UnsupportedEnvelopeVersionError } = await import('@rediacc/shared/config-crypto');
  type Storage = { get(key: string): Promise<string | null> };
  class FakeServerAdapter {
    constructor(
      private readonly remote: { storeId: string; configId: string; storageKeyId: string },
      private readonly configName: string,
      _tokens: unknown,
      private readonly secure: Storage
    ) {}

    /** The real adapter's order: the request, the CEK, then the envelope check in selectiveDecrypt. */
    async pull() {
      if (server.failure) throw server.failure();
      if (!(await this.secure.get(this.remote.storageKeyId))) {
        throw new original.RemotePasskeySecretMissingError();
      }
      if (server.envelopeVersion !== 5) {
        throw classifyDecryptFailure(
          this.remote.storeId,
          new UnsupportedEnvelopeVersionError(server.envelopeVersion),
          this.remote.configId,
          this.configName,
          server.version
        );
      }
      return { config: structuredClone(server.config), version: server.version, sdkEpoch: 1 };
    }

    /** The server's compare-and-swap: a push lands only as the next version, and is stored as v5. */
    push(config: RdcConfig, currentVersion: number) {
      pushSpy(config, currentVersion);
      if (currentVersion !== server.version) {
        return Promise.reject(
          new original.RemoteVersionConflictError(
            `Version conflict: remote is v${server.version}, this push is v${currentVersion + 1}. Pull first.`
          )
        );
      }
      server.version = currentVersion + 1;
      server.envelopeVersion = 5;
      server.config = { ...structuredClone(config), remote: undefined };
      return Promise.resolve({ version: server.version });
    }
  }
  return { ...original, RemoteConfigAdapter: FakeServerAdapter };
});

vi.mock('../config-remote-relay.js', () => ({
  tryOpenBrowser: vi.fn(),
  runRelayHandoff: () => {
    relay.runs += 1;
    return Promise.reject(new Error('the test armed no relay handoff'));
  },
}));

vi.mock('../../services/account/account-client.js', () => ({
  accountServerFetch: (path: string) => {
    if (path.endsWith('/configs/enable-requirements')) {
      return Promise.resolve({
        email: 'op@example.com',
        totpEnabled: true,
        configServiceAvailable: true,
      });
    }
    return Promise.reject(new Error(`unexpected account request: ${path}`));
  },
}));

vi.mock('../../services/account/subscription-auth.js', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('../../services/account/subscription-auth.js')>();
  return {
    ...original,
    getSubscriptionServerUrl: () => 'https://account.test',
    getSubscriptionTokenState: () => ({
      kind: 'ready',
      serverUrl: 'https://account.test',
      token: { token: 'login-token' },
    }),
  };
});

vi.mock('../../services/config/config-resources.js', () => ({
  configService: {
    getEffectiveConfigName: () => active.name,
    getCurrentName: () => active.name,
    setRuntimeConfig: vi.fn(),
  },
}));

vi.mock('../../services/core/output.js', () => {
  const record = (text: string) => {
    messages.push(text);
  };
  return {
    outputService: { success: record, info: record, warn: record, error: record, print: vi.fn() },
  };
});

vi.mock('../../utils/spinner.js', () => ({
  withSpinner: <T>(_text: string, fn: () => Promise<T>) => fn(),
  stopSpinner: vi.fn(),
}));

// A refused command reaches the test as the error it raised, not as a process exit.
vi.mock('../../utils/errors.js', async (importOriginal) => {
  const original = await importOriginal<typeof import('../../utils/errors.js')>();
  return {
    ...original,
    handleError: (error: unknown) => {
      throw error;
    },
  };
});

import { configFileStorage } from '../../adapters/config-file-storage.js';
import {
  RemoteEnvelopeTooOldError,
  RemoteUnreachableError,
  RemoteVersionConflictError,
} from '../../adapters/remote-config-adapter.js';
import { remoteTokenStorage } from '../../adapters/remote-token-storage.js';
import { registerVaultCommands } from '../config-remote.js';

// ─── Fixtures ────────────────────────────────────────────────────────────

const API_URL = 'https://account.test';
const STORE_ID = '11111111-1111-4111-8111-111111111111';
const CONFIG_ID = '22222222-2222-4222-8222-222222222222';
const PASSKEY_KEY_ID = 'rdc:pk:02cb65bf-0000-4000-8000-000000000001';
const SLOT_SECRET = 'c2xvdC1zZWNyZXQ';
/** A value of the config that must never reach the output. */
const SECRET_IP = '10.77.66.55';

let sequence = 0;

/** The linked config's cache as the last v4-era pull left it, at server version `cachedVersion`. */
function linkedCache(cachedVersion: number | null): Record<string, unknown> {
  return {
    schemaVersion: 3,
    id: CONFIG_ID,
    version: 9,
    remote: {
      apiUrl: API_URL,
      storeId: STORE_ID,
      configId: CONFIG_ID,
      storageKeyId: PASSKEY_KEY_ID,
      ...(cachedVersion === null ? {} : { cachedVersion }),
      cachedAt: '2026-11-20T10:00:00.000Z',
    },
    encryption: { mode: 'plaintext' },
    renetPath: '/opt/dev/renet',
    machines: { m1: { ip: SECRET_IP, user: 'root' } },
  };
}

async function writeConfigFile(doc: Record<string, unknown>): Promise<void> {
  await fs.mkdir(configFileStorage.getConfigDir(), { recursive: true });
  await fs.writeFile(configFileStorage.getConfigPath(active.name), JSON.stringify(doc, null, 2));
  configFileStorage.clearCache();
}

async function readConfigFile(): Promise<Record<string, unknown> & RdcConfig> {
  const raw = await fs.readFile(configFileStorage.getConfigPath(active.name), 'utf-8');
  return JSON.parse(raw) as Record<string, unknown> & RdcConfig;
}

/** A device enrolled in the v4 era: the cache file at `cachedVersion` (null: a purged cache with no stamp), the token file, the slot secret. */
async function enrolledDevice(cachedVersion: number | null = 5): Promise<void> {
  await writeConfigFile(linkedCache(cachedVersion));
  await remoteTokenStorage.set(active.name, { token: 'rct_before', wrappedCek: 'wrapped-cek' });
  secureMem.set(PASSKEY_KEY_ID, SLOT_SECRET);
  await remoteTokenStorage.recordEnrollment(active.name);
}

async function rdc(...args: string[]): Promise<void> {
  const program = new Command();
  program.exitOverride();
  registerVaultCommands(program);
  await program.parseAsync(['node', 'rdc', 'vault', ...args]);
}

async function refusal(...args: string[]): Promise<Error> {
  const error = await rdc(...args).then(
    () => undefined,
    (e: unknown) => e
  );
  if (!(error instanceof Error)) throw new Error(`rdc vault ${args.join(' ')} did not fail`);
  return error;
}

beforeEach(async () => {
  assertThrowawayDir(configFileStorage.getConfigDir());
  await fs.rm(configFileStorage.getConfigDir(), { recursive: true, force: true });
  configFileStorage.clearCache();
  sequence += 1;
  active.name = `reseal-${sequence}`;
  secureMem.clear();
  messages.length = 0;
  pushSpy.mockReset();
  relay.runs = 0;
  delete process.env.REDIACC_YES;
  Object.assign(server, {
    version: 5,
    envelopeVersion: 4,
    config: { schemaVersion: 3, id: CONFIG_ID, version: 5 },
    failure: null,
  });
});

// ─── The refusal names the way forward ───────────────────────────────────

describe('a pull of a stored envelope older than v5', () => {
  it('refuses naming `vault enable` and the stored version, and the named command re-seals it', async () => {
    await enrolledDevice();

    const error = await refusal('refresh');
    expect(error).toBeInstanceOf(RemoteEnvelopeTooOldError);
    expect((error as RemoteEnvelopeTooOldError).storedVersion).toBe(5);
    expect(error.message).toContain('version 5');
    const named = /rdc (?:--config \S+ )?vault (\w+)/.exec(error.message)?.[1];
    expect(named).toBe('enable');

    await rdc(named as string, '--reseal');
    await rdc('refresh');
    expect((await readConfigFile()).remote).toMatchObject({ cachedVersion: 6 });
  });

  it('control: a stored v5 envelope reads through', async () => {
    await enrolledDevice();
    server.envelopeVersion = 5;
    await rdc('refresh');
    expect(pushSpy).not.toHaveBeenCalled();
  });
});

// ─── The re-seal ─────────────────────────────────────────────────────────

describe('vault enable on a linked config stored in an older envelope', () => {
  it('pushes the cache as the next version over the stored copy, and writes the pulled-back v5 copy', async () => {
    await enrolledDevice();

    await rdc('enable', '--reseal');

    expect(pushSpy).toHaveBeenCalledTimes(1);
    const [pushed, base] = pushSpy.mock.calls[0] as [RdcConfig, number];
    // Compare-and-swap on the stored version: sent as 5, stored as 6.
    expect(base).toBe(5);
    expect((pushed as Record<string, unknown>).machines).toEqual({
      m1: { ip: SECRET_IP, user: 'root' },
    });
    expect(server).toMatchObject({ version: 6, envelopeVersion: 5 });
    const written = await readConfigFile();
    expect(written.remote).toMatchObject({ configId: CONFIG_ID, cachedVersion: 6 });
    expect(written.renetPath).toBe('/opt/dev/renet');
    // No enrollment: the credentials worked.
    expect(relay.runs).toBe(0);
    // Versions only, never the content.
    expect(messages.join('\n')).not.toContain(SECRET_IP);
    expect(messages.some((m) => m.includes('version 6'))).toBe(true);
    expect(
      messages.some((m) => m.includes('is re-sealed in the current envelope and pushed'))
    ).toBe(true);
  });

  it('REDIACC_YES=1 confirms the way it confirms an overwrite', async () => {
    await enrolledDevice();
    process.env.REDIACC_YES = '1';
    try {
      await rdc('enable');
    } finally {
      delete process.env.REDIACC_YES;
    }
    expect(server).toMatchObject({ version: 6, envelopeVersion: 5 });
  });

  it('a non-interactive run without --reseal aborts naming --reseal, and pushes nothing', async () => {
    await enrolledDevice();

    const error = await refusal('enable');

    expect(error.message).toContain('--reseal');
    expect(pushSpy).not.toHaveBeenCalled();
    expect(server).toMatchObject({ version: 5, envelopeVersion: 4 });
    // No push follows, so no line announces one.
    expect(
      messages.some((m) => m.includes('is re-sealed in the current envelope and pushed'))
    ).toBe(false);
  });

  it('refuses a cache behind the stored version, naming both versions, and pushes nothing', async () => {
    await enrolledDevice(5);
    server.version = 7;
    const before = await fs.readFile(configFileStorage.getConfigPath(active.name), 'utf-8');

    const error = await refusal('enable', '--reseal');

    // The re-seal's own refusal, not the pull's.
    expect(error).not.toBeInstanceOf(RemoteEnvelopeTooOldError);
    expect(error.message).toContain('7');
    expect(error.message).toContain('5');
    expect(pushSpy).not.toHaveBeenCalled();
    expect(server).toMatchObject({ version: 7, envelopeVersion: 4 });
    expect(await fs.readFile(configFileStorage.getConfigPath(active.name), 'utf-8')).toBe(before);
  });

  it('refuses a purged cache (no version stamp) and pushes nothing', async () => {
    await enrolledDevice(null);

    const error = await refusal('enable', '--reseal');
    expect(error).not.toBeInstanceOf(RemoteEnvelopeTooOldError);
    expect(error.message).toContain('5');

    expect(pushSpy).not.toHaveBeenCalled();
    expect(server.envelopeVersion).toBe(4);
  });

  it('a push that loses the race is the server version conflict, and the cache keeps its stamp', async () => {
    await enrolledDevice();
    pushSpy.mockImplementationOnce(() => {
      server.version = 6;
    });

    expect(await refusal('enable', '--reseal')).toBeInstanceOf(RemoteVersionConflictError);
    expect((await readConfigFile()).remote).toMatchObject({ cachedVersion: 5 });
  });
});

// ─── Controls: every other failure is unchanged ──────────────────────────

describe('vault enable on a linked config: other failures keep their path', () => {
  it('an unreachable server is raised as it came, with no push', async () => {
    await enrolledDevice();
    server.failure = () => new RemoteUnreachableError(API_URL, new Error('connect ECONNREFUSED'));

    expect(await refusal('enable', '--reseal')).toBeInstanceOf(RemoteUnreachableError);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('a lost slot secret still starts a re-enrollment, not a re-seal', async () => {
    await enrolledDevice();
    secureMem.clear();

    await refusal('enable', '--reseal');

    expect(relay.runs).toBe(1);
    expect(pushSpy).not.toHaveBeenCalled();
  });

  it('a working v5 enrollment is still refused as already enabled', async () => {
    await enrolledDevice();
    server.envelopeVersion = 5;

    const error = await refusal('enable', '--reseal');

    expect(/rdc (?:--config \S+ )?vault (\w+)/.exec(error.message)?.[1]).toBe('disable');
    expect(pushSpy).not.toHaveBeenCalled();
  });
});
