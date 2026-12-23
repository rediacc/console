import type { ModelMessage, StepResult, ToolSet } from 'ai';
import { callKeyOf } from './tool-results.js';

/** The times one call may be refused before the model has to speak. */
const REFUSED_MAX = 2;
/** The times one call may be made, with any answer, before a hint, and before the model has to speak. */
const MADE_HINT = 3;
const MADE_MAX = 4;

type Step = StepResult<ToolSet>;

/** Where a turn stands: going on, hinted at, due to speak, or over since it did not. */
export type RepeatState = 'none' | 'hint' | 'speak' | 'end';

const HINT =
  'Note from the executor, not from the user: this exact call was made three times and its answer is above. Use that answer: take the next step, or tell the user what it says. A job that is still running is reported as running.';
const SPEAK =
  'Note from the executor, not from the user: the same call was repeated and brought nothing new, so no tool can be called now. Answer the user in plain words: what was found or done, what is in the way, and what they can do next.';

/** A tool call a model writes as text, which some local models do once tools are off. */
const RAW_CALL = /<\|?tool_call\|?>[\s\S]*?(?:<\/?\|?tool_call\|?>|$)/g;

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

/** The most times one call of the turn was made, and the most times one was refused. */
function mostRepeated(steps: readonly Step[]): { made: number; refused: number } {
  const seen = new Map<string, { made: number; refused: number }>();
  for (const { key, refused } of steps.flatMap(outcomesOf)) {
    const count = seen.get(key) ?? { made: 0, refused: 0 };
    count.made += 1;
    if (refused) count.refused += 1;
    seen.set(key, count);
  }
  const counts = [...seen.values()];
  return {
    made: Math.max(0, ...counts.map((c) => c.made)),
    refused: Math.max(0, ...counts.map((c) => c.refused)),
  };
}

export function repeatStateOf(steps: readonly Step[]): RepeatState {
  const { made, refused } = mostRepeated(steps);
  if (refused > REFUSED_MAX || made > MADE_MAX) return 'end';
  if (refused === REFUSED_MAX || made === MADE_MAX) return 'speak';
  return made >= MADE_HINT ? 'hint' : 'none';
}

/**
 * The next step of a turn that repeats itself: a note as its last message, and no tool call once it has
 * to speak. The tools stay in the request and the note comes last, so the cached prefix still hits.
 */
export function afterRepeats(
  state: RepeatState,
  messages: ModelMessage[]
): { messages: ModelMessage[]; toolChoice?: 'none' } {
  if (state === 'none') return { messages };
  const content = state === 'hint' ? HINT : SPEAK;
  // The SDK keeps what a step was sent, so a hint given once is there for the steps after it.
  const given = messages.some((m) => m.role === 'user' && m.content === content);
  return {
    messages: given ? messages : [...messages, { role: 'user', content }],
    ...(state === 'hint' ? {} : { toolChoice: 'none' as const }),
  };
}

/** What a step that had to speak shows: its words without raw tool calls, else why the turn stopped. */
export function spokenOf(text: string, steps: readonly Step[]): string {
  const words = text.replaceAll(RAW_CALL, '').trim();
  if (words !== '') return words;
  return mostRepeated(steps).refused >= REFUSED_MAX
    ? 'Stopped: the same command was refused twice.'
    : 'Stopped: the same command was repeated and brought nothing new.';
}
