/**
 * The executor side of an unattended window and of a permanent machine key (PLAN-ai-security-fixes-mobile Design
 * C1-C2, C4, C5; box UW2).
 *
 * A window keeps the org CEK in this process's memory, never on disk, from the moment the team admin's browser grants
 * it until the window ends. While it runs, the controller:
 *
 * - posts a heartbeat to the account server every {@link HEARTBEAT_INTERVAL_MS} and acts on the state it answers;
 * - runs the team's checks on the team interval and applies only `auto-safe` fixes. Every other fix class, and every
 *   call that can lose data, is held: it waits as a question for a team admin. A data-loss hold is
 *   `AI_HOLD_DATA_LOSS`, which no window, allowance or grant clears, so it outlives the window and is never dropped by
 *   it;
 * - at the window's end (`stopNewWork`) starts no new check or fix and lets the running task finish; when the server
 *   says `dropKey` (closed by remove, Stop or the 2-hour cap, or marked stopped) or the cap instant passes, it drops
 *   the CEK and removes the container, or finishes the task first when the opener chose continue and it is still
 *   inside the cap.
 *
 * A permanent machine key runs the same check loop and the same admission with no window: the CEK is unwrapped from
 * the owner-sealed copy the account server serves ({@link openMachineKeyCopy}), and only a revoke (410) or the
 * process ending drops it.
 */

import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { getCommand } from '@rediacc/shared/cli-contract';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  type CekHandoffBlob,
  cekHandoffDecrypt,
  fromBase64,
  importAesKey,
  toBase64,
} from '@rediacc/shared/config-crypto';
import { type AgenticFinding, collectBabysitFindings } from '@rediacc/shared/findings';
import { getConfigDir } from '@rediacc/shared/paths';
import type { Hono } from 'hono';
import { z } from 'zod';
import { AI_HOLD_DATA_LOSS } from '../ai/autonomy.js';
import { commandProducers } from '../babysit/collect.js';
import { deadlineFetch } from './account-fetch.js';
import { AuthError } from './auth.js';
import { dispatchCommand, prepareCommand } from './command-dispatch.js';
import type { ServeDeps } from './deps.js';
import { statusFor } from './error-status.js';
import type { SessionPrincipal, SessionStore } from './sessions.js';

/** The account server's heartbeat cadence for a window (Design C3). */
export const HEARTBEAT_INTERVAL_MS = 2 * 60_000;

/** The hold a fix outside the auto-safe class takes in an unattended run: a team admin answers it. */
export const UNATTENDED_HOLD_NOT_AUTO_SAFE = 'UNATTENDED_HOLD_NOT_AUTO_SAFE';
/** The hold every call takes once the window has reached its end: no new work starts. */
export const UNATTENDED_HOLD_WINDOW_ENDED = 'UNATTENDED_HOLD_WINDOW_ENDED';

/** What the account server's heartbeat answers (account `UnattendedWindowService.heartbeat`). */
export interface HeartbeatAnswer {
  state: 'open' | 'ending' | 'stopped' | 'closed';
  endChoice: 'continue' | 'remove' | null;
  endsAt: string;
  removeBy: string;
  stopNewWork: boolean;
  dropKey: boolean;
}

/** A fix the checks want to run, or a call the agent wants to make, as the admission reads it. */
export interface UnattendedCall {
  /** The finding the call fixes; its table fix class is the autonomy contract. */
  finding: Pick<AgenticFinding, 'code' | 'subject' | 'fix'>;
  /** The call's data loss: anything but `none` is an `AI_HOLD_DATA_LOSS`. */
  dataLoss?: 'none' | 'possible' | 'certain' | string;
  /** The machine the finding was read on; the fix runs there. */
  machine?: string;
}

export type Admission = { run: true } | { run: false; code: string; reason: string };

/**
 * The admission of one call in an unattended run. Only an `auto-safe` fix with no data loss runs; a data-loss call is
 * `AI_HOLD_DATA_LOSS` whatever its class; anything else waits for a team admin; and after the window's end nothing
 * new runs.
 */
