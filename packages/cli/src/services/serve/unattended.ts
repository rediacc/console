/**
 * The executor side of an unattended window and of a permanent machine key (PLAN-ai-security-fixes-mobile Design
 * C1-C2, C4, C5; PLAN-config-unlock-security Design E6-E7, box E12 clause 2).
 *
 * Unattended work runs only on a slice a user approved and sealed to this executor's encryption key (a window) or to
 * the machine's key file (a machine key), with an unexpired expiry: the leaf keys of the approved machines and
 * repositories, never the CEK. The opened payload lives in this process's memory, never on disk. While a run holds it,
 * the controller:
 *
 * - posts a heartbeat to the account server every {@link HEARTBEAT_INTERVAL_MS} (a window) and acts on the state it
 *   answers;
 * - runs the team's checks on the team interval, on the slice's machines only, and applies only `auto-safe` fixes.
 *   Every other fix class, every call that can lose data, and every call naming a machine outside the slice is held
 *   in the executor's hold store. A data-loss hold is `AI_HOLD_DATA_LOSS`, which no window, allowance or grant
 *   clears, so it outlives the window and is never dropped by it;
 * - at the window's end (`stopNewWork`) starts no new check or fix and lets the running task finish; when the server
 *   says `dropKey` (closed by remove, Stop or the 2-hour cap, marked stopped, or its slice revoked) or the cap instant
 *   passes, it drops the payload and removes the container, or finishes the task first when the opener chose continue
 *   and it is still inside the cap;
 * - drops the payload once the slice's own expiry passes, or the account answers 410 for the slice.
 *
 * A permanent machine key runs the same check loop and the same admission with no window (machine-key.ts).
 *
 * Siblings: unattended-account.ts (the account calls: heartbeat, sealed slices, configs), unattended-slice.ts (the
 * configs a slice opens), unattended-work.ts (the checks and fixes a run makes, and the hold store) and
 * machine-key.ts (the machine key).
 */

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import {
  type ExecutorIdentity,
  openUnattendedSlice,
  UnattendedSliceError,
  type UnattendedSlicePayload,
} from '@rediacc/shared/config-crypto';
import type { AgenticFinding } from '@rediacc/shared/findings';
import type { Hono } from 'hono';
import { z } from 'zod';
import { AI_HOLD_DATA_LOSS } from '../ai/autonomy.js';
import { authenticateBearer } from './auth.js';
import type { ServeDeps } from './deps.js';
import { statusFor } from './error-status.js';
import type { SessionPrincipal } from './sessions.js';
import { AccountCallError, type SealedSlice } from './unattended-account.js';
import type { HeldAsk } from './unattended-question.js';

/** The fix class named in a refusal when the finding carries no fix. */
const NO_FIX_CLASS = 'no fix';

/** The account server's heartbeat cadence for a window (Design C3). */
export const HEARTBEAT_INTERVAL_MS = 2 * 60_000;

/** The hold a fix outside the auto-safe class takes in an unattended run: a team admin answers it. */
export const UNATTENDED_HOLD_NOT_AUTO_SAFE = 'UNATTENDED_HOLD_NOT_AUTO_SAFE';
/** The hold every call takes once the window has reached its end: no new work starts. */
export const UNATTENDED_HOLD_WINDOW_ENDED = 'UNATTENDED_HOLD_WINDOW_ENDED';
/** The hold of a call naming a machine the run's slice was not approved for, or naming none. */
export const UNATTENDED_HOLD_OUT_OF_SCOPE = 'UNATTENDED_HOLD_OUT_OF_SCOPE';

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
  finding: Pick<AgenticFinding, 'code' | 'subject' | 'fix'> &
    Partial<Pick<AgenticFinding, 'source' | 'severity' | 'detail'>>;
  /** The call's data loss, always classified by the caller: anything but `none` is an `AI_HOLD_DATA_LOSS`. */
  dataLoss: 'none' | 'possible' | 'certain';
  /** The machine the finding was read on; the fix runs there. */
  machine?: string;
  /** The config the finding was read from, when a run reads several. */
  configId?: string;
}

export type Admission = { run: true } | { run: false; code: string; reason: string };

