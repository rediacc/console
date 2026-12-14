import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import { describe, expect, it } from 'vitest';
import { heroChats as sampleChats } from '../../../data/sample-chats';
import { CLICK_REASON } from '../hold-reasons';
import {
  captionOf,
  contentOf,
  delayOf,
  finalState,
  firstRowFrameOf,
  framesOf,
  initialState,
  isHolding,
  LIVE_READING,
  LIVE_TIMING,
  type LivePlan,
  type LiveState,
  nextState,
  partialReply,
  planOf,
  readingMsOf,
  resumeHeld,
  seekBeat,
  stepBeat,
  TOUR_CAPTIONS,
  viewOf,
} from '../live-sequence';
import { askPlanOf, pathChatOf, pickingMsOf } from '../question-path';
import { CAPTION_SETS, STORY_CAPTIONS } from '../step-captions';

const plan = planOf(sampleChats);
const cve = sampleChats.find((chat) => chat.id === 'fix-a-cve');
if (!cve) throw new Error('no fix-a-cve sample chat');
const story = planOf([cve], true);
/** The story as the player tells it: the card's recommended path, with the card's two beats. */
const pathStory = askPlanOf(planOf([pathChatOf(cve)], true), pickingMsOf(cve));
const callsOf = (m: AiMessageBody) => (m.steps ?? []).flatMap((s) => s.calls ?? []);

/** Every state from the first until the first chat starts typing again. */
function statesOfOneLoop(): LiveState[] {
  const states: LiveState[] = [initialState(plan)];
  for (let guard = 0; guard < 10_000; guard++) {
    const next = nextState(states[states.length - 1] as LiveState, plan);
    states.push(next);
    if (next.phase === 'typing' && next.n === 0 && next.chat === 0) break;
  }
  return states;
}

/** The chats started, the typed views, the total time and the phases of one loop. */
function playOneLoop() {
  const states = statesOfOneLoop();
  const typing = states.filter((s) => s.phase === 'typing');
  const started = typing.filter((s) => s.n === 0).map((s) => sampleChats[s.chat]?.id ?? '');
  const typed = typing.map((s) => ({ chat: s.chat, ...viewOf(s, plan) }));
  const total = states.slice(0, -1).reduce((sum, s) => sum + delayOf(s, plan), 0);
  const before = states.filter((s, i) => s.phase !== 'typing' && states[i + 1]?.phase === 'typing');
  return { started, typed, total, phases: states.map((s) => s.phase), before };
}

/** Whether a message holds a call for an approval. */
const holdsACall = (m: AiMessageBody) => callsOf(m).some((c) => c.outcome === 'held');