export function admitUnattended(call: UnattendedCall, stopNewWork = false): Admission {
  const loss = call.dataLoss ?? 'none';
  if (loss !== 'none') {
    return {
      run: false,
      code: AI_HOLD_DATA_LOSS,
      reason: `${call.finding.code} can lose data (${loss}); it waits for its own data-loss question to be answered by a team admin, which no unattended run clears.`,
    };
  }
  if (stopNewWork) {
    return {
      run: false,
      code: UNATTENDED_HOLD_WINDOW_ENDED,
      reason: 'The unattended window has ended; no new fix starts.',
    };
  }
  if (call.finding.fix?.class !== 'auto-safe') {
    return {
      run: false,
      code: UNATTENDED_HOLD_NOT_AUTO_SAFE,
      reason: `${call.finding.code} has no auto-safe fix (${call.finding.fix?.class ?? 'no fix'}); it waits for a team admin.`,
    };
  }
  return { run: true };
}

/** Holds outlive the window: the store belongs to the executor, not to the controller. */
export interface HoldStore {
  hold(entry: { code: string; reason: string; finding: string; subject: string }): Promise<void>;
}

export interface UnattendedDeps {
  /** POST /portal/unattended/windows/:id/heartbeat with the executor id; absent for a machine key. */
  heartbeat?: () => Promise<HeartbeatAnswer>;
  /** The team's checks: health, backup and forensics findings with their table fixes. */
  runChecks: (cek: CryptoKey) => Promise<UnattendedCall[]>;
  /** Run one admitted auto-safe fix. */
  applyFix: (call: UnattendedCall, cek: CryptoKey) => Promise<void>;
  holds: HoldStore;
  /** Whether a task (a fix run) is still in flight; continue waits for it within the cap. */
  taskRunning: () => boolean;
  /** Remove this executor's container at the end of the window. */
  removeContainer: () => Promise<void>;
  now?: () => number;
}

export type UnattendedPhase = 'running' | 'ending' | 'finished';

export interface UnattendedOptions {
  /** `window` posts heartbeats and ends; `machine-key` runs until revoked or stopped. */
  mode: 'window' | 'machine-key';
  cek: CryptoKey;
  /** The team check interval in milliseconds. */
  checkIntervalMs: number;
  deps: UnattendedDeps;
}

/**
 * One unattended run. `tick()` is called by a timer (or by a test) and does at most one heartbeat and one check pass;
 * {@link UnattendedRun.end} drops the key and removes the container.
 */
export class UnattendedRun {
  private cek: CryptoKey | null;
  private phase: UnattendedPhase = 'running';
  private lastCheckAt = Number.NEGATIVE_INFINITY;
  private lastBeatAt = Number.NEGATIVE_INFINITY;
  private removeBy: number | null = null;
  private endChoice: HeartbeatAnswer['endChoice'] = null;
  private readonly now: () => number;

  constructor(private readonly options: UnattendedOptions) {
    this.cek = options.cek;
    this.now = options.deps.now ?? Date.now;
  }

  /** Whether the CEK is still held. */
  hasKey(): boolean {
    return this.cek !== null;
  }

  state(): UnattendedPhase {
    return this.phase;
  }

  /** One step: the heartbeat when due, the end handling, then a check pass when due and allowed. */
  async tick(): Promise<void> {
    if (this.phase === 'finished') return;
    const t = this.now();
    if (this.options.mode === 'window' && !(await this.windowStep(t))) return;
    if (t - this.lastCheckAt >= this.options.checkIntervalMs) {
      this.lastCheckAt = t;
      await this.checkPass();
    }
  }

  /** The window's heartbeat and end handling; false when the tick must not run checks. */
  private async windowStep(t: number): Promise<boolean> {
    const heartbeat = this.options.deps.heartbeat;
    if (heartbeat && t - this.lastBeatAt >= HEARTBEAT_INTERVAL_MS) {
      this.lastBeatAt = t;
      const answer = await heartbeat();
      this.removeBy = Date.parse(answer.removeBy);
      this.endChoice = answer.endChoice;
      if (answer.dropKey) {
        await this.end();
        return false;
      }
      if (answer.stopNewWork) this.phase = 'ending';
    }
    if (this.phase !== 'ending') return true;
    await this.maybeFinish(t);
    return false;
  }

  /** At the end: remove now, or let the running task finish under continue while inside the cap. */
  private async maybeFinish(t: number): Promise<void> {
    const pastCap = this.removeBy !== null && t >= this.removeBy;
    const waiting = this.endChoice !== 'remove' && this.options.deps.taskRunning();
    if (pastCap || !waiting) await this.end();
  }

