import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { describe, expect, it } from 'vitest';
import { parseRdcCommand } from '../../../../scripts/lib/cli-reference-catalog.js';
import { sampleChats } from '../../../data/sample-chats';
import { pickedIndex } from '../chat-switch';
import { inventRunData } from '../family-replay-data';
import { PICTURE_ACTS } from '../home-acts';
import {
  allPairs,
  drawPair,
  FIXED_PAIR,
  fillEvents,
  fillMessages,
  fillRegions,
  hasRegions,
  REGIONS,
  type RegionPair,
} from '../regions';

const byName = (a: string, b: string) => a.localeCompare(b);

/** What breaks a move chat filled for a pair, if anything. */
function problemsOf(templates: readonly AiMessageBody[], pair: RegionPair): string[] {
  const messages = fillMessages(templates, pair);
  const problems: string[] = [];
  const text = JSON.stringify(messages);
  if (hasRegions(text)) problems.push('a placeholder is left');
  if (!text.includes(pair.target.city)) problems.push('no target city in prose');
  return [...problems, ...commandProblems(messages, pair), ...countProblems(messages)];
}

function commandProblems(messages: readonly AiMessageBody[], pair: RegionPair): string[] {
  const lines = messages.flatMap((m) => m.runs ?? []).map((r) => r.commandLine ?? '');
  const wanted = `@${pair.source.id} --to ${pair.target.id}`;
  // The move names the pair; a check before it (the target's health) names the target alone.
  const moves = lines.filter((line) => line.includes(' migrate '));
  const checks = lines.filter((line) => !line.includes(' migrate '));
  return [
    ...lines.filter((line) => !parseRdcCommand(line).ok).map((line) => `does not parse: ${line}`),
    ...moves.filter((line) => !line.includes(wanted)).map((line) => `wrong pair: ${line}`),
    ...checks
      .filter((line) => !line.endsWith(` ${pair.target.id}`))
      .map((line) => `wrong target: ${line}`),
    ...(moves.length === 1 ? [] : ['not one move']),
  ];
}

const counted = (m: AiMessageBody) =>
  (m.steps ?? []).reduce((sum, st) => sum + (st.textChars ?? 0), 0);

function countProblems(messages: readonly AiMessageBody[]): string[] {
  return messages
    .filter((m) => m.role === 'assistant' && counted(m) !== m.text.length)
    .map(() => 'textChars off');
}

const moves = sampleChats.filter((c) => c.messages.some((m) => hasRegions(JSON.stringify(m))));

describe('the sample regions', () => {
  it('draws two distinct regions, in both directions', () => {
    const seen = new Set<string>();
    for (let a = 0; a < 40; a++) {
      for (let b = 0; b < 40; b++) {
        const pair = drawPair(
          (() => {
            const values = [a / 40, b / 40];
            return () => values.shift() ?? 0;
          })()
        );
        expect(pair.source.id).not.toBe(pair.target.id);
        seen.add(`${pair.source.id}>${pair.target.id}`);
      }
    }
    expect(seen.size).toBe(REGIONS.length * (REGIONS.length - 1));
    expect(seen.has('fra-1>par-1') && seen.has('par-1>fra-1')).toBe(true);
    expect(FIXED_PAIR.source.id).toBe('fra-1');
    expect(FIXED_PAIR.target.id).toBe('par-1');
  });

  it('fills ids in commands and city names in prose', () => {
    expect(fillRegions('rdc repo migrate mail@{source} --to {target}', FIXED_PAIR)).toBe(
      'rdc repo migrate mail@fra-1 --to par-1'
    );
    expect(fillRegions('Move mail to {targetCity}', FIXED_PAIR)).toBe('Move mail to Paris');
  });

  it('keeps every move chat valid for every pair: commands parse, step text counts stay exact', () => {
    expect(moves.map((c) => c.id).sort(byName)).toEqual(['move-a-repo', 'move-billing-api']);
    for (const chat of moves) {
      for (const pair of allPairs()) expect(problemsOf(chat.messages, pair), chat.id).toEqual([]);
    }
  });

  it("carries the drawn pair into the replayed run data (the picture's machine labels)", () => {
    const fixture: WireEvent[] = [
      { type: 'run_planned', steps: ['transfer'] },
      { type: 'run_data', key: 'source', value: 'eu-1' },
      { type: 'run_data', key: 'target', value: 'eu-2' },
      { type: 'run_data', key: 'repo', value: 'mail' },
      { type: 'result', data: { ok: true } },
    ];
    const invented = inventRunData(fixture, PICTURE_ACTS['move-billing-api'].data);
    for (const pair of allPairs()) {
      const data = Object.fromEntries(
        fillEvents(invented, pair)
          .filter((e) => e.type === 'run_data')
          .map((e) => [e.key, e.value])
      );
      expect(data).toMatchObject({
        source: pair.source.id,
        target: pair.target.id,
        repo: 'billing-api',
      });
    }
  });
});

describe('the sidebar recents switch', () => {
  it('picks a chat only for its own stage', () => {
    const ids = ['fork-a-repo', 'check-backups', 'move-a-repo', 'fix-a-cve'];
    expect(pickedIndex(ids, { stage: 'home-hero', chat: 'move-a-repo' }, 'home-hero')).toBe(2);
    expect(pickedIndex(ids, { stage: 'ai-hero', chat: 'move-a-repo' }, 'home-hero')).toBe(-1);
    expect(pickedIndex(ids, { stage: 'home-hero', chat: 'nope' }, 'home-hero')).toBe(-1);
    expect(pickedIndex(ids, { stage: 'home-hero', chat: 'fork-a-repo' }, undefined)).toBe(-1);
  });
});
