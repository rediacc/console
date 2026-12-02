/**
 * A chat turn's history in and its reply out (operator reports 2026-11-30 and 2026-12-02).
 *
 * In: the page sends the conversation with each earlier assistant reply's model steps beside its
 * text. The model reads such a reply again as the assistant messages it wrote, each step's text
 * and tool calls, every call answered by a result message (context-trim.ts `stepResultText`: the
 * cleared stub with its handle and summary, or the line saying it never ran), so a later turn never
 * reads its own earlier steps as invented, and a reply shown only as a card stays in the history.
 * A reply stored before steps were kept reads as text with the executor's run record in front of
 * it (`runRecordOf`), and a failed reply carries a failure note. The newest
 * {@link MODEL_MESSAGES_MAX} messages are read; older ones are trimmed oldest first at a user
 * message, so a tool call never loses its result. The recorder reads the same runs, steps and
 * failure as the stored body of each transcript message.
 *
 * Out: {@link replyFold} folds the turn's events into what the stored reply carries: its text, its
 * steps (shared `ai/seal.ts` `foldReplyStep`, the fold the page runs live), the commands it ran
 * (each named by its run index id, with the command line the page showed and the bounded summary
 * of its result), the failure its `error` event reported, the unverified-facts mark
 * (fact-guard.ts), and the next commands its `suggest` events offered.
 */

import {
  AI_ASK_USER_TOOL,
  type AiAskedQuestions,
  type AiQuestionAnswerRecord,
  questionToolResult,
} from '@rediacc/shared/ai/question';
import {
  AI_RUN_SUMMARIES_TOTAL_MAX,
  AI_RUN_SUMMARY_MAX,
  type AiMessageBody,
  type AiReplyCall,
  type AiReplyStep,
  foldReplyStep,
  stepsCall,
} from '@rediacc/shared/ai/seal';
import {
  AI_PLAN_TOOL,
  AI_PRESENT_TOOL,
  AI_SUGGESTIONS_MAX,
  type AiSuggestion,
} from '@rediacc/shared/ai/suggestion';
import { userRunRefOf } from '@rediacc/shared/ai/user-run';
import { getCommand } from '@rediacc/shared/cli-contract';
import { maskParams } from '@rediacc/shared/cli-contract/mask';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { AssistantContent, ModelMessage, ToolContent } from 'ai';
import {
  failedReplyNote,
  type RanCommand,
  runRecordOf,
  stepResultText,
  suggestedReplyNote,
  userRunNote,
} from '../ai/context-trim.js';
import { UNVERIFIED_CARD_ID } from '../ai/fact-guard.js';
import type { ReplyExtras, TranscriptMessage, TranscriptTurn } from '../ai/recorder.js';
import { recheckedSuggestions } from '../ai/suggest.js';
import { toolRequestId } from './ai-chat-tools.js';
import type { ChatRequest, ChatRequestMessage, ChatRun } from './ai-request-schemas.js';
import type { AiChatRecording } from './ai-route-types.js';
import type { SessionPrincipal } from './sessions.js';

/** The longest failure message a stored reply keeps (the sealed body's own bound). */
const ERROR_MESSAGE_MAX = 2000;

type RunRef = NonNullable<AiMessageBody['runs']>[number];

/** The contract path of one registry tool ("repo_list" -> "repo list"); undefined for any other tool. */
export function pathKeyOfTool(name: string): string | undefined {
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) return undefined;
  return getCommand(entry.command)?.pathKey ?? entry.command;
}

/** The contract path a page-sent run names, from its path or its tool. */
function pathKeyOfRun(run: ChatRun): string | undefined {
  return run.pathKey ?? (run.tool ? pathKeyOfTool(run.tool) : undefined);
}

