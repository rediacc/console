import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { describe, expect, it } from 'vitest';
import { heroChats, homeChats, sampleChats } from '../../../data/sample-chats';
import {
  captionOf,
  delayOf,
  firstRowFrameOf,
  type LivePlan,
  type LiveState,
  liveTimeline,
  nextState,
  planOf,
  seekBeat,
} from '../live-sequence';
import { trackOf } from '../replay-sequence';
import { ringOffset } from '../StepNav';
import { CAPTION_ANCHORS } from '../step-captions';
import { initialTab, type TabState, tabPlanOf, tabTimeline } from '../tab-sequence';

const backupEvents: WireEvent[] = [
  { type: 'run_planned', steps: ['config', 'ssh_connect', 'backup_push'] },
  ...['config', 'ssh_connect', 'backup_push'].flatMap((name): WireEvent[] => [
    { type: 'step_start', name },
    { type: 'step_done', name },
  ]),
  { type: 'result', data: { ok: true } },
];
const backupChat = sampleChats.find((c) => c.id === 'back-up-now');
if (!backupChat) throw new Error('no backup chat');
const tabPlan = tabPlanOf(backupChat.messages, trackOf(backupEvents, CAPTION_ANCHORS.backup));

const sceneSegment = (
  start: LiveState,
  state: LiveState,
  plan: LivePlan,
  cues?: readonly number[]
) => segmentOf(liveTimeline(plan, cues), start, state);
const sceneStartOf = (
  start: LiveState | undefined,
  previous: LiveState | undefined,
  state: LiveState,
  plan: LivePlan,
  cues: readonly number[] | undefined,
  manual: boolean
) => startOf(liveTimeline(plan, cues), start, previous, state, manual);

import {
  chatShareOf,
  leftAt,
  resumeDelay,
  sceneSegment as segmentOf,
  sceneStartOf as startOf,
} from '../scene-progress';

/** Plays the timeline from `state` for `count` states, tracking the scene start as the island does. */
function play(plan: LivePlan, state: LiveState, count: number, cues?: readonly number[]) {
  const out: { state: LiveState; start: LiveState; beat: number }[] = [];
  let start = state;
  let previous: LiveState | undefined;
  let at = state;
  for (let i = 0; i < count; i++) {
    start = sceneStartOf(previous ? start : undefined, previous, at, plan, cues, false);
    out.push({ state: at, start, beat: captionOf(at, plan, cues) });
    previous = at;
    at = nextState(at, plan);
  }
  return out;
}

const tour = planOf(heroChats);
const story = planOf(homeChats.slice(-1), true);
const STORY_CUES = [0, 1, 2] as const;

/**
 * Each step of a played timeline: its segment's delay matches the state's, it moves forward, and how it meets the
 * next one (a restart, where the next segment starts empty, or a join).
 */
function stepsOf(plan: LivePlan, cues: readonly number[] | undefined) {
  const states = play(plan, { chat: 0, phase: 'typing', n: 0 }, 400, cues);
  const segs = states.map(({ state, start }) => sceneSegment(start, state, plan, cues));
  return states.slice(0, -1).map(({ state }, i) => {
    const seg = segs[i];
    const next = states[i + 1] as (typeof states)[number];
    return {
      delayOk: seg?.ms === delayOf(state, plan),
      forward: Boolean(seg && seg.to > seg.from),
      restart: next.start === next.state,
      to: seg?.to,
      nextFrom: segs[i + 1]?.from,
    };
  });
}

describe('sceneSegment: elapsed over duration', () => {
  it.each([
    ['a tour', tour, undefined],
    ['a story', story, STORY_CUES],
  ] as const)(
    '%s: each scene fills from empty to full, one state after another',
    (_, plan, cues) => {
      const steps = stepsOf(plan, cues);
      expect(steps.every((s) => s.delayOk && s.forward)).toBe(true);
      const ends = steps.filter((s) => s.restart);
      expect(ends.length).toBeGreaterThan(3);
      // The scene ends exactly full when the timeline leaves it, and the next one starts empty.
      for (const s of ends) {
        expect(s.to).toBeCloseTo(1, 9);
        expect(s.nextFrom).toBe(0);
      }
      // Inside a scene the segments join without a gap.
      for (const s of steps.filter((x) => !x.restart))
        expect(s.nextFrom).toBeCloseTo(s.to ?? -1, 9);
    }
  );

  it("is the scene's elapsed share over its scheduled time", () => {
    const start: LiveState = { chat: 0, phase: 'typing', n: 0 };
    const q = tour.questions[0]?.length ?? 0;
    const states: LiveState[] = [];
    for (let at = start; captionOf(at, tour) === 0; at = nextState(at, tour)) states.push(at);
    // The typing states, then the sent question until the first command row (the "Ask" caption stays).
    expect(states).toHaveLength(q + 1 + firstRowFrameOf(tour.frames[0] ?? []));
    const total = states.reduce((sum, s) => sum + delayOf(s, tour), 0);
    const third = states[3] as LiveState;
    const elapsed = states.slice(0, 3).reduce((sum, s) => sum + delayOf(s, tour), 0);
    expect(sceneSegment(start, third, tour)).toEqual({
      from: elapsed / total,
      to: (elapsed + delayOf(third, tour)) / total,
      ms: delayOf(third, tour),
    });
  });
});

