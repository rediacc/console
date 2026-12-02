/**
 * Sealed AI conversation messages (D7 of agent/plans/PLAN-console-ai-assistant.md).
 *
 * The executor seals every message of a console AI chat with AES-GCM under an HKDF subkey (info
 * `rediacc/ai-conversation/v2`) of that one conversation's key (config-crypto/scoped-keys.ts
 * `deriveAiConversationKey`), which the browser derives from the CEK and hands the executor beside
 * the turn, before it posts the message to the account server, which stores ciphertext only. The
 * executor never holds the CEK. The unlocked browser opens the message again. The AAD binds
 * a body to its org, user, conversation, message, place in the tree (parent id and seq) and CEK
 * generation, so a body copied onto another row, another user's conversation or a rotated
 * generation fails to open, and a server that re-parents or reorders a message breaks it rather
 * than rewriting the conversation's shape. A conversation title is sealed the same way under its
 * own AAD tag, so a title never opens as a message or the reverse.
 *
 * A body never carries a command's whole output: a command is named by the plan-4 run id whose
 * sealed tail the browser opens on demand, beside a bounded summary of its first rows
 * ({@link AI_RUN_SUMMARY_MAX}), and each step call keeps a bounded copy of the view the model read
 * ({@link AI_REPLY_CALL_OUTPUT_MAX_BYTES} per call, {@link AI_REPLY_OUTPUTS_TOTAL_MAX_BYTES} per
 * reply), so a later turn still reads what an earlier command answered after the executor's result
 * store is gone (operator report 2026-12-02).
 *
 * Web Crypto only, so it runs in Node, Workers and browsers.
 */

import { z } from 'zod';
import { maskParams } from '../cli-contract/mask.js';
import type { AiEvent } from '../cli-contract/wire.js';
import {
  aesDecryptFromString,
  aesEncryptToString,
  fromBase64,
  toBase64,
} from '../config-crypto/aes.js';
import { hkdfDeriveKey } from '../config-crypto/hkdf.js';
import { omitKey } from '../utils/omit-key.js';
import { AI_ASK_FORM_TOOL, AiAskedFormSchema, AiFormAnswerRecordSchema } from './form.js';
import {
  AI_ASK_USER_TOOL,
  AiAskedQuestionsSchema,
  AiQuestionAnswerRecordSchema,
} from './question.js';
import {
  AI_PLAN_TOOL,
  AI_PRESENT_TOOL,
  AI_SUGGEST_TOOL,
  AiSuggestionsSchema,
} from './suggestion.js';
import { AI_USER_RUNS_MAX, AiUserRunRefSchema } from './user-run.js';

/** HKDF info string of the conversation subkey. */
export const AI_CONVERSATION_INFO = 'rediacc/ai-conversation/v2';

/** IV (12 bytes) plus the GCM tag (16 bytes) that sealing adds to a plaintext. */
const SEAL_OVERHEAD_BYTES = 28;

/** Largest sealed message the account server stores, in bytes (iv + ciphertext + tag). */
export const AI_SEALED_BODY_MAX_BYTES = 64 * 1024;
/** Largest message plaintext, in UTF-8 bytes, that seals within {@link AI_SEALED_BODY_MAX_BYTES}. */
export const AI_MESSAGE_MAX_BYTES = AI_SEALED_BODY_MAX_BYTES - SEAL_OVERHEAD_BYTES;
/**
 * Largest title plaintext, in UTF-8 bytes. The account server keeps at most 1024 base64 characters
 * of sealed title (768 bytes); a longer title is cut at a character boundary rather than refused.
 */
export const AI_TITLE_MAX_BYTES = 512;

/** The row a sealed value belongs to; every field is part of the AAD. */
export interface AiSealContext {
  orgId: string;
  userId: string;
  conversationId: string;
  /** The config key's generation the value is sealed under; a rotation retires older values. */
  cekGeneration: number;
}

/** Where a message sits in its conversation tree; every field is part of the message AAD. */
export interface AiMessagePlace {
  messageId: string;
  /** The message this one answers or is a sibling under; null for a conversation's root. */
  parentId: string | null;
  seq: number;
}

