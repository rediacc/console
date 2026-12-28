/**
 * A step that wrote its words and showed its card ends the turn: the model would only say the same again, which took a
 * call of its own in every answer with a table (operator order 2026-12-28, "the replies are too slow").
 */
import type { StepResult, ToolSet } from 'ai';
import { describe, expect, it } from 'vitest';
import { PLAN_TOOL, PRESENT_TOOL, SUGGEST_TOOL, stopAfterCard } from '../ui-tools.js';

const step = (text: string, tools: string[], results = tools) =>
  ({
    text,
    toolCalls: tools.map((toolName) => ({ toolName })),
    toolResults: results.map((toolName) => ({ toolName })),
  }) as unknown as StepResult<ToolSet>;
const stops = (...steps: StepResult<ToolSet>[]) => stopAfterCard({ steps });

describe('a step with words and a card', () => {
  it.each([
    ['You have 2 machines.', [PRESENT_TOOL]],
    ['Es sind **zwei**.**', [PRESENT_TOOL, SUGGEST_TOOL]],
    ['两台机器。', [PRESENT_TOOL]],
  ])('ends the turn: %s', (text, tools) => {
    expect(stops(step('', ['machine_list']), step(text, tools))).toBe(true);
  });

  it('goes on after a card that was not shown, so that the model asks for it anew', () => {
    const refused = step('Two machines.', [PRESENT_TOOL]);
    Object.assign(refused.toolResults[0] ?? {}, { output: { shown: false, problem: 'No field.' } });
    expect(stops(refused)).toBe(false);
  });

  it.each<[string, StepResult<ToolSet>[]]>([
    ['that says nothing yet', [step('', [PRESENT_TOOL])]],
    ['whose words lead on', [step('Now the backups:', [PRESENT_TOOL])]],
    ['that runs a command beside it', [step('Two machines.', [PRESENT_TOOL, 'repo_list'])]],
    ['whose card was refused', [step('Two machines.', [PRESENT_TOOL], [])]],
    ['of a turn with a plan', [step('', [PLAN_TOOL]), step('Step 1 is done.', [PRESENT_TOOL])]],
    ['with an offer and no card', [step('Two machines.', [SUGGEST_TOOL])]],
  ])('goes on after a step %s', (_what, steps) => {
    expect(stops(...steps)).toBe(false);
  });
});
