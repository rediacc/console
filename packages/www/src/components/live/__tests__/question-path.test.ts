import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SampleChatSchema, sampleChats } from '../../../data/sample-chats';
import safeOs from '../../../data/sample-chats/solutions/safe-os-testing.json';
import {
  delayOf,
  initialState,
  type LivePlan,
  type LiveState,
  nextState,
  planOf,
  seekBeat,
  viewOf,
} from '../live-sequence';
import { PATH_FAMILY, pictureRunOf } from '../picture-run';
import { PATH_CAPTIONS, pathCuesOf, storyOf } from '../question-captions';
import {
  ASK_TIMING,
  type AskFrame,
  askAtOf,
  askBeatOf,
  askPlanOf,
  defaultBranchOf,
  IDLE_ACT,
  optionAtKey,
  optionBranchesOf,
  type PickAct,
  pathChatOf,
  pathFramesOf,
  pickedStateOf,
  pickingMsOf,
  pickScript,
  recommendedIndexOf,
  runScript,
  typedBranch,
  typedEndOf,
  typesOrder,
} from '../question-path';
import { CAPTION_SETS, STORY_CAPTIONS } from '../step-captions';

// The card chats (cards v2, 2026-12-14): the fix of the main chats and the OS update of the safe-os-testing page.
const carded = [
  ...sampleChats.filter((chat) => chat.trunk && chat.branches),
  SampleChatSchema.parse(safeOs),
];
const chatOf = (id: string) => {
  const chat = carded.find((c) => c.id === id);
  if (!chat) throw new Error(`no card chat ${id}`);
  return chat;
};
const cve = chatOf('fix-a-cve');
const os = chatOf('safe-os-testing');
const plainOf = (id: string) => {
  const chat = sampleChats.find((c) => c.id === id);
  if (!chat) throw new Error(`no chat ${id}`);
  return chat;
};
const backups = plainOf('check-backups');
const move = plainOf('move-a-repo');

/** A story plan of one chat's path, as QuestionChat.tsx builds it. */
const planFor = (chat: (typeof carded)[number], branch?: string): LivePlan =>
  askPlanOf(planOf([pathChatOf(chat, branch)], true), pickingMsOf(chat, branch));

const branchesOf = (chat: (typeof carded)[number]) => Object.keys(chat.branches ?? {});
const byName = (a: string | undefined, b: string | undefined) => (a ?? '').localeCompare(b ?? '');

/** Every command path a JSON value names (a run ref's `pathKey`), into `keys`. */
function pathKeysOf(value: unknown, keys: Set<string>): Set<string> {
  if (Array.isArray(value)) for (const v of value) pathKeysOf(v, keys);
  else if (value && typeof value === 'object') {
    const o = value as Record<string, unknown>;
    if (typeof o.pathKey === 'string' && typeof o.commandLine === 'string') keys.add(o.pathKey);
    for (const v of Object.values(o)) pathKeysOf(v, keys);
  }
  return keys;
}

/** The family a command path's overlay names, or undefined without an overlay. */
function overlayFamilyOf(dir: string, key: string): string | undefined {
  const file = `${dir}${key.replaceAll(' ', '.')}.json`;
  if (!existsSync(file)) return undefined;
  return (JSON.parse(readFileSync(file, 'utf8')) as { family?: string }).family;
}