/** The line, outcome, rows and summary a page-sent run carries, each only when present. */
function outcomeFieldsOf(
  run: ChatRun
): Pick<RanCommand, 'commandLine' | 'ok' | 'warnings' | 'rows' | 'summary'> {
  return {
    ...(run.commandLine ? { commandLine: run.commandLine } : {}),
    ...(run.ok === undefined ? {} : { ok: run.ok }),
    ...(run.warnings ? { warnings: true } : {}),
    ...(run.rows === undefined ? {} : { rows: run.rows }),
    ...(run.summary ? { summary: run.summary } : {}),
  };
}

/** The commands of one earlier reply the model's run record names. */
function ranCommandsOf(runs: readonly ChatRun[] | undefined): RanCommand[] {
  return (runs ?? []).flatMap((run) => {
    const pathKey = pathKeyOfRun(run);
    if (!pathKey) return [];
    return [
      {
        pathKey,
        ...outcomeFieldsOf(run),
      },
    ];
  });
}

/**
 * The most model messages a turn reads of its history. A longer history is trimmed oldest first,
 * in {@link MODEL_TRIM_CHUNK} blocks so the kept prefix (and the provider's prompt cache of it)
 * stays the same for several turns, and always at a user message, so an assistant step and the
 * result message answering its tool calls are kept or dropped together.
 */
export const MODEL_MESSAGES_MAX = 200;
const MODEL_TRIM_CHUNK = 50;

/** `messages` held to {@link MODEL_MESSAGES_MAX}, cut oldest first at a user message. */
export function trimmedHistory(messages: ModelMessage[]): ModelMessage[] {
  if (messages.length <= MODEL_MESSAGES_MAX) return messages;
  const over = messages.length - MODEL_MESSAGES_MAX;
  const drop = Math.ceil(over / MODEL_TRIM_CHUNK) * MODEL_TRIM_CHUNK;
  const at = messages.findIndex((m, index) => index >= drop && m.role === 'user');
  // A history with no user message after the cut keeps the request's own bound (ai-request-schemas.ts).
  return at === -1 ? messages : messages.slice(at);
}

/**
 * The model's messages of a turn: each earlier reply rebuilt from its steps (its text and tool
 * calls, each call answered by its result), or, stored before steps were kept, its text with the
 * run record in front and its failure note after. A reply left with nothing to say (no text, no
 * step, no run, no failure) is dropped, since a provider refuses an empty assistant message. A user
 * message that answers a question card becomes the card's `ask_user` call and its result; a card
 * the user wrote past is noted on its reply. A call a later reply or this turn's resume answers
 * again under the same id is left out of the earlier reply, so every id is called once.
 */
export function messagesOf(body: {
  messages: readonly ChatRequestMessage[];
  author?: ChatRequest['author'];
  resume?: ChatRequest['resume'];
}): ModelMessage[] {
  const answered = new Set(
    body.messages.flatMap((m) => (m.questionAnswer ? [m.questionAnswer.toolCallId] : []))
  );
  const callsLater = laterCallIds(body);
  const last = body.messages.length - 1;
  return trimmedHistory(
    body.messages.flatMap((m, index): ModelMessage[] => {
      if (m.role === 'user') {
        // The account names who sent the turn's new message, so the model knows who answered it.
        return userMessagesOf(m, index === last ? body.author?.name : undefined);
      }
      return replyMessagesOf(m, answered, callsLater[index] ?? new Set());
    })
  );
}

/** A user message as the model reads it: an answered card's call and result, else its text. */
function userMessagesOf(m: ChatRequestMessage, by: string | undefined): ModelMessage[] {
  if (m.questionAnswer) return answerMessagesOf(m, m.questionAnswer, by);
  return [{ role: 'user', content: userContentOf(m) }];
}

/** An earlier reply as the model reads it: rebuilt from its steps, else its text form. */
function replyMessagesOf(
  m: ChatRequestMessage,
  answered: ReadonlySet<string>,
  callsLater: ReadonlySet<string>
): ModelMessage[] {
  const steps = stepMessagesOf(m, answered, callsLater);
  if (steps) return steps;
  const content = assistantContentOf(m, answered);
  return content === '' ? [] : [{ role: 'assistant', content }];
}

