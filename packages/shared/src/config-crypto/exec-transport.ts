import {
  type ExecChannelClient,
  ExecChannelError,
  type ExecChannelExecutor,
  type ExecRequestFrame,
  fromBase64Url,
  parseRequestFrame,
  toBase64Url,
} from './exec-channel.js';
import { parseRunSlice, type RunSlice } from './run-slice.js';
import { parseRequestKeys, type RequestKeys } from './scoped-keys.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

/** An approval bound inside a sealed request: the issued challenge and its nonce, both base64url. */
export interface SealedApproval {
  challenge: string;
  nonce: string;
}

/**
 * What a sealed request carries: the executor route and query it is for, its body and content
 * type, an approval when the run was approved with a tap, the run's config slice (run-slice.ts),
 * and the scoped keys of the request (scoped-keys.ts: its run tail scope key, its conversation
 * key). A session holds no key of its own, so the slice and keys are everything the executor can
 * open for this request. The executor serves the sealed method, path and query, never the clear
 * ones.
 */
export interface SealedRequestPayload {
  method: string;
  /** The executor path with its query, e.g. `/v1/jobs/<id>/poll?machine=m&sinceLine=0`. */
  path: string;
  contentType?: string;
  /** base64 of the body bytes. */
  body?: string;
  approval?: SealedApproval;
  /** The leaves the run reads, sealed for this one run (Design E4). */
  slice?: RunSlice;
  /**
   * The slice of the org's shared config beside a team config's (an AI turn reads the shared
   * config's AI profiles under a team's): its `ai` leaves only.
   */
  sharedSlice?: RunSlice;
  /** The scoped keys of this request: its run tail scope key, its conversation key. */
  keys?: RequestKeys;
}

/** The first frame of a sealed response: the status and content type the executor answered. */
export interface SealedResponseHead {
  status: number;
  contentType: string | null;
}

export function encodeJson(value: unknown): Uint8Array {
  return encoder.encode(JSON.stringify(value));
}

export function parseSealedRequestPayload(bytes: Uint8Array): SealedRequestPayload {
  let raw: unknown;
  try {
    raw = JSON.parse(decoder.decode(bytes));
  } catch {
    raw = null;
  }
  const p = raw as Partial<SealedRequestPayload> | null;
  const approval = p?.approval;
  const approvalOk =
    approval === undefined || (isText(approval.challenge) && isText(approval.nonce));
  if (
    !p ||
    !isText(p.method) ||
    !isText(p.path) ||
    !p.path.startsWith('/') ||
    (p.contentType !== undefined && !isText(p.contentType)) ||
    (p.body !== undefined && !isText(p.body)) ||
    !approvalOk
  ) {
    throw new ExecChannelError(
      'The sealed request payload is malformed.',
      'EXEC_CHANNEL_MALFORMED'
    );
  }
  const payload = p as SealedRequestPayload;
  return {
    ...payload,
    ...(p.slice === undefined ? {} : { slice: sliceOf(p.slice) }),
    ...(p.sharedSlice === undefined ? {} : { sharedSlice: sliceOf(p.sharedSlice) }),
    ...(p.keys === undefined ? {} : { keys: keysOf(p.keys) }),
  };
}

function keysOf(raw: unknown): RequestKeys {
  try {
    return parseRequestKeys(raw);
  } catch (error) {
    throw new ExecChannelError(
      `The sealed request payload is malformed: ${(error as Error).message}`,
      'EXEC_CHANNEL_MALFORMED'
    );
  }
}

function sliceOf(raw: unknown): RunSlice {
  try {
    return parseRunSlice(raw);
  } catch (error) {
    throw new ExecChannelError(
      `The sealed request payload is malformed: ${(error as Error).message}`,
      'EXEC_CHANNEL_MALFORMED'
    );
  }
}

function parseHead(bytes: Uint8Array): SealedResponseHead {
  let raw: unknown;
  try {
    raw = JSON.parse(decoder.decode(bytes));
  } catch {
    raw = null;
  }
  const h = raw as Partial<SealedResponseHead> | null;
  if (
    !h ||
    !Number.isInteger(h.status) ||
    (h.status as number) < 100 ||
    (h.status as number) > 599 ||
    !(h.contentType === null || isText(h.contentType))
  ) {
    throw new ExecChannelError('The sealed response head is malformed.', 'EXEC_CHANNEL_MALFORMED');
  }
  return { status: h.status as number, contentType: h.contentType ?? null };
}

/** How long the reader waits after `fin` for a trailing frame before it stops looking. */
const TRAILING_FRAME_GRACE_MS = 250;

/** Split a byte stream into lines (LF), yielding each non-empty line as text. */
async function* lines(stream: ReadableStream<Uint8Array>): AsyncGenerator<string> {
  const reader = stream.getReader();
  const text = new TextDecoder();
  let pending = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      pending += text.decode(value, { stream: true });
      let at = pending.indexOf('\n');
      while (at >= 0) {
        const line = pending.slice(0, at).trim();
        pending = pending.slice(at + 1);
        if (line) yield line;
        at = pending.indexOf('\n');
      }
    }
    pending += text.decode();
    if (pending.trim()) yield pending.trim();
  } finally {
    reader.releaseLock();
  }
}

/**
 * Executor side: wrap a response as the sealed answer to request `n`. Frame 0 carries the status
 * and content type, each body chunk becomes one frame as it arrives (a stream stays a stream), and
 * the last frame says `fin`.
 */
