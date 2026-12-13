import { describe, expect, it } from 'vitest';
import { sampleChats } from '../../../data/sample-chats';
import {
  delayOf,
  framesOf,
  initialState,
  isHolding,
  LIVE_TIMING,
  type LiveState,
  nextState,
  partialReply,
  questionOf,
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
    expect(total).toBeGreaterThan(sampleChats.length * LIVE_TIMING.hold);
  });

  it('types about 35 ms per character and holds the finished chat about 4 s', () => {
    const typing: LiveState = { chat: 1, phase: 'typing', n: 3 };
    expect(delayOf(typing, frames, questions)).toBe(35);
    expect(delayOf(initialState(frames), frames, questions)).toBe(4000);
    const sent = nextState(
      { chat: 1, phase: 'typing', n: questions[1]?.length ?? 0 },
      frames,
      questions
    );
    expect(sent).toEqual({ chat: 1, phase: 'reveal', n: 0 });
    expect(viewOf(sent, frames, questions)).toMatchObject({ value: '', running: true });
  });
});