describe('live chat sequence (tour)', () => {
  it('starts on the first chat complete: the server render and the reduced-motion view', () => {
    const state = initialState(plan);
    expect(state).toEqual(finalState(plan));
    expect(isHolding(state, plan)).toBe(true);
    const view = viewOf(state, plan);
    expect(view.messages).toEqual(sampleChats[0]?.messages);
    expect(view).toMatchObject({ value: '', running: false, approval: false, fading: false });
  });

  it('grows a reply one model step at a time and ends on the whole chat', () => {
    for (const [i, chat] of sampleChats.entries()) {
      const chatFrames = plan.frames[i] ?? [];
      expect(chatFrames[0]?.messages).toEqual([chat.messages[0]]);
      // A chat that holds a call merges its resumed row in place (resumeHeld): its last frame is shorter.
      const holds = chat.messages.some(holdsACall);
      if (!holds) expect(chatFrames.at(-1)?.messages).toEqual(chat.messages);
    }
    const reply = cve.messages[1];
    if (!reply) throw new Error('fix-a-cve has no reply');
    const first = partialReply(reply, 1);
    expect(first.steps).toHaveLength(1);
    expect(first.text).toBe('');
    expect(partialReply(reply, reply.steps?.length ?? 0)).toBe(reply);
  });

  it('types the question, sends it, reveals the reply, holds, fades, then moves on and loops', () => {
    const { started, typed, total, phases, before } = playOneLoop();
    expect(before.every((s) => s.phase === 'fade')).toBe(true);
    expect(started).toEqual([...sampleChats.slice(1), sampleChats[0]].map((chat) => chat.id));
    for (const view of typed) {
      expect(plan.questions[view.chat]?.startsWith(view.value)).toBe(true);
      expect(view.messages).toEqual([]);
    }
    expect(phases.filter((p) => p === 'fade')).toHaveLength(sampleChats.length);
    expect(total).toBeGreaterThan(sampleChats.length * LIVE_READING.holdMin);
  });

  it('fades the finished chat out over the fade beat before the next one types', () => {
    const hold = initialState(plan);
    const fade = nextState(hold, plan);
    expect(fade).toEqual({ ...hold, phase: 'fade' });
    expect(viewOf(fade, plan)).toMatchObject({ fading: true, running: false });
    expect(viewOf(fade, plan).messages).toEqual(viewOf(hold, plan).messages);
    expect(delayOf(fade, plan)).toBe(LIVE_TIMING.fade);
    expect(nextState(fade, plan)).toEqual({ chat: 1, phase: 'typing', n: 0 });
  });

  it('types about 35 ms per character and holds a finished answer 3 to 6 s', () => {
    const typing: LiveState = { chat: 1, phase: 'typing', n: 3 };
    expect(delayOf(typing, plan)).toBe(35);
    for (const [chat, frames] of plan.frames.entries()) {
      const hold = delayOf({ chat, phase: 'reveal', n: frames.length - 1 }, plan);
      expect(hold).toBeGreaterThanOrEqual(3000);
      expect(hold).toBeLessThanOrEqual(6000);
    }
    const sent = nextState({ chat: 1, phase: 'typing', n: plan.questions[1]?.length ?? 0 }, plan);
    expect(sent).toEqual({ chat: 1, phase: 'reveal', n: 0 });
    expect(viewOf(sent, plan)).toMatchObject({ value: '', running: true });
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
    const f = (...frames: AiMessageBody[][]) => frames.map((messages) => ({ messages }));
    const short = f([q], [q, say('Done.')], [q, say('Done.')]);
    const long = f([q], [q, say('word '.repeat(10), 1)], [q, say('word '.repeat(10), 1)]);
    const shortMs = readingMsOf(short, 1);
    const longMs = readingMsOf(long, 1);
    expect(longMs).toBeGreaterThan(shortMs);
    expect(longMs).toBe(10 * LIVE_READING.perWord + LIVE_READING.perRow);
    const step = (chat: { messages: AiMessageBody[] }[]) => {
      const one: LivePlan = {
        frames: [[...chat, { messages: [q] }]],
        questions: ['q'],
        story: true,
        unlock: false,
      };
      return delayOf({ chat: 0, phase: 'reveal', n: 1 }, one);
    };
    expect(step(short)).toBe(LIVE_READING.stepMin);
    expect(step(long)).toBe(longMs);
    const huge = f([q], [q, say('word '.repeat(60), 3)], [q, say('word '.repeat(60), 3)]);
    expect(step(huge)).toBe(LIVE_READING.stepMax);
    expect(contentOf([q, say('a b c', 3)])).toEqual({ words: 4, rows: 3 });
  });

  it('captions the tour in four beats: ask, run (with the first command row), see, answer', () => {
    expect(TOUR_CAPTIONS).toBe(Object.keys(CAPTION_SETS.hero).length);
    const row = firstRowFrameOf(plan.frames[1] ?? []);
    expect(row).toBeGreaterThan(0);
    expect(captionOf({ chat: 1, phase: 'typing', n: 4 }, plan)).toBe(0);
    // The sent question alone keeps "Ask" (F5 review, item 4: "Runs one rdc command" over an empty panel).
    expect(captionOf({ chat: 1, phase: 'reveal', n: 0 }, plan)).toBe(0);
    expect(captionOf({ chat: 1, phase: 'reveal', n: row }, plan)).toBe(1);
    const last = (plan.frames[1]?.length ?? 1) - 1;
    if (row + 1 < last) expect(captionOf({ chat: 1, phase: 'reveal', n: row + 1 }, plan)).toBe(2);
    expect(captionOf({ chat: 1, phase: 'reveal', n: last }, plan)).toBe(3);
    expect(captionOf({ chat: 1, phase: 'fade', n: last }, plan)).toBe(3);
  });
});