/** The longest result summary one run ref keeps, in characters. */
export const AI_RUN_SUMMARY_MAX = 400;

/**
 * The most summary characters one reply keeps across its runs: a reply of many commands keeps the
 * summaries of its first runs within this budget, so a body stays far below the sealed limit.
 */
export const AI_RUN_SUMMARIES_TOTAL_MAX = 6000;

/** One command the assistant ran in a turn, named by its plan-4 run id, with a bounded result summary. */
const AiRunRefSchema = z.strictObject({
  toolCallId: z.string().min(1),
  runId: z.string().min(1),
  pathKey: z.string().min(1),
  /**
   * The command line the call ran (`rdc repo list --machine hostinger`), so a reopened reply shows
   * the same step as the live one; absent on a ref recorded before the line was kept.
   */
  commandLine: z.string().min(1).max(4000).optional(),
  /** Whether the command succeeded; absent on a ref recorded before the outcome was kept. */
  ok: z.boolean().optional(),
  /** The command exited non-zero only because its result reports warnings. */
  warnings: z.boolean().optional(),
  /** The row count of its result view, when it had one. */
  rows: z.number().int().nonnegative().optional(),
  /**
   * The first lines of its result view (operator report 2026-12-01: a later turn could not tell
   * which forks an earlier one deleted once the executor restarted and its result store emptied).
   */
  summary: z.string().min(1).max(AI_RUN_SUMMARY_MAX).optional(),
});

/** Why an assistant reply failed: the executor's `error` event, kept so a reload still shows it. */
const AiReplyErrorSchema = z.strictObject({
  code: z.string().min(1).max(100).optional(),
  message: z.string().max(2000),
});

/** The longest author name a user message keeps, in characters. */
export const AI_AUTHOR_NAME_MAX = 200;

/**
 * Who wrote a user message (operator ask 2026-11-30): the account user id and the display name the
 * account server knew when the message was sent. The page labels each user message with its own
 * author, so a conversation read by another team member still names each person on their messages.
 */
const AiMessageAuthorSchema = z.strictObject({
  userId: z.string().min(1).max(128),
  name: z.string().min(1).max(AI_AUTHOR_NAME_MAX),
});

type AiMessageAuthor = z.infer<typeof AiMessageAuthorSchema>;

export type { AiMessageAuthor };

// ─── Reply steps ──────────────────────────────────────────────────────────────

/** The most model steps one reply keeps: the 12 tool steps of a turn and its resume, with headroom. */
export const AI_REPLY_STEPS_MAX = 24;
/** The most tool calls one step keeps. */
export const AI_REPLY_STEP_CALLS_MAX = 16;
/** The most tool calls one reply keeps across its steps. */
export const AI_REPLY_CALLS_MAX = 48;
/** The longest input one call keeps, in characters of its JSON; a longer one is replaced by a stub. */
export const AI_REPLY_CALL_INPUT_MAX = 4000;
/** The most input characters one reply keeps across its calls, so a body stays far below the sealed limit. */
export const AI_REPLY_CALL_INPUTS_TOTAL_MAX = 16_000;
/** The longest refusal reason one call keeps, in characters. */
export const AI_REPLY_CALL_REASON_MAX = 500;
/** The most UTF-8 bytes of output one call keeps: the head of the view the model read. */
export const AI_REPLY_CALL_OUTPUT_MAX_BYTES = 4 * 1024;
/**
 * The most output bytes one reply keeps across its calls. With the inputs and the run summaries at
 * their own budgets, a reply stays far below {@link AI_MESSAGE_MAX_BYTES}.
 */
export const AI_REPLY_OUTPUTS_TOTAL_MAX_BYTES = 24 * 1024;
/** Below this many bytes of room left in the reply's budget, a call keeps no output at all. */
const OUTPUT_MIN_KEPT_BYTES = 512;

