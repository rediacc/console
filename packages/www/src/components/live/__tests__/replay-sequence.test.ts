import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { describe, expect, it } from 'vitest';
import {
  captionAt,
  frameIndexOf,
  initialReplay,
  nextReplay,
  positionsOf,
  REPLAY_TIMING,
  type ReplayState,
  replayDelay,
  SETTLE_WAIT_MS,
  seekCaption,
  startIndexOf,
  trackOf,
} from '../replay-sequence';
import {
  CAPTION_ANCHORS,
  CAPTION_MS,
  CAPTION_SETS,
  captionsOf,
  PLAIN_STEPS,
  progressOf,
  SHOWN_STEPS,
} from '../step-captions';

const plan: WireEvent = { type: 'run_planned', steps: ['config', 'ssh_connect', 'backup_push'] };
const backup: WireEvent[] = [
  plan,
  ...['config', 'ssh_connect', 'backup_push'].flatMap((name): WireEvent[] => [
    { type: 'step_start', name },
    { type: 'step_done', name },
  ]),
  { type: 'result', data: { ok: true } },
];
const timing = { ...REPLAY_TIMING, stepMs: 300, holdMs: 4500 };

/** The states of one pass, from the start frame to the fade. */
function onePass(track: ReturnType<typeof trackOf>): ReplayState[] {
  const pass: ReplayState[] = [initialReplay()];
  for (let i = 0; i < 40; i++) {
    const next = nextReplay(pass[pass.length - 1] as ReplayState, track);
    if (!next.fading && next.pos === 0) break;
    pass.push(next);
  }
  return pass;
}

describe('replay track', () => {
  it('starts on the plan with its invented names folded, never the empty frame', () => {
    const named: WireEvent[] = [plan, { type: 'run_data', key: 'parent', value: 'billing-api' }];
    expect(startIndexOf(named)).toBe(2);
    expect(startIndexOf([{ type: 'step_start', name: 'a' }])).toBe(1);
    expect(startIndexOf([])).toBe(0);
  });

  it('ties each backup caption to a state of the picture', () => {
    const track = trackOf(backup, CAPTION_ANCHORS.backup);
    // start, after backup_push starts, after it is done, one and two beats past the settled end.
    expect(track.start).toBe(1);
    expect(track.anchors).toEqual([0, 5, 6, 8, 9]);
    expect(track.extra).toBe(2);
    expect(positionsOf(track)).toBe(10);
    expect(frameIndexOf(track, 9)).toBe(backup.length);
    expect(captionAt(track, 0)).toBe(0);
    expect(captionAt(track, 4)).toBe(0);
    expect(captionAt(track, 6)).toBe(2);
  });

  it('starts on caption 1, shows each caption at least 2.5 s, holds, fades and starts again', () => {
    const track = trackOf(backup, CAPTION_ANCHORS.backup);
    const pass = onePass(track);
    const state = nextReplay(pass[pass.length - 1] as ReplayState, track);
    const time = new Map<number, number>();
    for (const s of pass.filter((p) => !p.fading)) {
      const caption = captionAt(track, s.pos);
      time.set(caption, (time.get(caption) ?? 0) + replayDelay(s, track, timing));
    }
    expect(state).toEqual(initialReplay());
    for (const ms of time.values()) expect(ms).toBeGreaterThanOrEqual(2500);
    expect(time.size).toBe(CAPTION_ANCHORS.backup.length);
    expect(replayDelay({ pos: 9, fading: true }, track, timing) * 2).toBe(600);
  });

  it('jumps to a caption and wraps', () => {
    const track = trackOf(backup, CAPTION_ANCHORS.backup);
    expect(seekCaption(track, 2)).toEqual({ pos: 6, fading: false });
    expect(seekCaption(track, -1)).toEqual({ pos: 9, fading: false });
    expect(seekCaption(track, 5)).toEqual({ pos: 0, fading: false });
  });

  it('keeps an anchor the stream never reaches on the one before it', () => {
    const track = trackOf(backup, CAPTION_ANCHORS.migrate);
    // compose_down never starts in a backup: its caption stays on the start; the settled ones still land.
    expect(track.anchors).toEqual([0, 0, 8, 9]);
  });
});

describe('step captions', () => {
  it('keeps every caption at six words or fewer, with no em dash', () => {
    for (const set of Object.values(CAPTION_SETS)) {
      for (const text of Object.values(set)) {
        expect(text.split(/\s+/).length, text).toBeLessThanOrEqual(6);
        expect(text).not.toMatch(/—|–|\bGB\b/);
      }
    }
  });

  it('has an anchor per tab caption and plain words for every shown step', () => {
    for (const set of ['fork', 'backup', 'migrate'] as const) {
      expect(CAPTION_ANCHORS[set]).toHaveLength(Object.keys(CAPTION_SETS[set]).length);
      for (const step of SHOWN_STEPS[set]) expect(PLAIN_STEPS[step]).toBeTruthy();
    }
    expect(SHOWN_STEPS.migrate.length).toBeLessThanOrEqual(4);
  });

  it('reads as a numbered progress line', () => {
    const captions = captionsOf((_key, fallback) => fallback ?? '', 'fork');
    expect(progressOf(captions, 1)).toEqual({
      count: 'Step 2 of 4',
      text: 'Fork shares the same disk blocks',
    });
    expect(progressOf(captions, 99).count).toBe('Step 4 of 4');
    expect(captions.intro).toBe('Ask in plain words');
    expect(captions.nav.chat).toBe('Chat {{current}} of {{total}}');
  });
});

describe('round 3 pacing', () => {
  it('holds the end frame for the families settle, and the backup proofs 1.5 s each', () => {
    const track = trackOf(backup, CAPTION_ANCHORS.backup, CAPTION_MS.backup);
    const end = track.last - track.start;
    expect(replayDelay({ pos: end, fading: false }, track, timing)).toBeGreaterThanOrEqual(
      SETTLE_WAIT_MS
    );
    expect(replayDelay({ pos: 8, fading: false }, track, timing)).toBe(1500);
    expect(replayDelay({ pos: 9, fading: false }, track, timing)).toBe(1500);
  });
});
