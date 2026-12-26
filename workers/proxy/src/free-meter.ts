/**
 * Free-budget meter for a metered org (agent/plans/PLAN-sma-executor-cost.md Design 5, box EC12).
 *
 * Pure: every time reading goes through the injected clock, and the whole state is a plain object (`MeterState`) the OrgExecutor persists at each alarm tick. Wiring to the Durable Object, the slice calls and the drain post belong to EC13.
 *
 * One wake is one period. It starts at container ready (a cold start is free), is checkpointed at every tick, and ends at stop. Time is charged in whole seconds with a 10 s minimum per orderly wake. A period left open by a crash is closed at its last tick, never at the later reading, so an error favours the customer.
 */

/** The idle tail of a metered org after a turn (R54), replacing the unmetered chat tail. */
export const METERED_IDLE_TAIL_MS = 20_000;

/** The hold while an approval card is pending for a metered org (R54), replacing the unmetered hold. */
export const METERED_CARD_HOLD_MS = 90_000;

/** The least a wake is charged, in whole seconds. */
export const MIN_WAKE_SECONDS = 10;

/** The size of one slice taken from the budget counter, in seconds. */
export const SLICE_SECONDS = 60;

/** A wake with fewer seconds than this left is refused. */
export const REFUSE_BELOW_SECONDS = 30;

/** A new slice is requested when the open slices cover no more than this many further seconds. */
export const SLICE_LOW_WATER_SECONDS = 15;

/** The refusal code of a wake under REFUSE_BELOW_SECONDS. */
export const FREE_BUDGET_SPENT = 'FREE_BUDGET_SPENT';

/** The persisted meter. `awakeSince` and `lastTick` are epoch ms, null while no period is open. */
export interface MeterState {
  awakeSince: number | null;
  lastTick: number | null;
  /** Seconds charged by the periods already closed in this meter's life, reported by `takeCharge`. */
  pendingCharge: number;
  /** Seconds granted by slices and not yet consumed by closed periods. */
  granted: number;
  /** Set when a slice request was answered with nothing: the budget is spent. */
  exhausted: boolean;
}

export interface Clock {
  now(): number;
}

export type WakeDecision = { ok: true } | { ok: false; code: typeof FREE_BUDGET_SPENT };

export function emptyMeterState(): MeterState {
  return { awakeSince: null, lastTick: null, pendingCharge: 0, granted: 0, exhausted: false };
}

/** Whole seconds between two epoch-ms readings, never negative. */
function wholeSeconds(fromMs: number, toMs: number): number {
  return Math.max(0, Math.floor((toMs - fromMs) / 1000));
}

/** Refuse a wake when the counter reports under REFUSE_BELOW_SECONDS remaining. */
export function decideWake(remainingSeconds: number): WakeDecision {
  return remainingSeconds < REFUSE_BELOW_SECONDS
    ? { ok: false, code: FREE_BUDGET_SPENT }
    : { ok: true };
}

export class FreeMeter {
  readonly state: MeterState;

  constructor(
    private readonly clock: Clock,
    state?: MeterState
  ) {
    this.state = state ? { ...state } : emptyMeterState();
  }

  /** True while a period is open. */
  get open(): boolean {
    return this.state.awakeSince !== null;
  }

  /** Open a period at container ready. A second call while open changes nothing. */
  start(): void {
    if (this.open) return;
    const now = this.clock.now();
    this.state.awakeSince = now;
    this.state.lastTick = now;
  }

  /** Checkpoint at an alarm tick. Returns the whole seconds spent in the open period so far. */
  tick(): number {
    if (this.state.awakeSince === null) return 0;
    const now = this.clock.now();
    this.state.lastTick = now;
    return wholeSeconds(this.state.awakeSince, now);
  }

  /** Whole seconds of the open period as of the last checkpoint, which is all a crash can be charged. */
  checkpointSeconds(): number {
    if (this.state.awakeSince === null || this.state.lastTick === null) return 0;
    return wholeSeconds(this.state.awakeSince, this.state.lastTick);
  }

  /** Close the open period at the current reading: whole seconds, at least MIN_WAKE_SECONDS. Returns the seconds charged. */
  stop(): number {
    if (this.state.awakeSince === null) return 0;
    const charge = Math.max(
      MIN_WAKE_SECONDS,
      wholeSeconds(this.state.awakeSince, this.clock.now())
    );
    return this.close(charge);
  }

  /** Close a period a crash left open, at its last checkpoint and not at the current reading. Returns the seconds charged. */
  closeOrphan(): number {
    if (this.state.awakeSince === null) return 0;
    return this.close(this.checkpointSeconds());
  }

  private close(charge: number): number {
    this.state.pendingCharge += charge;
    this.state.granted = Math.max(0, this.state.granted - charge);
    this.state.awakeSince = null;
    this.state.lastTick = null;
    return charge;
  }

  /** Take the seconds closed periods owe the counter, for the report call. */
  takeCharge(): number {
    const charge = this.state.pendingCharge;
    this.state.pendingCharge = 0;
    return charge;
  }

  /** Seconds of the open slices not yet spent, counting the open period. */
  slackSeconds(): number {
    const spent =
      this.state.awakeSince === null ? 0 : wholeSeconds(this.state.awakeSince, this.clock.now());
    return this.state.granted - spent;
  }

  /** True when a slice should be requested now: at wake with none held, and at a tick when the open slices run low. */
  wantsSlice(): boolean {
    return !this.state.exhausted && this.slackSeconds() <= SLICE_LOW_WATER_SECONDS;
  }

  /** The size to ask the counter for. */
  sliceRequest(): number {
    return SLICE_SECONDS;
  }

  /** Record the counter's answer to a slice request. Zero seconds marks the budget spent. */
  grant(seconds: number): void {
    if (seconds <= 0) {
      this.state.exhausted = true;
      return;
    }
    this.state.granted += seconds;
  }

  /** The zero signal: the budget is spent and the open slices are used up, so the container is told to drain. */
  atZero(): boolean {
    return this.state.exhausted && this.slackSeconds() <= 0;
  }
}
