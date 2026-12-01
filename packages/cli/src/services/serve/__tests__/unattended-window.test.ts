/**
 * The `rdc serve` side of an unattended window and of a permanent machine key (PLAN-ai-security-fixes-mobile Design
 * C1-C5, follow-ups of boxes UW2 and UW3):
 *
 * - a session held for a window outlives the 30-minute idle TTL and the 8-hour cap up to the window's end, never more
 *   than 24 hours, while an ordinary session keeps both caps (the control);
 * - `POST /v1/unattended/window` attaches an open window to the opener's granted session, refuses another user's
 *   session, a window that is not open, and a second attach, and the run's end closes the session (the CEK leaves);
 * - the machine key file is created once with mode 0600 and kept on a second run, its sealed copy opens with its
 *   private key, and a revoke (410) ends the machine-key run.
 */
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  cekHandoffEncrypt,
  exportAesKey,
  fromBase64,
  generateCek,
} from '@rediacc/shared/config-crypto';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { createMachineKeyFile, readMachineKeyFile, startMachineKeyRun } from '../machine-key.js';
import {
  SESSION_MAX_AGE_MS,
  type SessionPrincipal,
  SessionStore,
  WINDOW_SESSION_MAX_MS,
} from '../sessions.js';
import {
  type HeartbeatAnswer,
  INTERVAL_MS,
  registerUnattendedRoute,
  UNATTENDED_WINDOW_ATTACHED,
  UNATTENDED_WINDOW_NOT_OPEN,
  type UnattendedRun,
  UnattendedWindows,
  type WindowWork,
} from '../unattended.js';
import { AccountCallError } from '../unattended-account.js';
import { createExecutorHolds } from '../unattended-work.js';
import { sealToOffer } from './grant-fixture.js';

const MIN = 60_000;
const HOUR = 60 * MIN;

const ALICE: SessionPrincipal = {
  orgId: 'org-1',
  teamId: 'team-1',
  userId: 'user-alice',
  userEmail: 'alice@example.com',
  orgRole: 'admin',
};
const BOB: SessionPrincipal = { ...ALICE, userId: 'user-bob', userEmail: 'bob@example.com' };

function clock(start = 1_000_000) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
}

async function grantedSession(store: SessionStore, principal: SessionPrincipal): Promise<string> {
  const opened = await store.open(
    principal,
    serveCrypto.generateEphemeralKeyPair,
    serveCrypto.exportPublicKey
  );
  const raw = await exportAesKey(await generateCek());
  await store.grantCek(opened.sessionId, await sealToOffer(raw, opened.offer), principal);
  return opened.sessionId;
}

function answer(t: number, over: Partial<HeartbeatAnswer> = {}): HeartbeatAnswer {
  return {
    state: 'open',
    endChoice: null,
    endsAt: new Date(t + 12 * HOUR).toISOString(),
    removeBy: new Date(t + 14 * HOUR).toISOString(),
    stopNewWork: false,
    dropKey: false,
    ...over,
  };
}

const idleWork = (): WindowWork => ({
  runChecks: () => Promise.resolve([]),
  applyFix: () => Promise.resolve(),
  taskRunning: () => false,
});

describe('SessionStore window hold', () => {
  it('keeps an ordinary session to its idle TTL and 8-hour cap (control)', async () => {
    const c = clock();
    const store = new SessionStore({ now: c.now });
    const idle = await grantedSession(store, ALICE);
    c.advance(31 * MIN);
    expect(() => store.requireCek(idle)).toThrow(/Unknown or expired session/);

    const busy = await grantedSession(store, ALICE);
    for (let spent = 0; spent <= SESSION_MAX_AGE_MS; spent += 20 * MIN) {
      c.advance(20 * MIN);
      if (spent + 20 * MIN < SESSION_MAX_AGE_MS) store.requireCek(busy);
    }
    expect(() => store.requireCek(busy)).toThrow(/Unknown or expired session/);
  });

  it('holds a window session past the idle TTL and the 8-hour cap until the window instant', async () => {
    const c = clock();
    const store = new SessionStore({ now: c.now });
    const id = await grantedSession(store, ALICE);
    const until = store.holdForWindow(id, ALICE, c.now() + 14 * HOUR);
    expect(until).toBe(c.now() + 14 * HOUR);
    c.advance(13 * HOUR + 59 * MIN);
    expect(store.requireCek(id)).toBeDefined();
    c.advance(MIN);
    expect(() => store.requireCek(id)).toThrow(/Unknown or expired session/);
  });

  it('never holds a window session longer than 24 hours', async () => {
    const c = clock();
    const store = new SessionStore({ now: c.now });
    const id = await grantedSession(store, ALICE);
    expect(store.holdForWindow(id, ALICE, c.now() + 48 * HOUR)).toBe(
      c.now() + WINDOW_SESSION_MAX_MS
    );
    c.advance(WINDOW_SESSION_MAX_MS);
    expect(() => store.requireCek(id)).toThrow(/Unknown or expired session/);
  });

  it("refuses to hold another user's session or a keyless one", async () => {
    const store = new SessionStore();
    const id = await grantedSession(store, ALICE);
    expect(() => store.holdForWindow(id, BOB, Date.now() + HOUR)).toThrow(
      /Unknown or expired session/
    );
    const keyless = await store.open(
      ALICE,
      serveCrypto.generateEphemeralKeyPair,
      serveCrypto.exportPublicKey
    );
    expect(() => store.holdForWindow(keyless.sessionId, ALICE, Date.now() + HOUR)).toThrow(
      /no config key yet/
    );
  });
});