export function sealResponseStream(
  channel: ExecChannelExecutor,
  n: number,
  head: SealedResponseHead,
  body: ReadableStream<Uint8Array> | null
): ReadableStream<Uint8Array> {
  let q = 0;
  const frame = async (fin: boolean, bytes: Uint8Array) =>
    encoder.encode(`${JSON.stringify(await channel.sealResponse(n, q++, fin, bytes))}\n`);
  const reader = body?.getReader();
  let headSent = false;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!headSent) {
        headSent = true;
        controller.enqueue(await frame(false, encodeJson(head)));
        return;
      }
      // A read that throws errors the stream with no `fin` frame: the client reads it as truncated.
      const next = reader ? await reader.read() : { done: true as const, value: undefined };
      if (next.done) {
        controller.enqueue(await frame(true, new Uint8Array()));
        controller.close();
        return;
      }
      if (next.value.length > 0) controller.enqueue(await frame(false, next.value));
    },
    async cancel(reason) {
      await reader?.cancel(reason);
    },
  });
}

/**
 * Client side: open the sealed answer to request `n`. Resolves once frame 0 (the head) is open, with
 * the executor's status and content type and the plaintext body as a stream; the stream errors
 * (EXEC_CHANNEL_TRUNCATED, _GAP, _TAMPERED) on any frame out of place. `settled` resolves once the
 * sealed stream has ended clean and rejects if a frame arrives after the end (also after the body
 * closed, when the stream was held open past the grace).
 */
export async function openResponseStream(
  channel: ExecChannelClient,
  n: number,
  sealed: ReadableStream<Uint8Array>
): Promise<{
  head: SealedResponseHead;
  body: ReadableStream<Uint8Array>;
  settled: Promise<void>;
}> {
  const reader = channel.responseReader(n);
  const frames = lines(sealed);
  const parse = (line: string): unknown => {
    try {
      return JSON.parse(line);
    } catch {
      throw new ExecChannelError(
        'The sealed response carried a line that is not a frame.',
        'EXEC_CHANNEL_MALFORMED'
      );
    }
  };
  const first = await frames.next();
  if (first.done) {
    reader.finish();
    throw new ExecChannelError('The sealed response is empty.', 'EXEC_CHANNEL_TRUNCATED');
  }
  const opened = await reader.open(parse(first.value));
  const head = parseHead(opened.bytes);
  let ended = opened.fin;
  let drained = false;
  const settle = {
    resolve: (): void => {},
    reject: (_error: unknown): void => {},
  };
  const settled = new Promise<void>((resolve, reject) => {
    settle.resolve = resolve;
    settle.reject = reject;
  });
  // A caller that never reads `settled` must not trip an unhandled rejection.
  settled.catch(() => undefined);
  /**
   * After `fin` the sealed stream must end: a trailing frame is opened only to be refused. The wait
   * is bounded by TRAILING_FRAME_GRACE_MS, so a transport that holds the stream open after `fin`
   * cannot hang the caller. The body then closes clean, but the read stays attached: a frame that
   * arrives after the grace is still opened and refused, and `settled` rejects with that error
   * (a caller that must know the channel ended clean awaits it; it resolves when the stream ends).
   */
  const refuseTrailingFrame = async (): Promise<void> => {
    if (drained) return;
    drained = true;
    const pending = frames.next();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const expired = new Promise<'expired'>((resolve) => {
      timer = setTimeout(() => resolve('expired'), TRAILING_FRAME_GRACE_MS);
    });
    try {
      const extra = await Promise.race([pending, expired]);
      if (extra === 'expired') {
        void pending
          .then(async (late) => {
            if (!late.done) await reader.open(parse(late.value));
          })
          .then(settle.resolve, settle.reject);
        return;
      }
      if (!extra.done) await reader.open(parse(extra.value));
      settle.resolve();
    } finally {
      clearTimeout(timer);
    }
  };
  /** The next non-empty chunk of plaintext, or null at the end of the response. */
  const nextChunk = async (): Promise<Uint8Array | null> => {
    while (!ended) {
      const next = await frames.next();
      if (next.done) {
        reader.finish();
        return null;
      }
      const frame = await reader.open(parse(next.value));
      ended = frame.fin;
      if (frame.bytes.length > 0) return frame.bytes;
    }
    await refuseTrailingFrame();
    return null;
  };
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const chunk = await nextChunk();
        if (chunk) controller.enqueue(chunk);
        else controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await frames.return(undefined);
    },
  });
  return { head, body, settled };
}

/**
 * Client side: seal one HTTP request for the executor. Answers the frame (for the body of a POST,
 * or base64url in SEALED_REQUEST_HEADER for a GET) and the counter its answer is read under.
 */
export function sealRequest(
  channel: ExecChannelClient,
  payload: SealedRequestPayload
): Promise<ExecRequestFrame> {
  return channel.sealRequest(encodeJson(payload));
}

/** base64url of a request frame, for SEALED_REQUEST_HEADER. */
export function encodeFrameHeader(frame: ExecRequestFrame): string {
  return toBase64Url(encodeJson(frame));
}

/** The frame a SEALED_REQUEST_HEADER value carries; throws EXEC_CHANNEL_MALFORMED. */
export function decodeFrameHeader(value: string): ExecRequestFrame {
  try {
    return parseRequestFrame(JSON.parse(decoder.decode(fromBase64Url(value))));
  } catch (error) {
    if (error instanceof ExecChannelError) throw error;
    throw new ExecChannelError('The sealed request header is malformed.', 'EXEC_CHANNEL_MALFORMED');
  }
}
