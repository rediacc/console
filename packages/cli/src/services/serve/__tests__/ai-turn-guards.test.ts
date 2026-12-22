import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { describe, expect, it } from 'vitest';
import type { ApprovalState } from '../../ai/approvals.js';
import { HeardConversations } from '../ai-routes-heard.js';
import { turnGuardsOf } from '../ai-turn-guards.js';

const COMMAND = { pathKey: 'repo delete', params: {}, positionals: { ref: 'shop:test' } };
const STATE = { digest: 'd1' } as unknown as ApprovalState;
const QUESTIONS = [
  { header: 'Which repo', question: 'Which one?', options: [{ label: 'shop' }, { label: 'wiki' }] },
];

function guards(approved: (command: unknown) => ApprovalState | undefined = () => undefined) {
  const heard = new HeardConversations();
  heard.hear('org', 'c1', { text: 'delete the old one', answers: [] });
  return turnGuardsOf(heard.factsOf('org', 'c1', '1'), approved);
}

const result = (toolCallId: string): AiEvent => ({ type: 'tool_result', toolCallId, ok: false });

describe('turnGuardsOf', () => {
  it('carries what the host heard, with the turn and the request ids', () => {
    const { facts } = guards();
    expect(facts.userTexts).toEqual(['delete the old one']);
    expect(facts.turnId).toBe('1');
    expect(facts.requestIdOf?.('t1')).toContain('t1');
  });

  it("streams a guard's card once, right after the stopped call's result, under its own id", () => {
    const turn = guards();
    turn.facts.questions?.ask('t1', QUESTIONS);
    expect(turn.cardAfter({ type: 'text_delta', text: 'x' })).toBeUndefined();
    expect(turn.cardAfter(result('t2'))).toBeUndefined();
    expect(turn.cardAfter(result('t1'))).toEqual({
      type: 'question',
      toolCallId: 't1-which',
      questions: QUESTIONS,
    });
    expect(turn.cardAfter(result('t1'))).toBeUndefined();
    // The turn still stops after the step that ran the call.
    expect(turn.askedByExecutor('t1')).toBe(true);
    expect(turn.askedByExecutor('t2')).toBe(false);
  });

  it('keeps the state of a held call for its token, and reads the approved one from the host', () => {
    const seen: unknown[] = [];
    const turn = guards((command) => {
      seen.push(command);
      return STATE;
    });
    turn.facts.approvalState?.held('t1', STATE);
    expect(turn.stateOf('t1')).toBe(STATE);
    expect(turn.stateOf('t2')).toBeUndefined();
    expect(turn.facts.approvalState?.approved(COMMAND)).toBe(STATE);
    expect(seen).toEqual([COMMAND]);
  });
});
