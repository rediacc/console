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

import {
  type CekHandoffBlob,
  cekHandoffDecrypt,
  importAesKey,
} from '@rediacc/shared/config-crypto';
import type { AgenticFinding } from '@rediacc/shared/findings';
import { AI_HOLD_DATA_LOSS } from '../ai/autonomy.js';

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
