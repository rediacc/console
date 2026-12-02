/**
 * The `rdc serve` side of an unattended window and of a permanent machine key (PLAN-ai-security-fixes-mobile Design
 * C1-C5; PLAN-config-unlock-security E7, box E12 clause 2):
 *
 * - `POST /v1/unattended/window` opens a window only on a slice sealed to this executor's encryption key, of kind
 *   `window`, with the expiry the relay names and an unexpired one; the run checks only the slice's machines, and
 *   drops the payload at the slice's expiry and on a 410. A slice sealed to another key, an expired slice, a slice of
 *   another kind, an expiry that differs from the relay's, a revoked slice, a window that is not open and a second
 *   attach are refused with their codes;
 * - the machine key file is created once with mode 0600 and kept on a second run, its slice opens with its private
 *   key (a slice sealed to another key does not), and a revoke (410) ends the machine-key run.
 */
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';

// The window's reads reach no machine: each dispatch answers an empty envelope, and the authorizer records the machine.
vi.mock('../command-dispatch.js', async (original) => ({
  ...(await original<typeof import('../command-dispatch.js')>()),
  dispatchCommand: () =>
    Promise.resolve({
      result: { success: true, exitCode: 0, durationMs: 1 },
      stdout: '{"success":true,"data":{}}',
      stderr: '',
    }),
}));

import type { ServeDeps } from '../deps.js';
import {
  createMachineKeyFile,
  MACHINE_KEY_MISMATCH,
  readMachineKeyFile,
  startMachineKeyRun,
} from '../machine-key.js';
import { devExecutorIdentity, type SessionPrincipal } from '../sessions.js';
import {
  type HeartbeatAnswer,
  INTERVAL_MS,
  registerUnattendedRoute,
  UNATTENDED_SLICE_GONE,
  UNATTENDED_SLICE_MISMATCH,
  UNATTENDED_WINDOW_ATTACHED,
  UNATTENDED_WINDOW_NOT_OPEN,
  type UnattendedRun,
  UnattendedWindows,
  type WindowWork,
} from '../unattended.js';
import { AccountCallError, fetchSealedSlice } from '../unattended-account.js';
import { openSliceConfigs } from '../unattended-slice.js';
import { createExecutorHolds, sliceWork } from '../unattended-work.js';
import {
  ACCOUNT,
  fakeSliceAccount,
  ORG_ID,
  type SliceStore,
  sliceStore,
  TEAM_CONFIG,
  x25519,
} from './unattended-slice-fixture.js';

const MIN = 60_000;
const HOUR = 60 * MIN;

const ALICE: SessionPrincipal = {
  orgId: ORG_ID,
  teamId: 'team-1',
  userId: 'user-alice',
  userEmail: 'alice@example.com',
  orgRole: 'admin',
};

function clock(start = Date.now()) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
  };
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

interface WindowCase {
  /** The key the slice is sealed to; this executor's encryption key by default. */
  recipientSpki?: string;
  sealedKind?: 'window' | 'routine' | 'machine-key';
  servedKind?: 'window' | 'routine' | 'machine-key';
  /** The slice's expiry, from the clock's start. */
  expiresIn?: number;
  beat?: (t: number) => Promise<HeartbeatAnswer>;
}

async function windowApp(spec: WindowCase = {}) {
  const c = clock();
  const identity = await devExecutorIdentity();
  const store: SliceStore = await sliceStore();
  const expiresAt = c.now() + (spec.expiresIn ?? 6 * HOUR);
  const { sealed } = await store.seal({
    recipientSpki: spec.recipientSpki ?? identity.encryptionKey.publicKeySpki,
    kind: spec.sealedKind ?? 'window',
    expiresAt,
    machines: ['m1'],
  });
  const account = fakeSliceAccount({
    store,
    slices: {
      'slice-1': {
        id: 'slice-1',
        kind: spec.servedKind ?? 'window',
        sealed,
        expiresAt,
        recipientFingerprint: '0'.repeat(64),
        configIds: [TEAM_CONFIG],
      },
    },
  });
  const options = { accountUrl: ACCOUNT, executorToken: 'exec', fetchImpl: account.fetch };
  const authorized: (string | undefined)[] = [];
  const deps = {
    mode: 'container',
    executor: { execute: () => Promise.reject(new Error('the dispatch is scripted')) },
    authorize: (args: { machineName?: string }) => {
      authorized.push(args.machineName);
    },
  } as unknown as ServeDeps;
  const runs: UnattendedRun[] = [];
  const heartbeatFor = vi.fn(
    (_windowId: string) => () => (spec.beat ?? ((t) => Promise.resolve(answer(t))))(c.now())
  );
  const windows = new UnattendedWindows({
    identity: devExecutorIdentity,
    fetchSlice: (sliceId) => fetchSealedSlice(options, sliceId),
    heartbeatFor,
    workFor: (principal, sliceId) =>
      sliceWork(deps, principal, (payload) => openSliceConfigs(options, sliceId, payload)),
    holds: createExecutorHolds(() => undefined),
    start: (run) => {
      runs.push(run);
      return () => run.end();
    },
    now: c.now,
  });
  const verify = vi.fn(() => Promise.resolve(ALICE));
  const app = new Hono();
  registerUnattendedRoute(app, { auth: { verify }, unattended: windows } as unknown as ServeDeps);
  const attach = (body: Record<string, unknown> = {}) =>
    app.request(PROXY_ROUTES.unattendedWindow, {
      method: 'POST',
      headers: { authorization: 'Bearer alice', 'content-type': 'application/json' },
      body: JSON.stringify({
        windowId: 'w-1',
        sliceId: 'slice-1',
        expiresAt,
        checkIntervalMs: HOUR,
        ...body,
      }),
    });
  return { c, attach, windows, runs, heartbeatFor, account, authorized, expiresAt };
}