function windowApp(store: SessionStore, beat: () => Promise<HeartbeatAnswer>) {
  const stops: Array<() => Promise<void>> = [];
  const runs: UnattendedRun[] = [];
  const heartbeatFor = vi.fn((_windowId: string) => beat);
  const windows = new UnattendedWindows({
    sessions: store,
    heartbeatFor,
    workFor: idleWork,
    holds: createExecutorHolds(() => undefined),
    start: (run) => {
      runs.push(run);
      const stop = () => run.end();
      stops.push(stop);
      return stop;
    },
  });
  const verify = vi.fn((token: string) => Promise.resolve(token === 'bob' ? BOB : ALICE));
  const deps = { auth: { verify }, unattended: windows } as unknown as ServeDeps;
  const app = new Hono();
  registerUnattendedRoute(app, deps);
  const attach = (token: string, body: unknown) =>
    app.request(PROXY_ROUTES.unattendedWindow, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  return { app, attach, windows, runs, heartbeatFor };
}

describe('POST /v1/unattended/window', () => {
  it('attaches an open window to the opener session, holds it, and drops the key when the run ends', async () => {
    const store = new SessionStore();
    const sessionId = await grantedSession(store, ALICE);
    const now = Date.now();
    const h = windowApp(store, () => Promise.resolve(answer(now)));

    const res = await h.attach('alice', { sessionId, windowId: 'w-1', interval: '1h' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { windowId: string; sessionUntil: string };
    expect(body.windowId).toBe('w-1');
    expect(Date.parse(body.sessionUntil)).toBe(Date.parse(answer(now).removeBy));
    expect(h.heartbeatFor).toHaveBeenCalledWith('w-1');
    expect(h.windows.running()).toBe(1);

    const again = await h.attach('alice', { sessionId, windowId: 'w-1', interval: '1h' });
    expect(again.status).toBe(409);
    expect(((await again.json()) as { code: string }).code).toBe(UNATTENDED_WINDOW_ATTACHED);

    await h.runs[0]?.end();
    expect(h.runs[0]?.hasKey()).toBe(false);
    expect(h.windows.running()).toBe(0);
    expect(() => store.requireCek(sessionId)).toThrow(/Unknown or expired session/);
  });

  it("refuses another user's session before asking the account", async () => {
    const store = new SessionStore();
    const sessionId = await grantedSession(store, ALICE);
    const h = windowApp(store, () => Promise.resolve(answer(Date.now())));
    const res = await h.attach('bob', { sessionId, windowId: 'w-1', interval: '1h' });
    expect(res.status).toBe(404);
    expect(h.heartbeatFor).not.toHaveBeenCalled();
    expect(h.windows.running()).toBe(0);
  });

  it('refuses a window the account does not answer as open, and holds nothing', async () => {
    const store = new SessionStore();
    const sessionId = await grantedSession(store, ALICE);
    const h = windowApp(store, () =>
      Promise.resolve(answer(Date.now(), { state: 'stopped', dropKey: true }))
    );
    const res = await h.attach('alice', { sessionId, windowId: 'w-1', interval: '15m' });
    expect(res.status).toBe(409);
    expect(((await res.json()) as { code: string }).code).toBe(UNATTENDED_WINDOW_NOT_OPEN);
    expect(h.windows.running()).toBe(0);
  });

  it('relays an executor id the window was not opened for as the account refusal', async () => {
    const store = new SessionStore();
    const sessionId = await grantedSession(store, ALICE);
    const h = windowApp(store, () =>
      Promise.reject(
        new AccountCallError('heartbeat answered 403', 403, 'UNATTENDED_EXECUTOR_MISMATCH')
      )
    );
    const res = await h.attach('alice', { sessionId, windowId: 'w-1', interval: '1h' });
    expect(res.status).toBe(403);
    expect(((await res.json()) as { code: string }).code).toBe('UNATTENDED_EXECUTOR_MISMATCH');
  });

  it('refuses a malformed body', async () => {
    const h = windowApp(new SessionStore(), () => Promise.resolve(answer(Date.now())));
    const res = await h.attach('alice', { sessionId: 's', windowId: 'w-1', interval: '2h' });
    expect(res.status).toBe(400);
  });

  it('runs no checks for the off interval', () => {
    expect(INTERVAL_MS.off).toBe(Number.POSITIVE_INFINITY);
    expect(INTERVAL_MS['15m']).toBe(15 * MIN);
  });
});

describe('machine key, machine side', () => {
  let dir: string | undefined;
  afterEach(async () => {
    if (dir) await rm(dir, { recursive: true, force: true });
    dir = undefined;
  });

  it('creates the key file once with mode 0600 and keeps it on a second run', async () => {
    dir = await mkdtemp(join(tmpdir(), 'rdc-machine-key-'));
    const path = join(dir, 'nested', 'machine-key.json');
    const first = await createMachineKeyFile(path);
    expect(first.created).toBe(true);
    expect((await stat(path)).mode & 0o777).toBe(0o600);
    const second = await createMachineKeyFile(path);
    expect(second.created).toBe(false);
    expect(second.file.publicKey).toBe(first.file.publicKey);
    expect((await readMachineKeyFile(path)).privateKey).toBe(first.file.privateKey);
  });

  it('opens the owner-sealed copy, runs, and ends on a revoke (410)', async () => {
    dir = await mkdtemp(join(tmpdir(), 'rdc-machine-key-'));
    const { file } = await createMachineKeyFile(join(dir, 'machine-key.json'));
    const publicKey = await crypto.subtle.importKey(
      'spki',
      new Uint8Array(fromBase64(file.publicKey)),
      { name: 'X25519' },
      true,
      []
    );
    const wrappedCek = await cekHandoffEncrypt(await exportAesKey(await generateCek()), publicKey);
    const revoked = new Set<string>();
    const fetchImpl = vi.fn((url: string | URL | Request) => {
      expect(String(url)).toBe(
        'https://account.test/account/api/v1/portal/unattended/machine-keys/mk-1/sealed'
      );
      return Promise.resolve(
        revoked.has('mk-1')
          ? new Response(JSON.stringify({ error: 'revoked', code: 'MACHINE_KEY_REVOKED' }), {
              status: 410,
            })
          : new Response(JSON.stringify({ id: 'mk-1', publicKey: file.publicKey, wrappedCek }))
      );
    }) as unknown as typeof fetch;
    const runChecks = vi.fn(() => Promise.resolve([]));
    const onEnd = vi.fn();
    const c = clock();
    const { run } = await startMachineKeyRun({
      now: c.now,
      account: { accountUrl: 'https://account.test', executorToken: 'exec', fetchImpl },
      keyId: 'mk-1',
      file,
      checkIntervalMs: HOUR,
      work: { ...idleWork(), runChecks },
      holds: createExecutorHolds(() => undefined),
      onEnd,
      start: () => () => run.end(),
    });
    expect(run.hasKey()).toBe(true);
    await run.tick();
    expect(runChecks).toHaveBeenCalledTimes(1);

    revoked.add('mk-1');
    c.advance(HOUR);
    await run.tick();
    expect(runChecks).toHaveBeenCalledTimes(1);
    expect(run.hasKey()).toBe(false);
    expect(run.state()).toBe('finished');
    expect(onEnd).toHaveBeenCalledWith('revoked');
  });

  it('refuses a sealed copy made for another public key', async () => {
    dir = await mkdtemp(join(tmpdir(), 'rdc-machine-key-'));
    const { file } = await createMachineKeyFile(join(dir, 'a.json'));
    const other = await createMachineKeyFile(join(dir, 'b.json'));
    const fetchImpl = (() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            id: 'mk-1',
            publicKey: other.file.publicKey,
            wrappedCek: { v: 1, eph: 'AA==', salt: 'AA==', iv: 'AA==', ct: 'AA==' },
          })
        )
      )) as unknown as typeof fetch;
    await expect(
      startMachineKeyRun({
        account: { accountUrl: 'https://account.test', executorToken: 'exec', fetchImpl },
        keyId: 'mk-1',
        file,
        checkIntervalMs: HOUR,
        work: idleWork(),
        holds: createExecutorHolds(() => undefined),
        onEnd: () => undefined,
        start: () => () => Promise.resolve(),
      })
    ).rejects.toThrow(/sealed to another public key/);
  });
});