describe('the question card path', () => {
  it('gives the card chats the recommended answer as their default, never the typed order', () => {
    expect(carded.map((c) => c.id).sort(byName)).toEqual(['fix-a-cve', 'safe-os-testing']);
    expect(backups.trunk).toBeUndefined();
    expect(move.trunk).toBeUndefined();
    // The fix's own answer (the skip with a reason) plays only when the visitor presses "Something else".
    expect(typesOrder(cve)).toBe(true);
    expect(defaultBranchOf(cve)).toBe('rehearse');
    expect(typedBranch(cve, 'skip')).toBe(true);
    expect(typedBranch(cve, 'rehearse')).toBe(false);
    expect(defaultBranchOf(os)).toBe('in-place');
    expect(recommendedIndexOf(cve)).toBe(0);
  });

  it('reaches every branch: one per option (by click or number key), plus the typed order', () => {
    for (const chat of carded) {
      const byOption = optionBranchesOf(chat);
      expect(byOption.every((b) => b !== undefined)).toBe(true);
      const reachable = new Set([
        ...byOption,
        ...(chat.typedOrder ? [chat.typedOrder.branch] : []),
      ]);
      expect([...reachable].sort(byName)).toEqual(branchesOf(chat).sort(byName));
      byOption.forEach((branch, i) => {
        expect(optionAtKey(String(i + 1), byOption.length)).toBe(i);
        expect(pathChatOf(chat, branch).path).toBe(branch);
      });
    }
    expect(optionAtKey('0', 4)).toBeUndefined();
    expect(optionAtKey('5', 4)).toBeUndefined();
    expect(optionAtKey('a', 4)).toBeUndefined();
  });

  it.each(carded.flatMap((chat) => branchesOf(chat).map((b) => [chat.id, b] as const)))(
    '%s / %s: asks, waits, picks, answers, then plays the branch to its end',
    (id, branch) => {
      const chat = chatOf(id);
      const frames = pathFramesOf(chat, branch);
      const at = askAtOf(frames);
      const asking = frames[at] as AskFrame;
      const picking = frames[at + 1] as AskFrame;
      const answered = frames[at + 2] as AskFrame;
      const trunk = chat.trunk ?? [];
      // The card shows only once the reply that asks is complete.
      expect(frames.slice(0, at).every((f) => f.messages.at(-1)?.question === undefined)).toBe(
        true
      );
      expect(asking.messages).toEqual(trunk);
      expect(asking).toMatchObject({ ask: 'asking' });
      expect(asking.ms).toBeGreaterThanOrEqual(ASK_TIMING.askMin);
      expect(asking.ms).toBeLessThanOrEqual(ASK_TIMING.askMax);
      expect(picking).toMatchObject({ ask: 'picking', ms: pickingMsOf(chat, branch) });
      expect(picking.messages).toEqual(asking.messages);
      // The answer is the person's message with the answered record, then the branch to its last message.
      const own = chat.branches?.[branch]?.messages ?? [];
      expect(answered.messages.at(-1)).toEqual(own[0]);
      expect(answered.messages.at(-1)?.questionAnswer?.toolCallId).toBe(
        trunk.at(-1)?.question?.toolCallId
      );
      // (A held row switches in place, so the end frame reads the branch's last reply, not its raw messages.)
      expect(frames.at(-1)?.messages.at(-1)?.text).toBe(own.at(-1)?.text);
      expect(frames.at(-1)?.messages.slice(0, trunk.length)).toEqual(trunk);
      // The branch's Result line.
      expect(pathChatOf(chat, branch).intent?.result).toBe(chat.branches?.[branch]?.result);
    }
  );

  it('waits on the person: no Running state, its own time, never cut by the tour pace', () => {
    const tour = askPlanOf(planOf([pathChatOf(cve)]), pickingMsOf(cve, 'rehearse'));
    const at = askAtOf(tour.frames[0] ?? []);
    for (const n of [at, at + 1]) {
      const state: LiveState = { chat: 0, phase: 'reveal', n };
      const frame = tour.frames[0]?.[n];
      expect(viewOf(state, tour).running).toBe(false);
      expect(delayOf(state, tour)).toBe(frame?.ms);
    }
    expect(delayOf({ chat: 0, phase: 'reveal', n: at }, tour)).toBeGreaterThan(3000);
    expect(viewOf({ chat: 0, phase: 'reveal', n: at + 2 }, tour).running).toBe(true);
  });

  it('serves the pre-card frame first, the same on the server and the client (no hydration mismatch)', () => {
    for (const chat of carded) {
      const plan = planFor(chat);
      const first = initialState(plan);
      expect(first).toEqual({ chat: 0, phase: 'typing', n: 0 });
      expect(askBeatOf(plan, first)).toBeUndefined();
      expect(viewOf(first, plan).messages).toEqual([]);
      expect(planFor(chat)).toEqual(plan);
    }
  });

  it('picks: the answer next, or under reduced motion the branch end frame', () => {
    const plan = planFor(cve, 'skip');
    const at = askAtOf(plan.frames[0] ?? []);
    expect(pickedStateOf(plan, 0, false, 99)).toEqual({ chat: 0, phase: 'reveal', n: at + 2 });
    const end = pathFramesOf(cve, 'promote-copy').length - 1;
    expect(pickedStateOf(plan, 0, true, end)).toEqual({ chat: 0, phase: 'reveal', n: end });
  });

  it('steps back to the card unanswered, so the visitor can pick again', () => {
    const cues = pathCuesOf(cve)?.['pause-and-promote']?.cues ?? [];
    const plan = planFor(cve, 'pause-and-promote');
    const card = seekBeat(plan, 0, 1, cues);
    expect(askBeatOf(plan, card)).toBe('asking');
    expect(viewOf(card, plan).messages.at(-1)?.question).toBeDefined();
    // A new pick there plays the new branch from its answer.
    const replan = planFor(cve, 'in-place');
    const next = pickedStateOf(replan, 0, false, 0);
    expect(viewOf(next, replan).messages.at(-1)?.text).toBe(
      'Strategy: Fix the live app, after a saved copy'
    );
  });

  it('opens a new play unanswered: the default path again', () => {
    expect(pathChatOf(cve, undefined).path).toBe('rehearse');
    expect(pathChatOf(cve, 'no-such-branch').path).toBe('rehearse');
    const plain = sampleChats.find((c) => !c.trunk);
    if (plain) expect(pathChatOf(plain, 'x')).toBe(plain);
  });
});

