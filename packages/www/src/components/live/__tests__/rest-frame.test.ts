import { describe, expect, it } from 'vitest';
import { homeChats } from '../../../data/sample-chats';
import {
  delayOf,
  initialState,
  type LiveState,
  nextState,
  planOf,
  restState,
} from '../live-sequence';
import { trackOf } from '../replay-sequence';
import { CAPTION_ANCHORS } from '../step-captions';
import {
  delayOfTab,
  initialTab,
  nextTab,
  restTab,
  type TabState,
  tabPlanOf,
  viewOfTab,
} from '../tab-sequence';

// The first frame at rest (pages review 2026-12-14: an empty bar under the worry read as a blank panel).
const events = [
  { type: 'run_planned' as const, steps: ['config'] },
  { type: 'step_start' as const, name: 'config' },
  { type: 'step_done' as const, name: 'config' },
  { type: 'result' as const, data: { ok: true } },
];
const backup = homeChats.find((c) => c.id === 'back-up-now');
const cve = homeChats.find((c) => c.id === 'fix-a-cve');
if (!backup || !cve) throw new Error('missing home chats');
const track = trackOf(events, CAPTION_ANCHORS.backup);

describe('a picture chat at rest', () => {
  it('opens on the question in full, holds it with the worry, sends, and loops back to typing', () => {
    const plan = tabPlanOf(backup.messages, track, [], true);
    const rest = restTab(plan);
    expect(rest).toMatchObject({ phase: 'typing', n: plan.question.length, rest: true });
    expect(delayOfTab(rest, plan)).toBe(delayOfTab(initialTab(), plan));
    const sent: TabState = nextTab(rest, plan);
    expect(sent).toEqual({ phase: 'sent', n: plan.question.length, pos: 0, beat: 0 });
  });

  it('opens the first play on the question already asked, beside the worry, and then plays on as ever', () => {
    const plan = tabPlanOf(backup.messages, track, [], true);
    const opening = restTab(plan, true);
    expect(viewOfTab(opening, plan)).toMatchObject({
      messages: [backup.messages[0]],
      value: '',
      running: false,
    });
    // The worry's cloud shows while the question is not sent yet.
    expect(opening.phase).toBe('typing');
    expect(delayOfTab(opening, plan)).toBe(delayOfTab(restTab(plan), plan));
    expect(nextTab(opening, plan)).toEqual(nextTab(restTab(plan), plan));
    // Any later play, and the server's frame of a chat without an intent, stay as they were.
    expect(viewOfTab(restTab(plan), plan)).toMatchObject({ messages: [], value: plan.question });
    expect(restTab(tabPlanOf(backup.messages, track, [], false), true)).toEqual(initialTab());
  });

  it('types from nothing without an intent', () => {
    const plain = tabPlanOf(backup.messages, track, [], false);
    expect(restTab(plain)).toEqual(initialTab());
  });
});

describe('a story at rest', () => {
  it('opens on the question in full, waits with the worry, then sends', () => {
    const plan = planOf([cve], true);
    const rest = restState(plan);
    expect(rest).toEqual({ chat: 0, phase: 'typing', n: plan.questions[0]?.length, wait: true });
    expect(delayOf(rest, plan)).toBe(delayOf(initialState(plan), plan));
    let state: LiveState = nextState(rest, plan);
    expect(state).toMatchObject({ phase: 'typing', n: plan.questions[0]?.length });
    expect(state.wait).toBeUndefined();
    state = nextState(state, plan);
    expect(state.phase).toBe('reveal');
  });
});
