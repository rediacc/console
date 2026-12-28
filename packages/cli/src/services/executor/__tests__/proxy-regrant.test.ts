/**
 * Design 7 of PLAN-rmcp-executor-hardening: the `--proxy` client re-grants once
 * when the executor no longer holds its session (404 EXECUTOR_SESSION_UNKNOWN)
 * or its sealed channel fell out of step, and retries with the same request id.
 *
 * PLAN-config-unlock-security Design E2: the grant is a v3 handoff, so every
 * command and poll travels sealed with its clear run descriptor. A sealed
 * session's channel lives in one process only, so consecutive runs each grant
 * their own session; the session cache keeps only that an executor is a daemon.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getCommand } from '@rediacc/shared/cli-contract';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  type CekHandoffBlob,
  decodeRunDescriptor,
  EXECUTOR_IDENTITY_DEV_PRIVATE_KEY,
  generateCek,
  HANDOFF_CHANNEL_VERSION,
  loadExecutorIdentity,
  type RunSlice,
  runSliceStepKey,
  SESSION_OFFER_TTL_MS,
  stepKeyOfSlice,
  toBase64,
  verifyRunDescriptor,
} from '@rediacc/shared/config-crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ProxyClient, resetProxySessions } from '../proxy-client.js';
import { PROXY_SESSION_TTL_MS, ProxySessionCache } from '../proxy-session-cache.js';
import type { ProxySlicer } from '../proxy-slice.js';
import { sealedExecutorFake } from './sealed-executor-fake.js';

const SESSION_UNKNOWN = {
  error: 'Unknown or expired session. Open a new one.',
  code: 'EXECUTOR_SESSION_UNKNOWN',
};

function ndjsonResult(): Response {
  const line = {
    kind: 'result',
    result: { success: true, exitCode: 0, durationMs: 1, state: 'succeeded' },
    stdout: 'ok',
  };
  return new Response(`${JSON.stringify(line)}\n`, { status: 200 });
}

interface Executor {
  fetchImpl: typeof fetch;
  calls: string[];
  /** The X-Config-Session header and request id of each command POST. */
  commands: { session: string | null; requestId: string }[];
  /** Session ids the executor still holds; a test drops one to model a redeploy. */
  live: Set<string>;
  /** The raw body of each command POST, as it crossed the wire. */
  rawBodies: string[];
  /** Each poll as the fake executor saw it: the clear URL, and the sealed path it served. */
  polls: { clearUrl: string; sealedPath: string }[];
  /** Refuse the next command in clear with this channel code, its frame unopened. */
  refuseNext(code: string): void;
  /** Refuse the next job poll in clear with this channel code. */
  refuseNextPoll(code: string): void;
  /** Fail the next session open with a 503 (a grant that cannot be made). */
  failNextOpen(): void;
  /** Answer the next session open with a body that names no session (an executor identity refusal). */
  malformNextOpen(): void;
  /** Make the next job poll fail at the transport, before the executor sees it. */
  dropNextPoll(): void;
}

/** The step key the sealed runs are keyed under (AP17): a slice of no leaves carries it to the fake executor. */
const STEP_KEY = { configId: 'cfg-1', configKeyVersion: 1, key: new Uint8Array(32).fill(9) };
const STEP_KEY_SLICER: ProxySlicer = {
  cut: () =>
    Promise.resolve({
      storeId: 'store-1',
      configId: STEP_KEY.configId,
      teamId: null,
      slice: {
        v: 1,
        slice: {
          v: 1,
          storeId: 'store-1',
          configId: STEP_KEY.configId,
          teamId: null,
          configKeyVersion: STEP_KEY.configKeyVersion,
          leaves: [],
        },
        baseVersion: 1,
        policy: [],
        expiresAt: Date.now() + 60_000,
        stepKey: runSliceStepKey(STEP_KEY),
      },
      pointers: new Set<string>(),
      cut: {},
      saves: new Map(),
      cekGeneration: 1,
    }),
  apply: () => Promise.resolve({ ok: true, version: 1 }),
};