describe('the vulnerability story: rehearse on a safe copy, then production after the passkey', () => {
  const frames = framesOf(cve.messages);
  const rowStates = (messages: AiMessageBody[]) =>
    messages.flatMap(callsOf).map((c) => `${c.toolCallId}:${c.outcome}`);
  const lineOf = (messages: AiMessageBody[], id: string) =>
    messages.flatMap((m) => m.runs ?? []).find((r) => r.toolCallId === id)?.commandLine;

  it('checks, rehearses on its own, snapshots, waits for the passkey, then fixes production and checks again', () => {
    const r = (n: number) => Array.from({ length: n }, (_, i) => `c${i + 1}:ok`);
    expect(frames.map((f) => rowStates(f.messages))).toEqual([
      [],
      r(1),
      // The scope and egress card is asked and answered before the copy starts.
      r(1),
      r(1),
      r(2),
      [...r(2), 'c3:held'],
      [...r(2), 'c3:held'],
      r(3),
      r(5),
      r(6),
      [...r(6), 'c7:held'],
      [...r(6), 'c7:held'],
      r(7),
      r(9),
      r(9),
    ]);
    const marked = (key: 'held' | 'approval' | 'resolved') =>
      frames.flatMap((f, i) => (f[key] ? [i] : []));
    // Two holds: one click starts the copy, the passkey starts production.
    expect(marked('held')).toEqual([5, 10]);
    expect(marked('approval')).toEqual([6, 11]);
    expect(marked('resolved')).toEqual([7, 12]);
    const last = frames.at(-1)?.messages ?? [];
    // Strategy S1: the rehearsal fork, its start, the snapshot (an immutable fork), production waits.
    expect(lineOf(last, 'c2')).toBe('rdc repo fork billing-api@fra-1 --tag fix');
    expect(lineOf(last, 'c3')).toBe('rdc repo up billing-api:fix@fra-1');
    expect(lineOf(last, 'c6')).toBe('rdc repo fork billing-api@fra-1 --immutable --tag before-fix');
    expect(lineOf(last, 'c7')).toBe('rdc repo up billing-api@fra-1');
    const held = frames[5]?.messages.flatMap(callsOf).find((c) => c.outcome === 'held');
    expect(held?.reason).toBe(CLICK_REASON);
    const production = frames[10]?.messages.flatMap(callsOf).find((c) => c.outcome === 'held');
    expect(production?.reason).toBe('Waiting for your passkey');
  });

  it('switches the held row in place, and shows the answer only after it switched', () => {
    const before = cve.messages.slice(0, 6);
    const resumed = cve.messages[6];
    if (before.length !== 6 || !resumed) throw new Error('fix-a-cve has seven messages');
    const out = resumeHeld(before, resumed);
    expect(out?.done[5]?.runs?.map((r) => r.toolCallId)).toEqual(['c6', 'c7']);
    expect(out?.rest.runs?.map((r) => r.toolCallId)).toEqual(['c8', 'c9']);
    expect(out?.rest.text).toBe(resumed.text);
    expect(resumeHeld(cve.messages.slice(0, 1), cve.messages[1] as AiMessageBody)).toBeUndefined();
    const texts = (i: number) => frames[i]?.messages.map((m) => m.text).join(' ') ?? '';
    expect(texts(12)).not.toContain('no longer exposed');
    expect(texts(14)).toContain('no longer exposed');
  });

  it('paces the approval: waiting 3 s, the passkey moment (prompt 2 s, tick 0.4 s), Succeeded 3 s', () => {
    const at = (n: number) => delayOf({ chat: 0, phase: 'reveal', n }, story);
    expect(at(5)).toBe(3000);
    expect(at(6)).toBe(LIVE_TIMING.approval);
    expect(LIVE_TIMING.approval).toBe(1150 + 2000 + 400);
    expect(at(7)).toBe(3000);
    expect(viewOf({ chat: 0, phase: 'reveal', n: 6 }, story)).toMatchObject({ approval: true });
  });
});

