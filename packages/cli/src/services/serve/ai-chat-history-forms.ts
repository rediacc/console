/**
 * A form card in a chat's history (agent/plans/PLAN-ai-ask-form.md D8), as ai-chat-history.ts
 * rebuilds it for the model.
 *
 * A reply that asked a form and whose resume ran its commands reads as the `ask_form` call and its
 * one result, each command's outcome folded in from the run its resume made (`<call>_form<i>`,
 * ai-form-routes.ts); those runs are not replayed as calls of their own. A user message's answer
 * record, when the page sends one, becomes that result with the user's masked values. A form the
 * conversation went on past without a run is noted on its reply, as an unanswered question card is.
 */

import {
  AI_ASK_FORM_TOOL,
  type AiAskedForm,
  type AiFormAnswerRecord,
  type AiFormCommandRun,
  formToolResult,
} from '@rediacc/shared/ai/form';
import type { AiReplyCall, AiReplyStep } from '@rediacc/shared/ai/seal';
import type { ModelMessage } from 'ai';
import { formSubCallIndex } from './ai-chat-history-runs.js';
import type { ChatRequestMessage } from './ai-request-schemas.js';

/** The forms of a history by tool call id, with the calls their resumes ran, by command index. */
export type HistoryForms = Map<string, { asked: AiAskedForm; calls: (AiReplyCall | undefined)[] }>;

const stepsOf = (m: ChatRequestMessage): readonly AiReplyStep[] =>
  m.role === 'assistant' ? (m.steps ?? []) : [];

/** The command index `call` ran for `form`, or undefined for any other call. */
export function formCallIndex(
  form: AiAskedForm | undefined,
  call: AiReplyCall
): number | undefined {
  return form ? formSubCallIndex(form.toolCallId, call.toolCallId) : undefined;
}

/** Every call the steps of `messages` made. */
const callsOf = (messages: readonly ChatRequestMessage[]): AiReplyCall[] =>
  messages.flatMap((m) => stepsOf(m).flatMap((step) => step.calls ?? []));

/** The run `form`'s resume made of each of its commands, by command index. */
function formCallsOf(
  form: AiAskedForm,
  calls: readonly AiReplyCall[]
): (AiReplyCall | undefined)[] {
  const out: (AiReplyCall | undefined)[] = [];
  for (const call of calls) {
    const index = formCallIndex(form, call);
    if (index !== undefined) out[index] = call;
  }
  return out;
}

/** Every form a history asked, with the runs its resume made. */
export function formsOf(messages: readonly ChatRequestMessage[]): HistoryForms {
  const calls = callsOf(messages);
  const asked = messages.flatMap((m) => (m.role === 'assistant' && m.form ? [m.form] : []));
  return new Map(
    asked.map((form) => [form.toolCallId, { asked: form, calls: formCallsOf(form, calls) }])
  );
}

/** A form command's outcome from its run's step outcome: a call that never ran was refused or held. */
const RAN_OUTCOMES: ReadonlySet<string> = new Set(['ok', 'warnings', 'failed']);

/** How a form command's run ended, read off the step call its resume made. */
function formRunOf(call: AiReplyCall | undefined): AiFormCommandRun | undefined {
  if (!call) return undefined;
  let outcome: AiFormCommandRun['outcome'] = 'refused';
  if (call.outcome === undefined) outcome = 'not_run';
  else if (RAN_OUTCOMES.has(call.outcome)) outcome = call.outcome as AiFormCommandRun['outcome'];
  return {
    outcome,
    ...(call.reason ? { why: call.reason } : {}),
    ...(call.handle ? { output: `stored result ${call.handle}` } : {}),
  };
}

/** The `ask_form` call of a form and its one result. */
export function formCallMessages(
  toolCallId: string,
  input: Record<string, unknown>,
  result: unknown
): ModelMessage[] {
  return [
    {
      role: 'assistant',
      content: [{ type: 'tool-call', toolCallId, toolName: AI_ASK_FORM_TOOL, input }],
    },
    {
      role: 'tool',
      content: [
        {
          type: 'tool-result',
          toolCallId,
          toolName: AI_ASK_FORM_TOOL,
          output: { type: 'json', value: result as never },
        },
      ],
    },
  ];
}

/** A form answered with no answer record sent: each command's outcome from the run its resume made. */
export function ranFormResult(asked: AiAskedForm, calls: readonly (AiReplyCall | undefined)[]) {
  return {
    status: 'submitted',
    commands: asked.form.commands.map((command, index) => ({
      pathKey: command.pathKey,
      ...(formRunOf(calls[index]) ?? { outcome: 'not_run', why: 'not run' }),
    })),
  };
}

/** A user message's answer record as the `ask_form` call and its result. */
export function formAnswerMessages(
  record: AiFormAnswerRecord,
  forms: HistoryForms
): ModelMessage[] {
  const form = forms.get(record.toolCallId);
  const runs = form ? form.calls.map(formRunOf) : [];
  return formCallMessages(record.toolCallId, form?.asked.form ?? {}, formToolResult(record, runs));
}

/** Whether a reply's steps hold a run its form's resume made: the form was answered and ran. */
export function formRan(m: ChatRequestMessage): boolean {
  const { form } = m;
  return stepsOf(m).some((step) =>
    (step.calls ?? []).some((call) => formCallIndex(form, call) !== undefined)
  );
}

/** The note of a form card the conversation went on past without a submit that ran it. */
export function unansweredFormNote(asked: AiAskedForm): string {
  const lines = asked.form.commands.map((c) => `- rdc ${c.pathKey}`);
  return `[Put a form to the user with ask_form ("${asked.form.title}"); it was cancelled or the user replied in the next message instead:]\n${lines.join('\n')}`;
}

/**
 * How one reply's steps read with the form it asked: which calls are the form's runs (left out of
 * the replay), and the `ask_form` call and result to put before the first step holding one, once.
 * A form a user message answered, or none, puts nothing.
 */
export function formStepsOf(m: ChatRequestMessage, answered: ReadonlySet<string>) {
  const { form } = m;
  const ofForm = (call: AiReplyCall) => formCallIndex(form, call) !== undefined;
  const calls = form ? formCallsOf(form, callsOf([m])) : [];
  let shown = form === undefined || answered.has(form.toolCallId) || calls.length === 0;
  const before = (step: AiReplyStep): ModelMessage[] => {
    if (shown || !form || !(step.calls ?? []).some(ofForm)) return [];
    shown = true;
    return formCallMessages(form.toolCallId, form.form, ranFormResult(form, calls));
  };
  return { ofForm, before };
}