/**
 * How one call of a step ended: it ran (`ok`, `warnings`, `failed`), the executor refused it
 * before it ran, it waits on the user's approval (`held`), or the user declined that approval
 * (`rejected`). Absent: the turn ended before the call answered.
 */
export const AI_REPLY_CALL_OUTCOMES = [
  'ok',
  'warnings',
  'failed',
  'refused',
  'held',
  'rejected',
] as const;

/**
 * One tool call of a reply step, as the next turn's model reads it again: its id, tool and input
 * (masked, never a secret), the facts of its result, and the head of the output view the model
 * read (unfenced, bounded), which a later turn reads again once the result store lost the handle.
 */
export const AI_REPLY_CALL_FIELDS = {
  toolCallId: z.string().min(1).max(200),
  /** A provider's tool name rule (letters, digits, `_` and `-`), so a rebuilt call is never refused. */
  toolName: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[A-Za-z0-9_-]+$/),
  input: z.record(z.string(), z.unknown()).optional(),
  outcome: z.enum(AI_REPLY_CALL_OUTCOMES).optional(),
  exitCode: z.number().int().optional(),
  rows: z.number().int().nonnegative().optional(),
  handle: z.string().min(1).max(200).optional(),
  reason: z.string().min(1).max(AI_REPLY_CALL_REASON_MAX).optional(),
  output: z
    .string()
    .min(1)
    .max(AI_REPLY_CALL_OUTPUT_MAX_BYTES)
    .refine((text) => utf8Bytes(text) <= AI_REPLY_CALL_OUTPUT_MAX_BYTES, {
      message: `a call keeps at most ${AI_REPLY_CALL_OUTPUT_MAX_BYTES} bytes of output`,
    })
    .optional(),
};

/**
 * One model step of a reply (operator report 2026-12-02: the model disowned its own earlier
 * steps because a later turn saw only their text). `textChars` is how many characters of the
 * reply's text the step wrote, in order, so the text is never stored twice; `calls` are the tool
 * calls the step made, each answered by its own result in the next turn's history.
 */
export const AI_REPLY_STEP_FIELDS = {
  textChars: z.number().int().nonnegative().optional(),
  calls: z.array(z.strictObject(AI_REPLY_CALL_FIELDS)).max(AI_REPLY_STEP_CALLS_MAX).optional(),
};

const AiReplyStepSchema = z.strictObject(AI_REPLY_STEP_FIELDS);

/** The steps of one reply, as the sealed body keeps them. */
export const AiReplyStepsSchema = z
  .array(AiReplyStepSchema)
  .max(AI_REPLY_STEPS_MAX)
  .refine((steps) => outputBytesOf(steps) <= AI_REPLY_OUTPUTS_TOTAL_MAX_BYTES, {
    message: `a reply keeps at most ${AI_REPLY_OUTPUTS_TOTAL_MAX_BYTES} bytes of call output`,
  });

type AiReplyStep = z.infer<typeof AiReplyStepSchema>;
type AiReplyCall = NonNullable<AiReplyStep['calls']>[number];

export type { AiReplyCall, AiReplyStep };

/** The tools whose calls a reply's steps never keep: the user's answer and the offer note carry them. */
const UNKEPT_STEP_TOOLS: ReadonlySet<string> = new Set([
  AI_ASK_USER_TOOL,
  AI_ASK_FORM_TOOL,
  AI_SUGGEST_TOOL,
]);

/** The id of the executor guard's notice card, which no model call made (cli fact-guard.ts). */
const GUARD_CARD_ID = 'unverified-facts';

const utf8 = new TextEncoder();
const utf8Out = new TextDecoder();

function utf8Bytes(text: string): number {
  return utf8.encode(text).length;
}

/** The output bytes `steps` keeps across its calls. */
function outputBytesOf(steps: readonly { calls?: readonly { output?: string }[] }[]): number {
  let used = 0;
  for (const step of steps) {
    for (const call of step.calls ?? []) {
      if (call.output !== undefined) used += utf8Bytes(call.output);
    }
  }
  return used;
}

