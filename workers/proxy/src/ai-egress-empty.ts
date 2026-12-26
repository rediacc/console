/**
 * Which lines of an answer's event stream are KNOWN to carry nothing of the answer (`AiEgress`, ai-egress.ts). It decides
 * what a stream costs that broke off before it named a usage: its input alone when nothing of an answer was passed on, and
 * else all that was held. So the rule is this way round: whatever is not on the lists below counts as passed on, a new event of a
 * provider, a field we do not know and half a line included.
 */
import { isRecord } from './ai-egress-answer';

/** A value that says nothing. */
function blank(value: unknown): boolean {
  return (
    value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length)
  );
}

/** Whether every field of `value` is one of `silent`, whose values say nothing of an answer, or is blank. */
function onlyFields(value: unknown, silent: readonly string[]): boolean {
  if (blank(value)) return true;
  return (
    isRecord(value) &&
    Object.entries(value).every(([field, inner]) => silent.includes(field) || blank(inner))
  );
}

/** What a `message_start` says of the message besides its content (https://platform.claude.com/docs/en/api/messages, read 2026-12-25). */
const MESSAGE_FIELDS = [
  'id',
  'type',
  'role',
  'model',
  'usage',
  'container',
  'diagnostics',
] as const;
/** What a `message_delta` says of the end. */
const END_FIELDS = ['stop_reason', 'stop_sequence', 'stop_details', 'container'] as const;

/** The Messages events that can be empty, each with its own look; no `content_block_delta` is among them. */
const EMPTY_EVENTS: Readonly<Record<string, (event: Record<string, unknown>) => boolean>> = {
  ping: (event) => onlyFields(event, ['type']),
  message_start: (event) =>
    onlyFields(event, ['type', 'message']) && onlyFields(event.message, MESSAGE_FIELDS),
  // A text block that opens without a text. One of thinking is none of them: what is thought behind it is billed and never shown.
  content_block_start: (event) =>
    onlyFields(event, ['type', 'index', 'content_block']) &&
    isRecord(event.content_block) &&
    event.content_block.type === 'text' &&
    onlyFields(event.content_block, ['type']),
  content_block_stop: (event) => onlyFields(event, ['type', 'index']),
  message_delta: (event) =>
    onlyFields(event, ['type', 'delta', 'usage']) && onlyFields(event.delta, END_FIELDS),
  message_stop: (event) => onlyFields(event, ['type']),
  error: (event) => onlyFields(event, ['type', 'error', 'request_id']),
};

/** The fields of a chat chunk around its choices. */
const CHUNK_FIELDS = [
  'id',
  'object',
  'created',
  'model',
  'usage',
  'system_fingerprint',
  'service_tier',
  'error',
] as const;

/** Whether a chat chunk holds only its frame: an error, a usage, or choices that name a role and a reason to end. */
function emptyChunk(chunk: Record<string, unknown>): boolean {
  if (!onlyFields(chunk, [...CHUNK_FIELDS, 'choices'])) return false;
  if (blank(chunk.choices)) return true;
  return (
    Array.isArray(chunk.choices) &&
    chunk.choices.every(
      (choice) =>
        onlyFields(choice, ['index', 'finish_reason', 'delta']) &&
        onlyFields((choice as Record<string, unknown> | null)?.delta, ['role'])
    )
  );
}

function emptyData(data: string): boolean {
  if (data === '' || data === '[DONE]') return true;
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return false;
  }
  if (!isRecord(value)) return false;
  if (typeof value.type !== 'string') return emptyChunk(value);
  return Object.hasOwn(EMPTY_EVENTS, value.type) && Boolean(EMPTY_EVENTS[value.type]?.(value));
}

/** The lines of a stream beside its data: the name of an event, a number, or a comment that keeps the connection open. */
const FRAME = /^(?:event: ?[a-z_]{1,40}|(?:id|retry): ?\d*|: ?(?:ping|keep-?alive)?)$/i;

/** Whether `line` of an event stream is known to carry nothing of an answer. */
export function emptyLine(line: string): boolean {
  const text = line.trim();
  if (text.startsWith('data:')) return emptyData(text.slice(5).trim());
  return text === '' || FRAME.test(text);
}