describe('live chat sequence (story)', () => {
  it('types its question (the worry cloud shows meanwhile), then holds the question, sent', () => {
    const state = initialState(story);
    expect(state).toEqual({ chat: 0, phase: 'typing', n: 0 });
    expect(viewOf(state, story).messages).toEqual([]);
    // No step caption over the worry and the question (F5 review, item 1): the intro line shows.
    expect(captionOf(state, story, STORY_CAPTIONS['fix-a-cve'].cues)).toBe(-1);
    const sent = { chat: 0, phase: 'reveal', n: 0 } as const;
    expect(viewOf(sent, story).messages).toEqual([cve.messages[0]]);
    expect(delayOf(sent, story)).toBe(LIVE_TIMING.start);
    expect(captionOf(sent, story, STORY_CAPTIONS['fix-a-cve'].cues)).toBe(-1);
  });

  it('tells one chat and loops through a fade back to typing its question', () => {
    let state = initialState(story);
    const seen: LiveState[] = [];
    for (let i = 0; i < 200; i++) {
      seen.push(state);
      state = nextState(state, story);
    }
    expect(seen.every((s) => s.chat === 0)).toBe(true);
    const fade = seen.findIndex((s) => s.phase === 'fade');
    expect(fade).toBeGreaterThan(0);
    expect(seen[fade + 1]).toEqual(initialState(story));
  });

  it('cues each AI caption on its frame of the recommended path', () => {
    const story0 = STORY_CAPTIONS['fix-a-cve'];
    if (!story0) throw new Error('no fix-a-cve story captions');
    expect(story0.cues).toHaveLength(10);
    const at = (n: number) => captionOf({ chat: 0, phase: 'reveal', n }, pathStory, story0.cues);
    const frames = Array.from({ length: pathStory.frames[0]?.length ?? 0 }, (_, n) => n);
    expect(frames.map(at)).toEqual([-1, 0, 1, 1, 1, 2, 2, 3, 4, 4, 4, 5, 6, 7, 8, 8, 9, 9]);
    // The exposure caption starts with the check's row, the second with the card.
    expect(firstRowFrameOf(pathStory.frames[0] ?? [])).toBe(story0.cues[0]);
    expect(pathStory.frames[0]?.[story0.cues[1] ?? -1]?.ms).toBeGreaterThanOrEqual(4000);
    // The click on the copy (caption 4), then the passkey on production (caption 8).
    expect(pathStory.frames[0]?.[story0.cues[4] ?? -1]?.held).toBe(true);
    expect(pathStory.frames[0]?.[story0.cues[8] ?? -1]?.approval).toBe(true);
  });
});

describe('live chat sequence (tour that unlocks first)', () => {
  const locked = planOf(sampleChats, false, true);

  it('opens on the locked config, unlocks with the passkey moment, then types the first question', () => {
    const start = initialState(locked);
    expect(start).toEqual({ chat: 0, phase: 'unlock', n: 0 });
    expect(viewOf(start, locked)).toMatchObject({
      unlock: 'locked',
      messages: [],
      value: locked.questions[0],
    });
    expect(delayOf(start, locked)).toBe(1500);
    const unlocking = nextState(start, locked);
    expect(viewOf(unlocking, locked).unlock).toBe('unlocking');
    expect(delayOf(unlocking, locked)).toBe(LIVE_TIMING.unlock);
    expect(LIVE_TIMING.unlock).toBe(1150 + 2000 + 400);
    // The question waits in the bar beside its worry's cloud, then sends (intent.ts).
    const sent = { chat: 0, phase: 'typing', n: locked.questions[0]?.length ?? 0, wait: true };
    expect(nextState(unlocking, locked)).toEqual(sent);
    expect(delayOf(nextState(unlocking, locked), locked)).toBe(1600);
    expect(captionOf(start, locked)).toBe(-1);
  });

  it('unlocks once per page view: the loop comes back to the first question, never to the lock', () => {
    let state = initialState(locked);
    let unlocks = 0;
    let firstQuestions = 0;
    for (let i = 0; i < 5000 && firstQuestions < 2; i++) {
      state = nextState(state, locked);
      if (state.phase === 'unlock') unlocks++;
      if (state.phase === 'typing' && state.chat === 0 && state.n === 0) firstQuestions++;
    }
    expect(firstQuestions).toBe(2);
    expect(unlocks).toBe(1);
  });

  it('never unlocks a story, and reduced motion keeps the first chat complete', () => {
    expect(planOf([cve], true, true).unlock).toBe(false);
    expect(finalState(locked)).toEqual(finalState(plan));
  });
});

