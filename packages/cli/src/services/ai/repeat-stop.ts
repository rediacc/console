import type { StepResult, StopCondition, ToolSet } from 'ai';
import { callKeyOf } from './tool-results.js';

/** The times one call may be refused, and made with any answer, before the model has to speak. */
const REFUSED_MAX = 2;
const MADE_MAX = 3;

type Step = StepResult<ToolSet>;

/** What the content of a step says about one call: its name, its input, and what came of it. */
function outcomesOf(step: Step): { key: string; refused: boolean }[] {
  return step.content.flatMap((part) => {
    if (part.type === 'tool-error') {
      return [{ key: callKeyOf(part.toolName, part.input), refused: true }];
    }
    if (part.type !== 'tool-result') return [];
    const { status } = (part.output ?? {}) as { status?: unknown };
    return [{ key: callKeyOf(part.toolName, part.input), refused: status === 'refused' }];
  });
}

/** Whether some call of the turn passed its limit by `beyond`. */
function repeats(steps: readonly Step[], beyond = 0): boolean {
  const seen = new Map<string, { made: number; refused: number }>();
  for (const { key, refused } of steps.flatMap(outcomesOf)) {
    const count = seen.get(key) ?? { made: 0, refused: 0 };
    count.made += 1;
    if (refused) count.refused += 1;
    seen.set(key, count);
  }
  return [...seen.values()].some(
    ({ made, refused }) => refused >= REFUSED_MAX + beyond || made >= MADE_MAX + beyond
  );
}

/**
 * The tool choice of the next step: none once the turn goes in circles, so the model says what is wrong
 * in place of the same call again. The tools stay in the request, which keeps the cached prefix.
 */
export function choiceAfter(steps: readonly Step[]): { toolChoice?: 'none' } {
  return repeats(steps) ? { toolChoice: 'none' } : {};
}

/** Ends the turn of a model that calls a tool although it may not. */
export const stopOnRepeat: StopCondition<ToolSet> = ({ steps }) => repeats(steps, 1);