describe('the idle pick (fake timers)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  /**
   * The player in small: the timeline's timer (LiveChatDemo.tsx useStateTimer), the default chosen as the picking
   * beat starts and the pointer's script played over it (QuestionChat.tsx useCardTimeline, usePickAct).
   */
  function drive(chat: (typeof carded)[number], previous: string | undefined) {
    const out = {
      branch: previous,
      plan: planFor(chat, previous),
      state: { chat: 0, phase: 'reveal', n: 0 } as LiveState,
      act: IDLE_ACT as PickAct,
      stop: () => {},
    };
    out.state = { chat: 0, phase: 'reveal', n: askAtOf(out.plan.frames[0] ?? []) };
    const tick = () => {
      const wait = delayOf(out.state, out.plan);
      setTimeout(() => {
        out.state = nextState(out.state, out.plan);
        if (askBeatOf(out.plan, out.state) === 'picking') {
          out.branch = defaultBranchOf(chat);
          out.plan = planFor(chat, out.branch);
          const typed = typedBranch(chat, out.branch);
          out.stop = runScript(pickScript(typed, chat.typedOrder?.text.length ?? 0), (a) => {
            out.act = { ...out.act, ...a };
          });
        }
        tick();
      }, wait);
    };
    tick();
    return out;
  }

  it('leaves the card alone about 4 s, then the pointer clicks the recommended option', () => {
    const run = drive(cve, 'skip');
    const ask = run.plan.frames[0]?.[run.state.n]?.ms ?? 0;
    vi.advanceTimersByTime(ASK_TIMING.askMin - 1);
    expect(askBeatOf(run.plan, run.state)).toBe('asking');
    expect(run.act).toEqual(IDLE_ACT);
    vi.advanceTimersByTime(ask - ASK_TIMING.askMin + 1 + ASK_TIMING.move);
    expect(askBeatOf(run.plan, run.state)).toBe('picking');
    expect(run.act.aim).toBe('option');
    vi.advanceTimersByTime(ASK_TIMING.select);
    expect(run.act.picked).toBe(true);
    vi.advanceTimersByTime(ASK_TIMING.pick);
    expect(run.branch).toBe('rehearse');
    const answer = viewOf(run.state, run.plan).messages.find(
      (m) => m.questionAnswer?.toolCallId === 'q1'
    );
    expect(answer?.questionAnswer?.answers[0]?.selected).toEqual(['Test the fix on a copy first']);
    run.stop();
  });

  it('types the skip into "Something else" only on its own path, then submits it', () => {
    const text = cve.typedOrder?.text ?? '';
    expect(pickingMsOf(cve, 'skip')).toBe(typedEndOf(text.length) + ASK_TIMING.submitEnd);
    expect(pickingMsOf(cve, 'rehearse')).toBe(ASK_TIMING.pick);
    const acts: Partial<PickAct>[] = [];
    const stop = runScript(pickScript(true, text.length), (a) => acts.push(a));
    vi.advanceTimersByTime(pickingMsOf(cve, 'skip'));
    const act = acts.reduce<PickAct>((sum, a) => ({ ...sum, ...a }), IDLE_ACT);
    expect(act).toMatchObject({ aim: 'submit', picked: true, chars: text.length });
    const end = pathFramesOf(cve, 'skip').at(-1)?.messages ?? [];
    const answer = end.find((m) => m.questionAnswer);
    expect(answer?.questionAnswer?.answers[0]?.other).toBe(text);
    stop();
  });
});