/**
 * The admission of one call in an unattended run. Only an `auto-safe` fix with no data loss, on a machine of the
 * run's slice, runs; a data-loss call is `AI_HOLD_DATA_LOSS` whatever its class; a call on another machine is
 * `UNATTENDED_HOLD_OUT_OF_SCOPE`; anything else waits for a team admin; and after the window's end nothing new runs.
 */
export function admitUnattended(
  call: UnattendedCall,
  stopNewWork = false,
  machines?: readonly string[]
): Admission {
  const loss = call.dataLoss;
  if (loss !== 'none') {
    return {
      run: false,
      code: AI_HOLD_DATA_LOSS,
      reason: `${call.finding.code} can lose data (${loss}); it waits for its own data-loss question to be answered by a team admin, which no unattended run clears.`,
    };
  }
  if (machines && !(call.machine && machines.includes(call.machine))) {
    return {
      run: false,
      code: UNATTENDED_HOLD_OUT_OF_SCOPE,
      reason: `${call.finding.code} names ${call.machine ? `machine ${call.machine}` : 'no machine'}, which the approved unattended slice does not cover.`,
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
      reason: `${call.finding.code} has no auto-safe fix (${call.finding.fix?.class ?? NO_FIX_CLASS}); it waits for a team admin.`,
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
  /** The team's checks on the slice's machines: health, backup and forensics findings with their table fixes. */
  runChecks: (payload: UnattendedSlicePayload) => Promise<UnattendedCall[]>;
  /** Run one admitted auto-safe fix. */
  applyFix: (call: UnattendedCall, payload: UnattendedSlicePayload) => Promise<void>;
  holds: HoldStore;
  /** Whether a task (a fix run) is still in flight; continue waits for it within the cap. */
  taskRunning: () => boolean;
  /** Remove this executor's container at the end of the window. */
  removeContainer: () => Promise<void>;
  /**
   * Put a held call to the team as a question card (unattended-question.ts); absent for a run whose slice carries no
   * card keys. A card that cannot be posted is the asker's to report, and the hold stands either way.
   */
  ask?: (held: HeldAsk) => Promise<void>;
  now?: () => number;
}

export type UnattendedPhase = 'running' | 'ending' | 'finished';

export interface UnattendedOptions {
  /** `window` posts heartbeats and ends; `machine-key` runs until revoked, expired or stopped. */
  mode: 'window' | 'machine-key';
  /** The opened slice the run works on; dropped at its expiry, on `dropKey`, on a 410, or at the end. */
  payload: UnattendedSlicePayload;
  /** The team check interval in milliseconds. */
  checkIntervalMs: number;
  deps: UnattendedDeps;
}

/** Whether an account call answered 410: the slice (or its machine key) is revoked or past its expiry. */
export function sliceGone(error: unknown): boolean {
  return error instanceof AccountCallError && error.status === 410;
}

/**
 * One unattended run. `tick()` is called by a timer (or by a test) and does at most one heartbeat and one check pass;
 * {@link UnattendedRun.end} drops the payload and removes the container.
 */
export class UnattendedRun {
  private payload: UnattendedSlicePayload | null;
  private phase: UnattendedPhase = 'running';
  private lastCheckAt = Number.NEGATIVE_INFINITY;
  private lastBeatAt = Number.NEGATIVE_INFINITY;
  private removeBy: number | null = null;
  private endChoice: HeartbeatAnswer['endChoice'] = null;
  private readonly now: () => number;

  constructor(private readonly options: UnattendedOptions) {
    this.payload = options.payload;
    this.now = options.deps.now ?? Date.now;
  }

  /** Whether the slice payload is still held. */
  hasKey(): boolean {
    return this.payload !== null;
  }

  state(): UnattendedPhase {
    return this.phase;
  }

  /** One step: the expiry, the heartbeat when due, the end handling, then a check pass when due and allowed. */
  async tick(): Promise<void> {
    if (this.phase === 'finished') return;
    const t = this.now();
    if (this.payload && t >= this.payload.expiresAt) {
      await this.end();
      return;
    }
    if (this.options.mode === 'window' && !(await this.windowStep(t))) return;
    // The `off` interval is infinite: never due, also on the first tick (where -Infinity would make it due).
    const interval = this.options.checkIntervalMs;
    if (!Number.isFinite(interval) || t - this.lastCheckAt < interval) return;
    this.lastCheckAt = t;
    await this.guardedPass();
  }

  /** A check pass; a 410 for the slice ends the run, any other failure is the caller's. */
  private async guardedPass(): Promise<void> {
    try {
      await this.checkPass();
    } catch (error) {
      if (!sliceGone(error)) throw error;
      await this.end();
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
    // Only the opener's continue choice waits: no answer is not a choice, so the key does not outlive the window on it.
    const waiting = this.endChoice === 'continue' && this.options.deps.taskRunning();
    if (pastCap || !waiting) await this.end();
  }

  private async checkPass(): Promise<void> {
    const payload = this.payload;
    if (!payload) return;
    for (const call of await this.options.deps.runChecks(payload)) {
      const admission = admitUnattended(call, this.phase !== 'running', payload.scope.machines);
      if (admission.run) {
        // end() may have run during an earlier await (a stop, a dropKey): no fix starts on a key that is gone.
        if (this.payload !== payload) return;
        await this.options.deps.applyFix(call, payload);
        continue;
      }
      // The hold stays in the executor's store, and reaches the team as a question card sealed under the window's card key.
      await this.options.deps.holds.hold({
        code: admission.code,
        reason: admission.reason,
        finding: call.finding.code,
        subject: call.finding.subject,
      });
      await this.options.deps.ask?.({ call, code: admission.code, reason: admission.reason });
    }
  }

  /** Drop the payload and remove the container. Holds stay in the store. Idempotent. */
  async end(): Promise<void> {
    if (this.phase === 'finished') return;
    this.phase = 'finished';
    this.payload = null;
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
/** The account serves another kind, id or expiry for the slice than the attach names. */
export const UNATTENDED_SLICE_MISMATCH = 'UNATTENDED_SLICE_MISMATCH';
/** The account answers 410 for the slice: revoked or past its expiry. */
export const UNATTENDED_SLICE_GONE = 'UNATTENDED_SLICE_GONE';

/**
 * The body the account relays to `POST /v1/unattended/window`. `checkIntervalMs` is the team interval in
 * milliseconds; null is the `off` interval (JSON carries no infinity), which runs only the heartbeat.
 */
export const AttachWindowSchema = z.strictObject({
  windowId: z.string().regex(/^[A-Za-z0-9-]{1,64}$/),
  sliceId: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  expiresAt: z.number().int().positive(),
  checkIntervalMs: z.number().int().positive().nullable(),
});
export interface AttachWindowInput {
  windowId: string;
  sliceId: string;
  /** Epoch milliseconds: the expiry the account lists for the slice. */
  expiresAt: number;
  checkIntervalMs: number | null;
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

/** What a run does on each pass: the team's checks, an admitted fix, and whether a fix is still running. */
export interface WindowWork {
  runChecks: UnattendedDeps['runChecks'];
  applyFix: UnattendedDeps['applyFix'];
  taskRunning: UnattendedDeps['taskRunning'];
}

export interface UnattendedWindowsOptions {
  /** The executor identity; its encryption key opens a window's slice. */
  identity: () => Promise<ExecutorIdentity>;
  /** `GET /portal/executor-slices/:id/sealed` with the executor's token. */
  fetchSlice: (sliceId: string) => Promise<SealedSlice>;
  /** The heartbeat of one window, posted with this executor's id. */
  heartbeatFor: (windowId: string) => () => Promise<HeartbeatAnswer>;
  /** The checks and fixes of a window, run as its opener on the configs its slice opens. */
  workFor: (principal: SessionPrincipal, sliceId: string) => WindowWork;
  /** The executor's hold store: holds outlive every window. */
  holds: HoldStore;
  /** The question-card asker of one window, given the card keys its slice carries (unattended-question.ts). */
  askFor?: (
    windowId: string,
    cards: UnattendedSlicePayload['cards']
  ) => (held: HeldAsk) => Promise<void>;
  /** Starts a run's timer; {@link startUnattendedRun} by default. */
  start?: (run: UnattendedRun) => () => Promise<void>;
  now?: () => number;
}

interface LiveWindow {
  run: UnattendedRun;
  stop: () => Promise<void>;
}

/** Throw the attach refusal for a slice the account serves with another id, kind or expiry than the attach names. */
function assertSliceMatches(sealed: SealedSlice, input: AttachWindowInput): void {
  if (sealed.id !== input.sliceId || sealed.kind !== 'window') {
    throw new UnattendedRefused(
      `Slice ${input.sliceId} is not a window slice (the account serves a ${sealed.kind} slice).`,
      UNATTENDED_SLICE_MISMATCH
    );
  }
  if (sealed.expiresAt !== input.expiresAt) {
    throw new UnattendedRefused(
      `Slice ${input.sliceId} expires at ${new Date(sealed.expiresAt).toISOString()}, not at the instant the attach names.`,
      UNATTENDED_SLICE_MISMATCH
    );
  }
}

/**
 * The windows this executor runs. An attach asks the account for the window's state (the heartbeat, which also proves
 * the window was opened for this executor), fetches the window's approved slice, opens it with this executor's
 * encryption key, and starts the run on the opened payload. When the run ends the payload leaves memory with it; in
 * the container tier the container then goes idle and the proxy's alarm stops it, which is how the container is
 * removed.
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
  ): Promise<{ windowId: string; endsAt: string; runUntil: string }> {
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
        `The window is ${answer.state}; only an open window takes a slice.`,
        UNATTENDED_WINDOW_NOT_OPEN
      );
    }
    const payload = await this.openSlice(principal, input);
    const run = new UnattendedRun({
      mode: 'window',
      payload,
      checkIntervalMs: input.checkIntervalMs ?? INTERVAL_MS.off,
      deps: {
        ...this.options.workFor(principal, input.sliceId),
        heartbeat,
        holds: this.options.holds,
        ...(this.options.askFor ? { ask: this.options.askFor(input.windowId, payload.cards) } : {}),
        removeContainer: () => {
          this.live.delete(input.windowId);
          return Promise.resolve();
        },
        now: this.now,
      },
    });
    const stop = (this.options.start ?? startUnattendedRun)(run);
    this.live.set(input.windowId, { run, stop });
    const until = Math.min(payload.expiresAt, Date.parse(answer.removeBy));
    return {
      windowId: input.windowId,
      endsAt: answer.endsAt,
      runUntil: new Date(until).toISOString(),
    };
  }

  /** The window's slice, fetched, checked against the attach, and opened with this executor's encryption key. */
  private async openSlice(
    principal: SessionPrincipal,
    input: AttachWindowInput
  ): Promise<UnattendedSlicePayload> {
    let sealed: SealedSlice;
    try {
      sealed = await this.options.fetchSlice(input.sliceId);
    } catch (error) {
      if (!sliceGone(error)) throw error;
      throw new UnattendedRefused(
        `Slice ${input.sliceId} is revoked or past its expiry; a user approves a new one.`,
        UNATTENDED_SLICE_GONE
      );
    }
    assertSliceMatches(sealed, input);
    const { encryptionKey } = await this.options.identity();
    try {
      return await openUnattendedSlice(sealed.sealed, encryptionKey.privateKey, {
        sliceId: input.sliceId,
        orgId: principal.orgId,
        kind: 'window',
        recipientSpki: encryptionKey.publicKeySpki,
        expiresAt: input.expiresAt,
        now: this.now(),
      });
    } catch (error) {
      if (error instanceof UnattendedSliceError)
        throw new UnattendedRefused(error.message, error.code);
      throw error;
    }
  }

  /** End every run: the payloads are dropped (process shutdown). */
  async stopAll(): Promise<void> {
    const all = [...this.live.values()];
    this.live.clear();
    await Promise.all(all.map((w) => w.stop()));
  }
}

/**
 * `POST /v1/unattended/window`: the account relays an opened window and the slice its opener approved for it. The
 * caller is the window's opener (a short-lived bearer the account minted for that user); registered only when the
 * executor runs windows (`deps.unattended`).
 */
export function registerUnattendedRoute(app: Hono, deps: ServeDeps): void {
  const windows = deps.unattended;
  if (!windows) return;
  app.post(PROXY_ROUTES.unattendedWindow, async (c) => {
    try {
      const principal = await authenticateBearer(c.req.header('authorization'), deps.auth);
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
