/**
 * The beats of the passkey moment (PasskeyMoment.tsx), in milliseconds from its start, pure so the chat timeline
 * (live-sequence.ts) can hold the frame exactly as long as the moment runs.
 *
 * The pointer glides to the control, presses it (a small ripple), a neutral passkey sheet rises and stays up
 * `sheetMs` (its progress fills, then ticks), and the moment ends.
 */
export interface PasskeyBeats {
  /** The pointer starts moving (after one paint at its origin, so the move is a transition). */
  move: number;
  /** The pointer reaches the control and presses it. */
  press: number;
  /** The sheet rises. */
  sheet: number;
  /** The sheet's progress is full and shows its tick. */
  tick: number;
  /** The moment ends (`onDone`). */
  done: number;
}

/** How long the sheet's tick shows before the moment ends. */
const TICK_MS = 400;

export function passkeyBeats(sheetMs: number): PasskeyBeats {
  const sheet = 1150;
  return { move: 60, press: 800, sheet, tick: sheet + sheetMs - TICK_MS, done: sheet + sheetMs };
}

/**
 * The sheet's time on screen: the prompt 2 s, then the 0.4 s "Passkey accepted" tick (round 3, item 1: the trust
 * moment must be seen), for an approval and the hero's unlock alike.
 */
export const APPROVE_SHEET_MS = 2400;
export const UNLOCK_SHEET_MS = 2400;

/** The id prefix of the locked config's unlock choice (UnlockGate.tsx). */
export const UNLOCK_ID = 'lv-unlock';
/** The passkey button the pointer presses when a tour unlocks. */
export const UNLOCK_TARGET = `[data-testid="${UNLOCK_ID}-passkey"]`;
