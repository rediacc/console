/**
 * Keeps a chat inside the context window of its model (PLAN-sma-chat-loop Design 4). Before each step the size of the
 * request is estimated, corrected by what the provider counted for the step before, and shrunk in a fixed order until it
 * fits:
 *
 *   1. the results the model has already answered after become stubs (context-trim.ts, always)
 *   2. the newest results are cut to their first lines
 *   3. the tools that only decorate an answer go
 *   4. the command tools go that are neither essential nor called nor named by a search
 *   5. the oldest replies go, with the calls they made; the stored-results ledger still lists those
 *   6. nothing is left to give up: the turn ends with AI_CONTEXT_FULL
 *
 * What the user wrote is never dropped, whatever the size: a line such as "do not touch prod" holds for the whole chat, and
 * a chat that forgot it would be worse than one that ends.
 *
 * All this happens only for a window that is known: from the profile, which the provider's own list fills in, or from a
 * Rediacc tier. A guess would take tools from a model that has room for them, and an assistant with fewer tools answers
 * worse. Where nobody knows it, the provider's first refusal for size tells it: the step is taken once more within that
 * window, and the conversation keeps it. A refusal that names none is told in the same words as a full context.
 *
 * On an Anthropic model steps 3 and 4 are left out, since a changed tool list ends the prompt cache and can be refused
 * beside signed thinking, and nothing changes before a thought the provider signed in this turn.
 */
import { APICallError, asSchema, type ModelMessage, type StepResult, type ToolSet } from 'ai';
import { deferrableTools, toolsNamedBy } from './defer-tools.js';
import { SEARCH_TOOL } from './search/tool.js';
import { PLAN_TOOL, PRESENT_TOOL, SUGGEST_TOOL } from './ui-tools.js';

/** The `error` code of a conversation that no longer fits its model. */
export const AI_CONTEXT_FULL = 'AI_CONTEXT_FULL';

export const CONTEXT_FULL_TEXT =
  'This conversation has become too long for the model. Start a new one, or choose a model with a larger context window.';

const OUTPUT_SHARE = 0.25;
const MARGIN = 0.05;
/** Under this a model is asked for a short answer. */
const SMALL_WINDOW = 32_000;
/** The most a small model answers when the profile names no cap. */
const SMALL_OUTPUT_TOKENS = 2048;
/** Bytes a token has in JSON and English, on the low side; the provider's own count corrects it after the first step. */
const BYTES_PER_TOKEN = 3.5;
/** The marks around one message. */
const MESSAGE_TOKENS = 8;
/** How far one count may correct the estimate: a provider that miscounts must not switch the budget off. */
const CORRECTION = { min: 0.5, max: 3 } as const;
const CUT_VIEW_CHARS = 1200;

/** The most conversations whose window is remembered. */
const LEARNED_MAX = 1000;

const DECORATION: readonly string[] = [PLAN_TOOL, PRESENT_TOOL, SUGGEST_TOOL];
const CUT_NOTE = '[the rest was cut to save space; query the handle for it]';
const REPLY_LEFT_OUT = '[An earlier reply was left out here to save space.]';

/** Thrown before a request that cannot fit; no call was made. */
export class ContextFullError extends Error {
  constructor() {
    super(CONTEXT_FULL_TEXT);
    this.name = 'ContextFullError';
  }
}

/** How llama.cpp, Anthropic, OpenAI and the services that copy them say that a request is too long. */
const OVERFLOW =
  /exceed_context_size_error|exceeds? the available context size|prompt is too long|context_length_exceeded|maximum context length/i;

/** Whether a turn failed because the conversation is too long, by this budget or by the provider's word. */
export function isContextFull(error: unknown): boolean {
  if (error instanceof ContextFullError) return true;
  if (!APICallError.isInstance(error)) return false;
  return OVERFLOW.test(`${error.message}\n${error.responseBody ?? ''}`);
}

/** How a refusal names the window: llama.cpp as a field, Anthropic as the maximum, OpenAI as the maximum context length. */
const NAMED_WINDOW =
  /"n_ctx"\s*:\s*(\d+)|tokens? > (\d+) maximum|maximum context length is (\d+)|context size \((\d+) tokens\)/i;

