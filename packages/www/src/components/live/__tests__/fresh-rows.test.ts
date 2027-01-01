import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import { describe, expect, it } from 'vitest';
import { sampleChats } from '../../../data/sample-chats';
import { LIVE_TIMING } from '../chat-beats';
import { freshRowsOf } from '../fresh-rows';
import { framesOf } from '../live-sequence';
import { pictureRunOf } from '../picture-run';
import { pathChatOf } from '../question-path';
import { ANSWER_TEXT } from '../step-captions';

/** The families' settle after a picture ends (account-ui run-animations/theme.ts SETTLE_MS). */
const SETTLE_MS = 1200;

/**
 * Cards fix 2026-12-14, item 1: a result sentence never shows over a row whose picture still reads "Running". A
 * picture plays only under the rows a frame drew last; under any other row it shows its settled end at once
 * (ChatRunReplay.tsx), and a held row switched to its result holds long enough for its picture to settle.
 */
const pathsOf = (chat: (typeof sampleChats)[number]) =>
  chat.branches
    ? Object.keys(chat.branches).map((b) => pathChatOf(chat, b).messages)
    : [chat.messages];

/** Whether the frame draws anything after the row: a later step of its message, or a later message. */
function drawnAfter(messages: readonly AiMessageBody[], id: string): boolean {
  const at = messages.findIndex((m) =>
    (m.steps ?? []).some((s) => (s.calls ?? []).some((c) => c.toolCallId === id))
  );
  if (at < 0) return false;
  const steps = messages[at]?.steps ?? [];
  const step = steps.findIndex((s) => (s.calls ?? []).some((c) => c.toolCallId === id));
  return at < messages.length - 1 || step < steps.length - 1;
}

/** The frames of one path whose picture would still play under a row with something drawn after it. */
const playingAfter =
  (chat: (typeof sampleChats)[number]) =>
  (messages: AiMessageBody[]): string[] => {
    const picture = pictureRunOf(messages, chat.family)?.toolCallId ?? '';
    return framesOf(messages)
      .filter((f) => drawnAfter(f.messages, picture) && freshRowsOf(f.messages).has(picture))
      .map(() => `${chat.id} ${picture}`);
  };

describe('a run picture under a row with something drawn after it', () => {
  it('marks only the newest step of the newest message fresh', () => {
    const [question, reply] = sampleChats.find((c) => c.id === 'check-backups')?.messages ?? [];
    if (!question || !reply) throw new Error('no check-backups chat');
    expect([...freshRowsOf([question])]).toEqual([]);
    expect([...freshRowsOf([question, reply])]).toEqual(['c2']);
  });

  it('plays the picture on no frame of any sample chat that draws text or rows after its row', () => {
    const problems = sampleChats.flatMap((chat) => pathsOf(chat).flatMap(playingAfter(chat)));
    expect(problems).toEqual([]);
  });

  it('holds a switched row until its picture (about 2.2 s) has settled', () => {
    expect(LIVE_TIMING.succeeded).toBeGreaterThanOrEqual(2200 + SETTLE_MS);
  });
});

describe('the answered record', () => {
  it('names who asked and who answered (cards fix 2026-12-14, item 6)', () => {
    expect(ANSWER_TEXT.questionAsked[1]).toBe('The AI asked: {{question}}');
    expect(ANSWER_TEXT.questionAnswer[1]).toBe('You answered: {{answer}}');
  });
});