  private async checkPass(): Promise<void> {
    const cek = this.cek;
    if (!cek) return;
    for (const call of await this.options.deps.runChecks(cek)) {
      const admission = admitUnattended(call, this.phase !== 'running');
      if (admission.run) {
        await this.options.deps.applyFix(call, cek);
        continue;
      }
      await this.options.deps.holds.hold({
        code: admission.code,
        reason: admission.reason,
        finding: call.finding.code,
        subject: call.finding.subject,
      });
    }
  }

  /** Drop the CEK and remove the container. Holds stay in the store. Idempotent. */
  async end(): Promise<void> {
    if (this.phase === 'finished') return;
    this.phase = 'finished';
    this.cek = null;
    await this.options.deps.removeContainer();
  }
}

/** Start a run on a timer; returns a stop function that ends the run. */
export function startUnattendedRun(
  run: UnattendedRun,
  everyMs = 30_000,
  timers: { setInterval: typeof setInterval; clearInterval: typeof clearInterval } = {
    setInterval,
    clearInterval,
  }
): () => Promise<void> {
  let busy = false;
  const handle = timers.setInterval(() => {
    if (busy) return;
    busy = true;
    run
      .tick()
      .catch(() => undefined)
      .finally(() => {
        busy = false;
        if (run.state() === 'finished') timers.clearInterval(handle);
      });
  }, everyMs);
  return async () => {
    timers.clearInterval(handle);
    await run.end();
  };
}

/** The machine key's sealed copy as `GET /portal/unattended/machine-keys/:id/sealed` serves it. */
export interface SealedMachineKey {
  id: string;
  publicKey: string;
  wrappedCek: CekHandoffBlob;
}

/** Unwrap the owner-sealed CEK copy with the machine's X25519 private key; the raw bytes are zeroed after import. */
export async function openMachineKeyCopy(
  sealed: SealedMachineKey,
  machinePrivateKey: CryptoKey
): Promise<CryptoKey> {
  const raw = await cekHandoffDecrypt(sealed.wrappedCek, machinePrivateKey);
  try {
    return await importAesKey(raw);
  } finally {
    raw.fill(0);
  }
}

// ─── rdc serve: the window route and the window's work ─────────────────────

/** The team check intervals (account `TEAM_CHECK_INTERVALS`); `off` runs no checks, only the heartbeat. */
export const UNATTENDED_INTERVALS = ['off', '15m', '30m', '1h', '4h'] as const;
export type UnattendedInterval = (typeof UNATTENDED_INTERVALS)[number];

const MIN_MS = 60_000;
export const INTERVAL_MS: Readonly<Record<UnattendedInterval, number>> = {
  off: Number.POSITIVE_INFINITY,
  '15m': 15 * MIN_MS,
  '30m': 30 * MIN_MS,
  '1h': 60 * MIN_MS,
  '4h': 240 * MIN_MS,
};

/** The window is not open (ending, stopped, closed) or answers `dropKey`: nothing attaches to it. */
export const UNATTENDED_WINDOW_NOT_OPEN = 'UNATTENDED_WINDOW_NOT_OPEN';
/** The window already runs on this executor. */
export const UNATTENDED_WINDOW_ATTACHED = 'UNATTENDED_WINDOW_ATTACHED';

/** The body the account relays to `POST /v1/unattended/window`. */
export const AttachWindowSchema = z.strictObject({
  sessionId: z.string().min(1).max(128),
  windowId: z.string().regex(/^[A-Za-z0-9-]{1,64}$/),
  interval: z.enum(UNATTENDED_INTERVALS),
});
export interface AttachWindowInput {
  sessionId: string;
  windowId: string;
  interval: UnattendedInterval;
}

/** A refused attach (409), with its code. */
export class UnattendedRefused extends Error {
  constructor(
    message: string,
    readonly code: string
  ) {
    super(message);
    this.name = 'UnattendedRefused';
  }
}

/** What a window does on each pass: the team's checks, an admitted fix, and whether a fix is still running. */
export interface WindowWork {
  runChecks: UnattendedDeps['runChecks'];
  applyFix: UnattendedDeps['applyFix'];
  taskRunning: UnattendedDeps['taskRunning'];
}