/**
 * Per message index, the tool call ids a later message's steps or this turn's resume call again:
 * a held call that a resume ran keeps only its run.
 */
function laterCallIds(body: {
  messages: readonly ChatRequestMessage[];
  resume?: ChatRequest['resume'];
}): Set<string>[] {
  const seen = new Set((body.resume?.calls ?? []).map((call) => call.toolCallId));
  const out: Set<string>[] = [];
  for (let index = body.messages.length - 1; index >= 0; index--) {
    out[index] = new Set(seen);
    for (const step of body.messages[index]?.steps ?? []) {
      for (const call of step.calls ?? []) seen.add(call.toolCallId);
    }
  }
  return out;
}

/**
 * A call's input as the next turn's model reads it: masked by the contract's `sensitive` flags
 * (the line commandLineOf shows masks the same values) and by the secret-name rule, so the
 * history never carries a secret the model once wrote. Masking twice changes nothing, so a step the
 * page sends live and the same step stored read the same.
 */
export function maskedStepInput(
  toolName: string,
  input: Record<string, unknown>
): Record<string, unknown> {
  const entry = listProxyTools().find((e) => e.name === toolName);
  const command = entry ? getCommand(entry.command) : undefined;
  if (!command) return maskParams(undefined, input);
  const positionals = new Set(command.positionals.map((p) => p.name));
  return Object.fromEntries(
    Object.entries(input).map(([key, value]) => {
      if (positionals.has(key)) return [key, maskParams(undefined, { [key]: value })[key]];
      const long = key.replaceAll('_', '-');
      return [key, maskParams(command, { [long]: value })[long]];
    })
  );
}

/** `steps` with every call input masked (see {@link maskedStepInput}). */
export function maskedSteps(steps: readonly AiReplyStep[]): AiReplyStep[] {
  return steps.map((step) =>
    step.calls
      ? {
          ...step,
          calls: step.calls.map((call) =>
            call.input === undefined
              ? call
              : { ...call, input: maskedStepInput(call.toolName, call.input) }
          ),
        }
      : step
  );
}

/** The UI card tools, whose calls the model read answered with ui-tools.ts `SHOWN`. */
const CARD_TOOLS: ReadonlySet<string> = new Set([AI_PLAN_TOOL, AI_PRESENT_TOOL]);

/** The result part answering one call of an earlier step. */
function stepResultPart(call: AiReplyCall, summary: string | undefined): ToolContent[number] {
  const { toolCallId, toolName } = call;
  if (CARD_TOOLS.has(toolName) && call.outcome === 'ok') {
    return {
      type: 'tool-result',
      toolCallId,
      toolName,
      output: { type: 'json', value: { shown: true } },
    };
  }
  return {
    type: 'tool-result',
    toolCallId,
    toolName,
    output: { type: 'text', value: stepResultText(call, summary) },
  };
}

/**
 * An earlier reply rebuilt from its steps: per step an assistant message with its text and tool
 * calls, then one tool message answering each call; the reply's offers, failure and unanswered
 * card close it as text. Undefined for a reply whose steps made no call, which reads as text.
 */
function stepMessagesOf(
  m: ChatRequestMessage,
  answered: ReadonlySet<string>,
  callsLater: ReadonlySet<string>
): ModelMessage[] | undefined {
  if (!stepsCall(m.steps)) return undefined;
  const summaries = new Map(
    (m.runs ?? []).flatMap((run) => (run.summary ? [[run.toolCallId, run.summary] as const] : []))
  );
  const out: ModelMessage[] = [];
  let offset = 0;
  for (const step of m.steps ?? []) {
    const chars = step.textChars ?? 0;
    const text = m.content.slice(offset, offset + chars).trim();
    offset += chars;
    const calls = (step.calls ?? []).filter((call) => !callsLater.has(call.toolCallId));
    out.push(...oneStepMessages(text, calls, summaries));
  }
  const tail = [m.content.slice(offset).trim(), ...replyNotesOf(m, answered)]
    .filter((part) => part !== '')
    .join('\n\n');
  return tail === '' ? out : withTail(out, tail);
}

