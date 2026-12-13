import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { describe, expect, it } from 'vitest';
import { sampleChats } from '../../../data/sample-chats';
import { PICTURE_ACTS } from '../home-acts';
import { LIVE_READING } from '../live-sequence';
import { positionsOf, trackOf } from '../replay-sequence';
import { CAPTION_ANCHORS } from '../step-captions';
import {
  captionOfTab,
  delayOfTab,
  finalHoldMsOf,
  finalTab,
  initialTab,
  isRunning,
  nextTab,
  seekTab,
  type TabState,
  tabPlanOf,
  viewOfTab,
} from '../tab-sequence';

const backupEvents: WireEvent[] = [
  { type: 'run_planned', steps: ['config', 'ssh_connect', 'backup_push'] },
  ...['config', 'ssh_connect', 'backup_push'].flatMap((name): WireEvent[] => [
    { type: 'step_start', name },
    { type: 'step_done', name },
  ]),
  { type: 'result', data: { ok: true } },
];
const chat = sampleChats.find((c) => c.id === 'back-up-now');
if (!chat) throw new Error('no backup tab chat');
const plan = tabPlanOf(chat.messages, trackOf(backupEvents, CAPTION_ANCHORS.backup));

/** Every state of one pass, from the first typed character to the fade. */
function onePass(): TabState[] {
  const states: TabState[] = [initialTab()];
  for (let i = 0; i < 500; i++) {
    const next = nextTab(states[states.length - 1] as TabState, plan);
    if (next.phase === 'typing' && next.n === 0) break;
    states.push(next);
  }
  return states;
}

describe('a home tab told as a chat', () => {
  it('types, sends, says its line, runs the picture, then answers once the picture settled', () => {
    const phases = [...new Set(onePass().map((s) => s.phase))];
    expect(phases).toEqual(['typing', 'sent', 'line', 'run', 'answer', 'fade']);
    const at = (phase: TabState['phase']) => onePass().find((s) => s.phase === phase) as TabState;
    expect(viewOfTab(at('typing'), plan).messages).toEqual([]);
    expect(viewOfTab(at('sent'), plan).messages).toEqual([chat.messages[0]]);
    const line = viewOfTab(at('line'), plan).messages[1];
    expect(line?.text).toBe('Backing up billing-api to the encrypted store. ');
    expect(line?.runs).toBeUndefined();
    const run = viewOfTab(at('run'), plan).messages[1];
    expect(run?.runs).toHaveLength(1);
    expect(run?.text).not.toContain('Done');
    expect(viewOfTab(at('answer'), plan).messages[1]?.text).toContain('Done');
  });

  it('keeps the row Running until the picture settled, then shows the last caption', () => {
    const runs = onePass().filter((s) => s.phase === 'run');
    const last = runs[runs.length - 1] as TabState;
    expect(last.pos).toBe(positionsOf(plan.track) - 1);
    expect(isRunning(last, plan)).toBe(false);
    expect(runs.slice(0, -1).every((s) => isRunning(s, plan))).toBe(true);
    expect(captionOfTab(finalTab(plan), plan)).toBe(CAPTION_ANCHORS.backup.length - 1);
    // Before the picture plays no step caption shows (the intro line does), F5 review item 1.
    expect(captionOfTab(initialTab(), plan)).toBe(-1);
    for (const s of onePass().filter((x) => ['typing', 'sent', 'line'].includes(x.phase)))
      expect(captionOfTab(s, plan)).toBe(-1);
    expect(captionOfTab({ ...initialTab(), phase: 'run' }, plan)).toBe(0);
  });

  it('jumps to each caption: its picture state, the last with the answer', () => {
    for (let i = 0; i < CAPTION_ANCHORS.backup.length; i++) {
      expect(captionOfTab(seekTab(plan, i), plan)).toBe(i);
    }
    expect(seekTab(plan, CAPTION_ANCHORS.backup.length - 1)).toEqual(finalTab(plan));
    expect(seekTab(plan, -1)).toEqual(finalTab(plan));
    expect(delayOfTab(finalTab(plan), plan)).toBeGreaterThanOrEqual(3000);
  });

  it('tells the picture chats with the command each one stands for', () => {
    for (const [id, act] of Object.entries(PICTURE_ACTS)) {
      const tab = sampleChats.find((c) => c.id === id);
      const line = tab?.messages[1]?.runs?.[0]?.commandLine;
      expect(line, id).toBe(act.command);
      expect(tab?.messages[1]?.steps).toHaveLength(3);
      expect(tab?.family, id).toBe(act.family);
    }
  });
});