export interface UnattendedWindowsOptions {
  sessions: SessionStore;
  /** The heartbeat of one window, posted with this executor's id. */
  heartbeatFor: (windowId: string) => () => Promise<HeartbeatAnswer>;
  /** The checks and fixes of a window, run as its opener under the held session. */
  workFor: (principal: SessionPrincipal, sessionId: string) => WindowWork;
  /** The executor's hold store: holds outlive every window. */
  holds: HoldStore;
  /** Starts a run's timer; {@link startUnattendedRun} by default. */
  start?: (run: UnattendedRun) => () => Promise<void>;
  now?: () => number;
}

interface LiveWindow {
  run: UnattendedRun;
  stop: () => Promise<void>;
  sessionId: string;
}

/**
 * The windows this executor runs. An attach takes a session the window's opener granted in this process, asks the
 * account for the window's state (the heartbeat, which also proves the window was opened for this executor), holds
 * the session for the window (sessions.ts `holdForWindow`: the idle TTL and the 8-hour cap stop applying, 24 hours at
 * most), and starts the run. When the run ends the session is closed, so the CEK leaves memory with it; in the
 * container tier the container then goes idle and the proxy's alarm stops it, which is how the container is removed.
 */
export class UnattendedWindows {
  private readonly live = new Map<string, LiveWindow>();
  private readonly now: () => number;

  constructor(private readonly options: UnattendedWindowsOptions) {
    this.now = options.now ?? Date.now;
  }

  /** The windows running now; the proxy's alarm counts them as busy, so an idle container is not stopped mid-window. */
  running(): number {
    for (const [id, w] of this.live) if (w.run.state() === 'finished') this.live.delete(id);
    return this.live.size;
  }

  async attach(
    principal: SessionPrincipal,
    input: AttachWindowInput
  ): Promise<{ windowId: string; endsAt: string; sessionUntil: string }> {
    const { sessions } = this.options;
    // Ownership first: a session another user opened is refused as unknown, before the account is asked anything.
    sessions.sessionForExec(principal, input.sessionId);
    const cek = sessions.requireCek(input.sessionId);
    this.running();
    if (this.live.has(input.windowId)) {
      throw new UnattendedRefused(
        'This window already runs on this executor.',
        UNATTENDED_WINDOW_ATTACHED
      );
    }
    const heartbeat = this.options.heartbeatFor(input.windowId);
    const answer = await heartbeat();
    if (answer.dropKey || answer.state !== 'open' || answer.stopNewWork) {
      throw new UnattendedRefused(
        `The window is ${answer.state}; only an open window takes a key.`,
        UNATTENDED_WINDOW_NOT_OPEN
      );
    }
    const until = sessions.holdForWindow(input.sessionId, principal, Date.parse(answer.removeBy));
    const sessionId = input.sessionId;
    const run = new UnattendedRun({
      mode: 'window',
      cek,
      checkIntervalMs: INTERVAL_MS[input.interval],
      deps: {
        ...this.options.workFor(principal, sessionId),
        heartbeat,
        holds: this.options.holds,
        removeContainer: () => {
          sessions.close(sessionId);
          this.live.delete(input.windowId);
          return Promise.resolve();
        },
        now: this.now,
      },
    });
    const stop = (this.options.start ?? startUnattendedRun)(run);
    this.live.set(input.windowId, { run, stop, sessionId });
    return {
      windowId: input.windowId,
      endsAt: answer.endsAt,
      sessionUntil: new Date(until).toISOString(),
    };
  }

  /** End every run: the keys are dropped and the sessions closed (process shutdown). */
  async stopAll(): Promise<void> {
    const all = [...this.live.values()];
    this.live.clear();
    await Promise.all(all.map((w) => w.stop()));
  }
}

const heartbeatAnswerSchema = z.object({
  state: z.enum(['open', 'ending', 'stopped', 'closed']),
  endChoice: z.enum(['continue', 'remove']).nullable(),
  endsAt: z.string(),
  removeBy: z.string(),
  stopNewWork: z.boolean(),
  dropKey: z.boolean(),
});

/** Account calls of the executor's own token: the window heartbeat and the machine key's sealed copy. */
export interface ExecutorAccountOptions {
  accountUrl: string;
  /** The executor's own token; carries proxy:exec. */
  executorToken: string;
  fetchImpl?: typeof fetch;
}

