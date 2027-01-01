/**
 * The `--proxy` client's sealed executor session (PLAN-config-unlock-security Design E2).
 *
 * A container grant is a v3 handoff that seals no key: its ECDH with the executor's session key
 * yields the session's exec channel keys, one AES-GCM key per direction, and from then on every
 * request on the session is sealed and every answer opened (shared exec-channel.ts). The channel
 * keys and the request counter live only in this process's memory, which is why a sealed session
 * is never written to the cross-process session cache (proxy-session-cache.ts): a second process
 * holding the same session id would seal under counters the first already spent, and the
 * executor refuses a repeat or a gap. Each process grants its own session.
 *
 * Requests on one session leave strictly in counter order: the next is sealed and sent only once
 * the previous one's response headers are back. A clear answer came from before the executor
 * opened the frame (a refusal in clear: an unknown session, a counter out of step), so its counter
 * is given back. A transport failure gives its counter back too: either the executor never saw
 * the frame and the resend opens, or it did and the resend is refused as a replay, which the
 * caller treats as a lost session and grants afresh.
 */

import {
  type ExecChannelClient,
  ExecChannelError,
  type ExecRequestFrame,
  encodeFrameHeader,
  openResponseStream,
  type RequestKeys,
  type RunSlice,
  SEALED_REQUEST_CONTENT_TYPE,
  SEALED_REQUEST_HEADER,
  SEALED_RESPONSE_CONTENT_TYPE,
  type SealedPass,
  sealRequest,
  toBase64,
} from '@rediacc/shared/config-crypto';

/** The header naming the executor session a request draws its config key from. */
const CONFIG_SESSION_HEADER = 'x-config-session';

/** One request for the executor, sent sealed. */
export interface SealedProxyRequest {
  /** The URL the request goes to. */
  url: string;
  method: 'GET' | 'POST';
  /** The executor path and query the request is for; only the sealed copy is served. */
  executorPath: string;
  /** Clear headers (the bearer, versions, a run descriptor). */
  headers: Record<string, string>;
  /** The JSON body, sealed. */
  body?: string;
  /** The run's config slice, sealed beside the body (Design E4): the session holds no key. */
  slice?: RunSlice;
  /** The request's scoped keys (its run tail scope key), sealed beside the body. */
  keys?: RequestKeys;
  /** The approval of the run, sealed beside the body: the executor redeems it. */
  pass?: SealedPass;
}

export type SealedProxyFetch = (url: string, init: RequestInit) => Promise<Response>;

export interface SealedProxySession {
  readonly sessionId: string;
  /**
   * Send one request sealed and answer the executor's response opened (its own status, content
   * type and body), or a clear refusal as it came.
   */
  send(request: SealedProxyRequest): Promise<Response>;
}

function isSealedAnswer(response: Response): boolean {
  return (response.headers.get('content-type') ?? '').startsWith(SEALED_RESPONSE_CONTENT_TYPE);
}

/**
 * The sealed payload of one request: its executor route, its JSON body when it has one, and the
 * run's slice and scoped keys when it carries them.
 */
function payloadOf(request: SealedProxyRequest) {
  const body =
    request.body === undefined
      ? {}
      : { body: toBase64(new TextEncoder().encode(request.body)), contentType: 'application/json' };
  return {
    method: request.method,
    path: request.executorPath,
    ...body,
    ...(request.slice ? { slice: request.slice } : {}),
    ...(request.keys ? { keys: request.keys } : {}),
    ...(request.pass ? { pass: request.pass } : {}),
  };
}

/** The fetch init that carries a frame: in the body of a POST, base64url in a header of a GET. */
function initFor(
  request: SealedProxyRequest,
  sessionId: string,
  frame: ExecRequestFrame
): RequestInit {
  const headers = { ...request.headers, [CONFIG_SESSION_HEADER]: sessionId };
  if (request.method === 'GET') {
    return {
      method: 'GET',
      headers: { ...headers, [SEALED_REQUEST_HEADER]: encodeFrameHeader(frame) },
    };
  }
  return {
    method: request.method,
    headers: { ...headers, 'content-type': SEALED_REQUEST_CONTENT_TYPE },
    body: JSON.stringify(frame),
  };
}

/** How long a finished body waits for the sealed stream itself to end before it counts as held open. */
const SETTLE_WAIT_MS = 5000;

/**
 * The opened body, closed only once the sealed stream has ended clean: a frame after the final one
 * (even past the transport's grace) errors the body with its refusal, and a stream still open
 * after SETTLE_WAIT_MS errors it too, so a trailing frame is never reported as a success.
 */
function settledBody(
  body: ReadableStream<Uint8Array>,
  settled: Promise<void>
): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await reader.read();
        if (!done) {
          controller.enqueue(value);
          return;
        }
        let timer: ReturnType<typeof setTimeout> | undefined;
        const held = new Promise<never>((_, reject) => {
          timer = setTimeout(
            () =>
              reject(
                new ExecChannelError(
                  'The sealed response stream stayed open after its final frame.',
                  'EXEC_CHANNEL_GAP'
                )
              ),
            SETTLE_WAIT_MS
          );
        });
        try {
          await Promise.race([settled, held]);
        } finally {
          clearTimeout(timer);
        }
        controller.close();
      } catch (error) {
        controller.error(error);
      }
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

/** The opened answer to request `n`: the executor's own status, content type and body. */
async function openedAnswer(
  client: ExecChannelClient,
  n: number,
  response: Response
): Promise<Response> {
  if (!response.body) {
    return Response.json(
      { error: 'The executor sent an empty sealed answer.', code: 'EXEC_CHANNEL_TRUNCATED' },
      { status: 502 }
    );
  }
  const opened = await openResponseStream(client, n, response.body);
  return new Response(settledBody(opened.body, opened.settled), {
    status: opened.head.status,
    headers: opened.head.contentType ? { 'content-type': opened.head.contentType } : {},
  });
}

export function createSealedProxySession(
  sessionId: string,
  client: ExecChannelClient,
  fetchImpl: SealedProxyFetch
): SealedProxySession {
  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work);
    queue = run.catch(() => undefined);
    return run;
  };

  /** Seal and send one request; its counter is given back when the executor cannot have opened it. */
  async function sendFrame(
    request: SealedProxyRequest
  ): Promise<{ n: number; response: Response }> {
    const frame = await sealRequest(client, payloadOf(request));
    let response: Response;
    try {
      response = await fetchImpl(request.url, initFor(request, sessionId, frame));
    } catch (error) {
      client.rewind(frame.n);
      throw error;
    }
    if (!isSealedAnswer(response)) client.rewind(frame.n);
    return { n: frame.n, response };
  }

  return {
    sessionId,
    async send(request) {
      const { n, response } = await serialized(() => sendFrame(request));
      return isSealedAnswer(response) ? openedAnswer(client, n, response) : response;
    },
  };
}
