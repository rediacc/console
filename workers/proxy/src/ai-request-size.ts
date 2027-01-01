/**
 * The bytes of a call that the ledger holds credits for, and those of its tools among them
 * (packages/shared/src/ai-credits/reserve-math.ts estimates its tokens from the two).
 *
 * A Messages call can carry tools with `defer_loading: true`. The provider leaves their definitions out of the prompt
 * and puts one in where a `tool_reference` in the messages names it, each time one does: a second reference to the same
 * tool is counted a second time (seen on Anthropic's token counting endpoint, 2026-12-25). So a deferred tool counts
 * once for each reference, and not at all without one.
 *
 * In doubt a tool counts: a marker that is anything but `true`, and all of them when a reference names no tool of the call.
 *
 * No room is kept for a tool found while the call runs. That happens only with a search the provider runs itself, and
 * `soldMessagesCall` refuses its tool. Our own search answers in the next request, which is counted anew.
 */
import { isRecord } from './ai-egress-answer';

const sizeOf = (value: unknown): number =>
  new TextEncoder().encode(JSON.stringify(value)).byteLength;

/** The `tool_name` of every `tool_reference` anywhere in `messages`. A stack, not a recursion: the depth is the caller's. */
function referencedNames(messages: unknown): unknown[] {
  const names: unknown[] = [];
  const open: unknown[] = [messages];
  while (open.length > 0) {
    const value = open.pop();
    if (typeof value !== 'object' || value === null) continue;
    if (isRecord(value) && value.type === 'tool_reference') names.push(value.tool_name);
    for (const inner of Object.values(value)) open.push(inner);
  }
  return names;
}

/** The name of the tool the call must use, which is read whether or not a message names it. */
function chosenName(choice: unknown): unknown[] {
  return isRecord(choice) && choice.name !== undefined ? [choice.name] : [];
}

/** `bodyBytes`: the bytes of a call. `toolBytes`: those of them that are tool definitions, which have a rate of their own. */
export interface RequestBytes {
  bodyBytes: number;
  toolBytes?: number;
}

/** The bytes of a Messages call whose text is `text`, as the provider will read it. */
export function messagesRequestBytes(text: string, body: Record<string, unknown>): RequestBytes {
  const whole = new TextEncoder().encode(text).byteLength;
  if (!Array.isArray(body.tools) || body.tools.length === 0) return { bodyBytes: whole };
  const sizes = new Map<unknown, number>();
  for (const tool of body.tools) {
    if (!isRecord(tool) || typeof tool.name !== 'string') continue;
    sizes.set(tool.name, (sizes.get(tool.name) ?? 0) + sizeOf(tool));
  }
  const names = [...referencedNames(body.messages), ...chosenName(body.tool_choice)];
  const named = names.reduce<number>((sum, name) => sum + (sizes.get(name) ?? 0), 0);
  const loaded = body.tools.filter((tool) => !isRecord(tool) || tool.defer_loading !== true);
  if (loaded.length === body.tools.length || names.some((name) => !sizes.has(name))) {
    return { bodyBytes: whole + named, toolBytes: sizeOf(body.tools) + named };
  }
  return {
    bodyBytes: sizeOf({ ...body, tools: loaded }) + named,
    toolBytes: sizeOf(loaded) + named,
  };
}
