/**
 * `rdc job wait` on a job that `rdc --proxy ... -b` started: the client of the wait holds what the client of the run held, so
 * a container of the product answers its polls, and what the end of the job changes in the config is saved.
 *
 * The real service runs in its container form over real HTTP, with the real client on both sides; the account server, the
 * config storage and the machine are fakes. The machine answers as in writeback-ticket-survives-sleep.test.ts.
 */

import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLI_CONTRACT_VERSION } from '@rediacc/shared/cli-contract';
import { WK_PROXY_EU_HOST } from '@rediacc/shared/config/well-known.generated';
import { type RdcConfig, storedLeavesOf, toFullConfig } from '@rediacc/shared/config-schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../utils/agent-guard.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/agent-guard.js')>()),
  isAgentEnvironment: () => false,
}));

await vi.hoisted(async () => {
  const { mkdtempSync: make } = await import('node:fs');
  const os = await import('node:os');
  const scratch = make(`${os.tmpdir()}/rdc-proxy-ticket-`);
  process.env.XDG_CONFIG_HOME = scratch;
  process.env.XDG_STATE_HOME = scratch;
  process.env.XDG_CACHE_HOME = scratch;
  process.env.REDIACC_TELEMETRY_DISABLED = '1';
});

const machine = vi.hoisted(() => ({ state: 'running', claimed: [] as string[] }));
vi.mock('../../executor/job-remote.js', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  connectForJobs: () =>
    Promise.resolve({
      remoteRenetPath: '/usr/local/bin/renet',
      lease: {
        release: () => undefined,
        ensure: () =>
          Promise.resolve({
            execStreaming: (command: string, io: { onStdout: (data: Buffer) => void }) => {
              const steps = (/--steps\s+'?([\w,-]+)/.exec(command)?.[1] ?? '').split(',');
              machine.claimed.push(...steps);
              const claimed = steps.map((name) => ({ name, result: 'claimed' }));
              io.onStdout(Buffer.from(JSON.stringify({ steps: claimed })));
              return Promise.resolve(0);
            },
          }),
      },
    }),
  runJobCommand: () => {
    const { state } = machine;
    const code = state === 'failed' ? 1 : 0;
    const status = { type: 'job_status', state, function: 'repository_create', exit_code: code };
    return Promise.resolve(`${JSON.stringify(status)}\n`);
  },
}));

const login = vi.hoisted(() => ({ token: '' }));
vi.mock('../../account/subscription-auth.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../account/subscription-auth.js')>()),
  getSubscriptionTokenState: () => ({
    kind: 'ready',
    serverUrl: 'https://account.test',
    token: { token: login.token, orgId: 'org-1' },
  }),
}));

/** The config storage as this device reaches it: the store that the service reads, too. */
const device = vi.hoisted(() => ({
  store: undefined as unknown,
  refuses: undefined as string | undefined,
}));
vi.mock('../../executor/proxy-slice-store.js', () => {
  const store = () => device.store as FakeConfigStore;
  return {
    openActiveRemote: () =>
      Promise.resolve({ adapter: { unwrapCek: () => Promise.resolve(store().cek) } }),
    activeSliceStore: () => Promise.resolve(sliceStoreOver(store())),
  };
});

import { ProxyClient, resetProxySessions } from '../../executor/proxy-client.js';
import { createProxySlicer, type SliceStore } from '../../executor/proxy-slice.js';
import {
  bootContainerExecutor,
  CONFIG_ID,
  type ContainerExecutor,
  createFakeConfigStore,
  FAKE_CEK_GENERATION,
  type FakeConfigStore,
  fakeRenet,
  OPEN_POLICY,
  OWNER_TOKEN,
  STORE_ID,
} from '../../serve/__tests__/writeback-harness.js';
import { followProxyTicket } from '../remote-deps.js';
import { type Ticket, TicketStore } from '../ticket-store.js';

/** The job of the case that runs: the service keeps the tickets of every earlier one. */
let jobId = '';
let cases = 0;

function sliceStoreOver(store: FakeConfigStore): SliceStore {
  return {
    ...{ storeId: STORE_ID, configId: CONFIG_ID, teamId: null },
    async pull() {
      const config = await store.current();
      const version = store.version();
      const { wrappedConfigKey = '', configKeyVersion = 1 } = store.storedEnvelope();
      return {
        ...{ config, version, cekGeneration: FAKE_CEK_GENERATION },
        leaves: storedLeavesOf(toFullConfig(config, { version, sdkEpoch: 1 })),
        wrap: { wrappedConfigKey, configKeyVersion, cekGeneration: FAKE_CEK_GENERATION },
      };
    },
    pullVersion: (version) => store.at(version),
    orgConfigId: () => Promise.resolve(undefined),
    async push(config) {
      if (device.refuses) return { ok: false, conflict: 'other', message: device.refuses };
      await store.externalPush(() => config);
      return { ok: true, version: store.version() };
    },
  };
}

