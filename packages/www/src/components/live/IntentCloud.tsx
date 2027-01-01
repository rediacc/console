/**
 * The worry of a chat while its question types, and the result after it (intent.ts), for both chat players
 * (TabChatDemo.tsx, LiveChatDemo.tsx).
 *
 * The worry shows centred in the empty chat canvas, in a talk cloud beside a small thinking person (hand at the
 * chin, a thought cloud; line art in the portal's glyph style, no text inside). The overlay is absolutely placed
 * over the canvas (`.lv-demo__view`), so it never pushes the input or changes the panel's height. It is hidden
 * from assistive technology: a screen reader meets the worry once per chat in a visually hidden line that changes
 * only when the chat does, never on each loop.
 */

import { RADIUS } from '@rediacc/account-ui/visual-kit/tokens';
import type { RefObject } from 'react';
import { useEffect, useState } from 'react';
import { ENGLISH } from './english-lines';
import {
  type CloudMode,
  cloudModeOf,
  figureSizeOf,
  INTENT_TIMING,
  type IntentLabels,
  type IntentLead,
  leadOf,
  resultDelayOf,
} from './intent';

/** The canvas height, measured in the browser (undefined on the server and before the first measure). */
export function useCanvasHeight(ref: RefObject<HTMLElement | null>): number | undefined {
  const [height, setHeight] = useState<number | undefined>(undefined);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => setHeight(el.clientHeight);
    sync();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return height;
}

/**
 * Whether the result shows: from the last `resultMs` of the finished chat's hold (`holdMs`) while it plays, through
 * its fade; at once on the end frame under reduced motion, or when a step asked for it (`asked`, chat-shell.ts
 * useResultStep). A paused end frame keeps its own caption until a step asks; a result once shown stays while the
 * chat is paused on its end frame.
 */
export function useResultShown({
  final,
  holdMs,
  resultMs,
  playing,
  reduced,
  asked = false,
}: {
  final: boolean;
  holdMs: number;
  resultMs?: number;
  playing: boolean;
  reduced: boolean;
  asked?: boolean;
}): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (!final) {
      setShown(false);
      return;
    }
    if (reduced || asked) {
      setShown(true);
      return;
    }
    if (!playing) return;
    const timer = window.setTimeout(() => setShown(true), resultDelayOf(holdMs, resultMs));
    return () => window.clearTimeout(timer);
  }, [final, holdMs, resultMs, playing, reduced, asked]);
  return shown;
}

/**
 * The thinking person: head, shoulders, a hand raised to the chin, and a thought cloud of three rising circles
 * toward the talk cloud. Decorative; 64 px tall, 40 px on a short canvas.
 */
function ThinkingFigure() {
  return (
    <svg className="lv-intent__figure" viewBox="0 0 64 72" fill="none" aria-hidden="true">
      <circle cx="24" cy="24" r="11" />
      <path d="M4 70c0-12 9-20 20-20s20 8 20 20" />
      <path d="M39 70l-6-27" />
      <rect x="25" y="34" width="11" height="8" rx={RADIUS.chip} />
      <circle cx="40" cy="13" r="1.8" />
      <circle cx="47" cy="8" r="2.6" />
      <circle cx="56" cy="5" r="3.4" />
    </svg>
  );
}

/**
 * The person and the cloud: drawn while `typing`; on send they stay for the 250 ms fade out as the user bubble
 * appears (`data-state` out), then leave. Under reduced motion they show without a fade, beside the typed question.
 */
export function IntentCloud({
  text,
  typing,
  mode,
  canvasHeight,
}: {
  text: string;
  typing: boolean;
  mode: CloudMode;
  canvasHeight: number | undefined;
}) {
  const [leaving, setLeaving] = useState(false);
  const [wasTyping, setWasTyping] = useState(typing);
  if (wasTyping !== typing) {
    setWasTyping(typing);
    setLeaving(!typing && mode === 'cloud');
  }
  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(false), INTENT_TIMING.toBubbleMs);
    return () => window.clearTimeout(timer);
  }, [leaving]);
  if (mode === 'caption' || (!typing && !leaving)) return null;
  return (
    <div
      className="lv-intent"
      aria-hidden="true"
      data-intent-cloud={mode}
      data-state={typing ? 'in' : 'out'}
      data-size={figureSizeOf(canvasHeight)}
    >
      <ThinkingFigure />
      <p className="lv-cloud">
        {/* The chats are English on every locale: the full stop stays at the end on a right-to-left page. */}
        <span className="lv-cloud__text" {...ENGLISH}>
          {text}
        </span>
      </p>
    </div>
  );
}

/** A chat's intent with its labels, when it has all three. */
interface ShownIntent {
  worry: string;
  result: string;
  labels: IntentLabels;
}

function shownIntentOf(
  worry: string | undefined,
  result: string | undefined,
  labels: IntentLabels | undefined
): ShownIntent | undefined {
  return worry && result && labels ? { worry, result, labels } : undefined;
}

/** The caption line's lead for a kind: its label and its text. */
function leadTextOf(kind: IntentLead, intent: ShownIntent | undefined) {
  if (!intent || !kind) return undefined;
  if (kind === 'result') return { label: intent.labels.result, text: intent.result };
  return { label: intent.labels.why, text: intent.worry };
}

/**
 * Everything a player draws of a chat's intent: the cloud, the hidden line, the caption line's lead, and whether
 * the result shows (the constellation's player adds its "Also when" line after it).
 */
export function useIntent({
  worry,
  result,
  labels,
  viewRef,
  typing,
  final,
  holdMs,
  resultMs,
  playing,
  reduced,
  asked,
}: {
  worry: string | undefined;
  result: string | undefined;
  labels: IntentLabels | undefined;
  viewRef: RefObject<HTMLElement | null>;
  typing: boolean;
  final: boolean;
  holdMs: number;
  /** How long the result shows at the end of the hold (intent.ts resultMsOf); 3 s by default. */
  resultMs?: number;
  playing: boolean;
  reduced: boolean;
  /** A step asked for the result (chat-shell.ts useResultStep): it shows at once. */
  asked?: boolean;
}) {
  const height = useCanvasHeight(viewRef);
  const intent = shownIntentOf(worry, result, labels);
  const resultShown = useResultShown({
    final: Boolean(intent) && final,
    holdMs,
    ...(resultMs === undefined ? {} : { resultMs }),
    playing,
    reduced,
    asked: Boolean(asked),
  });
  const mode = cloudModeOf(reduced, height);
  const lead = leadTextOf(leadOf({ mode, typing, resultShown }), intent);
  if (!intent)
    return { cloud: null, srLine: null, lead: undefined, resultShown: false, hasResult: false };
  return {
    hasResult: true,
    cloud: <IntentCloud text={intent.worry} typing={typing} mode={mode} canvasHeight={height} />,
    srLine: (
      <p className="sr-only" {...ENGLISH}>
        {intent.worry}
      </p>
    ),
    lead,
    resultShown,
  };
}