async function accountJson(
  options: ExecutorAccountOptions,
  path: string,
  init: RequestInit
): Promise<unknown> {
  const doFetch = deadlineFetch(options.fetchImpl ?? globalThis.fetch);
  const response = await doFetch(`${options.accountUrl.replace(/\/+$/, '')}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${options.executorToken}`,
      'content-type': 'application/json',
    },
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const code = (body as { code?: unknown } | null)?.code;
    const error = (body as { error?: unknown } | null)?.error;
    throw new AccountCallError(
      `${path} answered ${response.status}${typeof error === 'string' ? `: ${error}` : ''}`,
      response.status,
      typeof code === 'string' ? code : undefined
    );
  }
  return body;
}

/** An account call that answered a refusal; `status` 410 is a revoked machine key. */
export class AccountCallError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string
  ) {
    super(message);
    this.name = 'AccountCallError';
  }
}

/** `POST /portal/unattended/windows/:id/heartbeat` with this executor's id (account box UW1). */
export function createWindowHeartbeat(
  options: ExecutorAccountOptions & { executorId: () => Promise<string> }
): (windowId: string) => () => Promise<HeartbeatAnswer> {
  return (windowId) => async () => {
    const body = await accountJson(
      options,
      `/account/api/v1/portal/unattended/windows/${encodeURIComponent(windowId)}/heartbeat`,
      { method: 'POST', body: JSON.stringify({ executorId: await options.executorId() }) }
    );
    return heartbeatAnswerSchema.parse(body);
  };
}

/** The machine `subject` prefix the babysit collector writes (`<machine>: <subject>`). */
function machineOf(finding: Pick<AgenticFinding, 'subject'>): string | undefined {
  const at = finding.subject.indexOf(': ');
  return at > 0 ? finding.subject.slice(0, at) : undefined;
}