interface SealedRun {
  requestId: string;
  pathKey: string;
  params: Record<string, unknown>;
  positionals: Record<string, unknown>;
}

async function fakeContainerExecutor(
  mode: 'container' | 'daemon' = 'container'
): Promise<Executor> {
  const identity = await loadExecutorIdentity(EXECUTOR_IDENTITY_DEV_PRIVATE_KEY, 'dev');
  const keyPair = (await crypto.subtle.generateKey({ name: 'X25519' }, false, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const publicKey = toBase64(
    new Uint8Array(await crypto.subtle.exportKey('spki', keyPair.publicKey))
  );
  const calls: string[] = [];
  const commands: Executor['commands'] = [];
  const live = new Set<string>();
  const rawBodies: string[] = [];
  let refusal: string | undefined;
  let pollRefusal: string | undefined;
  let openFails = false;
  let openMalformed = false;
  let pollDropped = false;
  const polls: Executor['polls'] = [];
  const sealed = sealedExecutorFake(keyPair.privateKey);
  let opened = 0;

  /** POST /v1/session: a signed offer for the next session id. */
  async function openSession(): Promise<Response> {
    if (openFails) {
      openFails = false;
      return Response.json({ error: 'unavailable' }, { status: 503 });
    }
    if (openMalformed) {
      openMalformed = false;
      return Response.json({});
    }
    opened += 1;
    const sessionId = `s${opened}`;
    live.add(sessionId);
    const offer = await identity.sign({
      ephemeralPub: publicKey,
      sessionId,
      orgId: 'org-1',
      expiresAt: Date.now() + SESSION_OFFER_TTL_MS,
    });
    return Response.json({ sessionId, offer });
  }

  /** POST /v1/session/:id/cek: only a v3 grant is taken, and it opens the session's channel. */
  async function grant(path: string, init?: RequestInit): Promise<Response> {
    const blob = JSON.parse(String(init?.body)) as CekHandoffBlob;
    if (blob.v !== HANDOFF_CHANNEL_VERSION) {
      return Response.json({ error: 'not v3' }, { status: 400 });
    }
    await sealed.acceptGrant(path.split('/')[3] ?? '', blob);
    return Response.json({ ok: true });
  }

  /** GET /v1/jobs/job-1/poll: served sealed, recording the clear URL and the sealed path. */
  function poll(url: string, init?: RequestInit): Promise<Response> {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    if (pollRefusal) {
      const code = pollRefusal;
      pollRefusal = undefined;
      return Promise.resolve(Response.json({ error: 'out of step', code }, { status: 400 }));
    }
    return sealed.serve(String(headers['x-config-session']), init, (request) => {
      polls.push({ clearUrl: url, sealedPath: request.path });
      return Response.json({
        events: [],
        nextLine: 0,
        more: false,
        status: { state: 'succeeded', function: 'repository_up', exitCode: 0 },
      });
    });
  }

  const routes: Record<string, (url: string, init?: RequestInit) => Promise<Response>> = {
    [PROXY_ROUTES.serverInfo]: () =>
      Promise.resolve(Response.json({ cliVersion: 'x', contractVersion: 'y', mode })),
    [PROXY_ROUTES.session]: () => openSession(),
    [PROXY_ROUTES.command]: (_url, init) => command(init),
    [PROXY_ROUTES.jobPoll('job-1')]: poll,
  };

  const fetchImpl = ((url: string | URL, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    calls.push(`${init?.method ?? 'GET'} ${path}`);
    if (path.endsWith('/cek')) return grant(path, init);
    if (pollDropped && path === PROXY_ROUTES.jobPoll('job-1')) {
      pollDropped = false;
      return Promise.reject(new TypeError('fetch failed'));
    }
    const route = routes[path];
    return route ? route(String(url), init) : Promise.reject(new Error(`unexpected call ${path}`));
  }) as typeof fetch;

  /** The request id inside a frame the fake then refuses as a lost session. */
  async function peekedRequestId(session: string, init?: RequestInit): Promise<string> {
    const peeked = await sealed.peek(session, init);
    return peeked instanceof Response
      ? 'unopened'
      : (peeked.body as { requestId: string }).requestId;
  }

  /** POST /v1/command: refused with the session code when the named session is gone. */
  async function command(init?: RequestInit): Promise<Response> {
    const headers = (init?.headers ?? {}) as Record<string, string | undefined>;
    const session = headers['x-config-session'] ?? null;
    rawBodies.push(String(init?.body));
    if (refusal) {
      const code = refusal;
      refusal = undefined;
      commands.push({ session, requestId: 'unopened' });
      return Response.json({ error: 'out of step', code }, { status: 400 });
    }
    if (!session) {
      const { requestId } = JSON.parse(String(init?.body)) as { requestId: string };
      commands.push({ session, requestId });
      return ndjsonResult();
    }
    if (!live.has(session)) {
      // The fake reads the frame to record its request id, then refuses it as a session it lost.
      commands.push({ session, requestId: await peekedRequestId(session, init) });
      return Response.json(SESSION_UNKNOWN, { status: 404 });
    }
    return sealed.serve(session, init, (request) =>
      sealedCommand(session, headers['X-Console-Run'], request.body as SealedRun, request.slice)
    );
  }

  /** A sealed command opened: recorded, and its clear descriptor checked against it. */
  async function sealedCommand(
    session: string,
    descriptor: string | undefined,
    run: SealedRun,
    slice: RunSlice | undefined
  ): Promise<Response> {
    commands.push({ session, requestId: run.requestId });
    const entry = getCommand(run.pathKey);
    if (!entry) throw new Error(`${run.pathKey} is not in the contract`);
    // The clear descriptor the executor checks against the request it opened, under the slice's step key (AP17).
    await verifyRunDescriptor(decodeRunDescriptor(descriptor), entry, run, stepKeyOfSlice(slice));
    return ndjsonResult();
  }

  return {
    fetchImpl,
    calls,
    commands,
    live,
    rawBodies,
    polls,
    refuseNext: (code) => {
      refusal = code;
    },
    refuseNextPoll: (code) => {
      pollRefusal = code;
    },
    failNextOpen: () => {
      openFails = true;
    },
    malformNextOpen: () => {
      openMalformed = true;
    },
    dropNextPoll: () => {
      pollDropped = true;
    },
  };
}

describe('ProxyClient re-grant and cross-run reuse', () => {
  const dirs: string[] = [];
  let cek: CryptoKey;
  let cekReads: number;

  beforeEach(async () => {
    resetProxySessions();
    cek = await generateCek();
    cekReads = 0;
  });

  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  function cacheDir(): string {
    const dir = mkdtempSync(join(tmpdir(), 'proxy-sessions-'));
    dirs.push(dir);
    return dir;
  }

  function client(executor: Executor, sessionCache?: ProxySessionCache): ProxyClient {
    return new ProxyClient({
      baseUrl: 'http://localhost:8080',
      getToken: () => Promise.resolve('rdt_user'),
      getOrgId: () => Promise.resolve('org-1'),
      contractVersion: 'contract-v1',
      fetchImpl: executor.fetchImpl,
      ticketStore: null,
      sleep: () => Promise.resolve(),
      getCek: () => {
        cekReads += 1;
        return Promise.resolve(cek);
      },
      ...(sessionCache ? { sessionCache } : {}),
      slicer: STEP_KEY_SLICER,
    });
  }

  const sessionOpens = (executor: Executor) =>
    executor.calls.filter((c) => c === `POST ${PROXY_ROUTES.session}`).length;

  it('re-grants once on EXECUTOR_SESSION_UNKNOWN and retries with the same request id', async () => {
    const executor = await fakeContainerExecutor();
    const proxy = client(executor);
    await proxy.run('repo list', {}, {}, () => undefined);
    expect(executor.commands).toHaveLength(1);

    // The executor is redeployed: the granted session is gone.
    executor.live.clear();
    const outcome = await proxy.run('repo list', {}, {}, () => undefined);

    expect(outcome.exitCode).toBe(0);
    expect(sessionOpens(executor)).toBe(2);
    const [, refused, retried] = executor.commands;
    expect(refused.session).toBe('s1');
    expect(retried.session).toBe('s2');
    expect(retried.requestId).toBe(refused.requestId);
    expect(executor.commands).toHaveLength(3);
  });

  it('gives up after one re-grant when the new session is refused too', async () => {
    const executor = await fakeContainerExecutor();
    const proxy = client(executor);
    await proxy.run('repo list', {}, {}, () => undefined);
    executor.live.clear();
    // Every session the executor opens from here is forgotten at once.
    const realAdd = executor.live.add.bind(executor.live);
    executor.live.add = (value: string) => {
      realAdd(value);
      executor.live.delete(value);
      return executor.live;
    };

    await expect(proxy.run('repo list', {}, {}, () => undefined)).rejects.toThrow(
      /EXECUTOR_SESSION_UNKNOWN/
    );
    expect(sessionOpens(executor)).toBe(2);
  });

  it('does not re-grant on a 404 without the session code (control)', async () => {
    const executor = await fakeContainerExecutor();
    const fetchImpl = ((url: string | URL, init?: RequestInit) =>
      new URL(String(url)).pathname === PROXY_ROUTES.command
        ? Promise.resolve(Response.json({ error: 'no config key yet' }, { status: 404 }))
        : executor.fetchImpl(url, init)) as typeof fetch;
    const proxy = client({ ...executor, fetchImpl });

    await expect(proxy.run('repo list', {}, {}, () => undefined)).rejects.toThrow(/404/);
    expect(sessionOpens(executor)).toBe(1);
  });

  it('sends each command sealed, with a run descriptor the executor verifies', async () => {
    const executor = await fakeContainerExecutor();
    const outcome = await client(executor).run(
      'repo delete',
      {},
      { ref: 'mail:prod' },
      () => undefined
    );

    expect(outcome.exitCode).toBe(0);
    expect(executor.commands).toHaveLength(1);
    // The body that crossed the wire is a frame: neither the command nor its target is readable.
    expect(executor.rawBodies[0]).not.toContain('repo delete');
    expect(executor.rawBodies[0]).not.toContain('mail:prod');
  });

  it('polls a job sealed: the machine and lines travel only inside the frame', async () => {
    const executor = await fakeContainerExecutor();
    const status = await client(executor).followJob('m-secret', 'job-1', 0, () => undefined);

    expect(status?.state).toBe('succeeded');
    expect(executor.polls).toHaveLength(1);
    expect(executor.polls[0].clearUrl).not.toContain('m-secret');
    expect(executor.polls[0].sealedPath).toContain('machine=m-secret');
  });

  it('re-grants once when the sealed channel fell out of step', async () => {
    const executor = await fakeContainerExecutor();
    const proxy = client(executor);
    await proxy.run('repo list', {}, {}, () => undefined);
    // The channel fell out of step (a frame lost on the way): the next frame is refused in clear
    // as a gap, which the client answers with a fresh grant and the same request id.
    executor.refuseNext('EXEC_CHANNEL_GAP');

    const outcome = await proxy.run('repo list', {}, {}, () => undefined);
    expect(outcome.exitCode).toBe(0);
    expect(sessionOpens(executor)).toBe(2);
    expect(executor.commands.at(-1)?.session).toBe('s2');
  });

  it('re-grants when a sealed poll is refused as out of step, and resumes from the same line', async () => {
    const executor = await fakeContainerExecutor();
    const proxy = client(executor);
    await proxy.run('repo list', {}, {}, () => undefined);
    executor.refuseNextPoll('EXEC_CHANNEL_GAP');

    const status = await proxy.followJob('m1', 'job-1', 0, () => undefined);
    expect(status?.state).toBe('succeeded');
    expect(sessionOpens(executor)).toBe(2);
    expect(executor.polls).toHaveLength(1);
  });

  it('a re-grant that fails during a poll is a poll to retry, not a thrown follow', async () => {
    const executor = await fakeContainerExecutor();
    const proxy = client(executor);
    await proxy.run('repo list', {}, {}, () => undefined);
    executor.refuseNextPoll('EXEC_CHANNEL_GAP');
    executor.failNextOpen();

    const status = await proxy.followJob('m1', 'job-1', 0, () => undefined);
    expect(status?.state).toBe('succeeded');
  });

  it('a re-grant the executor identity refuses during a poll ends the follow with the cause', async () => {
    const executor = await fakeContainerExecutor();
    const proxy = client(executor);
    await proxy.run('repo list', {}, {}, () => undefined);
    executor.refuseNextPoll('EXEC_CHANNEL_GAP');
    executor.malformNextOpen();

    await expect(proxy.followJob('m1', 'job-1', 0, () => undefined)).rejects.toMatchObject({
      code: 'EXECUTOR_IDENTITY_MALFORMED',
    });
  });

  it('gives the counter back when a sealed request fails at the transport, so the next one is not a gap', async () => {
    const executor = await fakeContainerExecutor();
    const proxy = client(executor);
    await proxy.run('repo list', {}, {}, () => undefined);
    executor.dropNextPoll();

    // The dropped poll retries on the same counter; a counter that was spent would be a gap, answered with a re-grant.
    const status = await proxy.followJob('m1', 'job-1', 0, () => undefined);
    expect(status?.state).toBe('succeeded');
    expect(sessionOpens(executor)).toBe(1);
    expect(executor.polls).toHaveLength(1);
  });

  it('does not re-grant on a 400 that names no channel code (control)', async () => {
    const executor = await fakeContainerExecutor();
    const proxy = client(executor);
    executor.refuseNext('VALIDATION_FAILED');

    await expect(proxy.run('repo list', {}, {}, () => undefined)).rejects.toThrow(/400/);
    expect(sessionOpens(executor)).toBe(1);
  });

  it('grants each process its own sealed session and caches no container session', async () => {
    const executor = await fakeContainerExecutor();
    const dir = cacheDir();

    await client(executor, new ProxySessionCache({ dir })).run(
      'repo list',
      {},
      {},
      () => undefined
    );
    // A new process: a sealed session's channel and counter never leave the first one.
    resetProxySessions();
    await client(executor, new ProxySessionCache({ dir })).run(
      'repo list',
      {},
      {},
      () => undefined
    );

    expect(sessionOpens(executor)).toBe(2);
    expect(cekReads).toBe(2);
    expect(executor.commands.map((c) => c.session)).toEqual(['s1', 's2']);
    expect(await new ProxySessionCache({ dir }).get('http://localhost:8080', 'rdt_user')).toBe(
      undefined
    );
  });

  it('remembers a daemon across processes, so the next run skips server-info', async () => {
    const executor = await fakeContainerExecutor('daemon');
    const dir = cacheDir();

    await client(executor, new ProxySessionCache({ dir })).run(
      'repo list',
      {},
      {},
      () => undefined
    );
    resetProxySessions();
    await client(executor, new ProxySessionCache({ dir })).run(
      'repo list',
      {},
      {},
      () => undefined
    );

    expect(executor.calls.filter((c) => c.endsWith(PROXY_ROUTES.serverInfo))).toHaveLength(1);
    expect(sessionOpens(executor)).toBe(0);
    expect(cekReads).toBe(0);
    expect(executor.commands.map((c) => c.session)).toEqual([null, null]);
  });

  it('asks the executor again once the cached daemon entry is past the TTL (control)', async () => {
    const executor = await fakeContainerExecutor('daemon');
    const dir = cacheDir();
    let clock = 1_000_000;
    const cache = () => new ProxySessionCache({ dir, now: () => clock });

    await client(executor, cache()).run('repo list', {}, {}, () => undefined);
    resetProxySessions();
    clock += PROXY_SESSION_TTL_MS + 1;
    await client(executor, cache()).run('repo list', {}, {}, () => undefined);

    expect(executor.calls.filter((c) => c.endsWith(PROXY_ROUTES.serverInfo))).toHaveLength(2);
  });
});
