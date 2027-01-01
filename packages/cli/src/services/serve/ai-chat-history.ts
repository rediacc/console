/**
 * A chat turn's history in and its reply out (operator reports 2026-11-30 and 2026-12-02).
 *
 * In: the page sends the conversation with each earlier assistant reply's model steps beside its
 * text. The model reads such a reply again as the assistant messages it wrote, each step's text
 * and tool calls, every call answered by a result message (context-trim.ts `stepResultText`: how
 * it ended with the head of the output the model read, kept in the reply, or the line saying it
 * never ran), so a later turn never
 * reads its own earlier steps as invented, and a reply shown only as a card stays in the history.
 * A reply stored before steps were kept reads as text with the executor's run record in front of
 * it (`runRecordOf`), and a failed reply carries a failure note. The newest
 * {@link MODEL_MESSAGES_MAX} messages are read; older ones are trimmed oldest first at a user
 * message, so a tool call never loses its result. The recorder reads the same runs, steps and
 * failure as the stored body of each transcript message.
 *
 * A form card reads back as its `ask_form` call and one result (ai-chat-history-forms.ts,
 * agent/plans/PLAN-ai-ask-form.md D8): the runs its resume made fold into that result.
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
  type AiReplyCall,
  type AiReplyStep,
  boundedStepOutputs,
  stepsCall,
} from '@rediacc/shared/ai/seal';
import { AI_PLAN_TOOL, AI_PRESENT_TOOL } from '@rediacc/shared/ai/suggestion';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { AssistantContent, ModelMessage, ToolContent } from 'ai';
import {
  failedReplyNote,
  runRecordOf,
  stepResultText,
  suggestedReplyNote,
  userRunNote,
} from '../ai/context-trim.js';
import { askedCard } from '../ai/present-table.js';
import { recheckedSuggestions } from '../ai/suggest.js';
import type { FenceRedactor } from '../ai/untrusted.js';
import {
  formAnswerMessages,
  formRan,
  formStepsOf,
  formsOf,
  type HistoryForms,
  unansweredFormNote,
} from './ai-chat-history-forms.js';
import { maskedStepInput, pathKeyOfTool, ranCommandsOf } from './ai-chat-history-runs.js';
import type { ChatRequest, ChatRequestMessage } from './ai-request-schemas.js';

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
  // A history with no user message after the cut is kept whole, up to the request's own bound (MAX_MESSAGES, 1000, in ai-request-schemas.ts), which is above MODEL_MESSAGES_MAX.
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
export function messagesOf(
  body: {
    messages: readonly ChatRequestMessage[];
    resume?: ChatRequest['resume'];
  },
  redactor: FenceRedactor
): ModelMessage[] {
  const answered = new Set(
    body.messages.flatMap((m) => [
      ...(m.questionAnswer ? [m.questionAnswer.toolCallId] : []),
      ...(m.formAnswer ? [m.formAnswer.toolCallId] : []),
    ])
  );
  const forms = formsOf(body.messages);
  const callsLater = laterCallIds(body);
  return trimmedHistory(
    body.messages.flatMap((m, index): ModelMessage[] => {
      if (m.role === 'user') {
        return userMessagesOf(m, forms, redactor);
      }
      return replyMessagesOf(m, answered, callsLater[index] ?? new Set(), redactor);
    })
  );
}

/** A user message as the model reads it: an answered card's call and result, else its text. */
function userMessagesOf(
  m: ChatRequestMessage,
  forms: HistoryForms,
  redactor: FenceRedactor
): ModelMessage[] {
  if (m.questionAnswer) return answerMessagesOf(m, m.questionAnswer, redactor);
  if (m.formAnswer) {
    const answer = formAnswerMessages(m.formAnswer, forms);
    return m.content.trim() === ''
      ? answer
      : [...answer, { role: 'user', content: userContentOf(m, redactor) }];
  }
  return [{ role: 'user', content: userContentOf(m, redactor) }];
}

/** An earlier reply as the model reads it: rebuilt from its steps, else its text form. */
function replyMessagesOf(
  m: ChatRequestMessage,
  answered: ReadonlySet<string>,
  callsLater: ReadonlySet<string>,
  redactor: FenceRedactor
): ModelMessage[] {
  const steps = stepMessagesOf(m, answered, callsLater, redactor);
  if (steps) return steps;
  const content = assistantContentOf(m, answered, redactor);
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
    for (const step of stepsOf(body.messages[index])) {
      for (const call of step.calls ?? []) seen.add(call.toolCallId);
    }
  }
  return out;
}

/**
 * A message's model steps, read only off an assistant reply. The request schema refuses steps on a
 * user message; this holds the same line where the history is rebuilt, so a user message's steps
 * never replay as the model's own tool calls and results.
 */
function stepsOf(m: ChatRequestMessage | undefined): AiReplyStep[] {
  return m?.role === 'assistant' ? boundedStepOutputs(m.steps ?? []) : [];
}

/** The UI card tools, whose calls the model read answered with ui-tools.ts `SHOWN`. */
const CARD_TOOLS: ReadonlySet<string> = new Set([AI_PLAN_TOOL, AI_PRESENT_TOOL]);

