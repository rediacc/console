import { getCommand } from '@rediacc/shared/cli-contract';
import type { ModelMessage, StepResult, ToolSet } from 'ai';
import { z } from 'zod';
import { SEARCH_TOOL } from './search/tool.js';
import { callKeyOf } from './tool-results.js';

/** The times one call may be refused before the model has to speak. */
const REFUSED_MAX = 2;
/** The times one call may be made, with any answer, before a hint, and before the model has to speak. */
const MADE_HINT = 3;
const MADE_MAX = 4;

type Step = StepResult<ToolSet>;

/** Where a turn stands: going on, hinted at, due to speak (it repeats itself, or this is its last step), or over since it did not. */
export type RepeatState = 'none' | 'hint' | 'speak' | 'last' | 'end';

const HINT =
  'Note from the executor, not from the user: this exact call was made three times and its answer is above. Use that answer: take the next step, or tell the user what it says. A job that is still running is reported as running. If a search hit does what is asked, go on with it: one marked form goes on ask_form, one marked handoff is given to the user.';
const SPEAK =
  'Note from the executor, not from the user: the same call was repeated and brought nothing new, so no tool can be called now. Answer the user in plain words: what was found or done, what is in the way, and what they can do next. If a search hit marked handoff does what is asked, give its rdc line, filled in.';

const LAST =
  'Note from the executor, not from the user: this is the last step of this turn, so no tool can be called now. Answer the user in plain words from the results above: what was found or done, what is still open, and what comes next. If a search hit marked handoff does what is asked, give its rdc line, filled in.';
const NOTES = { hint: HINT, speak: SPEAK, last: LAST } as const;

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

/** `maxSteps` is the most steps the turn may take; its last one is kept for the answer. */
export function repeatStateOf(steps: readonly Step[], maxSteps: number): RepeatState {
  const { made, refused } = mostRepeated(steps);
  if (refused > REFUSED_MAX || made > MADE_MAX) return 'end';
  if (refused === REFUSED_MAX || made === MADE_MAX) return 'speak';
  if (steps.length === maxSteps - 1) return 'last';
  return made >= MADE_HINT ? 'hint' : 'none';
}

/**
 * The next step of a turn that repeats itself or is at its last: a note as its last message, and no tool
 * call once it has to speak. The tools stay in the request and the note comes last, so the cached prefix still hits.
 */
export function afterRepeats(
  state: RepeatState,
  messages: ModelMessage[]
): { messages: ModelMessage[]; toolChoice?: 'none' } {
  if (state === 'none' || state === 'end') return { messages };
  const content = NOTES[state];
  // The SDK keeps what a step was sent, so a hint given once is there for the steps after it.
  const given = messages.some((m) => m.role === 'user' && m.content === content);
  return {
    messages: given ? messages : [...messages, { role: 'user', content }],
    ...(state === 'hint' ? {} : { toolChoice: 'none' as const }),
  };
}

export const withoutRawCalls = (text: string): string => text.replaceAll(RAW_CALL, '').trim();

const SearchHitsSchema = z.object({
  commands: z.array(z.object({ how: z.string(), line: z.string().optional() })).min(1),
  /** Set on a weak match, which is no advice. */
  note: z.undefined().optional(),
});

/** Whether the signed table says that the command of `line` can be undone (class R); an unknown one cannot. */
function isUndoable(line: string): boolean {
  const words = line.split(' ').slice(1);
  for (let n = words.length; n > 0; n--) {
    const entry = getCommand(words.slice(0, n).join(' '));
    if (entry) return entry.reversibility?.class === 'R';
  }
  return false;
}

/**
 * The command for a person to run that the turn's last search put first, or nothing. A turn that lost its
 * way may have searched for the wrong thing, so only a command that can be undone is named.
 */
function handoffOf(steps: readonly Step[]): string {
  const last = steps
    .flatMap((step) => step.content)
    .findLast((part) => part.type === 'tool-result' && part.toolName === SEARCH_TOOL);
  const { output } = ((last?.type === 'tool-result' && last.output) || {}) as { output?: unknown };
  const json = /\{.*\}/s.exec(String(output))?.[0];
  if (json === undefined) return '';
  const hits = SearchHitsSchema.safeParse(JSON.parse(json));
  const best = hits.success ? hits.data.commands[0] : undefined;
  return best?.how === 'handoff' && best.line && isUndoable(best.line)
    ? ` This command may do it. Run it in a terminal: \`${best.line}\``
    : '';
}

/** What a step that had to speak shows: its words without raw tool calls, else why the turn stopped. */
export function spokenOf(text: string, steps: readonly Step[]): string {
  const words = withoutRawCalls(text);
  if (words !== '') return words;
  return `${whyStopped(steps)}${handoffOf(steps)}`;
}

function whyStopped(steps: readonly Step[]): string {
  const { made, refused } = mostRepeated(steps);
  if (refused >= REFUSED_MAX) return 'Stopped: the same command was refused twice.';
  return made >= MADE_MAX
    ? 'Stopped: the same command was repeated and brought nothing new.'
    : 'Stopped: this turn used all its steps before it had an answer.';
}