/** The window a refusal for size names, or undefined for any other error and for one that names none. */
export function windowIn(error: unknown): number | undefined {
  if (!isContextFull(error) || !APICallError.isInstance(error)) return undefined;
  const found = NAMED_WINDOW.exec(`${error.responseBody ?? ''}\n${error.message}`);
  const window = Number(found?.slice(1).find((group) => group !== undefined));
  return Number.isSafeInteger(window) && window > 0 ? window : undefined;
}

/** The windows that providers named in a refusal, by conversation; the oldest is forgotten first. */
export class LearnedWindows {
  private readonly known = new Map<string, number>();

  /** The window of a conversation's model: the one its profile names, else the one a refusal told. */
  of(conversation: string, named?: number): number | undefined {
    return named ?? this.known.get(conversation);
  }

  set(conversation: string, window: number): void {
    this.known.delete(conversation);
    this.known.set(conversation, window);
    const [oldest] = this.known.keys();
    if (this.known.size > LEARNED_MAX && oldest !== undefined) this.known.delete(oldest);
  }
}

/** The output cap of a turn in `window`: the named one, never more than its share of the window. */
export function outputCapOf(window: number, named: number | undefined, fallback: number): number {
  const wanted = named ?? (window < SMALL_WINDOW ? SMALL_OUTPUT_TOKENS : fallback);
  return Math.min(wanted, Math.floor(window * OUTPUT_SHARE));
}

const tokensOf = (value: unknown): number => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return Math.ceil(new TextEncoder().encode(text).length / BYTES_PER_TOKEN);
};

const messagesTokens = (messages: readonly ModelMessage[]): number =>
  messages.reduce((sum, { content }) => sum + tokensOf(content) + MESSAGE_TOKENS, 0);

/** The index of the last thought the provider signed, or -1. */
const lastSigned = (messages: readonly ModelMessage[]): number =>
  messages.findLastIndex(
    ({ role, content }) =>
      role === 'assistant' &&
      typeof content !== 'string' &&
      content.some((part) => part.type === 'reasoning' || part.type === 'reasoning-file')
  );

/** One fenced view cut to its first lines; its last line closes the fence and stays. */
function cutView(view: string): string {
  if (view.length <= CUT_VIEW_CHARS || view.includes(CUT_NOTE)) return view;
  const lines = view.split('\n');
  const end = lines.pop() ?? '';
  let head = '';
  for (const line of lines) {
    if (head.length + line.length > CUT_VIEW_CHARS) {
      // A single line can be longer than the whole room.
      if (head === '') head = `${line.slice(0, CUT_VIEW_CHARS)}\n`;
      break;
    }
    head += `${line}\n`;
  }
  return `${head}${CUT_NOTE}\n${end}`;
}

/** The results after the last signed thought, cut. */
function cutResults(messages: readonly ModelMessage[]): ModelMessage[] {
  const from = lastSigned(messages);
  return messages.map((message, index) => {
    if (message.role !== 'tool' || index <= from) return message;
    const content = message.content.map((part) => {
      if (part.type !== 'tool-result' || part.output.type !== 'json') return part;
      const value = part.output.value as { output?: unknown } | null;
      if (typeof value?.output !== 'string') return part;
      const output = { ...part.output, value: { ...value, output: cutView(value.output) } };
      return { ...part, output } as typeof part;
    });
    return { ...message, content };
  });
}

/**
 * `messages` without the oldest reply that is still there: all between two of the user's messages gives way to one line,
 * so that the roles still take turns. Undefined when no earlier reply is left, or when this turn holds a signed thought.
 */
function withoutOldestReply(messages: readonly ModelMessage[]): ModelMessage[] | undefined {
  const current = messages.findLastIndex(({ role }) => role === 'user');
  if (lastSigned(messages) > current) return undefined;
  const isLeftOut = ({ content }: ModelMessage) => content === REPLY_LEFT_OUT;
  const from = messages.findIndex(
    (message, index) => index < current && message.role !== 'user' && !isLeftOut(message)
  );
  if (from === -1) return undefined;
  const next = messages.findIndex((message, index) => index > from && message.role === 'user');
  return [
    ...messages.slice(0, from),
    { role: 'assistant', content: REPLY_LEFT_OUT },
    ...messages.slice(next),
  ];
}

