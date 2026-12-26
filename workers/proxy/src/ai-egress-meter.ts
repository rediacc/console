/**
 * The answer of a metered call on its way to the caller (`AiEgress`, ai-egress.ts): passed on byte for byte, read
 * for its usage, and settled once.
 */

import type { ProviderOutcome } from '../../../packages/shared/src/ai-credits/provider-report.js';
import {
  type AnswerFacts,
  bookedUsage,
  type CreditTokenCounts,
  CUT_MARGIN_TOKENS,
  NO_FACTS,
  streamFacts,
  unmeasuredThinking,
  withFacts,
} from './ai-egress-answer';
import { emptyLine } from './ai-egress-empty';
import { passedHeaders } from './ai-egress-upstream';

/** The most of a non-stream response buffered to read its usage; a larger one is committed in full. */
const MAX_USAGE_BUFFER_BYTES = 4 * 1024 * 1024;

/** What a whole answer says; a body that is not JSON reports no usage. */
function bodyFacts(text: string): AnswerFacts {
  try {
    return withFacts(NO_FACTS, JSON.parse(text));
  } catch {
    return NO_FACTS;
  }
}

type AnswerEnd = 'closed' | 'broken' | 'cancelled';

/** A provider silent for this long is hanging, whoever ends the call: Anthropic sends pings while it thinks (https://platform.claude.com/docs/en/build-with-claude/streaming, read 2026-12-24). */
export const HANGING_MS = 60_000;

/** How the provider did with an answer that ended so, when it had been asked for the next event of a stream for `silentMs`; undefined when the reader hung up on one still coming. */
function outcomeOf(
  end: AnswerEnd,
  facts: AnswerFacts,
  status: number,
  silentMs: number
): ProviderOutcome | undefined {
  const complete = !facts.failed && !facts.open;
  if (end === 'cancelled' && !(complete && facts.usage)) {
    return silentMs >= HANGING_MS ? { kind: 'failed', status } : undefined;
  }
  return complete && end !== 'broken' ? { kind: 'ok' } : { kind: 'failed', status };
}

/** What an answer is metered by, besides itself. */
interface Metering {
  /** The output cap of the reservation. */
  maxTokens: number;
  /** The input of the call as the ledger estimated it, booked when its reader leaves and no usage comes in time. */
  inputTokens: number;
  /** The caller's own signal: once it is aborted nobody reads on. */
  caller: AbortSignal;
  /** Resolves when an answer nobody reads any more has been waited for long enough. */
  late: () => Promise<'late'>;
  /** Keeps the Worker alive for `work`. */
  waitUntil: (work: Promise<void>) => void;
  settle: (usage: CreditTokenCounts | undefined, outcome?: ProviderOutcome) => void;
}

/**
 * A reader who lets the answer wait this long, in milliseconds, may be why it broke off: a connection nobody reads from is
 * closed at some point. Chosen, not measured, and here alone. It counts for the part asked for after that wait, and is over
 * with the next one: a reader who reads on is not why it breaks. The reader is the chat's host, which does not wait for the
 * phone or browser behind it. If the answer does not break off, a slow reader pays nothing more.
 */
const SLOW_READER_MS = 10_000;

/** How an answer ended, for its booking. */
interface Ending {
  end: AnswerEnd;
  facts: AnswerFacts;
  /** Its reader had let it wait for `SLOW_READER_MS` just before it ended. */
  waited: boolean;
  /** Nothing was passed on that anybody could have read as an answer. */
  quiet: boolean;
  streaming: boolean;
}

/**
 * The usage to book for an answer that ended so.
 *
 * With a usage: what had streamed, and the margin when its reader left or had let it wait; the whole output cap after thinking
 * nobody measured, however it ended.
 *
 * Without one, by what was passed on. Nothing of it: the input alone when the stream broke off, whoever caused it, and the margin besides
 * when its reader left. Anything at all, or a body that is not a stream and broke off: undefined, all that was held, since a
 * slow reader might provoke the break after reading the answer.
 */
function usageAt(
  { end, facts, waited, quiet, streaming }: Ending,
  { maxTokens, inputTokens }: Pick<Metering, 'maxTokens' | 'inputTokens'>
): CreditTokenCounts | undefined {
  const left = end === 'cancelled';
  const booked = bookedUsage(facts, maxTokens, !left && !waited);
  // With its final counts in, the answer was over, whatever came after them.
  if (booked) {
    return facts.open && !booked.declined
      ? { ...booked, stopped: markOf(facts, !left && !waited) }
      : booked;
  }
  if (!quiet) return undefined;
  if (left) {
    return { promptTokens: inputTokens, completionTokens: CUT_MARGIN_TOKENS, stopped: 'counted' };
  }
  return streaming
    ? { promptTokens: inputTokens, completionTokens: 0, stopped: 'broken' }
    : undefined;
}

