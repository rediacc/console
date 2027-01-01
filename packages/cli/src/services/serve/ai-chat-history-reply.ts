/**
 * A chat turn's reply out: the runs, steps and failure a stored reply keeps, the transcript the recorder
 * seals, and the fold of a turn's events into that reply (see ai-chat-history.ts for the history in).
 */

import { isCutShort } from '@rediacc/shared/ai/cut-off';
import type { AiAskedForm } from '@rediacc/shared/ai/form';
import { type AiAskedQuestions } from '@rediacc/shared/ai/question';
import {
  AI_RUN_SUMMARIES_TOTAL_MAX,
  AI_RUN_SUMMARY_MAX,
  type AiMessageBody,
  type AiReplyStep,
  foldReplyStep,
  stepsCall,
} from '@rediacc/shared/ai/seal';
import { AI_SUGGESTIONS_MAX, type AiSuggestion } from '@rediacc/shared/ai/suggestion';
import { userRunRefOf } from '@rediacc/shared/ai/user-run';
import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { omitKey } from '@rediacc/shared/utils/omit-key';
import { UNVERIFIED_CARD_ID } from '../ai/fact-guard.js';
import type { ReplyExtras, TranscriptMessage, TranscriptTurn } from '../ai/recorder.js';
import { recheckedSuggestions } from '../ai/suggest.js';
import {
  maskedSteps,
  outcomeFieldsOf,
  pathKeyOfRun,
  pathKeyOfTool,
} from './ai-chat-history-runs.js';
import { toolRequestId } from './ai-chat-tools.js';
import type { ChatRequest, ChatRequestMessage, ChatRun } from './ai-request-schemas.js';
import type { AiChatRecording } from './ai-route-types.js';
import type { SessionPrincipal } from './sessions.js';

/** The longest failure message a stored reply keeps (the sealed body's own bound). */
const ERROR_MESSAGE_MAX = 2000;