/** `text` cut to at most `max` UTF-8 bytes, ending on a character boundary. */
function cutText(text: string, max: number): string {
  const bytes = utf8.encode(text);
  return bytes.length <= max ? text : utf8Out.decode(cutToBytes(bytes, max));
}

/**
 * The untrusted-output fence the executor wraps a tool result in (cli ai/untrusted.ts
 * `fenceUntrusted`): a step keeps the payload only, and the next turn fences it again.
 */
const FENCED = /^BEGIN UNTRUSTED TOOL OUTPUT (\S+)\n([\s\S]*)\nEND UNTRUSTED TOOL OUTPUT \1$/;

/**
 * The text of a result as a step keeps it: the view the model read, unfenced and without the
 * leading `handle:` line (the handle dies with the executor's result store), cut to `max` bytes.
 */
function outputTextOf(value: Record<string, unknown>, max: number): string | undefined {
  let said: string | undefined;
  if (typeof value.output === 'string') said = value.output;
  else if (typeof value.error === 'string') said = value.error;
  if (said === undefined) return undefined;
  const inner = FENCED.exec(said)?.[2] ?? said;
  const text = inner.replace(/^handle: \S+\n/, '').trim();
  if (text === '') return undefined;
  const kept = cutText(text, max).trimEnd();
  return kept === '' ? undefined : kept;
}

/** The output bytes a call may keep given what `steps` already keeps; 0 when none. */
function outputRoom(used: number): number {
  const room = Math.min(AI_REPLY_CALL_OUTPUT_MAX_BYTES, AI_REPLY_OUTPUTS_TOTAL_MAX_BYTES - used);
  return room < OUTPUT_MIN_KEPT_BYTES ? 0 : room;
}

/**
 * `steps` with every call's output held to its own bound and the reply's budget, in order: an
 * output past the room left is cut to it, and dropped when too little room is left. The fold
 * already keeps a live reply within both; this holds a page-sent history to the same line.
 */
export function boundedStepOutputs(steps: readonly AiReplyStep[]): AiReplyStep[] {
  let used = 0;
  return steps.map((step) => {
    if (!step.calls) return step;
    return {
      ...step,
      calls: step.calls.map((call) => {
        if (call.output === undefined) return call;
        const room = outputRoom(used);
        const output = room === 0 ? '' : cutText(call.output, room).trimEnd();
        if (output === '') {
          return omitKey(call, 'output');
        }
        used += utf8Bytes(output);
        return { ...call, output };
      }),
    };
  });
}

function plainRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** The characters of call inputs `steps` keeps so far. */
function inputCharsOf(steps: readonly AiReplyStep[]): number {
  let used = 0;
  for (const step of steps) {
    for (const call of step.calls ?? []) {
      if (call.input !== undefined) used += JSON.stringify(call.input).length;
    }
  }
  return used;
}

/**
 * A call's input as a step keeps it: every value under a name that looks secret masked, and an
 * input over its own bound or the reply's remaining budget replaced by a note of its size.
 */
function keptInput(steps: readonly AiReplyStep[], input: unknown): Record<string, unknown> {
  const masked = maskParams(undefined, plainRecord(input));
  const chars = JSON.stringify(masked).length;
  if (
    chars > AI_REPLY_CALL_INPUT_MAX ||
    inputCharsOf(steps) + chars > AI_REPLY_CALL_INPUTS_TOTAL_MAX
  ) {
    return { omitted: `${chars} characters of input, trimmed from the stored history` };
  }
  return masked;
}

/** Where a call with `toolCallId` sits in `steps`, or null. */
function callAt(
  steps: readonly AiReplyStep[],
  toolCallId: string
): { step: number; call: number } | null {
  for (const [s, step] of steps.entries()) {
    const c = (step.calls ?? []).findIndex((call) => call.toolCallId === toolCallId);
    if (c >= 0) return { step: s, call: c };
  }
  return null;
}

/** `steps` with the call at `at` replaced by `update(call)`. */
function withCallAt(
  steps: readonly AiReplyStep[],
  at: { step: number; call: number },
  update: (call: AiReplyCall) => AiReplyCall
): AiReplyStep[] {
  return steps.map((step, s) =>
    s === at.step
      ? {
          ...step,
          calls: (step.calls ?? []).map((call, c) => (c === at.call ? update(call) : call)),
        }
      : step
  );
}