describe('a tab that tells more after its picture settles (the Fork tab windows)', () => {
  const after = [5000, 3500, 4000, 6000];
  const forkPlan = tabPlanOf(chat.messages, plan.track, after);
  const own = CAPTION_ANCHORS.backup.length;

  function forkPass(): TabState[] {
    const states: TabState[] = [initialTab()];
    for (let i = 0; i < 500; i++) {
      const next = nextTab(states[states.length - 1] as TabState, forkPlan);
      if (next.phase === 'typing' && next.n === 0) break;
      states.push(next);
    }
    return states;
  }

  it('shows each later step after the answer, in order, then fades', () => {
    const states = forkPass();
    expect([...new Set(states.map((s) => s.phase))]).toEqual([
      'typing',
      'sent',
      'line',
      'run',
      'answer',
      'after',
      'fade',
    ]);
    const later = states.filter((s) => s.phase === 'after');
    expect(later.map((s) => s.beat)).toEqual([0, 1, 2, 3]);
    expect(later.map((s) => delayOfTab(s, forkPlan))).toEqual(after);
    expect(later.map((s) => captionOfTab(s, forkPlan))).toEqual([own, own + 1, own + 2, own + 3]);
    const fade = states[states.length - 1] as TabState;
    expect(viewOfTab(fade, forkPlan).beat).toBe(3);
    expect(captionOfTab(fade, forkPlan)).toBe(own + 3);
  });

  it('keeps the reply and the settled picture under the later steps', () => {
    const at = seekTab(forkPlan, own + 1);
    const view = viewOfTab(at, forkPlan);
    expect(view.beat).toBe(1);
    expect(view.messages).toEqual([...chat.messages]);
    expect(view.running).toBe(false);
    expect(isRunning(at, forkPlan)).toBe(false);
    expect(viewOfTab(seekTab(forkPlan, own - 1), forkPlan).beat).toBe(-1);
  });

  it('jumps to every caption, and reduced motion shows the last later step', () => {
    for (let i = 0; i < own + after.length; i++) {
      expect(captionOfTab(seekTab(forkPlan, i), forkPlan)).toBe(i);
    }
    expect(finalTab(forkPlan)).toEqual(seekTab(forkPlan, own + after.length - 1));
    expect(seekTab(forkPlan, -1)).toEqual(finalTab(forkPlan));
    expect(viewOfTab(finalTab(forkPlan), forkPlan).beat).toBe(after.length - 1);
  });

  it('leaves a tab without later steps as it was', () => {
    expect(plan.after).toEqual([]);
    expect(viewOfTab(finalTab(plan), plan).beat).toBe(-1);
    expect(nextTab(finalTab(plan), plan).phase).toBe('fade');
  });
});

describe('reading time (F5 review, item 4)', () => {
  const [question, reply] = chat.messages;
  if (!question || !reply) throw new Error('no question or reply');
  const longText = 'word '.repeat(20);
  const steps = reply.steps ?? [];
  const longReply = {
    ...reply,
    text: `${longText}${reply.text.slice(steps[0]?.textChars ?? 0)}`,
    steps: steps.map((s, i) => (i === 0 ? { ...s, textChars: longText.length } : s)),
  };
  const long = tabPlanOf([question, longReply], plan.track);

  it('holds a long assistant line for its reading time, a short one for the usual beat', () => {
    const line = { ...initialTab(), phase: 'line' } as const;
    // "Backing up billing-api to the encrypted store.": 7 words.
    expect(delayOfTab(line, plan)).toBe(Math.max(1800, 7 * LIVE_READING.perWord));
    expect(delayOfTab(line, long)).toBe(20 * LIVE_READING.perWord);
  });

  it('holds a long result past the 3 s', () => {
    const withResult = tabPlanOf(chat.messages, plan.track, [], true, 6000);
    expect(finalHoldMsOf(withResult)).toBeGreaterThanOrEqual(6000 + 1500);
  });
});