function markOf(facts: AnswerFacts, broke: boolean): CreditTokenCounts['stopped'] {
  if (unmeasuredThinking(facts)) return broke ? 'broken-capped' : 'capped';
  return broke ? 'broken' : 'counted';
}

/**
 * The response body, byte for byte, with `settle` called exactly once when it closes, errors or its reader leaves, carrying the usage to book (undefined when none was seen) and how the provider did (undefined when the reader hung up). An event stream is read line by line for the last chunk's usage; a JSON body is buffered up to MAX_USAGE_BUFFER_BYTES and read at the end. A reader who leaves before the answer has said anything is not the end of it: it is read on until its usage is known (ai-egress-hangup.ts).
 */
export function meterBody(
  response: Response,
  { maxTokens, inputTokens, caller, late, waitUntil, settle }: Metering
): Response {
  if (response.body === null) {
    settle(undefined, { kind: 'ok' });
    return response;
  }
  const streaming = (response.headers.get('content-type') ?? '').includes('text/event-stream');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let buffered = '';
  let overflow = false;
  let facts: AnswerFacts = NO_FACTS;
  /** A stream has passed on something that is not known to be empty. */
  let passedOn = false;
  let settled = false;
  let leaving: Promise<void> | undefined;
  /** When the last part arrived, for how long its reader takes until it asks for the next one. */
  let arrivedAt: number | undefined;
  let waited = false;
  /** Since when the provider owes a part; undefined while nothing is asked of it, since the time a reader takes is not its silence. */
  let askedAt: number | undefined;
  const take = (lines: string[]) => {
    passedOn ||= !lines.every(emptyLine);
    facts = streamFacts(lines, facts);
  };
  const finish = (end: AnswerEnd) => {
    if (settled) return;
    settled = true;
    if (streaming) take([pending]);
    else if (!overflow) facts = bodyFacts(buffered);
    settle(
      usageAt(
        { end, facts, waited, quiet: !passedOn && buffered === '', streaming },
        { maxTokens, inputTokens }
      ),
      outcomeOf(
        end,
        facts,
        response.status,
        streaming && askedAt !== undefined ? Date.now() - askedAt : 0
      )
    );
  };
  const observe = (chunk: Uint8Array) => {
    const text = decoder.decode(chunk, { stream: true });
    if (streaming) {
      const lines = (pending + text).split('\n');
      pending = lines.pop() ?? '';
      take(lines);
    } else if (!overflow) {
      buffered += text;
      if (buffered.length > MAX_USAGE_BUFFER_BYTES) overflow = true;
    }
  };
  let next: Promise<ReadableStreamReadResult<Uint8Array>> | undefined;
  /** The next part, observed once, whoever asks for it: a reader who leaves can have a read of its own still open. */
  const nextPart = () => {
    if (next) return next;
    askedAt = Date.now();
    waited = arrivedAt !== undefined && askedAt - arrivedAt >= SLOW_READER_MS;
    next = reader
      .read()
      .then((part) => {
        askedAt = undefined;
        arrivedAt = Date.now();
        if (!part.done) observe(part.value);
        return part;
      })
      .finally(() => {
        next = undefined;
      });
    return next;
  };
  const readOn = async () => {
    try {
      while (!facts.usage && !passedOn) {
        const part = await Promise.race([nextPart(), late()]);
        if (part === 'late' || part.done) break;
      }
    } catch {
      // What broke off after its reader had left is booked as far as it came.
    }
    finish('cancelled');
    await reader.cancel().catch(() => undefined);
  };
  const leave = () => {
    if (leaving === undefined) {
      leaving = settled ? reader.cancel().catch(() => undefined) : readOn();
      waitUntil(leaving);
    }
    return leaving;
  };
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const gone = () => {
        if (settled || leaving) return;
        void leave();
        controller.error(new Error('the caller has gone'));
      };
      caller.addEventListener('abort', gone, { once: true });
    },
    async pull(controller) {
      try {
        const chunk = await nextPart();
        if (leaving) return;
        if (chunk.done) {
          finish('closed');
          controller.close();
        } else {
          controller.enqueue(chunk.value);
        }
      } catch (error) {
        if (leaving) return;
        finish('broken');
        controller.error(error);
      }
    },
    cancel: leave,
  });
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers: passedHeaders(response.headers),
  });
}