function envelopeData(stdout: string): unknown {
  try {
    const parsed = JSON.parse(stdout.trim()) as { data?: unknown };
    return parsed && typeof parsed === 'object' ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The window's work inside `rdc serve`: the babysitter's reads (`machine health`, `machine status --containers`) of
 * every machine of the opener's config, mapped to findings through the one `FINDING_TABLE`, and an admitted fix as
 * `machine repair <machine> --code <code>` (auto-safe fixes only; never `--with-backup`). Every command is
 * authorized as the opener, against the config the held session opens, exactly as `/v1/command` authorizes it; a
 * fix is audited as started before it runs and refused when that record cannot be delivered.
 */
export function serveWindowWork(
  deps: ServeDeps,
  principal: SessionPrincipal,
  sessionId: string
): WindowWork {
  let inFlight = 0;

  const run = async (pathKey: string, machine: string, params: Record<string, unknown>) => {
    const entry = getCommand(pathKey);
    const positional = entry?.positionals[0]?.name;
    if (!entry || !positional) throw new Error(`rdc ${pathKey} takes no machine positional`);
    const config = await deps.loadConfig(principal, sessionId);
    deps.authorize({ principal, commandPath: pathKey, config, machineName: machine });
    const prepared = prepareCommand(pathKey, params, { [positional]: machine });
    return dispatchCommand({
      prepared,
      executor: deps.executor,
      onEvent: () => undefined,
      ...(deps.mode === 'container' ? { config } : {}),
      ...(principal.tokenId ? { principalTokenId: principal.tokenId } : {}),
    });
  };

  return {
    runChecks: async () => {
      const config = await deps.loadConfig(principal, sessionId);
      const machines = Object.keys(config.resources?.machines ?? {});
      const collection = await collectBabysitFindings(
        commandProducers({
          machines: () => Promise.resolve(machines),
          read: async (pathKey, machine, params) => {
            const outcome = await run(pathKey, machine, params);
            const data = envelopeData(outcome.stdout);
            if (data === undefined || data === null) {
              throw new Error(outcome.result.error ?? `rdc ${pathKey} ${machine} printed no data`);
            }
            return data;
          },
        })
      );
      return collection.findings.map((finding) => ({
        finding,
        dataLoss: 'none',
        ...(machineOf(finding) ? { machine: machineOf(finding) } : {}),
      }));
    },
    applyFix: async (call) => {
      const machine = call.machine ?? machineOf(call.finding);
      if (!machine) throw new Error(`${call.finding.code} names no machine to fix on`);
      const params = { code: call.finding.code };
      const base = {
        principal,
        commandPath: 'machine repair',
        machineName: machine,
        params,
        destructive: false,
      };
      inFlight += 1;
      try {
        await deps.audit?.({
          ...base,
          success: true,
          exitCode: 0,
          durationMs: 0,
          outcome: 'started',
        });
        const outcome = await run('machine repair', machine, params);
        await deps
          .audit?.({
            ...base,
            success: outcome.result.success,
            exitCode: outcome.result.exitCode,
            durationMs: outcome.result.durationMs,
            outcome: outcome.result.success ? 'succeeded' : 'failed',
            ...(outcome.functionName ? { functionName: outcome.functionName } : {}),
          })
          .catch(() => undefined);
      } finally {
        inFlight -= 1;
      }
    },
    taskRunning: () => inFlight > 0,
  };
}

/** One held call, as the executor keeps it. */
export interface HeldCall {
  code: string;
  reason: string;
  finding: string;
  subject: string;
  at: string;
}

/**
 * The executor's hold store: every call an unattended run held, kept for the life of the process (holds outlive the
 * window that raised them), the newest {@link HOLDS_KEPT} of them, each also reported through `report`.
 */
export const HOLDS_KEPT = 500;
export function createExecutorHolds(
  report: (held: HeldCall) => void,
  now: () => number = Date.now
): HoldStore & { list: () => readonly HeldCall[] } {
  const held: HeldCall[] = [];
  return {
    hold: (entry) => {
      const item = { ...entry, at: new Date(now()).toISOString() };
      held.push(item);
      if (held.length > HOLDS_KEPT) held.shift();
      report(item);
      return Promise.resolve();
    },
    list: () => held,
  };
}

function bearerOf(header: string | undefined): string | undefined {
  return /^Bearer\s+(\S+)$/i.exec(header?.trim() ?? '')?.[1];
}

/**
 * `POST /v1/unattended/window`: the account relays an opened window and the session whose key it runs under. The
 * caller is the window's opener (a short-lived bearer the account minted for that user); registered only when the
 * executor runs windows (`deps.unattended`).
 */
export function registerUnattendedRoute(app: Hono, deps: ServeDeps): void {
  const windows = deps.unattended;
  if (!windows) return;
  app.post(PROXY_ROUTES.unattendedWindow, async (c) => {
    try {
      const token = bearerOf(c.req.header('authorization'));
      if (!token) throw new AuthError('This request carried no token.', 401);
      const principal = await deps.auth.verify(token);
      const parsed = AttachWindowSchema.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) {
        return c.json({ error: 'The window request is malformed.', code: 'INVALID_REQUEST' }, 400);
      }
      return c.json(await windows.attach(principal, parsed.data));
    } catch (error) {
      const { status, body } = attachRefusal(error);
      return c.json(body, status);
    }
  });
}

/** The status and body of a refused attach: an executor refusal, an account refusal, or the executor's usual map. */
function attachRefusal(error: unknown): {
  status: 400 | 401 | 403 | 404 | 409 | 500 | 502 | 503;
  body: { error: string; code?: string };
} {
  if (error instanceof UnattendedRefused) {
    return { status: 409, body: { error: error.message, code: error.code } };
  }
  if (error instanceof AccountCallError) {
    const status = error.status === 403 || error.status === 404 ? error.status : 502;
    return { status, body: { error: error.message, ...(error.code ? { code: error.code } : {}) } };
  }
  const { status, message, code } = statusFor(error);
  return { status, body: { error: message, ...(code ? { code } : {}) } };
}

// ─── The machine side of a permanent machine key (Design C5) ───────────────

/** The machine key file: the X25519 pair the owner's card seals the CEK to. Mode 0600, never the CEK itself. */
export interface MachineKeyFile {
  v: 1;
  /** base64 PKCS#8 of the X25519 private key. */
  privateKey: string;
  /** base64 SPKI of the public key; what the owner pastes into the Machine keys card. */
  publicKey: string;
  createdAt: string;
}

/** Where the machine key lives: `REDIACC_MACHINE_KEY_FILE`, else `<config dir>/machine-key.json`. */
export function machineKeyPath(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.REDIACC_MACHINE_KEY_FILE?.trim();
  return override ? override : join(getConfigDir(), 'machine-key.json');
}

/**
 * Create the machine's X25519 key pair and write it to `path` (mode 0600). An existing file is kept, never replaced:
 * a new pair would orphan the sealed copy the owner made for the old one. Answers the file and whether it was made.
 */
export async function createMachineKeyFile(
  path: string,
  now: () => Date = () => new Date()
): Promise<{ file: MachineKeyFile; created: boolean }> {
  const existing = await readMachineKeyFile(path).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  });
  if (existing) return { file: existing, created: false };
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const file: MachineKeyFile = {
    v: 1,
    privateKey: toBase64(pkcs8),
    publicKey: toBase64(spki),
    createdAt: now().toISOString(),
  };
  pkcs8.fill(0);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  // `wx`: a file another process wrote in between is never overwritten.
  await writeFile(path, `${JSON.stringify(file, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  await chmod(path, 0o600);
  return { file, created: true };
}

const machineKeyFileSchema = z.object({
  v: z.literal(1),
  privateKey: z.string().min(1),
  publicKey: z.string().min(1),
  createdAt: z.string(),
});

export async function readMachineKeyFile(path: string): Promise<MachineKeyFile> {
  return machineKeyFileSchema.parse(JSON.parse(await readFile(path, 'utf8')));
}

/** The private half of the machine key, non-extractable once imported. */
export function importMachinePrivateKey(file: MachineKeyFile): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'pkcs8',
    new Uint8Array(fromBase64(file.privateKey)),
    { name: 'X25519' },
    false,
    ['deriveBits']
  );
}

const sealedSchema = z.object({
  id: z.string(),
  publicKey: z.string(),
  wrappedCek: z.object({
    v: z.number(),
    eph: z.string(),
    salt: z.string(),
    iv: z.string(),
    ct: z.string(),
  }),
});

/** `GET /portal/unattended/machine-keys/:id/sealed` with the executor's token; a revoked key throws a 410. */
export async function fetchSealedMachineKey(
  options: ExecutorAccountOptions,
  keyId: string
): Promise<SealedMachineKey> {
  const body = await accountJson(
    options,
    `/account/api/v1/portal/unattended/machine-keys/${encodeURIComponent(keyId)}/sealed`,
    { method: 'GET' }
  );
  return sealedSchema.parse(body) as SealedMachineKey;
}

/** The machine key's sealed copy is not for this machine: its public key differs from the one in the key file. */
export const MACHINE_KEY_MISMATCH = 'MACHINE_KEY_MISMATCH';

export interface MachineKeyRunInput {
  account: ExecutorAccountOptions;
  keyId: string;
  file: MachineKeyFile;
  checkIntervalMs: number;
  work: WindowWork;
  holds: HoldStore;
  /** Called once when the run ends: a revoke (410) or a stop. */
  onEnd: (reason: 'revoked' | 'stopped') => void;
  start?: (run: UnattendedRun) => () => Promise<void>;
  now?: () => number;
}

/**
 * The machine-key loop: read the owner-sealed copy, open it with the machine's private key
 * ({@link openMachineKeyCopy}), and run the same check loop and admission as a window with no window. Each check
 * pass reads the copy again first, which stamps its last use on the account and is how a revoke reaches the
 * machine: a 410 ends the run and drops the CEK.
 */
export async function startMachineKeyRun(
  input: MachineKeyRunInput
): Promise<{ run: UnattendedRun; stop: () => Promise<void> }> {
  const sealed = await fetchSealedMachineKey(input.account, input.keyId);
  if (sealed.publicKey.replace(/\s+/g, '') !== input.file.publicKey) {
    throw new UnattendedRefused(
      `Machine key ${input.keyId} was sealed to another public key than this machine's (${input.file.publicKey.slice(0, 16)}...).`,
      MACHINE_KEY_MISMATCH
    );
  }
  const cek = await openMachineKeyCopy(sealed, await importMachinePrivateKey(input.file));
  let reason: 'revoked' | 'stopped' = 'stopped';
  let ended = false;
  const run: UnattendedRun = new UnattendedRun({
    mode: 'machine-key',
    cek,
    checkIntervalMs: input.checkIntervalMs,
    deps: {
      runChecks: async (key) => {
        try {
          await fetchSealedMachineKey(input.account, input.keyId);
        } catch (error) {
          if (error instanceof AccountCallError && error.status === 410) {
            reason = 'revoked';
            await run.end();
            return [];
          }
          throw error;
        }
        return input.work.runChecks(key);
      },
      applyFix: input.work.applyFix,
      taskRunning: input.work.taskRunning,
      holds: input.holds,
      removeContainer: () => {
        if (!ended) {
          ended = true;
          input.onEnd(reason);
        }
        return Promise.resolve();
      },
      ...(input.now ? { now: input.now } : {}),
    },
  });
  const stop = (input.start ?? startUnattendedRun)(run);
  return { run, stop };
}