type RunRef = NonNullable<AiMessageBody['runs']>[number];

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
      return omitKey(ref, 'summary');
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
 * A transcript message with an assistant reply's steps, inputs masked, and the form card fields
 * (an asked form, a user's answer record; PLAN-ai-ask-form D8, never a secret), all of which the
 * recorder seals (recorder.ts TranscriptMessage and ReplyExtras).
 */
type StepTranscriptMessage = TranscriptMessage;
type StepReplyExtras = ReplyExtras;

/**
 * The transcript the recorder seals: each message with an assistant's runs, steps, failure and offers,
 * and the turn's new user message with its author when the account named one for this principal.
 * Earlier user messages were stored by the turns that sent them, with their own authors. In a conversation
 * of another owner they carry this author too: the store keeps what it already holds, so one that it takes now
 * was written by nobody but this caller, and a message with no author reads as the reader's own.
 */
export function transcriptOf(
  body: {
    conversationId: string;
    messages: readonly ChatRequestMessage[];
    author?: ChatRequest['author'];
    conversationOwner?: ChatRequest['conversationOwner'];
  },
  principalUserId?: string
): StepTranscriptMessage[] {
  const author =
    body.author && principalUserId !== undefined && body.author.userId === principalUserId
      ? body.author
      : undefined;
  const last = body.messages.length - 1;
  const isShared = body.conversationOwner !== undefined;
  return body.messages.map((m, index) =>
    m.role === 'user'
      ? userTranscriptOf(m, isShared || index === last ? author : undefined)
      : assistantTranscriptOf(body.conversationId, m)
  );
}

/** One user message as the recorder seals it: its author, its runs by reference, its answers. */
function userTranscriptOf(
  m: ChatRequestMessage,
  author: ChatRequest['author'] | undefined
): StepTranscriptMessage {
  // The store keeps what the user ran by reference only: its output never reaches the store.
  const userRuns = (m.userRuns ?? []).map(userRunRefOf);
  return {
    role: m.role,
    content: m.content,
    ...(author ? { author } : {}),
    ...(userRuns.length > 0 ? { userRuns } : {}),
    ...(m.questionAnswer ? { questionAnswer: m.questionAnswer } : {}),
    ...(m.formAnswer ? { formAnswer: m.formAnswer } : {}),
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
    ...(m.form ? { form: m.form } : {}),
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
  /** Why the turn ended, once it did. */
  private finishReason = '';
  private readonly runs = new Map<string, RunRef>();
  /** Holds `true` once a call was held for an approval; its resume turn records the reply. */
  private readonly held = new Set<true>();
  /** The next commands the reply offered, in the order its `suggest` events streamed. */
  private readonly offered: AiSuggestion[] = [];
  /** The question card the reply put to the user; the turn ended on it. */
  private asked: AiAskedQuestions | undefined;
  /** The form card the reply put to the user, or the one its resume ran; never its token. */
  private form: AiAskedForm | undefined;
  /**
   * The reply's model steps, folded as the page folds them (shared ai/seal.ts `foldReplyStep`),
   * each call with the head of the output the model read, within the reply's output budget.
   */
  private steps: AiReplyStep[] = [];

  constructor(private readonly conversationId: string) {}

  take(event: AiEvent): void {
    this.steps = foldReplyStep(this.steps, event);
    if (event.type === 'text_delta') this.textSoFar += event.text;
    else if (event.type === 'finish') this.finishReason = event.reason;
    else if (event.type === 'tool_call') {
      this.called(event.toolCallId, event.name, event.commandLine);
    } else if (event.type === 'tool_result') this.answered(event);
    else if (event.type === 'approval_required') this.held.add(true);
    else if (event.type === 'present' && event.toolCallId === UNVERIFIED_CARD_ID) {
      this.unverified.add(true);
    } else this.takeCard(event);
  }

  /** The cards a reply carries beside its runs: a question, offers, a failure. */
  private takeCard(event: AiEvent): void {
    if (event.type === 'question') {
      this.asked ??= { toolCallId: event.toolCallId, questions: event.questions };
    } else if (event.type === 'form') {
      this.answeredForm({ toolCallId: event.toolCallId, form: event.form, layout: event.layout });
    } else if (event.type === 'suggest') {
      const room = AI_SUGGESTIONS_MAX - this.offered.length;
      this.offered.push(...event.suggestions.slice(0, Math.max(0, room)));
    } else if (event.type === 'error') {
      this.error ??= {
        ...(event.code ? { code: event.code.slice(0, 100) } : {}),
        message: event.message.slice(0, ERROR_MESSAGE_MAX),
        ...(event.provider ? { provider: event.provider.slice(0, 200) } : {}),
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

  private answered(event: Extract<AiEvent, { type: 'tool_result' }>): void {
    const { toolCallId, ok, output, warnings, running } = event;
    const run = this.runs.get(toolCallId);
    if (!run) return;
    const rows = rowsOf(output);
    const summary = summaryOf(output);
    this.runs.set(toolCallId, {
      ...run,
      // How a run that goes on ends is the run index's to say.
      ...(running ? { running: true } : { ok }),
      ...(warnings ? { warnings: true } : {}),
      ...(rows === undefined ? {} : { rows }),
      ...(summary === undefined ? {} : { summary }),
    });
  }

  /** The form this reply asked, or whose answer its resume ran, kept with the stored reply. */
  answeredForm(form: AiAskedForm): void {
    this.form ??= form;
  }

  text(): string {
    return this.textSoFar;
  }

  /** What the page says under the reply: facts no command produced, and an end at the length limit. */
  private marks(): Pick<StepReplyExtras, 'unverified' | 'cutShort'> {
    return {
      ...(this.unverified.size > 0 ? { unverified: true as const } : {}),
      ...(isCutShort(this.finishReason, this.textSoFar) ? { cutShort: true as const } : {}),
    };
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
      ...this.marks(),
      ...(this.offered.length > 0 ? { suggestions: [...this.offered] } : {}),
      ...(this.asked ? { question: this.asked } : {}),
      ...(this.form ? { form: this.form } : {}),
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
