import { describe, expect, it } from 'vitest';
import { homeChats } from '../../../data/sample-chats';
import {
  CLOUD_MIN_CANVAS,
  cloudModeOf,
  continuedLine,
  FIGURE_SMALL_CANVAS,
  figureSizeOf,
  finalHoldOf,
  INTENT_TIMING,
  leadOf,
  resultDelayOf,
  resultMsOf,
  typeStartOf,
  worryOf,
} from '../intent';
import {
  delayOf,
  initialState,
  isHolding,
  LIVE_TIMING,
  type LiveState,
  nextState,
  planOf,
  reducedState,
} from '../live-sequence';
import { trackOf } from '../replay-sequence';
import { CAPTION_ANCHORS } from '../step-captions';
import {
  delayOfTab,
  finalHoldMsOf,
  finalTab,
  initialTab,
  isFinalTab,
  nextTab,
  reducedTab,
  type TabState,
  tabPlanOf,
} from '../tab-sequence';

const events = [
  { type: 'run_planned' as const, steps: ['config', 'backup_push'] },
  { type: 'step_start' as const, name: 'config' },
  { type: 'step_done' as const, name: 'config' },
  { type: 'step_start' as const, name: 'backup_push' },
  { type: 'step_done' as const, name: 'backup_push' },
  { type: 'result' as const, data: { ok: true } },
];
const backup = homeChats.find((c) => c.id === 'back-up-now');
if (!backup) throw new Error('no back-up-now chat');
const track = trackOf(events, CAPTION_ANCHORS.backup);

/** Milliseconds from the first frame until the user bubble shows (the cloud's time). */
function tabCloudMs(intent: boolean): number {
  const plan = tabPlanOf(backup?.messages ?? [], track, [], intent);
  let state: TabState = initialTab();
  let ms = 0;
  while (state.phase === 'typing') {
    ms += delayOfTab(state, plan);
    state = nextTab(state, plan);
  }
  return ms;
}

/** Milliseconds of a whole pass of a picture chat, first frame to the end of its fade. */
function tabPassMs(intent: boolean): number {
  const plan = tabPlanOf(backup?.messages ?? [], track, [], intent);
  let state: TabState = initialTab();
  let ms = 0;
  do {
    ms += delayOfTab(state, plan);
    state = nextTab(state, plan);
  } while (state.phase !== 'typing' || state.n !== 0);
  return ms;
}

describe('the intent timing', () => {
  it('fades the cloud in, pauses 1.4 s, then types from about 1.6 s', () => {
    expect(INTENT_TIMING.fadeInMs).toBe(200);
    expect(INTENT_TIMING.pauseMs).toBe(1400);
    expect(INTENT_TIMING.toBubbleMs).toBe(250);
    expect(typeStartOf(LIVE_TIMING.typeStart, false)).toBe(600);
    expect(typeStartOf(LIVE_TIMING.typeStart, true)).toBe(1600);
    // The worry stays readable through the typing, until the bubble.
    const question = backup?.messages[0]?.text ?? '';
    expect(tabCloudMs(true)).toBe(
      1600 + (question.length - 1) * LIVE_TIMING.perChar + LIVE_TIMING.send
    );
    // The typing grows only by the pause.
    expect(tabCloudMs(true) - tabCloudMs(false)).toBe(1000);
  });

  it('grows a chat only by the pause and the result hold', () => {
    const plan = tabPlanOf(backup?.messages ?? [], track, [], false);
    const holdGrowth = finalHoldOf(finalHoldMsOf(plan), true) - finalHoldMsOf(plan);
    expect(tabPassMs(true) - tabPassMs(false)).toBe(1000 + holdGrowth);
  });

  it('holds a finished chat for its last caption and then the 3 s result', () => {
    expect(finalHoldOf(2500, false)).toBe(2500);
    expect(finalHoldOf(2500, true)).toBe(4500);
    expect(finalHoldOf(6000, true)).toBe(6000);
    expect(resultDelayOf(4500)).toBe(1500);
    expect(resultDelayOf(6000)).toBe(3000);
    expect(resultDelayOf(1000)).toBe(0);
  });

  it('ends a picture chat on its final hold, the result in its last 3 s', () => {
    const plan = tabPlanOf(backup?.messages ?? [], track, [], true);
    const end = finalTab(plan);
    expect(isFinalTab(end, plan)).toBe(true);
    expect(isFinalTab(initialTab(), plan)).toBe(false);
    expect(delayOfTab(end, plan)).toBe(finalHoldMsOf(plan));
    expect(finalHoldMsOf(plan) - resultDelayOf(finalHoldMsOf(plan))).toBe(INTENT_TIMING.resultMs);
    const fork = tabPlanOf(backup?.messages ?? [], track, [5000, 6000], true);
    expect(isFinalTab({ ...finalTab(fork), beat: 0 }, fork)).toBe(false);
    expect(isFinalTab(finalTab(fork), fork)).toBe(true);
    expect(delayOfTab({ ...finalTab(fork), beat: 0 }, fork)).toBe(5000);
  });

  it('types the story with the cloud and holds its end for the result', () => {
    const cve = homeChats.find((c) => c.id === 'fix-a-cve');
    if (!cve) throw new Error('no fix-a-cve chat');
    const plan = planOf([cve], true);
    let state: LiveState = initialState(plan);
    expect(state).toEqual({ chat: 0, phase: 'typing', n: 0 });
    expect(delayOf(state, plan)).toBe(1600);
    let ms = 0;
    while (state.phase === 'typing') {
      ms += delayOf(state, plan);
      state = nextState(state, plan);
    }
    expect(ms).toBeGreaterThan(3000);
    const last = (plan.frames[0]?.length ?? 1) - 1;
    const end: LiveState = { chat: 0, phase: 'reveal', n: last };
    expect(isHolding(end, plan)).toBe(true);
    expect(delayOf(end, plan)).toBeGreaterThanOrEqual(
      INTENT_TIMING.resultMs + INTENT_TIMING.captionBeforeResultMs
    );
  });
});