describe('the step captions of every path', () => {
  it.each(carded.map((c) => c.id))(
    '%s: every answer has its captions, in order, on its own frames',
    (id) => {
      const chat = chatOf(id);
      const story = STORY_CAPTIONS[id];
      if (!story) throw new Error(`no story captions for ${id}`);
      const steps = Object.keys(CAPTION_SETS[story.set]);
      const paths = pathCuesOf(chat) ?? {};
      expect(Object.keys(PATH_CAPTIONS[id] ?? {}).sort(byName)).toEqual(
        branchesOf(chat).sort(byName)
      );
      for (const [branch, { items, cues }] of Object.entries(paths)) {
        const frames = pathFramesOf(chat, branch);
        expect(
          items.every((i) => i >= 0 && i < steps.length),
          branch
        ).toBe(true);
        expect(cues).toHaveLength(items.length);
        expect(
          cues.every((c, i) => c > (cues[i - 1] ?? 0) && c < frames.length),
          branch
        ).toBe(true);
        // The card's caption starts on the asking frame.
        expect(cues[items.indexOf(steps.indexOf('asks'))]).toBe(askAtOf(frames));
      }
      // Every option's answer plays the same number of steps: the count never shrinks after the pick (the skip,
      // typed by the visitor, ends at once).
      const counts = optionBranchesOf(chat).map((b) => paths[b ?? '']?.items.length);
      expect(new Set(counts).size, `${id} ${counts}`).toBe(1);
      // The opening (server) cues are the default path's.
      const fallback = defaultBranchOf(chat) ?? '';
      expect(story.cues).toEqual(paths[fallback]?.cues);
      expect(storyOf(chat)?.cues).toEqual(paths[fallback]?.cues);
    }
  );
});

describe('a follow-up card of the answer', () => {
  it('docks each follow-up card for its reading time, the answer the path plays shown marked next', () => {
    for (const [branch, ids] of [
      ['rehearse', ['q2', 'q3']],
      ['in-place', ['q2']],
      ['promote-copy', ['q2', 'q3', 'q4']],
      ['pause-and-promote', ['q2', 'q3']],
    ] as const) {
      const frames = pathFramesOf(cve, branch);
      const follows = frames.flatMap((f, i) => (f.ask === 'follow' ? [i] : []));
      expect(
        follows.map((i) => frames[i]?.messages.at(-1)?.question?.toolCallId),
        branch
      ).toEqual([...ids]);
      for (const i of follows) {
        expect(frames[i]?.ms ?? 0, branch).toBeGreaterThanOrEqual(ASK_TIMING.askMin);
        // The next frame is the answer, so the docked card can mark it.
        const card = frames[i]?.messages.at(-1)?.question?.toolCallId;
        expect(frames[i + 1]?.messages.at(-1)?.questionAnswer?.toolCallId, branch).toBe(card);
      }
    }
  });

  it('marks no follow-up beat before the answer, nor on a chat without one', () => {
    const frames = pathFramesOf(cve, 'skip');
    expect(frames.filter((f) => f.ask === 'follow')).toEqual([]);
    expect(frames.findIndex((f) => f.ask === 'follow')).toBe(-1);
  });
});

describe('the run picture row', () => {
  const overlayDir = fileURLToPath(
    new URL('../../../../../shared/src/cli-contract/animations/overlay/', import.meta.url)
  );

  it('names the family each sample chat command plays, as its overlay does', () => {
    const keys = new Set<string>();
    const chats = fileURLToPath(new URL('../../../data/sample-chats/', import.meta.url));
    for (const dir of [chats, `${chats}solutions/`])
      for (const name of readdirSync(dir).filter((n) => n.endsWith('.json')))
        pathKeysOf(JSON.parse(readFileSync(`${dir}${name}`, 'utf8')), keys);
    expect(keys.size).toBeGreaterThan(10);
    for (const key of keys) expect(PATH_FAMILY[key], key).toBe(overlayFamilyOf(overlayDir, key));
  });

  it('plays a move under the move, after its target check; a backup under the snapshot', () => {
    expect(pictureRunOf(move.messages, 'transfer')?.toolCallId).toBe('c2');
    expect(pictureRunOf(backups.messages, 'backup-vault')?.toolCallId).toBe('c2');
    // No run of the family: the first run.
    expect(pictureRunOf(cve.messages, 'transfer')?.toolCallId).toBe('c1');
  });
});
