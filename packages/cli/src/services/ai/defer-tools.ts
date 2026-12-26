/**
 * Tools that a Claude model loads only when it needs them, so that the first question of a chat does not pay for the whole
 * catalog. Every tool is still sent; the ones outside the essential set carry `defer_loading`, which keeps them out of the
 * prompt prefix (platform.claude.com, tool search tool). Our own `search` finds them: its answer names the tool that runs a
 * command, and the result then carries a `tool_reference`, which the provider expands into the definition.
 *
 * A definition stands where it was referenced first, and the messages before it never change, so the references are
 * computed anew from the whole conversation at every step and come out the same. A tool that was called without a search
 * in sight (an approval resumed later, an earlier reply whose search was not kept) is referenced by its own first result.
 *
 * Every tool runs through the same guards, loaded or not.
 */
import { isRediaccProfile, type Profile } from '@rediacc/shared/ai';
import { ESSENTIAL_TOOLS } from '@rediacc/shared/mcp/essentials';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { ModelMessage, ToolResultPart } from 'ai';
import { SEARCH_TOOL } from './search/tool.js';

/** Off until a paid exam has shown that Claude chooses as well as with the whole list, and the credits held count this. */
export const DEFERS_TOOLS = false as boolean;

/**
 * Said behind the search tool's description, since the list no longer shows everything there is. It names the tools: in the
 * first exam the model did not search, but made do with what it saw, and once gave a wrong answer that way.
 */
export const moreToolsNote = (names: readonly string[]): string =>
  `More tools exist than are shown with their fields: ${names.join(', ')}. When one of them fits better than a tool that is shown, search for it first instead of making do; a hit marked run can then be called at once.`;

const ESSENTIAL: ReadonlySet<string> = new Set(ESSENTIAL_TOOLS);

/** The command tools outside the essential set. The chat's own tools are never among them. */
export const deferrableTools = (): ReadonlySet<string> =>
  new Set(
    listProxyTools()
      .map(({ name }) => name)
      .filter((name) => !ESSENTIAL.has(name))
  );

/** Whether the service behind a profile knows deferred tools: Anthropic's own, not every one that speaks its format. */
export const takesDeferredTools = (profile: Profile): boolean =>
  profile.format === 'anthropic-messages' &&
  (isRediaccProfile(profile) || new URL(profile.baseURL).origin === 'https://api.anthropic.com');

/** The `deferred` of a turn on `profile`, or undefined while the switch is off or the service does not take them. */
export const deferredFor = (profile: Profile): ReadonlySet<string> | undefined =>
  DEFERS_TOOLS && takesDeferredTools(profile) ? deferrableTools() : undefined;

/** A hit of search/answer.ts that a tool runs. Read by pattern: an earlier reply keeps only the head of the answer. */
const RUN_HIT = /"how":"run","tool":"(\w+)"/g;

/** The tools the text of a search names as the way to run a command. */
export const toolsNamedBy = (text: string): string[] =>
  [...text.matchAll(RUN_HIT)].map(([, name]) => name);

type Output = ToolResultPart['output'];

/** The text of a result, whether this turn's or one rebuilt from an earlier reply. */
function textOf(output: Output): string {
  if (output.type === 'text') return output.value;
  if (output.type !== 'json') return '';
  const { output: text } = (output.value ?? {}) as { output?: unknown };
  return typeof text === 'string' ? text : '';
}

const resultsOf = (message: ModelMessage): ToolResultPart[] =>
  message.role === 'tool' ? message.content.filter((part) => part.type === 'tool-result') : [];

/** What the references of a conversation need of its turn. */
export interface Deferral {
  tools: ReadonlySet<string>;
  /** Where each tool was referenced, by call id: read before a search is cleared to a stub, and kept for the turn. */
  references: Map<string, readonly string[]>;
  /** The results whose place a reference took, by call id: the SDK keeps what a step was sent, and the next one starts there. */
  replaced: Map<string, Output>;
}

export const deferralOf = (tools: ReadonlySet<string> | undefined): Deferral | undefined =>
  tools && { tools, references: new Map(), replaced: new Map() };

/** The marker of a message this module put in. No provider reads this namespace. */
const CARRIER = { rediacc: { carries: 'tool-results' } };

const isCarrier = (message: ModelMessage): boolean =>
  message.role === 'user' && message.providerOptions?.rediacc?.carries === 'tool-results';

/** The conversation without anything this module put in it. */
function plainOf(messages: readonly ModelMessage[], { replaced }: Deferral): ModelMessage[] {
  return messages
    .filter((message) => !isCarrier(message))
    .map((message) => {
      if (!resultsOf(message).some(({ toolCallId }) => replaced.has(toolCallId))) return message;
      const content = (message.content as ToolResultPart[]).map((part) => ({
        ...part,
        output: replaced.get(part.toolCallId) ?? part.output,
      }));
      return { ...message, content } as ModelMessage;
    });
}

/** Notes which result references which tools; each tool once, at the first result that names or used it. */
function noteReferences(messages: readonly ModelMessage[], { tools, references }: Deferral): void {
  const placed = new Set([...references.values()].flat());
  for (const part of messages.flatMap(resultsOf)) {
    if (references.has(part.toolCallId)) continue;
    const found =
      part.toolName === SEARCH_TOOL ? toolsNamedBy(textOf(part.output)) : [part.toolName];
    const names = [...new Set(found)].filter((name) => tools.has(name) && !placed.has(name));
    for (const name of names) placed.add(name);
    references.set(part.toolCallId, names);
  }
}

const said = ({ toolName, output }: ToolResultPart): string =>
  output.type === 'text'
    ? output.value
    : `[result of ${toolName}]\n${JSON.stringify('value' in output ? output.value : null)}`;

/**
 * A tool message with its references, and the message that carries the words of the results they replaced. The provider
 * takes a reference only alone in its result ("cannot be mixed with other content"), and text after the results of the
 * same turn.
 */
function referencing(message: ModelMessage, deferral: Deferral): ModelMessage[] {
  if (message.role !== 'tool') return [message];
  const words: { type: 'text'; text: string }[] = [];
  const content = message.content.map((part) => {
    if (part.type !== 'tool-result') return part;
    const names = deferral.references.get(part.toolCallId) ?? [];
    if (names.length === 0) return part;
    words.push({ type: 'text', text: said(part) });
    deferral.replaced.set(part.toolCallId, part.output);
    const value = names.map((toolName) => ({
      type: 'custom' as const,
      providerOptions: { anthropic: { type: 'tool-reference', toolName } },
    }));
    return { ...part, output: { type: 'content' as const, value } };
  });
  if (words.length === 0) return [message];
  return [
    { ...message, content },
    { role: 'user', content: words, providerOptions: CARRIER },
  ];
}

/** `messages` through `clear`, with the references of the conversation on what comes out of it. */
export function withReferences(
  messages: ModelMessage[],
  deferral: Deferral | undefined,
  clear: (messages: ModelMessage[]) => ModelMessage[]
): ModelMessage[] {
  if (!deferral) return clear(messages);
  const plain = plainOf(messages, deferral);
  noteReferences(plain, deferral);
  const kept = clear(plain);
  // A reply that was left out took its references with it; the next result that names the tool places one anew.
  const present = new Set(kept.flatMap(resultsOf).map(({ toolCallId }) => toolCallId));
  for (const id of deferral.references.keys()) {
    if (!present.has(id)) deferral.references.delete(id);
  }
  return kept.flatMap((message) => referencing(message, deferral));
}
