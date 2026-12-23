/**
 * A passkey approval acted out over a live picture: an arrow pointer glides from the lower right to `target`,
 * presses it with a small ripple, then a neutral passkey sheet (a fingerprint, `sheetText`, the exact `command`
 * it signs, a progress that ends in a "Passkey accepted" tick) rises opaque over a dark backdrop, and `onDone`
 * runs (round 3, item 1: the prompt holds 2 s, the tick 0.4 s). The sheet is generic on purpose: it copies no
 * operating system's or browser's dialog.
 *
 * Fills its positioned parent (`position: absolute; inset: 0`) and measures `target` against itself, so any
 * stage can use it: the AI tab's approve button now, an "Unlock with passkey" moment later. A picture: hidden from
 * assistive technology. Under prefers-reduced-motion it draws nothing; the host shows the end state and a note.
 * Beats: passkey-moment.ts.
 */
import { useReducedMotion } from '@rediacc/account-ui/run-animations/useReducedMotion';
import { Check, Fingerprint } from 'lucide-react';
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { APPROVE_SHEET_MS, passkeyBeats } from './passkey-moment';
import type { PickAct } from './question-path';

const DEFAULT_AIM = 'origin';

export interface PasskeyMomentProps {
  /** The control the pointer presses; without one the pointer stays out and the sheet still shows. */
  target: HTMLElement | null;
  /** The sheet's one line (visual.passkey.sheet in en.json); empty for a plain approval click (no sheet). */
  sheetText: string;
  /** Runs when the moment ends. */
  onDone?: () => void;
  /** Runs at each beat, for a host that mirrors it (the target's busy look while the sheet is up). */
  onBeat?: (beat: PasskeyBeat) => void;
  /** How long the sheet stays up (passkey-moment.ts). */
  sheetMs?: number;
  /** The exact command the passkey signs, shown in the sheet; none for an unlock. */
  command?: string;
  /** The line the tick shows, for example "Passkey accepted". */
  acceptedText?: string;
}

export type PasskeyBeat = 'origin' | 'move' | 'press' | 'sheet' | 'tick';
type Beat = PasskeyBeat;

/** The neutral passkey sheet: a fingerprint (a tick once accepted), its line, the command, the progress. */
function PasskeySheet({
  ticked,
  text,
  command,
}: {
  ticked: boolean;
  text: string;
  command: string | undefined;
}) {
  return (
    <div className="lv-moment__scrim">
      <div className="lv-moment__sheet" data-ticked={ticked}>
        <span className="lv-moment__icon">
          {ticked ? <Check aria-hidden="true" /> : <Fingerprint aria-hidden="true" />}
        </span>
        <span className="lv-moment__text">{text}</span>
        {command && (
          <code className="lv-moment__command" dir="ltr" lang="en">
            {command}
          </code>
        )}
        <span className="lv-moment__progress">
          <span className="lv-moment__fill" />
        </span>
      </div>
    </div>
  );
}