/** Whether a result already answered a call of `step`: the model's next output is a new step. */
function answered(step: AiReplyStep | undefined): boolean {
  return (step?.calls ?? []).some((call) => call.outcome !== undefined);
}

/** `steps` ending in a step that takes new output: the last one, unless a result closed it. */
function openStep(steps: readonly AiReplyStep[]): AiReplyStep[] {
  const last = steps.at(-1);
  if (last && (!answered(last) || steps.length >= AI_REPLY_STEPS_MAX)) return [...steps];
  return [...steps, {}];
}

/** `steps` with `call` appended to the open step, unless that step is full. */
function withNewCall(steps: readonly AiReplyStep[], call: AiReplyCall): AiReplyStep[] {
  const kept = steps.reduce((n, step) => n + (step.calls?.length ?? 0), 0);
  if (kept >= AI_REPLY_CALLS_MAX || !/^[A-Za-z0-9_-]{1,64}$/.test(call.toolName)) return [...steps];
  const out = openStep(steps);
  const last = out.at(-1) as AiReplyStep;
  const calls = last.calls ?? [];
  if (calls.length >= AI_REPLY_STEP_CALLS_MAX) return [...steps];
  out[out.length - 1] = { ...last, calls: [...calls, call] };
  return out;
}

/** The outcome and result facts of a `tool_result` event. */
function resultFacts(event: Extract<AiEvent, { type: 'tool_result' }>): Partial<AiReplyCall> {
  const output = plainRecord(event.output);
  const refused = output.status === 'refused';
  const reason = refused ? refusalOf(output) : undefined;
  const exitCode = integerOf(output.exitCode);
  const rows = integerOf(output.rows);
  return {
    outcome: refused ? 'refused' : outcomeOf(event),
    ...(exitCode === undefined ? {} : { exitCode }),
    ...(rows === undefined || rows < 0 ? {} : { rows }),
    ...(typeof output.handle === 'string' && output.handle !== ''
      ? { handle: output.handle.slice(0, 200) }
      : {}),
    ...(reason ? { reason } : {}),
  };
}

/** How a run that was not refused ended. */
function outcomeOf(event: { ok: boolean; warnings?: boolean }): AiReplyCall['outcome'] {
  if (event.ok) return 'ok';
  return event.warnings === true ? 'warnings' : 'failed';
}

function integerOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
}

/** A refusal's reason, bounded; undefined when it gave none. */
function refusalOf(output: Record<string, unknown>): string | undefined {
  const reason = typeof output.reason === 'string' ? output.reason : output.error;
  return typeof reason === 'string' && reason !== ''
    ? reason.slice(0, AI_REPLY_CALL_REASON_MAX)
    : undefined;
}

/**
 * `steps` with a result's facts on the call it answers, and the head of its output within the
 * reply's budget; a refused call ran nothing, so it keeps no output.
 */
function withResult(
  steps: readonly AiReplyStep[],
  event: Extract<AiEvent, { type: 'tool_result' }>
): AiReplyStep[] {
  const at = callAt(steps, event.toolCallId);
  if (!at) return [...steps];
  const facts = resultFacts(event);
  const room = facts.outcome === 'refused' ? 0 : outputRoom(outputBytesOf(steps));
  const output = room === 0 ? undefined : outputTextOf(plainRecord(event.output), room);
  return withCallAt(steps, at, ({ output: _earlier, ...call }) => ({
    ...call,
    ...facts,
    ...(output === undefined ? {} : { output }),
  }));
}

/** A UI card's call (`plan`, `present`), which streams once its result is in: called and answered at once. */
function withCard(
  steps: readonly AiReplyStep[],
  toolCallId: string,
  toolName: string,
  input: Record<string, unknown>
): AiReplyStep[] {
  if (toolCallId === GUARD_CARD_ID || callAt(steps, toolCallId)) return [...steps];
  return withNewCall(steps, {
    toolCallId,
    toolName,
    input: keptInput(steps, input),
    outcome: 'ok',
  });
}

