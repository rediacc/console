import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import { describe, expect, it } from 'vitest';
import { sampleChats } from '../../../data/sample-chats';
import { runDataOf } from '../chat-run-data';
import { initialState, type LiveState, nextState, planOf } from '../live-sequence';
import { pictureRunOf } from '../picture-run';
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
 * question, the sent message, the commands, the picture's labels, the result), and its pair is drawn once per
 * play, never in the middle of one. Cards v2 (2026-12-14): the move asks no card; it checks the target, then the
 * move waits for the passkey.
 */
const found = sampleChats.find((c) => c.id === 'move-a-repo');
if (!found || found.branches) throw new Error('no single-path move-a-repo chat');
const move = found;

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

/** Every state of `plays` plays of the story, the loop's fade back to the question included. */
function statesOf(plays: number): LiveState[] {
  const plan = planOf([move], true);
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

/** Every string a visitor reads in one play, for one pair. */
function playStrings(pair: RegionPair): Record<string, string[]> {
  const messages = fillMessages(move.messages, pair);
  const runs = messages.flatMap((m) => m.runs ?? []);
  const at = pictureRunOf(move.messages, move.family);
  const data = runDataOf(move, [], at);
  const values = pairValues(pair);
  return {
    recent: [Object.entries(values).reduce((t, [k, v]) => t.replaceAll(`{${k}}`, v), move.title)],
    typed: [messages[0]?.text ?? ''],
    replies: messages.filter((m) => m.role === 'assistant').map((m) => m.text),
    commands: [
      ...runs.map((r) => r.commandLine ?? ''),
      ...messages.flatMap(callsOf).map((c) => JSON.stringify(c.input)),
      ...messages.flatMap((m) => m.suggestions ?? []).map((x) => x.commandLine),
    ],
    outputs: runs.map((r) => r.summary ?? ''),
    picture: Object.values(data).map((v) => fillRegions(String(v), pair)),
    result: [fillRegions(move.intent?.result ?? '', pair)],
    captions: Object.values(CAPTION_SETS.moveCheck).map((c) => fillRegions(c, pair)),
  };
}

describe('one machine pair per play of the move chat', () => {
  it('draws once at mount and once per new play, never in the middle of a play', () => {
    expect(drawsOver(statesOf(1))).toBe(1);
    expect(drawsOver(statesOf(3))).toBe(3);
  });

  it('draws at mount even when the chat opens elsewhere than its question', () => {
    expect(drawsPair(undefined, null)).toBe(true);
    expect(drawsPair(null, null)).toBe(false);
    expect(drawsPair('0', '0')).toBe(false);
    expect(drawsPair(null, '0')).toBe(true);
  });

  it('names only the drawn pair in every string and command of a play', () => {
    for (const pair of allPairs()) {
      const strings = playStrings(pair);
      const all = Object.values(strings).flat().join('\n');
      const allowed = new Set([pair.source.city, pair.source.id, pair.target.city, pair.target.id]);
      expect(
        [...regionsIn(all)].filter((name) => !allowed.has(name)),
        pair.target.id
      ).toEqual([]);
      for (const part of ['recent', 'typed', 'result'] as const)
        expect(strings[part].join(' '), part).toContain(pair.target.city);
    }
  });

  it('checks the drawn target before the move, then offers the move it holds', () => {
    for (const pair of allPairs()) {
      const { commands } = playStrings(pair);
      expect(commands).toContain(`rdc machine health ${pair.target.id}`);
      expect(commands).toContain(`rdc repo migrate files@${pair.source.id} --to ${pair.target.id}`);
    }
  });

  it('labels the move picture with a size', () => {
    const pair = allPairs()[0] as RegionPair;
    expect(playStrings(pair).picture.join(' ')).toContain('2147483648');
  });
});
