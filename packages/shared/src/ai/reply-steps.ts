/**
 * The steps of one assistant reply as the sealed body keeps them: the bounded tool calls and their
 * output heads, and the fold of the executor's events into them. Split out of seal.ts (which
 * re-exports every name here) to keep each file under the line budget.
 */

import { z } from 'zod';
import { maskParams } from '../cli-contract/mask.js';
import type { AiEvent } from '../cli-contract/wire.js';
import { omitKey } from '../utils/omit-key.js';
import { AI_ASK_FORM_TOOL } from './form.js';
import { AI_ASK_USER_TOOL } from './question.js';
import { AI_PLAN_TOOL, AI_PRESENT_TOOL, AI_SUGGEST_TOOL } from './suggestion.js';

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
 * before it ran, it waits on the user's approval (`held`), the user declined that approval
 * (`rejected`), or its job still ran when the call answered (`running`). Absent: the turn ended before the call answered.
 */
export const AI_REPLY_CALL_OUTCOMES = [
  'ok',
  'warnings',
  'failed',
  'refused',
  'held',
  'rejected',
  'running',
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

/** Keep at most `max` bytes of `bytes`, moving the cut back so it ends on a character boundary. */
export function cutToBytes(bytes: Uint8Array, max: number): Uint8Array {
  if (bytes.length <= max) return bytes;
  let end = max;
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end);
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

/**
 * `steps` with `call` appended to the open step, unless that step is full or no step can open:
 * with every step taken and the last one answered, the call is dropped rather than added unanswered
 * to a step a result already closed.
 */
function withNewCall(steps: readonly AiReplyStep[], call: AiReplyCall): AiReplyStep[] {
  const kept = steps.reduce((n, step) => n + (step.calls?.length ?? 0), 0);
  if (kept >= AI_REPLY_CALLS_MAX || !/^[A-Za-z0-9_-]{1,64}$/.test(call.toolName)) return [...steps];
  if (steps.length >= AI_REPLY_STEPS_MAX && answered(steps.at(-1))) return [...steps];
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
  // A run that goes on keeps the executor's note, which names its job for a later turn.
  const reason = refused ? refusalOf(output) : event.running && refusalOf({ reason: output.note });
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

/** How a run that was not refused ended, or that it goes on. */
function outcomeOf(event: {
  ok: boolean;
  warnings?: boolean;
  running?: boolean;
}): AiReplyCall['outcome'] {
  if (event.running === true) return 'running';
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
