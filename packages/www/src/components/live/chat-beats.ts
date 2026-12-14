/**
 * The beats both chat timelines share: the story chats' (live-sequence.ts) and the picture chats' (tab-sequence.ts).
 * Pure, and kept apart from live-sequence.ts so a picture chat, the first chat of the home hero and of the
 * environment-cloning page, ships none of the story's timeline in the player's first JavaScript
 * (check:ci-client-bundle-budget). live-sequence.ts re-exports all of it.
 */
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import { APPROVE_SHEET_MS, passkeyBeats } from './passkey-moment';

/** Milliseconds per beat. */
export const LIVE_TIMING = {
  /** Before the first character, with the empty bar showing its placeholder. */
  typeStart: 600,
  /** Per typed character. */
  perChar: 35,
  /** After the last character, before the bar clears and the bubble appears. */
  send: 450,
  /**
   * After the user bubble, before the first reply step. The bubble keeps the "Ask" caption; the "Runs one rdc
   * command" caption waits for the command row (F5 review, item 4: it sat on an almost empty panel for 2.5 s).
   */
  think: 1200,
  /** A story's start frame (the question, sent) holds this long with its first caption. */
  start: 1500,
  /** A row waiting for the passkey (round 1: it held 9 to 12 s). */
  waiting: 3000,
  /** The passkey moment (a pointer presses approve, the passkey sheet signs for 2.5 s) runs this long. */
  approval: passkeyBeats(APPROVE_SHEET_MS).done,
  /**
   * The held row switched to its result, its picture playing: about 2.2 s and the families' 1.2 s settle, so the
   * sentence after it never shows over a "Running" row (cards fix 2026-12-14, item 1).
   */
  succeeded: 3600,
  /** Half of the loop's reset: the finished frame fades out over this, the next one fades in over the same. */
  fade: 300,
} as const;

/**
 * Reading time, not a fixed beat (operator feedback 2026-12-13: some frames were gone before they could be read).
 * A frame stays up for what it newly added: about 215 words a minute for text and a fixed glance per command
 * row, inside a floor and a ceiling. The finished chat holds for its last addition plus a base, inside tighter
 * bounds (blind panel round 0: a finished answer lingering 7 to 10 s read as a stall), so a long reply still
 * gets longer than a one-line answer.
 */
export const LIVE_READING = {
  /** Per newly shown word of reply text (about 215 words a minute). */
  perWord: 280,
  /**
   * Per newly shown command row, read as a unit with the run picture under it: the picture plays in about 2.2 s
   * (chat-stage-data.ts chatRunsOf) and settles 1.2 s later (the families' SETTLE_MS), and the sentence after the row
   * waits until it has settled (blind panel round 0: the answer showed while the picture still ran).
   */
  perRow: 3500,
  /** Bounds of one reply step. */
  stepMin: 1200,
  stepMax: 7000,
  /** The finished chat: base plus its last addition, inside these bounds. */
  holdBase: 1500,
  holdMin: 3000,
  holdMax: 6000,
} as const;

/**
 * An assistant reply cut after its first `k` model steps, with the text those steps wrote (their `textChars`)
 * and the run refs of their calls only, so later calls stay hidden.
 */
export function partialReply(body: AiMessageBody, k: number): AiMessageBody {
  const steps = body.steps ?? [];
  if (body.role !== 'assistant' || k >= steps.length) return body;
  const kept = steps.slice(0, k);
  const chars = kept.reduce((sum, step) => sum + (step.textChars ?? 0), 0);
  // A run ref whose call is in a later step leaves too: the list would draw it as a row after the text.
  const calls = new Set(kept.flatMap((step) => (step.calls ?? []).map((call) => call.toolCallId)));
  const runs = (body.runs ?? []).filter((run) => calls.has(run.toolCallId));
  const { runs: _runs, ...rest } = body;
  return {
    ...rest,
    text: body.text.slice(0, chars),
    steps: kept,
    ...(runs.length > 0 ? { runs } : {}),
  };
}

type Step = NonNullable<AiMessageBody['steps']>[number];
type Call = NonNullable<Step['calls']>[number];

const callsOf = (body: AiMessageBody): Call[] => (body.steps ?? []).flatMap((s) => s.calls ?? []);

/**
 * A reply that resumes calls an earlier reply held (same tool call id): the earlier messages with each held call
 * replaced in place by its resumed outcome (and its run ref), and the reply without those calls. Undefined when
 * the reply resumes nothing.
 */
export function resumeHeld(
  done: readonly AiMessageBody[],
  reply: AiMessageBody
): { done: AiMessageBody[]; rest: AiMessageBody } | undefined {
  if (reply.role !== 'assistant') return undefined;
  const held = new Set(
    done.flatMap((m) =>
      callsOf(m)
        .filter((c) => c.outcome === 'held')
        .map((c) => c.toolCallId)
    )
  );
  const resumed = new Map(
    callsOf(reply)
      .filter((c) => held.has(c.toolCallId))
      .map((c) => [c.toolCallId, c])
  );
  if (resumed.size === 0) return undefined;
  const refs = (reply.runs ?? []).filter((r) => resumed.has(r.toolCallId));
  const updated = done.map((m) => {
    const mine = callsOf(m).filter((c) => c.outcome === 'held' && resumed.has(c.toolCallId));
    if (mine.length === 0) return m;
    const ids = new Set(mine.map((c) => c.toolCallId));
    const steps = (m.steps ?? []).map((s) =>
      s.calls
        ? {
            ...s,
            calls: s.calls.map((c) =>
              ids.has(c.toolCallId) ? (resumed.get(c.toolCallId) ?? c) : c
            ),
          }
        : s
    );
    const runs = [...(m.runs ?? []), ...refs.filter((r) => ids.has(r.toolCallId))];
    return { ...m, steps, runs };
  });
  const steps = (reply.steps ?? [])
    .map((s): Step => {
      const calls = s.calls?.filter((c) => !resumed.has(c.toolCallId));
      const { calls: _drop, ...rest } = s;
      return calls && calls.length > 0 ? { ...rest, calls } : rest;
    })
    .filter((s) => (s.textChars ?? 0) > 0 || (s.calls?.length ?? 0) > 0);
  const runs = (reply.runs ?? []).filter((r) => !resumed.has(r.toolCallId));
  const { runs: _runs, steps: _steps, ...base } = reply;
  const rest: AiMessageBody = {
    ...base,
    ...(steps.length > 0 ? { steps } : {}),
    ...(runs.length > 0 ? { runs } : {}),
  };
  return { done: updated, rest };
}

/** The first question of a chat, the text the bar types. */
export function questionOf(messages: readonly AiMessageBody[]): string {
  return messages.find((m) => m.role === 'user')?.text ?? '';
}

/** The tool call id of a chat's first command row (the first call of its first assistant reply), if any. */
export function firstCallIdOf(messages: readonly AiMessageBody[]): string | undefined {
  for (const message of messages) {
    if (message.role !== 'assistant') continue;
    for (const step of message.steps ?? []) {
      const id = step.calls?.[0]?.toolCallId;
      if (id) return id;
    }
  }
  return undefined;
}