/** One step's messages: its text and calls, then the result of each call; none for an empty step. */
function oneStepMessages(
  text: string,
  calls: readonly AiReplyCall[],
  summaries: ReadonlyMap<string, string>
): ModelMessage[] {
  const content: Exclude<AssistantContent, string> = text === '' ? [] : [{ type: 'text', text }];
  for (const call of calls) {
    content.push({
      type: 'tool-call',
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      input: maskedStepInput(call.toolName, call.input ?? {}),
    });
  }
  if (content.length === 0) return [];
  if (calls.length === 0) return [{ role: 'assistant', content }];
  return [
    { role: 'assistant', content },
    {
      role: 'tool',
      content: calls.map((call) => stepResultPart(call, summaries.get(call.toolCallId))),
    },
  ];
}

/** `messages` with `tail` closing the reply: joined to a closing text-only step, else its own message. */
function withTail(messages: ModelMessage[], tail: string): ModelMessage[] {
  const last = messages.at(-1);
  const only = last?.role === 'assistant' && Array.isArray(last.content) ? last.content : [];
  const lone = only.length === 1 ? only[0] : undefined;
  if (lone?.type === 'text') {
    const text = `${lone.text}\n\n${tail}`;
    return [...messages.slice(0, -1), { role: 'assistant', content: [{ type: 'text', text }] }];
  }
  return [...messages, { role: 'assistant', content: [{ type: 'text', text: tail }] }];
}

/** The notes after an earlier reply's text: the offers it made, its failure, the card left unanswered. */
function replyNotesOf(m: ChatRequestMessage, answered: ReadonlySet<string>): string[] {
  // Each offer is checked against the contract again and its line rebuilt: the page's text never
  // reaches the executor-labelled note as it was sent.
  const offered = recheckedSuggestions(m.suggestions).map((s) => s.commandLine);
  return [
    offered.length > 0 ? suggestedReplyNote(offered) : '',
    m.error ? failedReplyNote(m.error) : '',
    m.question && !answered.has(m.question.toolCallId) ? unansweredQuestionNote(m.question) : '',
  ].filter((part) => part !== '');
}

/** An answered card's messages, with the commands the user ran in the console before answering after its result. */
function answerMessagesOf(
  m: ChatRequestMessage,
  record: AiQuestionAnswerRecord,
  answeredBy: string | undefined
): ModelMessage[] {
  const answer = answeredQuestionMessages(record, answeredBy);
  const runs = m.userRuns ?? [];
  return runs.length > 0 ? [...answer, { role: 'user', content: userRunNote(runs) }] : answer;
}

/**
 * An answered question card as the model reads it: its `ask_user` call and the answers as that
 * call's one result, so the model goes on from its own question exactly as after a tool step.
 */
function answeredQuestionMessages(
  record: AiQuestionAnswerRecord,
  answeredBy: string | undefined
): ModelMessage[] {
  const { toolCallId, questions } = record;
  return [
    {
      role: 'assistant',
      content: [
        { type: 'tool-call', toolCallId, toolName: AI_ASK_USER_TOOL, input: { questions } },
      ],
    },
    {
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId,
          toolName: AI_ASK_USER_TOOL,
          output: { type: 'json', value: questionToolResult(record, answeredBy) },
        },
      ],
    },
  ];
}

/** The note of a question card the user left unanswered and wrote a message after instead. */
function unansweredQuestionNote(asked: AiAskedQuestions): string {
  const lines = asked.questions.map((q) => `- ${q.question}`);
  return `[Asked the user with ask_user, who replied in the next message instead of answering:]\n${lines.join('\n')}`;
}

/** A user message as the model reads it: the record of the commands the user ran, then its text. */
function userContentOf(m: ChatRequestMessage): string {
  const runs = m.userRuns ?? [];
  return runs.length > 0 ? `${userRunNote(runs)}\n\n${m.content}` : m.content;
}