/** A call the model made, or a held call a resume turn runs again under its own id. */
function withCall(
  steps: readonly AiReplyStep[],
  event: Extract<AiEvent, { type: 'tool_call' }>
): AiReplyStep[] {
  if (UNKEPT_STEP_TOOLS.has(event.name)) return [...steps];
  const at = callAt(steps, event.toolCallId);
  if (at) {
    // The resumed call answers in the step that held it, so the id appears once.
    return withCallAt(steps, at, ({ outcome: _held, ...call }) => call);
  }
  return withNewCall(steps, {
    toolCallId: event.toolCallId,
    toolName: event.name,
    input: keptInput(steps, event.input),
  });
}

/**
 * Fold one turn event into a reply's steps; the same fold runs in the browser (live) and in the
 * executor (the stored body), so both keep the same steps for the same events. A step ends when a
 * result answers one of its calls; the text or call after it opens the next step.
 */
export function foldReplyStep(steps: readonly AiReplyStep[], event: AiEvent): AiReplyStep[] {
  switch (event.type) {
    case 'text_delta': {
      if (event.text === '') return [...steps];
      const out = openStep(steps);
      const last = out.at(-1) as AiReplyStep;
      out[out.length - 1] = { ...last, textChars: (last.textChars ?? 0) + event.text.length };
      return out;
    }
    case 'tool_call':
      return withCall(steps, event);
    case 'tool_result':
      return withResult(steps, event);
    case 'approval_required': {
      const at = callAt(steps, event.toolCallId);
      if (at) return withCallAt(steps, at, (call) => ({ ...call, outcome: 'held' }));
      if (UNKEPT_STEP_TOOLS.has(event.name)) return [...steps];
      return withNewCall(steps, {
        toolCallId: event.toolCallId,
        toolName: event.name,
        input: keptInput(steps, event.input),
        outcome: 'held',
      });
    }
    case 'plan':
      return withCard(steps, event.toolCallId, AI_PLAN_TOOL, { steps: event.steps });
    case 'present':
      return withCard(steps, event.toolCallId, AI_PRESENT_TOOL, { card: event.card });
    default:
      return [...steps];
  }
}

/** Whether a reply's steps hold a tool call, which the next turn's history must answer. */
export function stepsCall(steps: readonly AiReplyStep[] | undefined): boolean {
  return (steps ?? []).some((step) => (step.calls?.length ?? 0) > 0);
}

/**
 * The plaintext of one message. Strict, so a field the schema does not name (a command's whole
 * output, a provider key) is refused at sealing and at opening alike.
 */