describe('reduced motion', () => {
  it('opens on the typed question beside the worry; without an intent on the finished chat', () => {
    const plan = tabPlanOf(backup?.messages ?? [], track, [], true);
    expect(reducedTab(plan)).toEqual({ phase: 'typing', n: plan.question.length, pos: 0, beat: 0 });
    const plain = tabPlanOf(backup?.messages ?? [], track, [], false);
    expect(reducedTab(plain)).toEqual(finalTab(plain));
    const cve = homeChats.find((c) => c.id === 'fix-a-cve');
    const story = planOf(cve ? [cve] : [], true);
    expect(reducedState(story)).toEqual({
      chat: 0,
      phase: 'typing',
      n: story.questions[0]?.length,
    });
  });
});

describe('after a tour unlock', () => {
  it('waits with the cloud as long as a fresh question, then sends', () => {
    const plan = planOf(homeChats, false, true);
    const unlocking = nextState({ chat: 0, phase: 'unlock', n: 0 }, plan);
    const waiting = nextState(unlocking, plan);
    expect(waiting.wait).toBe(true);
    expect(delayOf(waiting, plan)).toBe(1600);
    const ready = nextState(waiting, plan);
    expect(ready).toEqual({ chat: 0, phase: 'typing', n: plan.questions[0]?.length });
    expect(delayOf(ready, plan)).toBe(LIVE_TIMING.send);
  });
});

describe('where the worry and the result show', () => {
  it('draws the person smaller on a short canvas before the caption fallback', () => {
    expect(figureSizeOf(undefined)).toBe('large');
    expect(figureSizeOf(400)).toBe('large');
    expect(figureSizeOf(FIGURE_SMALL_CANVAS - 1)).toBe('small');
    expect(CLOUD_MIN_CANVAS).toBeLessThan(FIGURE_SMALL_CANVAS);
  });

  it('draws a cloud, static text under reduced motion, the caption line on a short canvas', () => {
    expect(cloudModeOf(false, undefined)).toBe('cloud');
    expect(cloudModeOf(false, 400)).toBe('cloud');
    expect(cloudModeOf(true, 400)).toBe('static');
    expect(cloudModeOf(false, CLOUD_MIN_CANVAS - 1)).toBe('caption');
    expect(cloudModeOf(true, CLOUD_MIN_CANVAS - 1)).toBe('caption');
  });

  it('leads the caption line with the result, else the worry while typing without room', () => {
    expect(leadOf({ mode: 'cloud', typing: true, resultShown: false })).toBeNull();
    expect(leadOf({ mode: 'caption', typing: true, resultShown: false })).toBe('why');
    expect(leadOf({ mode: 'caption', typing: false, resultShown: false })).toBeNull();
    expect(leadOf({ mode: 'cloud', typing: false, resultShown: true })).toBe('result');
    expect(leadOf({ mode: 'static', typing: false, resultShown: true })).toBe('result');
  });

  it('keeps one fixed worry, the alternates only on a manual replay', () => {
    const intent = { worry: 'a', alternates: ['b', 'c'] };
    expect([0, 1, 2, 3].map((n) => worryOf(intent, n))).toEqual(['a', 'a', 'a', 'a']);
    expect([0, 1, 2, 3].map((n) => worryOf(intent, n, true))).toEqual(['a', 'b', 'c', 'a']);
    expect(worryOf({ worry: 'a' }, 3, true)).toBe('a');
  });

  it('holds a long result for its reading time, never under its least (F5 review, items 3 and 4)', () => {
    expect(resultMsOf(['Done'])).toBe(INTENT_TIMING.resultMs);
    const long = 'word '.repeat(20);
    expect(resultMsOf([long])).toBe(INTENT_TIMING.resultBaseMs + 20 * INTENT_TIMING.perWord);
    expect(resultMsOf(['Done'], 6000)).toBe(6000);
    expect(resultMsOf([long, long], 6000)).toBe(
      INTENT_TIMING.resultBaseMs + 40 * INTENT_TIMING.perWord
    );
    expect(finalHoldOf(2500, true, 6000)).toBe(6000 + INTENT_TIMING.captionBeforeResultMs);
    expect(resultDelayOf(7500, 6000)).toBe(1500);
  });

  it("holds the constellation player's result and its also-when line at least 6 s", () => {
    const chat = homeChats.find((c) => c.intent);
    if (!chat?.intent) throw new Error('no chat with an intent');
    const withAlso = { ...chat, intent: { ...chat.intent, alsoWhen: 'A server is being retired' } };
    const plan = planOf([withAlso], true, false, { leastMs: 6000, withAlsoWhen: true });
    const last = (plan.frames[0]?.length ?? 1) - 1;
    const hold = delayOf({ chat: 0, phase: 'reveal', n: last }, plan);
    const result = plan.resultMs?.[0] ?? 0;
    expect(result).toBeGreaterThanOrEqual(6000);
    expect(hold - resultDelayOf(hold, result)).toBe(result);
  });

  it('reads the also-when line as one sentence after its label', () => {
    expect(continuedLine('A new site is ready and the old one closes')).toBe(
      'a new site is ready and the old one closes.'
    );
    expect(continuedLine("I need yesterday's data next to today's")).toBe(
      "I need yesterday's data next to today's."
    );
    expect(continuedLine('AI agents ran commands.')).toBe('AI agents ran commands.');
    expect(continuedLine('An AI agent ran commands on my behalf')).toBe(
      'an AI agent ran commands on my behalf.'
    );
  });
});
