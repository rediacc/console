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
import {
  aesDecryptFromString,
  aesEncryptToString,
  fromBase64,
  toBase64,
} from '../config-crypto/aes.js';
import { hkdfDeriveKey } from '../config-crypto/hkdf.js';
import { AiAskedFormSchema, AiFormAnswerRecordSchema } from './form.js';
import { AiAskedQuestionsSchema, AiQuestionAnswerRecordSchema } from './question.js';
import { AiReplyStepsSchema, cutToBytes } from './reply-steps.js';
import { AiSuggestionsSchema } from './suggestion.js';
import { AI_USER_RUNS_MAX, AiUserRunRefSchema } from './user-run.js';

export type { AiReplyCall, AiReplyStep } from './reply-steps.js';
export {
  AI_REPLY_CALL_FIELDS,
  AI_REPLY_CALL_INPUT_MAX,
  AI_REPLY_CALL_INPUTS_TOTAL_MAX,
  AI_REPLY_CALL_OUTCOMES,
  AI_REPLY_CALL_OUTPUT_MAX_BYTES,
  AI_REPLY_CALL_REASON_MAX,
  AI_REPLY_CALLS_MAX,
  AI_REPLY_OUTPUTS_TOTAL_MAX_BYTES,
  AI_REPLY_STEP_CALLS_MAX,
  AI_REPLY_STEP_FIELDS,
  AI_REPLY_STEPS_MAX,
  AiReplyStepsSchema,
  boundedStepOutputs,
  foldReplyStep,
  stepsCall,
} from './reply-steps.js';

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
  /** Its job still ran when the turn answered: the run index knows how it ended. */
  running: z.boolean().optional(),
  /** The row count of its result view, when it had one. */
  rows: z.number().int().nonnegative().optional(),
  /**
   * The first lines of its result view (operator report 2026-12-01: a later turn could not tell
   * which forks an earlier one deleted once the executor restarted and its result store emptied).
   */
  summary: z.string().min(1).max(AI_RUN_SUMMARY_MAX).optional(),
});

/** Why an assistant reply failed: the executor's `error` event, kept so a reload still shows it. */
export const AI_REPLY_ERROR_FIELDS = {
  code: z.string().min(1).max(100).optional(),
  message: z.string().max(2000),
  /** With a refused key: the provider profile it belongs to, by the name the customer gave it. */
  provider: z.string().max(200).optional(),
};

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
    error: z.strictObject(AI_REPLY_ERROR_FIELDS).optional(),
    /** Set on a reply that stated resource facts while the conversation held no command result. */
    unverified: z.literal(true).optional(),
    /** Set on a reply that stopped in the middle at its length limit (cut-off.ts). */
    cutShort: z.literal(true).optional(),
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