export function PasskeyMoment({
  target,
  sheetText,
  onDone,
  onBeat,
  sheetMs = APPROVE_SHEET_MS,
  command,
  acceptedText,
}: PasskeyMomentProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [beat, setBeat] = useState<Beat>('origin');
  const [aim, setAim] = useState<{ x: number; y: number } | null>(null);
  const done = useRef(onDone);
  done.current = onDone;
  const beatHook = useRef(onBeat);
  beatHook.current = onBeat;
  useEffect(() => beatHook.current?.(beat), [beat]);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root || !target) return;
    const box = root.getBoundingClientRect();
    const r = target.getBoundingClientRect();
    setAim({ x: r.left - box.left + r.width * 0.6, y: r.top - box.top + r.height * 0.55 });
  }, [target]);

  useEffect(() => {
    if (reduced) return;
    const beats = passkeyBeats(sheetMs);
    const order = ['move', 'press', 'sheet', 'tick'] as const;
    const timers = order.map((b) => window.setTimeout(() => setBeat(b), beats[b]));
    timers.push(window.setTimeout(() => done.current?.(), beats.done));
    return () => {
      for (const t of timers) window.clearTimeout(t);
    };
  }, [reduced, sheetMs]);

  // The sheet's fill runs until the tick (set on the element: the site allows no inline style attribute).
  useLayoutEffect(() => {
    const beats = passkeyBeats(sheetMs);
    rootRef.current?.style.setProperty('--lv-fill-ms', `${beats.tick - beats.sheet}ms`);
  }, [sheetMs]);

  // The pressed look on the target itself, for the press and while the sheet is up.
  useEffect(() => {
    if (!target) return;
    const pressed = beat === 'press' || beat === 'sheet' || beat === 'tick';
    target.toggleAttribute('data-pressed', pressed);
    return () => target.removeAttribute('data-pressed');
  }, [target, beat]);

  // The pointer's place, set on the element (the site allows no inline style attribute): the lower right first,
  // then the target, so the glide is a CSS transition.
  const pointerRef = useRef<HTMLSpanElement>(null);
  const at = beat === 'origin' || !aim ? null : aim;
  useLayoutEffect(() => {
    const el = pointerRef.current;
    if (!el) return;
    el.style.setProperty('--lv-pointer-x', at ? `${at.x}px` : '88%');
    el.style.setProperty('--lv-pointer-y', at ? `${at.y}px` : '92%');
  }, [at]);

  if (reduced) return null;
  const sheetUp = beat === 'sheet' || beat === 'tick';
  return (
    <div ref={rootRef} className="lv-moment" aria-hidden="true" data-passkey-moment={beat}>
      {target && (
        <span ref={pointerRef} className="lv-moment__pointer" data-pressing={beat === 'press'}>
          <svg viewBox="0 0 24 24" width="22" height="22">
            <path d="M5 3l14 8-6.2 1.6L10 19z" />
          </svg>
          {beat === 'press' && <span className="lv-moment__ripple" />}
        </span>
      )}
      {sheetUp && sheetText && (
        <PasskeySheet
          ticked={beat === 'tick'}
          text={beat === 'tick' && acceptedText ? acceptedText : sheetText}
          command={command}
        />
      )}
    </div>
  );
}

/** The control the pointer aims at, inside the docked card. */
function aimElement(
  card: HTMLElement | null,
  aim: PickAct['aim'],
  option: number
): HTMLElement | null {
  if (!card || !aim) return null;
  if (aim === 'option')
    return card.querySelectorAll<HTMLElement>('[data-testid="ai-question-option"]')[option] ?? null;
  // Written out, so the build keeps both markers (src/plugins/vite-strip-test-ids.ts).
  return card.querySelector<HTMLElement>(
    aim === 'other' ? '[data-testid="ai-question-other"]' : '[data-testid="ai-question-submit"]'
  );
}

/**
 * The passkey moment's arrow and ripple (the same live.css look) over the question card docked by QuestionChat.tsx:
 * it starts at the lower right and glides to the control `aim` names. A picture: hidden from assistive technology.
 * It lives here, in the player's first JavaScript beside the moment it borrows from, so the card's lazy chunk stays
 * under the deferred ceiling (check:ci-client-bundle-budget; cards fix 2026-12-14).
 */
export function PickPointer({
  cardRef,
  act,
  option,
}: {
  cardRef: RefObject<HTMLDivElement | null>;
  act: PickAct;
  option: number;
}) {
  const pointerRef = useRef<HTMLSpanElement>(null);
  // The place is set on the element (the site allows no inline style attribute); the glide is a CSS transition.
  useLayoutEffect(() => {
    const el = pointerRef.current;
    const card = cardRef.current;
    if (!el || !card) return;
    const target = aimElement(card, act.aim, option);
    const box = card.getBoundingClientRect();
    const r = target?.getBoundingClientRect();
    el.style.setProperty('--lv-pointer-x', r ? `${r.left - box.left + r.width * 0.3}px` : '88%');
    el.style.setProperty('--lv-pointer-y', r ? `${r.top - box.top + r.height * 0.55}px` : '92%');
  }, [cardRef, act.aim, option]);
  return (
    <div className="lv-moment" aria-hidden="true" data-pick-pointer={act.aim ?? DEFAULT_AIM}>
      <span ref={pointerRef} className="lv-moment__pointer" data-pressing={act.pressing}>
        <svg viewBox="0 0 24 24" width="22" height="22">
          <path d="M5 3l14 8-6.2 1.6L10 19z" />
        </svg>
        {act.pressing && <span className="lv-moment__ripple" />}
      </span>
    </div>
  );
}