/** The result part answering one call of an earlier step. */
function stepResultPart(
  call: AiReplyCall,
  summary: string | undefined,
  redactor: FenceRedactor
): ToolContent[number] {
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
    output: { type: 'text', value: stepResultText(call, redactor, summary) },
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
  callsLater: ReadonlySet<string>,
  redactor: FenceRedactor
): ModelMessage[] | undefined {
  const steps = stepsOf(m);
  if (!stepsCall(steps)) return undefined;
  const summaries = new Map(
    (m.runs ?? []).flatMap((run) => (run.summary ? [[run.toolCallId, run.summary] as const] : []))
  );
  const out: ModelMessage[] = [];
  // A form's command runs fold into its `ask_form` result rather than replay as calls of their own.
  const form = formStepsOf(m, answered);
  let offset = 0;
  for (const step of steps) {
    const chars = step.textChars ?? 0;
    const text = m.content.slice(offset, offset + chars).trim();
    offset += chars;
    out.push(...form.before(step));
    const calls = (step.calls ?? []).filter(
      (call) => !callsLater.has(call.toolCallId) && !form.ofForm(call)
    );
    out.push(...oneStepMessages(text, calls, summaries, redactor));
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
  summaries: ReadonlyMap<string, string>,
  redactor: FenceRedactor
): ModelMessage[] {
  const content: Exclude<AssistantContent, string> = text === '' ? [] : [{ type: 'text', text }];
  for (const call of calls) {
    content.push({
      type: 'tool-call',
      toolCallId: call.toolCallId,
      toolName: call.toolName,
      input: maskedStepInput(
        call.toolName,
        call.toolName === AI_PRESENT_TOOL ? askedCard(call.input ?? {}) : (call.input ?? {})
      ),
    });
  }
  if (content.length === 0) return [];
  if (calls.length === 0) return [{ role: 'assistant', content }];
  return [
    { role: 'assistant', content },
    {
      role: 'tool',
      content: calls.map((call) => stepResultPart(call, summaries.get(call.toolCallId), redactor)),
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
    m.form && !answered.has(m.form.toolCallId) && !formRan(m) ? unansweredFormNote(m.form) : '',
  ].filter((part) => part !== '');
}

/** An answered card's messages, with the commands the user ran in the console before answering after its result. */
function answerMessagesOf(
  m: ChatRequestMessage,
  record: AiQuestionAnswerRecord,
  redactor: FenceRedactor
): ModelMessage[] {
  const answer = answeredQuestionMessages(record);
  const runs = m.userRuns ?? [];
  return runs.length > 0
    ? [...answer, { role: 'user', content: userRunNote(runs, redactor) }]
    : answer;
}

/**
 * An answered question card as the model reads it: its `ask_user` call and the answers as that
 * call's one result, so the model goes on from its own question exactly as after a tool step. Who
 * gave the answer is told nowhere, also when it was another member than the one who writes now.
 */
function answeredQuestionMessages(record: AiQuestionAnswerRecord): ModelMessage[] {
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
          output: { type: 'json', value: questionToolResult(record) },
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
function userContentOf(m: ChatRequestMessage, redactor: FenceRedactor): string {
  const runs = m.userRuns ?? [];
  return runs.length > 0 ? `${userRunNote(runs, redactor)}\n\n${m.content}` : m.content;
}

/** An earlier reply stored before steps were kept: its run record, its text, its offers, its failure note. */
function assistantContentOf(
  m: ChatRequestMessage,
  answered: ReadonlySet<string>,
  redactor: FenceRedactor
): string {
  const ran = ranCommandsOf(m.runs);
  return [ran.length > 0 ? runRecordOf(ran, redactor) : '', m.content, ...replyNotesOf(m, answered)]
    .filter((part) => part !== '')
    .join('\n\n');
}

const RAN_OUTCOMES: ReadonlySet<AiReplyCall['outcome']> = new Set([
  'ok',
  'warnings',
  'failed',
  'running',
]);

/** Whether a step's call ran a contract command (refused, held and declined calls never ran). */
function ranCommandCall(call: AiReplyCall): boolean {
  return RAN_OUTCOMES.has(call.outcome) && pathKeyOfTool(call.toolName) !== undefined;
}

/** Whether a reply ran a command. */
const replyRanCommands = ({ runs, steps }: ChatRequestMessage): boolean =>
  ranCommandsOf(runs).length > 0 ||
  (steps ?? []).some((step) => (step.calls ?? []).some(ranCommandCall));

/**
 * Whether the history already holds a command result that the model has read: of an earlier reply, or of a command that the
 * person ran by hand. Such a run brings its output with the message that sends it first, so one of the newest message
 * without any has told nothing.
 */
export function historyRanCommands({
  messages,
}: {
  messages: readonly ChatRequestMessage[];
}): boolean {
  const newest = messages.at(-1);
  return messages.some((m) =>
    m.role === 'assistant'
      ? replyRanCommands(m)
      : (m.userRuns ?? []).some(({ ok, output }) => (m === newest ? !!output : ok))
  );
}

/** The configured machine and repository names, which the unverified-facts guard looks for in a reply. */
export function resourceNamesOf(config: RdcConfig): string[] {
  const resources = config.resources;
  return [...Object.keys(resources?.machines ?? {}), ...Object.keys(resources?.repositories ?? {})];
}

export {
  replyFold,
  type TurnRecord,
  transcriptOf,
  turnRecordOf,
  withinSummaryBudget,
} from './ai-chat-history-reply.js';
export { maskedStepInput, maskedSteps, pathKeyOfTool } from './ai-chat-history-runs.js';