/** An earlier reply stored before steps were kept: its run record, its text, its offers, its failure note. */
function assistantContentOf(m: ChatRequestMessage, answered: ReadonlySet<string>): string {
  const ran = ranCommandsOf(m.runs);
  return [ran.length > 0 ? runRecordOf(ran) : '', m.content, ...replyNotesOf(m, answered)]
    .filter((part) => part !== '')
    .join('\n\n');
}

/** Whether a step's call ran a contract command (refused, held and declined calls never ran). */
function ranCommandCall(call: AiReplyCall): boolean {
  return (
    (call.outcome === 'ok' || call.outcome === 'warnings' || call.outcome === 'failed') &&
    pathKeyOfTool(call.toolName) !== undefined
  );
}

/** Whether the history already holds a command result: an earlier reply that ran a command. */
export function historyRanCommands(body: { messages: readonly ChatRequestMessage[] }): boolean {
  return body.messages.some(
    (m) =>
      m.role === 'assistant' &&
      (ranCommandsOf(m.runs).length > 0 ||
        (m.steps ?? []).some((step) => (step.calls ?? []).some(ranCommandCall)))
  );
}

/** The configured machine and repository names, which the unverified-facts guard looks for in a reply. */
export function resourceNamesOf(config: RdcConfig): string[] {
  const resources = config.resources;
  return [...Object.keys(resources?.machines ?? {}), ...Object.keys(resources?.repositories ?? {})];
}

/**
 * `refs` with their summaries held to the reply's budget, in order: a summary is kept while the
 * total stays within {@link AI_RUN_SUMMARIES_TOTAL_MAX}, and one that would overflow it is dropped
 * on its own (a later, shorter one may still fit), so a reply of many commands still seals within
 * the store's limit.
 */
export function withinSummaryBudget(refs: readonly RunRef[]): RunRef[] {
  let used = 0;
  return refs.map((ref) => {
    if (ref.summary === undefined) return ref;
    const summary = ref.summary.slice(0, AI_RUN_SUMMARY_MAX);
    if (used + summary.length > AI_RUN_SUMMARIES_TOTAL_MAX) {
      const { summary: _dropped, ...rest } = ref;
      return rest;
    }
    used += summary.length;
    return { ...ref, summary };
  });
}

/** The run refs a stored reply keeps of the page-sent runs: each named by its run index id. */
function runRefsOf(conversationId: string, runs: readonly ChatRun[] | undefined): RunRef[] {
  return withinSummaryBudget(
    (runs ?? []).flatMap((run) => {
      const pathKey = pathKeyOfRun(run);
      if (!pathKey) return [];
      return [
        {
          toolCallId: run.toolCallId,
          runId: toolRequestId(conversationId, run.toolCallId),
          pathKey,
          ...outcomeFieldsOf(run),
        },
      ];
    })
  );
}

/**
 * A transcript message with an assistant reply's steps, inputs masked. The recorder seals `steps`
 * once its own TranscriptMessage and ReplyExtras name the field (recorder.ts); until then the
 * field rides along unread.
 */
type StepTranscriptMessage = TranscriptMessage & { steps?: AiReplyStep[] };
type StepReplyExtras = ReplyExtras & { steps?: AiReplyStep[] };

/**
 * The transcript the recorder seals: each message with an assistant's runs, steps, failure and offers,
 * and the turn's new user message with its author when the account named one for this principal.
 * Earlier user messages were stored by the turns that sent them, with their own authors.
 */
export function transcriptOf(
  body: {
    conversationId: string;
    messages: readonly ChatRequestMessage[];
    author?: ChatRequest['author'];
  },
  principalUserId?: string
): StepTranscriptMessage[] {
  const author =
    body.author && principalUserId !== undefined && body.author.userId === principalUserId
      ? body.author
      : undefined;
  const last = body.messages.length - 1;
  return body.messages.map((m, index) =>
    m.role === 'user'
      ? userTranscriptOf(m, index === last ? author : undefined)
      : assistantTranscriptOf(body.conversationId, m)
  );
}