/** Every tool the conversation called, and every one a search of this turn named. */
function wantedTools(
  messages: readonly ModelMessage[],
  steps: readonly StepResult<ToolSet>[]
): ReadonlySet<string> {
  const called = messages.flatMap(({ role, content }) =>
    role === 'assistant' && typeof content !== 'string'
      ? content.flatMap((part) => (part.type === 'tool-call' ? [part.toolName] : []))
      : []
  );
  const named = steps
    .flatMap((step) => step.content)
    .flatMap((part) =>
      part.type === 'tool-result' && part.toolName === SEARCH_TOOL
        ? toolsNamedBy(String((part.output as { output?: unknown } | null)?.output ?? ''))
        : []
    );
  return new Set([...called, ...named]);
}

export interface BudgetOptions {
  window: number;
  /** The output cap of the turn, which the request leaves room for. */
  maxOutputTokens: number;
  system: string;
  tools: ToolSet;
  /** The tools that are sent and not loaded (defer-tools.ts); they take no room. */
  deferred?: ReadonlySet<string>;
  /** The tool list stays as it is: an Anthropic model. */
  fixedTools: boolean;
}

export interface Fitted {
  messages: ModelMessage[];
  /** Set once a tool was dropped: the ones still offered. */
  activeTools?: string[];
}

/** The budget of one turn; it remembers what was dropped, and how far the last estimate was off. */
export class ContextBudget {
  private readonly limit: number;
  private readonly dropped = new Set<string>();
  private estimated = 0;
  private correction = 1;

  private constructor(
    private readonly options: BudgetOptions,
    private readonly sizes: ReadonlyMap<string, number>
  ) {
    const { window, maxOutputTokens } = options;
    this.limit = Math.floor(window * (1 - MARGIN)) - maxOutputTokens;
  }

  static async of(options: BudgetOptions): Promise<ContextBudget> {
    const sizes = await Promise.all(
      Object.entries(options.tools).map(async ([name, entry]) => {
        if (options.deferred?.has(name)) return [name, 0] as const;
        const schema = await asSchema(entry.inputSchema).jsonSchema;
        return [name, tokensOf([name, entry.description ?? '', schema])] as const;
      })
    );
    return new ContextBudget(options, new Map(sizes));
  }

  private estimate(messages: readonly ModelMessage[]): number {
    let tools = 0;
    for (const [name, size] of this.sizes) if (!this.dropped.has(name)) tools += size;
    return tokensOf(this.options.system) + tools + messagesTokens(messages);
  }

  private fits(messages: readonly ModelMessage[]): boolean {
    this.estimated = this.estimate(messages);
    return this.estimated * this.correction <= this.limit;
  }

  /** Learns from what the provider counted for the request that was estimated last. */
  private calibrate(steps: readonly StepResult<ToolSet>[]): void {
    const counted = steps.at(-1)?.usage.inputTokens;
    if (!counted || this.estimated === 0) return;
    const { min, max } = CORRECTION;
    this.correction = Math.min(max, Math.max(min, counted / this.estimated));
  }

  private drop(names: Iterable<string>): void {
    for (const name of names) if (this.sizes.has(name)) this.dropped.add(name);
  }

  /** `messages`, whose read results are cleared already, as they are sent. Throws {@link ContextFullError}. */
  fit(messages: ModelMessage[], steps: readonly StepResult<ToolSet>[]): Fitted {
    this.calibrate(steps);
    const wanted = wantedTools(messages, steps);
    for (const name of wanted) this.dropped.delete(name);
    return this.sent(this.shrunk(messages, wanted));
  }

  private shrunk(messages: ModelMessage[], wanted: ReadonlySet<string>): ModelMessage[] {
    if (this.fits(messages)) return messages;
    for (const shorter of this.shorter(messages, wanted)) if (this.fits(shorter)) return shorter;
    throw new ContextFullError();
  }

  /** The request after each step of the fixed order, one at a time; a tool is dropped when its turn comes. */
  private *shorter(
    messages: ModelMessage[],
    wanted: ReadonlySet<string>
  ): Generator<ModelMessage[]> {
    const cut = cutResults(messages);
    yield cut;
    if (!this.options.fixedTools) {
      this.drop(DECORATION);
      yield cut;
      this.drop([...deferrableTools()].filter((name) => !wanted.has(name)));
      yield cut;
    }
    let left = withoutOldestReply(cut);
    while (left) {
      yield left;
      left = withoutOldestReply(left);
    }
  }

  private sent(messages: ModelMessage[]): Fitted {
    if (this.dropped.size === 0) return { messages };
    const activeTools = [...this.sizes.keys()].filter((name) => !this.dropped.has(name));
    return { messages, activeTools };
  }
}
