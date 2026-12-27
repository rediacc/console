/**
 * Repairs a tool call whose input does not fit its schema, where there is no doubt what was meant. A small model writes
 * `{}` or `null` into a field it wants to leave empty, and asks the search for a kind it does not have; each refusal
 * costs a further round. Only a call that was refused comes here, and nothing is guessed: a value is left out or it
 * stays, and what still does not fit is refused as before.
 */
import { AI_ASK_FORM_TOOL } from '@rediacc/shared/ai/form';
import { AI_SEARCH_TOOL } from '@rediacc/shared/ai/suggestion';
import type { ToolCallRepairFunction, ToolSet } from 'ai';

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** The kinds a search takes (search/tool.ts); any other word is a search of everything. */
const SEARCH_KINDS = new Set(['any', 'commands', 'docs', 'page']);

/** A value a form can carry; an object in its place describes a field and answers none. */
const isAnswer = (value: unknown): boolean => value !== null && !isObject(value);

const withoutEmpty = (values: Json): Json =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => isAnswer(value)));

const REPAIRS: Readonly<Record<string, (input: Json) => Json>> = {
  [AI_ASK_FORM_TOOL]: ({ commands, ...form }) => ({
    ...form,
    commands: Array.isArray(commands)
      ? commands.map((command: unknown) =>
          isObject(command) && isObject(command.values)
            ? { ...command, values: withoutEmpty(command.values) }
            : command
        )
      : commands,
  }),
  [AI_SEARCH_TOOL]: ({ kind, ...search }) =>
    typeof kind === 'string' && SEARCH_KINDS.has(kind) ? { kind, ...search } : search,
};

/** The input of a refused call without what cannot be an answer, as text; undefined when nothing of it changes. */
export function repairedInput(tool: string, input: string): string | undefined {
  const repair = Object.hasOwn(REPAIRS, tool) ? REPAIRS[tool] : undefined;
  if (!repair) return undefined;
  let read: unknown;
  try {
    read = JSON.parse(input);
  } catch {
    return undefined;
  }
  if (!isObject(read)) return undefined;
  const repaired = JSON.stringify(repair(read));
  return repaired === JSON.stringify(read) ? undefined : repaired;
}

export const repairCall: ToolCallRepairFunction<ToolSet> = ({ toolCall }) => {
  const input = repairedInput(toolCall.toolName, toolCall.input);
  return Promise.resolve(input === undefined ? null : { ...toolCall, input });
};
