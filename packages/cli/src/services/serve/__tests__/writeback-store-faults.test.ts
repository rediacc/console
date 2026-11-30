/**
 * The faults of the config store that are not the session's: a request the account server never
 * answered, the account deadline included (config-writeback.ts StoreFaultError). The first pull and
 * the version check answer a 502 store error naming the cause, and a push still treats the fault as
 * retryable, so none of them is read as an unknown session.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync } = await import('node:fs');
  const os = await import('node:os');
  const scratch = mkdtempSync(`${os.tmpdir()}/rdc-writeback-faults-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { mergePolicies } from '@rediacc/shared/policy';
import { boundEffectivePolicy, memoryPolicyHighWater } from '../../config/policy-record.js';
import { ConfigWriteFailedError } from '../../core/config-write-errors.js';
import { ConfigChain, SessionConfigStore } from '../config-writeback.js';
import { ConfigStoreError } from '../sessions.js';
import {
  CONFIG_ID,
  createFakeConfigStore,
  EXECUTOR_TOKEN,
  type FakeConfigStore,
  OPEN_POLICY,
  OWNER_TOKEN,
  STORE_ID,
} from './writeback-harness.js';

const SEED = {
  schemaVersion: 3,
  id: CONFIG_ID,
  version: 1,
  resources: { machines: {}, repositories: {} },
  state: {},
  encryption: { mode: 'plaintext' },
} as unknown as RdcConfig;

const refused = () =>
  Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });

/** A store opened through a chain whose fetch is `store.fetch` seen through `wrap`. */
async function openThrough(
  store: FakeConfigStore,
  wrap: (
    path: string,
    init: RequestInit | undefined,
    next: () => Promise<Response>
  ) => Promise<Response>
) {
  const sessionId = 'session-faults';
  await store.fetch('https://account.test/account/api/v1/configs/executor-grant', {
    method: 'POST',
    headers: { authorization: `Bearer ${EXECUTOR_TOKEN}` },
    body: JSON.stringify({ sessionId, token: OWNER_TOKEN }),
  });
  const fetchImpl = ((url: string | URL, init?: RequestInit) => {
    const next = () => store.fetch(url, init);
    return wrap(new URL(String(url)).pathname, init, next);
  }) as typeof fetch;
  const chain = new ConfigChain({
    accountUrl: 'https://account.test',
    executorToken: EXECUTOR_TOKEN,
    userId: 'user-owner',
    fetchImpl,
  });
  await chain.mint(sessionId);
  const open = () =>
    SessionConfigStore.open({
      chain,
      sessionId,
      cek: store.cek,
      target: { storeId: STORE_ID, configId: CONFIG_ID, teamId: null },
      orgConfigId: CONFIG_ID,
      policyHighWater: memoryPolicyHighWater(),
    });
  return { open };
}

describe('store faults that are not the session', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('answers a request that hits the account deadline as a store error naming the timeout', async () => {
    const store = await createFakeConfigStore(SEED, OPEN_POLICY);
    // The real deadlineFetch asks for AbortSignal.timeout; hand it a signal that has already fired.
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(
      AbortSignal.abort(new DOMException('The operation timed out', 'TimeoutError'))
    );
    const fault: { on: boolean } = { on: false };
    const { open } = await openThrough(store, (path, init, next) => {
      if (fault.on && !path.endsWith('/configs')) {
        return new Promise<Response>((_resolve, reject) => {
          const signal = init?.signal;
          if (signal?.aborted) reject(signal.reason);
          else signal?.addEventListener('abort', () => reject(signal.reason));
        });
      }
      return next();
    });
    fault.on = true;
    const failure = await open().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ConfigStoreError);
    expect((failure as Error).message).toMatch(/could not fetch the config: .*timed out/);
  });

  it('answers an unanswered version check as a store error naming the cause', async () => {
    const store = await createFakeConfigStore(SEED, OPEN_POLICY);
    const fault: { on: boolean } = { on: false };
    const { open } = await openThrough(store, (path, _init, next) =>
      fault.on && path.endsWith('/configs') ? Promise.reject(refused()) : next()
    );
    const session = await open();
    fault.on = true;
    const failure = await session.revalidate().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ConfigStoreError);
    expect((failure as Error).message).toMatch(
      /could not check the config version: fetch failed \(ECONNREFUSED\)/
    );
  });

  it('keeps an unanswered push retryable, unlike a refused chain', async () => {
    const store = await createFakeConfigStore(SEED, OPEN_POLICY);
    const fault: { on: boolean } = { on: false };
    const { open } = await openThrough(store, (path, _init, next) =>
      fault.on && path.includes('/configs/session') ? Promise.reject(refused()) : next()
    );
    const session = await open();
    fault.on = true;
    const failure = await session
      .write(
        (config) => ({ ...config, defaults: { ...config.defaults, language: 'de' } }) as RdcConfig
      )
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ConfigWriteFailedError);
    expect((failure as ConfigWriteFailedError).retryable).toBe(true);
  });
});

describe('the policy record read answers', () => {
  const reply = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  /**
   * A store whose pull carries no `policy` field, so the config's own record is read from its route,
   * and that route answers `answer`; everything else is the fake store.
   */
  async function openWith(answer: () => Response) {
    const store = await createFakeConfigStore(SEED, OPEN_POLICY);
    const { open } = await openThrough(store, async (path, _init, next) => {
      if (path.endsWith(`/configs/${CONFIG_ID}/policy`)) return answer();
      const response = await next();
      if (!path.endsWith(`/configs/${CONFIG_ID}`)) return response;
      const rest = (await response.json()) as Record<string, unknown>;
      delete rest.policy;
      return reply(rest, response.status);
    });
    return open();
  }

  it('200 with policy null is no record', async () => {
    const store = await openWith(() => reply({ policy: null }));
    // No record means the empty merge, not the seeded OPEN_POLICY the fake store also holds.
    expect(boundEffectivePolicy(store.config)).toEqual(mergePolicies());
  });

  it('200 without the policy key is a malformed record, never read as no policy', async () => {
    await expect(openWith(() => reply({}))).rejects.toThrow(/malformed policy record/);
  });

  it('404 is a clear error naming the route', async () => {
    await expect(openWith(() => reply({ error: 'not found' }, 404))).rejects.toThrow(
      new RegExp(`was refused with HTTP 404: not found \\(GET /configs/${CONFIG_ID}/policy\\)`)
    );
  });
});