/** One user message as the recorder seals it: its author, its runs by reference, its answers. */
function userTranscriptOf(
  m: ChatRequestMessage,
  author: ChatRequest['author'] | undefined
): TranscriptMessage {
  // The store keeps what the user ran by reference only: its output never reaches the store.
  const userRuns = (m.userRuns ?? []).map(userRunRefOf);
  return {
    role: m.role,
    content: m.content,
    ...(author ? { author } : {}),
    ...(userRuns.length > 0 ? { userRuns } : {}),
    ...(m.questionAnswer ? { questionAnswer: m.questionAnswer } : {}),
  };
}

/** One earlier assistant reply as the recorder seals it: its runs, masked steps, failure and rechecked offers. */
function assistantTranscriptOf(
  conversationId: string,
  m: ChatRequestMessage
): StepTranscriptMessage {
  const runs = runRefsOf(conversationId, m.runs);
  const suggestions = recheckedSuggestions(m.suggestions);
  return {
    role: m.role,
    content: m.content,
    ...(runs.length > 0 ? { runs } : {}),
    ...(m.steps && stepsCall(m.steps) ? { steps: maskedSteps(m.steps) } : {}),
    ...(m.error ? { error: m.error } : {}),
    ...(suggestions.length > 0 ? { suggestions } : {}),
    ...(m.question ? { question: m.question } : {}),
  };
}

function rowsOf(output: unknown): number | undefined {
  const rows = (output as { rows?: unknown } | null)?.rows;
  return typeof rows === 'number' && Number.isInteger(rows) && rows >= 0 ? rows : undefined;
}

/** The bounded result summary a tool result carries (tool-results.ts `runSummaryOf`). */
function summaryOf(output: unknown): string | undefined {
  const summary = (output as { summary?: unknown } | null)?.summary;
  return typeof summary === 'string' && summary !== ''
    ? summary.slice(0, AI_RUN_SUMMARY_MAX)
    : undefined;
}

/** What one turn's events say its stored reply carries. */
class ReplyFold {
  private textSoFar = '';
  private error: ReplyExtras['error'];
  /** Holds `true` once the guard's card streamed (a set, so the linter reads it as mutable state). */
  private readonly unverified = new Set<true>();
  private readonly runs = new Map<string, RunRef>();
  /** Holds `true` once a call was held for an approval; its resume turn records the reply. */
  private readonly held = new Set<true>();
  /** The next commands the reply offered, in the order its `suggest` events streamed. */
  private readonly offered: AiSuggestion[] = [];
  /** The question card the reply put to the user; the turn ended on it. */
  private asked: AiAskedQuestions | undefined;
  /** The reply's model steps, folded as the page folds them (shared ai/seal.ts `foldReplyStep`). */
  private steps: AiReplyStep[] = [];

  constructor(private readonly conversationId: string) {}

  take(event: AiEvent): void {
    this.steps = foldReplyStep(this.steps, event);
    if (event.type === 'text_delta') this.textSoFar += event.text;
    else if (event.type === 'tool_call') {
      this.called(event.toolCallId, event.name, event.commandLine);
    } else if (event.type === 'tool_result')
      this.answered(event.toolCallId, event.ok, event.output, event.warnings === true);
    else if (event.type === 'approval_required') this.held.add(true);
    else if (event.type === 'present' && event.toolCallId === UNVERIFIED_CARD_ID) {
      this.unverified.add(true);
    } else this.takeCard(event);
  }

  /** The cards a reply carries beside its runs: a question, offers, a failure. */
  private takeCard(event: AiEvent): void {
    if (event.type === 'question') {
      this.asked ??= { toolCallId: event.toolCallId, questions: event.questions };
    } else if (event.type === 'suggest') {
      const room = AI_SUGGESTIONS_MAX - this.offered.length;
      this.offered.push(...event.suggestions.slice(0, Math.max(0, room)));
    } else if (event.type === 'error') {
      this.error ??= {
        ...(event.code ? { code: event.code.slice(0, 100) } : {}),
        message: event.message.slice(0, ERROR_MESSAGE_MAX),
      };
    }
  }