export const AiMessageBodySchema = z
  .strictObject({
    role: z.enum(['user', 'assistant']),
    text: z.string(),
    runs: z.array(AiRunRefSchema).optional(),
    /** The model that wrote an assistant message. */
    model: z.string().min(1).optional(),
    /** Set on an assistant reply that failed; its text is whatever streamed before the failure. */
    error: AiReplyErrorSchema.optional(),
    /** Set on a reply that stated resource facts while the conversation held no command result. */
    unverified: z.literal(true).optional(),
    /** The next commands an assistant reply offered (its `suggest` event), so a reopened reply shows the same actions. */
    suggestions: AiSuggestionsSchema.optional(),
    /** Who wrote a user message; absent on a message recorded before authors were kept. */
    author: AiMessageAuthorSchema.optional(),
    /** The commands the user ran from the console prompt before this message, without output. */
    userRuns: z.array(AiUserRunRefSchema).max(AI_USER_RUNS_MAX).optional(),
    /** The questions an assistant reply put to the user through `ask_user` (question.ts). */
    question: AiAskedQuestionsSchema.optional(),
    /** The answers a user message gave to a question card, with the questions they answer. */
    questionAnswer: AiQuestionAnswerRecordSchema.optional(),
    /** The model steps of an assistant reply: its text split by step and the tool calls of each. */
    steps: AiReplyStepsSchema.optional(),
    /** The form an assistant reply put to the user through `ask_form`, with its layout (form.ts). */
    form: AiAskedFormSchema.optional(),
    /** The answer a user message gave to a form card: masked values, never a secret (form.ts). */
    formAnswer: AiFormAnswerRecordSchema.optional(),
  })
  .refine((body) => body.role === 'assistant' || body.steps === undefined, {
    message: 'only an assistant reply carries model steps',
    path: ['steps'],
  })
  .refine((body) => body.role === 'user' || body.author === undefined, {
    message: 'only a user message names an author',
    path: ['author'],
  })
  .refine((body) => body.role === 'user' || body.userRuns === undefined, {
    message: 'only a user message carries the commands the user ran',
    path: ['userRuns'],
  })
  .refine((body) => body.role === 'assistant' || body.question === undefined, {
    message: 'only an assistant reply asks a question',
    path: ['question'],
  })
  .refine((body) => body.role === 'user' || body.questionAnswer === undefined, {
    message: 'only a user message answers a question',
    path: ['questionAnswer'],
  })
  .refine((body) => body.role === 'assistant' || body.form === undefined, {
    message: 'only an assistant reply asks a form',
    path: ['form'],
  })
  .refine((body) => body.role === 'user' || body.formAnswer === undefined, {
    message: 'only a user message answers a form',
    path: ['formAnswer'],
  });
type AiMessageBody = z.infer<typeof AiMessageBodySchema>;

export type { AiMessageBody };

/** A message whose plaintext exceeds {@link AI_MESSAGE_MAX_BYTES}. */
export class AiMessageTooLargeError extends Error {
  readonly bytes: number;