describe('sceneStartOf: reset', () => {
  const typing: LiveState = { chat: 0, phase: 'typing', n: 0 };
  const typed: LiveState = { chat: 0, phase: 'typing', n: 1 };

  it('keeps the start while the timeline plays on inside the scene', () => {
    expect(sceneStartOf(typing, typing, typed, tour, undefined, false)).toBe(typing);
  });

  it('restarts on a manual step, from empty', () => {
    const landed = seekBeat(tour, 0, 0);
    const start = sceneStartOf(typing, typed, landed, tour, undefined, true);
    expect(start).toBe(landed);
    expect(sceneSegment(start, landed, tour)?.from).toBe(0);
  });

  it('restarts on a new scene and on a chat switch', () => {
    const row: LiveState = { chat: 0, phase: 'reveal', n: firstRowFrameOf(tour.frames[0] ?? []) };
    expect(sceneStartOf(typing, typed, row, tour, undefined, false)).toBe(row);
    const other: LiveState = { chat: 1, phase: 'typing', n: 1 };
    expect(sceneStartOf(typing, typed, other, tour, undefined, false)).toBe(other);
  });
});

describe('the paused timer: pause and resume', () => {
  const state: LiveState = { chat: 0, phase: 'reveal', n: 0 };

  it('resumes the same state with what was left, never more than its delay', () => {
    const left = leftAt(2500, 1000, 1800);
    expect(left).toBe(1700);
    expect(resumeDelay({ state, left }, state, 2500)).toBe(1700);
    expect(resumeDelay({ state, left: 9000 }, state, 2500)).toBe(2500);
    expect(leftAt(2500, 1000, 9000)).toBe(0);
  });

  it('waits the full delay for another state (the timeline moved or a step was taken)', () => {
    expect(resumeDelay({ state: { ...state }, left: 100 }, state, 2500)).toBe(2500);
    expect(resumeDelay(undefined, state, 2500)).toBe(2500);
  });

  it('a pause mid-state leaves the ring where the remaining time says', () => {
    const start: LiveState = { chat: 0, phase: 'typing', n: 0 };
    const seg = sceneSegment(start, start, tour);
    if (!seg) throw new Error('no segment');
    const left = leftAt(seg.ms, 0, seg.ms / 2);
    const share = seg.from + ((seg.ms - left) / seg.ms) * (seg.to - seg.from);
    expect(share).toBeCloseTo((seg.from + seg.to) / 2, 9);
  });
});

describe('ringOffset', () => {
  it('draws an empty ring at 0 and a full one at 1, clamped', () => {
    expect(ringOffset(0)).toBe(100);
    expect(ringOffset(1)).toBe(0);
    expect(ringOffset(0.25)).toBe(75);
    expect(ringOffset(-1)).toBe(100);
    expect(ringOffset(2)).toBe(0);
  });
});

describe('the home player picture chats (tab-sequence.ts)', () => {
  it('each scene of a picture chat fills to full and the next starts empty', () => {
    const t = tabTimeline(tabPlan);
    let state = initialTab();
    let start = state;
    let previous: TabState | undefined;
    let restarts = 0;
    for (let i = 0; i < 200; i++) {
      start = startOf(t, previous ? start : undefined, previous, state, false);
      const seg = segmentOf(t, start, state);
      const next = t.next(state);
      const nextStart = startOf(t, start, state, next, false);
      if (nextStart === next) {
        expect(seg?.to).toBeCloseTo(1, 9);
        restarts += 1;
      }
      previous = state;
      state = next;
    }
    expect(restarts).toBeGreaterThan(3);
  });
});

describe('the job chips fill with the chat (chatShareOf)', () => {
  const ring = { key: 3, from: 0.25, to: 0.75, ms: 400, running: true };

  it('fills nothing before the first caption', () => {
    expect(chatShareOf(-1, 4, ring)).toEqual({ key: 3, from: 0, to: 0, ms: 0, running: false });
  });

  it('counts each caption beat as an equal part, filled by its ring', () => {
    expect(chatShareOf(1, 4, ring)).toEqual({
      key: 3,
      from: 1.25 / 4,
      to: 1.75 / 4,
      ms: 400,
      running: true,
    });
    expect(chatShareOf(3, 4, { ...ring, to: 1 }).to).toBe(1);
  });

  it('steps without motion when there is no ring (reduced motion)', () => {
    expect(chatShareOf(1, 4, undefined)).toEqual({
      key: 0,
      from: 0.5,
      to: 0.5,
      ms: 0,
      running: false,
    });
  });

  it('never passes the whole chat (the result step after the last caption)', () => {
    expect(chatShareOf(9, 4, undefined).to).toBe(1);
    expect(chatShareOf(0, 0, ring).to).toBe(0);
  });
});