  /**
   * A registry tool's call is a run, kept with the command line the page showed for it; the result
   * query and the UI tools name no contract command.
   */
  private called(toolCallId: string, name: string, commandLine: string | undefined): void {
    const pathKey = pathKeyOfTool(name);
    if (!pathKey) return;
    this.runs.set(toolCallId, {
      toolCallId,
      runId: toolRequestId(this.conversationId, toolCallId),
      pathKey,
      ...(commandLine ? { commandLine } : {}),
    });
  }

  private answered(toolCallId: string, ok: boolean, output: unknown, warnings: boolean): void {
    const run = this.runs.get(toolCallId);
    if (!run) return;
    const rows = rowsOf(output);
    const summary = summaryOf(output);
    this.runs.set(toolCallId, {
      ...run,
      ok,
      ...(warnings ? { warnings: true } : {}),
      ...(rows === undefined ? {} : { rows }),
      ...(summary === undefined ? {} : { summary }),
    });
  }

  text(): string {
    return this.textSoFar;
  }

  /**
   * The runs, steps, failure and mark the stored reply carries. A turn that stopped on a held call
   * with no text carries no runs and no steps, so it records nothing: the resume turn the approval
   * opens records the reply, and a text-less sibling beside it would only clutter the tree.
   */
  extras(): StepReplyExtras {
    const heldBare = this.held.size > 0 && this.textSoFar === '' && !this.error;
    return {
      ...(this.runs.size > 0 && !heldBare
        ? { runs: withinSummaryBudget([...this.runs.values()]) }
        : {}),
      ...(stepsCall(this.steps) && !heldBare ? { steps: maskedSteps(this.steps) } : {}),
      ...(this.error ? { error: this.error } : {}),
      ...(this.unverified.size > 0 ? { unverified: true as const } : {}),
      ...(this.offered.length > 0 ? { suggestions: [...this.offered] } : {}),
      ...(this.asked ? { question: this.asked } : {}),
    };
  }
}

/** The fold of one turn's events into its stored reply. */
export function replyFold(conversationId: string): ReplyFold {
  return new ReplyFold(conversationId);
}

/** How one turn is recorded: its opening messages before the model runs, its reply after; neither rejects. */
export interface TurnRecord {
  opening: () => Promise<void>;
  reply: (text: string, model: string | undefined, extras?: ReplyExtras) => Promise<void>;
}

/** The record of a turn that is not recorded. */
const UNRECORDED: TurnRecord = {
  opening: () => Promise.resolve(),
  reply: () => Promise.resolve(),
};

/** How a chat on the caller's own session records its turn; a no-op for one that records none. */
export function turnRecordOf(
  recording: AiChatRecording | undefined,
  turnOf: {
    principal: SessionPrincipal;
    config: RdcConfig;
    body: ChatRequest;
    configSessionId: string | undefined;
    request?: Request;
  }
): TurnRecord {
  const { principal, config, body, configSessionId, request } = turnOf;
  if (!recording || body.grant) return UNRECORDED;
  const key = recording.keyOf({
    principal,
    config,
    configSessionId,
    request,
    conversationId: body.conversationId,
    ownerUserId: body.conversationOwner?.userId,
  });
  if (typeof key === 'string') {
    recording.onUnrecorded?.(key, body.conversationId);
    return UNRECORDED;
  }
  const turn: TranscriptTurn = {
    principal,
    conversationId: body.conversationId,
    messages: transcriptOf(body, principal.userId),
    key,
    ...(body.conversationOwner ? { ownerUserId: body.conversationOwner.userId } : {}),
  };
  return {
    opening: () => recording.transcripts.opening(turn),
    reply: (text, model, extras) => recording.transcripts.reply(turn, text, model, extras),
  };
}