function storedConfig(): RdcConfig {
  return {
    ...{ schemaVersion: 3, id: '00000000-0000-4000-8000-0000000000c7', version: 1 },
    credentials: { ssh: { privateKey: 'KEY' } },
    resources: { machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } }, repositories: {} },
    state: {},
    encryption: { mode: 'plaintext' },
  } as unknown as RdcConfig;
}

let dir: string;
let store: FakeConfigStore;
let service: ContainerExecutor;
let tickets: TicketStore;

beforeEach(async () => {
  resetProxySessions();
  login.token = OWNER_TOKEN;
  cases += 1;
  jobId = `j1a2b-0123abc${cases}`;
  device.refuses = undefined;
  machine.state = 'running';
  machine.claimed.length = 0;
  dir = mkdtempSync(join(tmpdir(), 'proxy-ticket-'));
  tickets = new TicketStore('cfg', dir);
  store = await createFakeConfigStore(storedConfig(), OPEN_POLICY);
  device.store = store;
  const renet = fakeRenet((options) => {
    options.onJobStarted?.(jobId, 'm1');
    return { success: true, exitCode: 0, durationMs: 1, state: 'running', jobId };
  });
  service = await bootContainerExecutor(store, renet.executor);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  resetProxySessions();
  await service.close();
  rmSync(dir, { recursive: true, force: true });
});

/** `rdc --proxy <url> repo create fresh -m m1 --size 1G -b`, and the ticket it leaves. */
async function started(): Promise<Ticket> {
  const client = new ProxyClient({
    baseUrl: service.baseUrl,
    contractVersion: CLI_CONTRACT_VERSION,
    getToken: () => Promise.resolve(OWNER_TOKEN),
    getOrgId: () => Promise.resolve('org-1'),
    getCek: () => Promise.resolve(store.cek),
    slicer: createProxySlicer(sliceStoreOver(store)),
    ticketStore: tickets,
  });
  const params = { machine: 'm1', size: '1G' };
  const [quiet, away] = [() => undefined, { background: true }];
  const outcome = await client.run(
    'repo create',
    params,
    { name: 'fresh' },
    quiet,
    undefined,
    away
  );
  expect(outcome).toMatchObject({ running: true, jobId });
  expect(await names()).toEqual(['fresh']);
  // The wait is another process: it holds no session of the run.
  resetProxySessions();
  const [ticket] = tickets.tickets();
  if (!ticket) throw new Error('the run left no ticket');
  return ticket;
}

const names = async () => Object.keys((await store.current()).resources?.repositories ?? {});
const follow = (ticket: Ticket) =>
  followProxyTicket(ticket, new AbortController().signal, () => undefined);

describe('a job that a container of the product runs', () => {
  it('is followed to its end', async () => {
    const ticket = await started();
    machine.state = 'succeeded';
    expect(await follow(ticket)).toMatchObject({ job_id: jobId, state: 'succeeded', exit_code: 0 });
    expect(await names()).toEqual(['fresh']);
  });

  it('takes the entry of an app back that it did not make', async () => {
    const ticket = await started();
    machine.state = 'failed';
    expect(await follow(ticket)).toMatchObject({ state: 'failed', exit_code: 1 });
    expect(machine.claimed).toContain('rollbackCreate');
    expect(await names()).toEqual([]);
  });

  it('is no success where that change could not be saved', async () => {
    const ticket = await started();
    machine.state = 'failed';
    device.refuses = 'the store is read-only';
    await expect(follow(ticket)).rejects.toThrow(/was not saved: the store is read-only/);
  });

  it('leaves on this device the names that the run gave, and no other value of it', async () => {
    const ticket = await started();
    expect(ticket.names).toEqual({ params: { machine: 'm1' }, positionals: { name: 'fresh' } });
    expect(readFileSync(tickets.path, 'utf8')).not.toContain('1G');
  });
});

it('a host of the product is asked for a session, and nothing goes there in clear', async () => {
  const sent: string[] = [];
  vi.stubGlobal('fetch', (url: string | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(url));
    sent.push(`${init?.method ?? 'GET'} ${pathname} ${String(init?.body ?? '')}`);
    return Promise.resolve(Response.json({ sessionId: 's1', offer: {} }));
  });
  const via = { kind: 'proxy' as const, url: `https://${WK_PROXY_EU_HOST}` };
  tickets.append('started', 'r', { jobId, machine: 'm1', verb: 'repo create', via });
  const [ticket] = tickets.tickets() as [Ticket];
  await expect(follow(ticket)).rejects.toMatchObject({
    code: expect.stringMatching(/^EXECUTOR_IDENTITY_/),
  });
  expect(sent).toHaveLength(1);
  expect(sent[0]).toMatch(/^POST \/v1\/session /);
  expect(sent[0]).not.toMatch(/m1|j1a2b/);
});
