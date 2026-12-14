import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import { describe, expect, it } from 'vitest';
import { sampleChats } from '../../../data/sample-chats';
import { runDataOf } from '../chat-run-data';
import { initialState, type LiveState, nextState, planOf } from '../live-sequence';
import { pictureRunOf } from '../picture-run';
import { askPlanOf, pathChatOf, pickingMsOf } from '../question-path';
import {
  allPairs,
  fillMessages,
  fillRegions,
  pairValues,
  REGIONS,
  type RegionPair,
} from '../regions';
import { CAPTION_SETS } from '../step-captions';
import { drawsPair, playKeyOf } from '../use-region-pair';

/**
 * Blind panel QC, fix 1: the move chat names ONE destination per play, everywhere (the recent's title, the typed
 * question, the sent message, the card, the commands, the picture's labels, the result), and its pair is drawn
 * once per play, never in the middle of one.
 */
const move = sampleChats.find((c) => c.id === 'move-a-repo');
if (!move?.branches) throw new Error('no move-a-repo card chat');
const branches = Object.keys(move.branches);

/** How many times the pair is drawn over a run of states (the first one the mount). */
function drawsOver(states: readonly LiveState[]): number {
  let before: string | null | undefined;
  let draws = 0;
  for (const state of states) {
    const key = playKeyOf(state);
    if (drawsPair(before, key)) draws++;
    before = key;
  }
  return draws;
}

/** Every state of `plays` plays of a story plan, the loop's fade back to the question included. */
function statesOf(branch: string, plays: number): LiveState[] {
  const chat = pathChatOf(move as NonNullable<typeof move>, branch);
  const plan = askPlanOf(planOf([chat], true), pickingMsOf(chat));
  const out: LiveState[] = [];
  let state = initialState(plan);
  let started = 0;
  for (let i = 0; i < 2000 && started <= plays; i++) {
    if (state.phase === 'typing' && state.n === 0) started++;
    if (started > plays) break;
    out.push(state);
    state = nextState(state, plan);
  }
  return out;
}

/** The region names a text holds (cities and machine ids). */
function regionsIn(text: string): Set<string> {
  const names = REGIONS.flatMap((r) => [r.city, r.id]);
  return new Set(names.filter((name) => text.includes(name)));
}

const callsOf = (m: AiMessageBody) => (m.steps ?? []).flatMap((s) => s.calls ?? []);

/** Every string a visitor reads in one play of one answer, for one pair. */
function playStrings(branch: string, pair: RegionPair): Record<string, string[]> {
  const chat = move as NonNullable<typeof move>;
  const path = pathChatOf(chat, branch);
  const messages = fillMessages(path.messages, pair);
  const question = messages.find((m) => m.question)?.question?.questions[0];
  const runs = messages.flatMap((m) => m.runs ?? []);
  const own = chat.branches?.[branch];
  const at = pictureRunOf(own?.messages ?? [], own?.family ?? null);
  const data = runDataOf(
    { id: chat.id, family: own?.family ?? null, messages: own?.messages ?? [] },
    [],
    at
  );
  const values = pairValues(pair);
  return {
    recent: [Object.entries(values).reduce((t, [k, v]) => t.replaceAll(`{${k}}`, v), chat.title)],
    typed: [messages[0]?.text ?? ''],
    replies: messages.filter((m) => m.role === 'assistant').map((m) => m.text),
    card: [
      question?.question ?? '',
      ...(question?.options ?? []).flatMap((o) => [o.label, o.description ?? '']),
    ],
    // The answered record: "Asked: <the card's question> / Answered: <the pick>".
    answer: (() => {
      const record = messages.find((m) => m.questionAnswer);
      return [record?.text ?? '', record?.questionAnswer?.questions[0]?.question ?? ''];
    })(),
    commands: [
      ...runs.map((r) => r.commandLine ?? ''),
      ...messages.flatMap(callsOf).map((c) => JSON.stringify(c.input)),
    ],
    outputs: runs.map((r) => r.summary ?? ''),
    picture: Object.values(data).map((v) => fillRegions(String(v), pair)),
    result: [fillRegions(path.intent?.result ?? '', pair)],
    captions: Object.values(CAPTION_SETS.question).map((c) => fillRegions(c, pair)),
  };
}

describe('one machine pair per play of the move chat', () => {
  it('draws once at mount and once per new play, never in the middle of a play', () => {
    for (const branch of branches) {
      expect(drawsOver(statesOf(branch, 1)), branch).toBe(1);
      expect(drawsOver(statesOf(branch, 3)), branch).toBe(3);
    }
  });

  it('draws at mount even when the chat opens elsewhere than its question', () => {
    expect(drawsPair(undefined, null)).toBe(true);
    expect(drawsPair(null, null)).toBe(false);
    expect(drawsPair('0', '0')).toBe(false);
    expect(drawsPair(null, '0')).toBe(true);
  });

  it.each(branches)(
    '%s: every string and command of a play names only the drawn pair',
    (branch) => {
      for (const pair of allPairs()) {
        const strings = playStrings(branch, pair);
        const all = Object.values(strings).flat().join('\n');
        const allowed = new Set([
          pair.source.city,
          pair.source.id,
          pair.target.city,
          pair.target.id,
        ]);
        expect(
          [...regionsIn(all)].filter((name) => !allowed.has(name)),
          `${branch} ${pair.target.id}`
        ).toEqual([]);
        for (const part of ['recent', 'typed', 'card', 'result'] as const)
          expect(strings[part].join(' '), part).toContain(pair.target.city);
        expect(strings.answer.join(' ')).toContain(pair.target.city);
      }
    }
  );

  it('checks the drawn target, not a fixed machine, on "Just check the target machine"', () => {
    for (const pair of allPairs()) {
      const { commands } = playStrings('check-target', pair);
      expect(commands).toContain(`rdc machine health ${pair.target.id}`);
    }
  });

  it('says nothing of a move plan before the card: the asking reply is neutral', () => {
    const ask = move.trunk?.at(-1)?.text ?? '';
    expect(ask).not.toMatch(/cop(y|ies)|stops|downtime|snapshot|sync/i);
  });

  it('labels the move picture with a size, and no other answer with raw bytes', () => {
    const pair = allPairs()[0] as RegionPair;
    expect(playStrings('move-now', pair).picture.join(' ')).toContain('2147483648');
    for (const branch of ['check-target'])
      expect(playStrings(branch, pair).picture.join(' '), branch).not.toMatch(/\d{6,}/);
  });
});