describe('the step control (navigation)', () => {
  it('jumps to each tour beat of a chat: question typed, first row, the frame after it, finished', () => {
    const q = plan.questions[1]?.length ?? 0;
    const last = (plan.frames[1]?.length ?? 1) - 1;
    const row = firstRowFrameOf(plan.frames[1] ?? []);
    expect(seekBeat(plan, 1, 0)).toEqual({ chat: 1, phase: 'typing', n: q });
    expect(seekBeat(plan, 1, 1)).toEqual({ chat: 1, phase: 'reveal', n: row });
    expect(seekBeat(plan, 1, 2)).toEqual({ chat: 1, phase: 'reveal', n: Math.min(row + 1, last) });
    expect(seekBeat(plan, 1, 3)).toEqual({ chat: 1, phase: 'reveal', n: last });
    for (const beat of row + 1 < last ? [0, 1, 2, 3] : [0, 1, 3])
      expect(captionOf(seekBeat(plan, 1, beat), plan)).toBe(beat);
  });

  it('steps from the intro line (no caption yet) to the first cue, and back to the end', () => {
    const cues = STORY_CAPTIONS['fix-a-cve'].cues;
    const intro = { chat: 0, phase: 'reveal', n: 0 } as const;
    expect(stepBeat(pathStory, intro, 1, cues)).toEqual(seekBeat(pathStory, 0, 0, cues));
    expect(stepBeat(pathStory, intro, -1, cues)).toEqual(
      seekBeat(pathStory, 0, cues.length - 1, cues)
    );
  });

  it('steps across chats in a tour and wraps; from the unlock, next is the first question', () => {
    const lastBeat = seekBeat(plan, 0, 3);
    expect(stepBeat(plan, lastBeat, 1)).toEqual(seekBeat(plan, 1, 0));
    expect(stepBeat(plan, seekBeat(plan, 1, 0), -1)).toEqual(lastBeat);
    expect(stepBeat(plan, seekBeat(plan, 0, 0), -1)).toEqual(
      seekBeat(plan, plan.frames.length - 1, 3)
    );
    const locked = planOf(sampleChats, false, true);
    const start = initialState(locked);
    expect(stepBeat(locked, start, 1)).toEqual(seekBeat(locked, 0, 0));
    expect(stepBeat(locked, start, -1)).toEqual(start);
  });

  it('jumps to each story cue and wraps within the story', () => {
    const cues = STORY_CAPTIONS['fix-a-cve'].cues;
    const last = (pathStory.frames[0]?.length ?? 1) - 1;
    cues.forEach((cue, beat) => {
      const n = beat === cues.length - 1 ? last : cue;
      expect(seekBeat(pathStory, 0, beat, cues)).toEqual({ chat: 0, phase: 'reveal', n });
    });
    const lastBeat = seekBeat(pathStory, 0, cues.length - 1, cues);
    expect(stepBeat(pathStory, lastBeat, 1, cues)).toEqual(seekBeat(pathStory, 0, 0, cues));
  });
});

describe('the hero pace (round 3)', () => {
  it('keeps every tour step at 3 s or less, the passkey moment whole', () => {
    for (const [chat, frames] of plan.frames.entries()) {
      const steps = frames.slice(0, -1).map((frame, n) => ({
        approval: Boolean(frame.approval),
        ms: delayOf({ chat, phase: 'reveal', n }, plan),
      }));
      for (const { approval, ms } of steps) {
        expect(ms).toBeLessThanOrEqual(approval ? LIVE_TIMING.approval : 3000);
      }
    }
  });

  it('holds each answer 2.5 to 3 s, stretched for a chat with a result to its reading time', () => {
    const holdOf = (p: LivePlan, chat: number) =>
      delayOf({ chat, phase: 'reveal', n: (p.frames[chat]?.length ?? 1) - 1 }, p);
    // 1.5 s of the last caption, then the result: 3 s, or its reading time when longer (intent.ts resultMsOf).
    for (const [chat] of plan.frames.entries()) {
      const result = plan.resultMs?.[chat] ?? 0;
      expect(result).toBeGreaterThanOrEqual(3000);
      expect(holdOf(plan, chat)).toBe(result + 1500);
    }
    const plain = planOf(sampleChats.map(({ messages }) => ({ messages })));
    for (const [chat] of plain.frames.entries()) {
      expect(holdOf(plain, chat)).toBeGreaterThanOrEqual(2500);
      expect(holdOf(plain, chat)).toBeLessThanOrEqual(3000);
    }
  });
});
