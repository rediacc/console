/**
 * A chat turn's history in and its reply out (operator report 2026-11-30).
 *
 * In: the page sends the conversation as text, with each earlier assistant reply's commands and
 * failure beside it. The model reads a reply that ran commands with the executor's run record in
 * front of it (context-trim.ts `runRecordOf`), and a failed reply as a failure note, so a later
 * turn never reads its own earlier facts as invented. The recorder reads the same runs and failure
 * as the stored body of each transcript message.
 *
 * Out: {@link replyFold} folds the turn's events into what the stored reply carries: its text, the
 * commands it ran (each named by its run index id, with the command line the page showed and the
 * bounded summary of its result), the failure its `error` event reported,
 * the unverified-facts mark (fact-guard.ts), and the next commands its `suggest` events offered.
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
} from '@rediacc/shared/ai/seal';
import { AI_SUGGESTIONS_MAX, type AiSuggestion } from '@rediacc/shared/ai/suggestion';
import { userRunRefOf } from '@rediacc/shared/ai/user-run';
import { getCommand } from '@rediacc/shared/cli-contract';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { ModelMessage } from 'ai';
import {
  failedReplyNote,
  type RanCommand,
  runRecordOf,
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
 * The model's messages of a turn: each earlier reply with its run record in front and its failure
 * note after. A reply left with nothing to say (no text, no run, no failure) is dropped, since a
 * provider refuses an empty assistant message. A user message that answers a question card becomes
 * the card's `ask_user` call and its result; a card the user wrote past is noted on its reply.
 */
export function messagesOf(body: {
  messages: readonly ChatRequestMessage[];
  author?: ChatRequest['author'];
}): ModelMessage[] {
  const answered = new Set(
    body.messages.flatMap((m) => (m.questionAnswer ? [m.questionAnswer.toolCallId] : []))
  );
  const last = body.messages.length - 1;
  return body.messages.flatMap((m, index): ModelMessage[] => {
    if (m.role === 'user') {
      // The account names who sent the turn's new message, so the model knows who answered it.
      const by = index === last ? body.author?.name : undefined;
      if (m.questionAnswer) return answerMessagesOf(m, m.questionAnswer, by);
      return [{ role: 'user', content: userContentOf(m) }];
    }
    const content = assistantContentOf(m, answered);
    return content === '' ? [] : [{ role: 'assistant', content }];
  });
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

/** An earlier reply as the model reads it: its run record, its text, its offers, its failure note. */
function assistantContentOf(m: ChatRequestMessage, answered: ReadonlySet<string>): string {
  const ran = ranCommandsOf(m.runs);
  // Each offer is checked against the contract again and its line rebuilt: the page's text never
  // reaches the executor-labelled note as it was sent.
  const offered = recheckedSuggestions(m.suggestions).map((s) => s.commandLine);
  return [
    ran.length > 0 ? runRecordOf(ran) : '',
    m.content,
    offered.length > 0 ? suggestedReplyNote(offered) : '',
    m.error ? failedReplyNote(m.error) : '',
    m.question && !answered.has(m.question.toolCallId) ? unansweredQuestionNote(m.question) : '',
  ]
    .filter((part) => part !== '')
    .join('\n\n');
}

/** Whether the history already holds a command result: an earlier reply that ran a command. */
export function historyRanCommands(body: { messages: readonly ChatRequestMessage[] }): boolean {
  return body.messages.some((m) => m.role === 'assistant' && ranCommandsOf(m.runs).length > 0);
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
 * The transcript the recorder seals: each message with an assistant's runs, failure and offers,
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
): TranscriptMessage[] {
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

/** One earlier assistant reply as the recorder seals it: its runs, failure and rechecked offers. */
function assistantTranscriptOf(conversationId: string, m: ChatRequestMessage): TranscriptMessage {
  const runs = runRefsOf(conversationId, m.runs);
  const suggestions = recheckedSuggestions(m.suggestions);
  return {
    role: m.role,
    content: m.content,
    ...(runs.length > 0 ? { runs } : {}),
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

  constructor(private readonly conversationId: string) {}

  take(event: AiEvent): void {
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
   * The runs, failure and mark the stored reply carries. A turn that stopped on a held call with no
   * text carries no runs, so it records nothing: the resume turn the approval opens records the
   * reply, and a text-less sibling beside it would only clutter the tree.
   */
  extras(): ReplyExtras {
    const heldBare = this.held.size > 0 && this.textSoFar === '' && !this.error;
    return {
      ...(this.runs.size > 0 && !heldBare
        ? { runs: withinSummaryBudget([...this.runs.values()]) }
        : {}),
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