  constructor(bytes: number) {
    super(
      `An AI message of ${bytes} bytes exceeds the ${AI_MESSAGE_MAX_BYTES}-byte limit of the conversation store`
    );
    this.name = 'AiMessageTooLargeError';
    this.bytes = bytes;
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** The AES key a conversation's values are sealed under, from the conversation key. */
function conversationKey(key: Uint8Array): Promise<CryptoKey> {
  return hkdfDeriveKey(key, new Uint8Array(0), AI_CONVERSATION_INFO);
}

function assertGeneration(cekGeneration: number): void {
  if (!Number.isInteger(cekGeneration) || cekGeneration < 0) {
    throw new RangeError(`cekGeneration must be a non-negative integer, got ${cekGeneration}`);
  }
}

function assertSeq(seq: number): void {
  if (!Number.isInteger(seq) || seq < 0) {
    throw new RangeError(`seq must be a non-negative integer, got ${seq}`);
  }
}

/**
 * The AAD of a message: JSON keeps the tuple unambiguous when an id contains a separator, and the
 * leading tag keeps it apart from a title's.
 */
function messageAad(ctx: AiSealContext, place: AiMessagePlace): Uint8Array {
  assertGeneration(ctx.cekGeneration);
  assertSeq(place.seq);
  return encoder.encode(
    JSON.stringify([
      'message',
      ctx.orgId,
      ctx.userId,
      ctx.conversationId,
      place.messageId,
      place.parentId,
      place.seq,
      ctx.cekGeneration,
    ])
  );
}

/** The AAD of a conversation title. */
function titleAad(ctx: AiSealContext): Uint8Array {
  assertGeneration(ctx.cekGeneration);
  return encoder.encode(
    JSON.stringify(['title', ctx.orgId, ctx.userId, ctx.conversationId, '', ctx.cekGeneration])
  );
}

/** Keep at most `max` bytes of `bytes`, moving the cut back so it ends on a character boundary. */
function cutToBytes(bytes: Uint8Array, max: number): Uint8Array {
  if (bytes.length <= max) return bytes;
  let end = max;
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end);
}

/**
 * Seal one message: base64(iv + ciphertext + tag). Throws a zod error for a body outside the
 * schema and {@link AiMessageTooLargeError} for one over the store's limit.
 */
export async function sealAiMessage(
  key: Uint8Array,
  ctx: AiSealContext,
  place: AiMessagePlace,
  body: AiMessageBody
): Promise<string> {
  const plaintext = encoder.encode(JSON.stringify(AiMessageBodySchema.parse(body)));
  if (plaintext.length > AI_MESSAGE_MAX_BYTES) throw new AiMessageTooLargeError(plaintext.length);
  return aesEncryptToString(await conversationKey(key), plaintext, messageAad(ctx, place));
}

/**
 * Open a sealed message. Throws when the key, any AAD field or the ciphertext differ from the
 * sealing call's, and when the opened body is outside the schema.
 */
export async function openAiMessage(
  key: Uint8Array,
  ctx: AiSealContext,
  place: AiMessagePlace,
  sealed: string
): Promise<AiMessageBody> {
  const plaintext = await aesDecryptFromString(
    await conversationKey(key),
    sealed,
    messageAad(ctx, place)
  );
  return AiMessageBodySchema.parse(JSON.parse(decoder.decode(plaintext)));
}

/** Seal a conversation title; one over {@link AI_TITLE_MAX_BYTES} is cut at a character boundary. */
export async function sealAiTitle(
  key: Uint8Array,
  ctx: AiSealContext,
  title: string
): Promise<string> {
  const plaintext = cutToBytes(encoder.encode(title), AI_TITLE_MAX_BYTES);
  return aesEncryptToString(await conversationKey(key), plaintext, titleAad(ctx));
}

/** Open a sealed conversation title. Throws on any key, AAD or ciphertext mismatch. */
export async function openAiTitle(
  key: Uint8Array,
  ctx: AiSealContext,
  sealed: string
): Promise<string> {
  const plaintext = await aesDecryptFromString(await conversationKey(key), sealed, titleAad(ctx));
  return decoder.decode(plaintext);
}

// ─── Unattended question cards ────────────────────────────────────────────────

/** The marker an unattended window's card starts with, inside its base64: `uc1:<windowId>:`. */
const CARD_MARKER = 'uc1:';
const MAX_WINDOW_ID_CHARS = 128;

/**
 * Seal an unattended window's held-call card. The conversation the card lands in is the account's
 * choice at hold time, so the card is sealed under the window's card key (config-crypto scoped-keys.ts
 * `deriveUnattendedCardKey`) with the same message AAD, and names its window so the browser derives
 * that key: base64(`uc1:<windowId>:` + iv + ciphertext + tag).
 */
export async function sealUnattendedCard(
  cardKey: Uint8Array,
  windowId: string,
  ctx: AiSealContext,
  place: AiMessagePlace,
  body: AiMessageBody
): Promise<string> {
  if (windowId === '' || windowId.length > MAX_WINDOW_ID_CHARS || windowId.includes(':')) {
    throw new RangeError(
      'An unattended card names a window id of 1 to 128 characters with no colon'
    );
  }
  const inner = fromBase64(await sealAiMessage(cardKey, ctx, place, body));
  const marker = encoder.encode(`${CARD_MARKER}${windowId}:`);
  const out = new Uint8Array(marker.length + inner.length);
  out.set(marker);
  out.set(inner, marker.length);
  return toBase64(out);
}

/** The window an unattended card names and its inner sealed value, or null for any other message. */
export function unattendedCardOf(sealed: string): { windowId: string; inner: string } | null {
  let bytes: Uint8Array;
  try {
    bytes = fromBase64(sealed);
  } catch {
    return null;
  }
  const head = new TextDecoder().decode(
    bytes.subarray(0, CARD_MARKER.length + MAX_WINDOW_ID_CHARS + 1)
  );
  if (!head.startsWith(CARD_MARKER)) return null;
  const end = head.indexOf(':', CARD_MARKER.length);
  if (end <= CARD_MARKER.length) return null;
  const windowId = head.slice(CARD_MARKER.length, end);
  const markerBytes = encoder.encode(`${CARD_MARKER}${windowId}:`).length;
  return { windowId, inner: toBase64(bytes.subarray(markerBytes)) };
}
