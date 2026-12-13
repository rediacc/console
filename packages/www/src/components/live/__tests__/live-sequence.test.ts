import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import { describe, expect, it } from 'vitest';
import { sampleChats } from '../../../data/sample-chats';
import {
  contentOf,
  delayOf,
  framesOf,
  initialState,
  isHolding,
  LIVE_READING,
  type LiveState,
  nextState,
  partialReply,
  questionOf,
  readingMsOf,
  viewOf,
} from '../live-sequence';

const frames = sampleChats.map((chat) => framesOf(chat.messages));
const questions = sampleChats.map((chat) => questionOf(chat.messages));

/** Steps from the first state until the first chat starts typing again. */
function playOneLoop() {
  let state: LiveState = initialState(frames);
  const started: string[] = [];
  const typed: { chat: number; value: string; messages: unknown[] }[] = [];
  let total = 0;
  for (let guard = 0; guard < 10_000; guard++) {
    total += delayOf(state, frames, questions);
    state = nextState(state, frames, questions);
    if (state.phase !== 'typing') continue;
    typed.push({ chat: state.chat, ...viewOf(state, frames, questions) });
    if (state.n > 0) continue;
    started.push(sampleChats[state.chat]?.id ?? '');
    if (state.chat === 0) break;
  }
  return { started, typed, total };
}

describe('live chat sequence', () => {
  it('starts on the first chat complete: the server render and the reduced-motion view', () => {
    const state = initialState(frames);
    expect(isHolding(state, frames)).toBe(true);
    const view = viewOf(state, frames, questions);
    expect(view.messages).toEqual(sampleChats[0]?.messages);
    expect(view.value).toBe('');
    expect(view.running).toBe(false);
  });

  it('grows a reply one model step at a time and ends on the whole chat', () => {
    for (const [i, chat] of sampleChats.entries()) {
      const chatFrames = frames[i] ?? [];
      expect(chatFrames[0]).toEqual([chat.messages[0]]);
      expect(chatFrames.at(-1)).toEqual(chat.messages);
    }
    const cve = sampleChats.find((chat) => chat.id === 'fix-a-cve');
    const reply = cve?.messages[1];
    if (!reply) throw new Error('fix-a-cve has no reply');
    const first = partialReply(reply, 1);
    expect(first.steps).toHaveLength(1);
    expect(first.text).toBe('');
    expect(partialReply(reply, reply.steps?.length ?? 0)).toBe(reply);
  });

  it('types the question, sends it, reveals the reply, holds, then moves to the next chat and loops', () => {
    const { started, typed, total } = playOneLoop();
    expect(started).toEqual([...sampleChats.slice(1), sampleChats[0]].map((chat) => chat.id));
    for (const view of typed) {
      expect(questions[view.chat]?.startsWith(view.value)).toBe(true);
      expect(view.messages).toEqual([]);
    }
    expect(total).toBeGreaterThan(sampleChats.length * LIVE_READING.holdMin);
  });

  it('types about 35 ms per character and holds the finished chat for its reading time', () => {
    const typing: LiveState = { chat: 1, phase: 'typing', n: 3 };
    expect(delayOf(typing, frames, questions)).toBe(35);
    const hold = delayOf(initialState(frames), frames, questions);
    expect(hold).toBeGreaterThanOrEqual(LIVE_READING.holdMin);
    expect(hold).toBeLessThanOrEqual(LIVE_READING.holdMax);
    const sent = nextState(
      { chat: 1, phase: 'typing', n: questions[1]?.length ?? 0 },
      frames,
      questions
    );
    expect(sent).toEqual({ chat: 1, phase: 'reveal', n: 0 });
    expect(viewOf(sent, frames, questions)).toMatchObject({ value: '', running: true });
  });

  it('paces each reply step by what it adds: more words or rows stay up longer, inside the bounds', () => {
    const say = (text: string, calls = 0): AiMessageBody =>
      ({
        role: 'assistant',
        text,
        steps: [
          {
            calls: Array.from({ length: calls }, (_, i) => ({
              toolCallId: `c${i}`,
              toolName: 'repo_list',
            })),
          },
        ],
      }) as AiMessageBody;
    const q: AiMessageBody = { role: 'user', text: 'q' };
    const short = [[q], [q, say('Done.')], [q, say('Done.')]];
    const long = [[q], [q, say('word '.repeat(10), 1)], [q, say('word '.repeat(10), 1)]];
    const shortMs = readingMsOf(short, 1);
    const longMs = readingMsOf(long, 1);
    expect(longMs).toBeGreaterThan(shortMs);
    expect(longMs).toBe(10 * LIVE_READING.perWord + 1 * LIVE_READING.perRow);
    const step = (chat: AiMessageBody[][]) =>
      delayOf(
        { chat: 0, phase: 'reveal', n: 1 },
        [[...chat, [...chat[chat.length - 1], q]]],
        ['q']
      );
    expect(step(short)).toBe(LIVE_READING.stepMin);
    expect(step(long)).toBe(longMs);
    const huge = [[q], [q, say('word '.repeat(60), 3)], [q, say('word '.repeat(60), 3)]];
    expect(step(huge)).toBe(LIVE_READING.stepMax);
    expect(contentOf([q, say('a b c', 3)])).toEqual({ words: 4, rows: 3 });
  });
});