const codeOf = async (res: Response) => ((await res.json()) as { code?: string }).code;

describe('POST /v1/unattended/window', () => {
  it('opens a slice sealed to this executor and checks only its machines (control)', async () => {
    const h = await windowApp();
    const res = await h.attach();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { windowId: string; runUntil: string };
    expect(body.windowId).toBe('w-1');
    expect(Date.parse(body.runUntil)).toBe(h.expiresAt);
    expect(h.heartbeatFor).toHaveBeenCalledWith('w-1');
    expect(h.account.calls).toEqual(['/portal/executor-slices/slice-1/sealed']);
    expect(h.windows.running()).toBe(1);
    expect(h.runs[0]?.hasKey()).toBe(true);

    await h.runs[0]?.tick();
    expect(h.account.calls).toContain('/portal/executor-slices/slice-1/configs');
    // The team config holds m1 and m2; the slice was approved for m1, so only m1 is read.
    expect(new Set(h.authorized)).toEqual(new Set(['m1']));

    const again = await h.attach();
    expect(again.status).toBe(409);
    expect(await codeOf(again)).toBe(UNATTENDED_WINDOW_ATTACHED);
  });

  it('refuses a slice sealed to another key', async () => {
    const h = await windowApp({ recipientSpki: (await x25519()).publicKeySpki });
    const res = await h.attach();
    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe('UNATTENDED_SLICE_WRONG_BINDING');
    expect(h.windows.running()).toBe(0);
  });

  it('refuses an expired slice', async () => {
    const h = await windowApp({ expiresIn: -MIN });
    const res = await h.attach();
    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe('UNATTENDED_SLICE_EXPIRED');
    expect(h.windows.running()).toBe(0);
  });

  it('refuses a slice the account serves as another kind, and one sealed as another kind', async () => {
    const served = await windowApp({ servedKind: 'routine' });
    const res = await served.attach();
    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe(UNATTENDED_SLICE_MISMATCH);

    const sealedAs = await windowApp({ sealedKind: 'routine' });
    const other = await sealedAs.attach();
    expect(other.status).toBe(409);
    expect(await codeOf(other)).toBe('UNATTENDED_SLICE_WRONG_BINDING');
    expect(sealedAs.windows.running()).toBe(0);
  });

  it("refuses an expiry that differs from the relay's", async () => {
    const h = await windowApp();
    const res = await h.attach({ expiresAt: h.expiresAt + HOUR });
    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe(UNATTENDED_SLICE_MISMATCH);
    expect(h.windows.running()).toBe(0);
  });

  it('refuses a slice the account answers 410 for', async () => {
    const h = await windowApp();
    h.account.gone.add('slice-1');
    const res = await h.attach();
    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe(UNATTENDED_SLICE_GONE);
  });

  it('drops the payload at the slice expiry', async () => {
    const h = await windowApp({ expiresIn: 3 * HOUR });
    expect((await h.attach()).status).toBe(200);
    const run = h.runs[0] as UnattendedRun;
    await run.tick();
    h.c.advance(3 * HOUR);
    await run.tick();
    expect(run.hasKey()).toBe(false);
    expect(h.windows.running()).toBe(0);
  });

  it('drops the payload when the account answers 410 for the slice', async () => {
    const h = await windowApp();
    expect((await h.attach()).status).toBe(200);
    const run = h.runs[0] as UnattendedRun;
    await run.tick();
    expect(run.hasKey()).toBe(true);
    h.account.gone.add('slice-1');
    h.c.advance(HOUR);
    await run.tick();
    expect(run.hasKey()).toBe(false);
    expect(run.state()).toBe('finished');
  });

  it('refuses a window the account does not answer as open, before the slice is fetched', async () => {
    const h = await windowApp({
      beat: (t) => Promise.resolve(answer(t, { state: 'stopped', dropKey: true })),
    });
    const res = await h.attach();
    expect(res.status).toBe(409);
    expect(await codeOf(res)).toBe(UNATTENDED_WINDOW_NOT_OPEN);
    expect(h.account.calls).toEqual([]);
  });

  it('relays an executor id the window was not opened for as the account refusal', async () => {
    const h = await windowApp({
      beat: () =>
        Promise.reject(
          new AccountCallError('heartbeat answered 403', 403, 'UNATTENDED_EXECUTOR_MISMATCH')
        ),
    });
    const res = await h.attach();
    expect(res.status).toBe(403);
    expect(await codeOf(res)).toBe('UNATTENDED_EXECUTOR_MISMATCH');
  });

  it('refuses a malformed body', async () => {
    const h = await windowApp();
    expect((await h.attach({ sessionId: 's' })).status).toBe(400);
    expect((await h.attach({ expiresAt: 'soon' })).status).toBe(400);
  });

  it('runs no checks for the off interval', async () => {
    expect(INTERVAL_MS.off).toBe(Number.POSITIVE_INFINITY);
    const h = await windowApp();
    expect((await h.attach({ checkIntervalMs: null })).status).toBe(200);
    await h.runs[0]?.tick();
    expect(h.authorized).toEqual([]);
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

  async function machineKeyWorld(sealTo: 'own' | 'other', publicKey: 'own' | 'other' = 'own') {
    dir = await mkdtemp(join(tmpdir(), 'rdc-machine-key-'));
    const { file } = await createMachineKeyFile(join(dir, 'a.json'));
    const other = await createMachineKeyFile(join(dir, 'b.json'));
    const store = await sliceStore();
    const expiresAt = Date.now() + 24 * HOUR;
    const { sealed } = await store.seal({
      sliceId: 'slice-mk',
      kind: 'machine-key',
      recipientSpki: sealTo === 'own' ? file.publicKey : other.file.publicKey,
      expiresAt,
    });
    const account = fakeSliceAccount({
      store,
      machineKeys: {
        'mk-1': {
          id: 'mk-1',
          publicKey: publicKey === 'own' ? file.publicKey : other.file.publicKey,
          slice: { id: 'slice-mk', sealed, expiresAt, configIds: [TEAM_CONFIG] },
        },
      },
    });
    return { file, account };
  }

  it('opens its slice with the key file, runs, and ends on a revoke (410)', async () => {
    const { file, account } = await machineKeyWorld('own');
    const runChecks = vi.fn(() => Promise.resolve([]));
    const onEnd = vi.fn();
    const c = clock();
    const { run } = await startMachineKeyRun({
      now: c.now,
      account: { accountUrl: ACCOUNT, executorToken: 'exec', fetchImpl: account.fetch },
      keyId: 'mk-1',
      orgId: ORG_ID,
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
    expect((runChecks.mock.calls[0] as unknown[])[0]).toMatchObject({
      sliceId: 'slice-mk',
      kind: 'machine-key',
      scope: { machines: ['m1'] },
    });

    account.gone.add('mk-1');
    c.advance(HOUR);
    await run.tick();
    expect(runChecks).toHaveBeenCalledTimes(1);
    expect(run.hasKey()).toBe(false);
    expect(run.state()).toBe('finished');
    expect(onEnd).toHaveBeenCalledWith('revoked');
  });

  it('refuses a slice sealed to another key', async () => {
    const { file, account } = await machineKeyWorld('other');
    await expect(
      startMachineKeyRun({
        account: { accountUrl: ACCOUNT, executorToken: 'exec', fetchImpl: account.fetch },
        keyId: 'mk-1',
        orgId: ORG_ID,
        file,
        checkIntervalMs: HOUR,
        work: idleWork(),
        holds: createExecutorHolds(() => undefined),
        onEnd: () => undefined,
        start: () => () => Promise.resolve(),
      })
    ).rejects.toMatchObject({ code: 'UNATTENDED_SLICE_WRONG_BINDING' });
  });

  it('refuses a machine key made for another public key', async () => {
    const { file, account } = await machineKeyWorld('own', 'other');
    await expect(
      startMachineKeyRun({
        account: { accountUrl: ACCOUNT, executorToken: 'exec', fetchImpl: account.fetch },
        keyId: 'mk-1',
        orgId: ORG_ID,
        file,
        checkIntervalMs: HOUR,
        work: idleWork(),
        holds: createExecutorHolds(() => undefined),
        onEnd: () => undefined,
        start: () => () => Promise.resolve(),
      })
    ).rejects.toMatchObject({ code: MACHINE_KEY_MISMATCH });
  });
});
