/**
 * The executor half of a sealed session for the proxy client's fake executors: it opens a v3 grant
 * into the session's channel (refusing one that seals a key, as the executor does), opens each
 * sealed request strictly in counter order (a refusal in clear, as serve/sealed-channel.ts answers
 * one), and seals the handler's answer.
 */
import {
  type CekHandoffBlob,
  decodeFrameHeader,
  ExecChannelError,
  ExecChannelExecutor,
  execChannelGrantDecrypt,
  executorSessionBinding,
  fromBase64,
  parseSealedRequestPayload,
  type RequestKeys,
  type RunSlice,
  SEALED_REQUEST_CONTENT_TYPE,
  SEALED_REQUEST_HEADER,
  SEALED_RESPONSE_CONTENT_TYPE,
  type SealedPass,
  sealResponseStream,
} from '@rediacc/shared/config-crypto';

/** One request the fake executor opened. */
export interface OpenedRequest {
  method: string;
  path: string;
  body: unknown;
  headers: Record<string, string | undefined>;
  /** The run's config slice the request carried, if any. */
  slice?: RunSlice;
  /** The scoped keys the request carried, if any. */
  keys?: RequestKeys;
  /** The approval that the request carried, if any. */
  pass?: SealedPass;
}

export interface SealedExecutorFake {
  /** Open a channel-only grant for `sessionId`; one that seals any key is refused (HANDOFF_CARRIES_KEY). */
  acceptGrant(sessionId: string, blob: CekHandoffBlob): Promise<void>;
  /** Whether a request carries a sealed frame. */
  isSealed(init: RequestInit | undefined): boolean;
  /** Open a sealed request, answer it with `handler`, and seal the answer; a refusal is clear. */
  serve(
    sessionId: string,
    init: RequestInit | undefined,
    handler: (opened: OpenedRequest) => Response | Promise<Response>
  ): Promise<Response>;
  /** Open a sealed request without answering it (a fake that refuses it in clear afterwards). */
  peek(sessionId: string, init: RequestInit | undefined): Promise<OpenedRequest | Response>;
  /** Forget the channel of a session, as an executor that restarted would. */
  drop(sessionId: string): void;
}

function headersOf(init: RequestInit | undefined): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [name, value] of Object.entries((init?.headers ?? {}) as Record<string, string>)) {
    out[name.toLowerCase()] = value;
  }
  return out;
}

/** The frame a request carries: base64url in the sealed header of a GET, the body of a POST. */
function frameOf(
  headers: Record<string, string | undefined>,
  init: RequestInit | undefined
): unknown {
  const sealedHeader = headers[SEALED_REQUEST_HEADER.toLowerCase()];
  return sealedHeader
    ? decodeFrameHeader(sealedHeader)
    : (JSON.parse(String(init?.body)) as unknown);
}

/** The JSON body of an opened payload, if it has one. */
function bodyOf(payload: { body?: string }): unknown {
  return payload.body === undefined
    ? undefined
    : (JSON.parse(new TextDecoder().decode(fromBase64(payload.body))) as unknown);
}

/** The request an opened frame carries: its route, body, and the slice and keys beside it. */
function requestOf(
  plaintext: Uint8Array,
  headers: Record<string, string | undefined>
): OpenedRequest {
  const payload = parseSealedRequestPayload(plaintext);
  return {
    method: payload.method,
    path: payload.path,
    body: bodyOf(payload),
    headers,
    ...(payload.slice ? { slice: payload.slice } : {}),
    ...(payload.keys ? { keys: payload.keys } : {}),
    ...(payload.pass ? { pass: payload.pass } : {}),
  };
}

export function sealedExecutorFake(
  privateKey: CryptoKey,
  context: { orgId: string; target: string } = { orgId: 'org-1', target: 'dev' }
): SealedExecutorFake {
  const channels = new Map<string, ExecChannelExecutor>();

  /** Open one sealed request in counter order; a refusal is answered in clear. */
  async function openSealed(
    sessionId: string,
    init: RequestInit | undefined
  ): Promise<{ channel: ExecChannelExecutor; n: number; request: OpenedRequest } | Response> {
    const channel = channels.get(sessionId);
    if (!channel) {
      return Response.json(
        { error: 'Unknown or expired session. Open a new one.', code: 'EXECUTOR_SESSION_UNKNOWN' },
        { status: 404 }
      );
    }
    const headers = headersOf(init);
    let opened: { n: number; plaintext: Uint8Array };
    try {
      opened = await channel.openRequest(frameOf(headers, init));
    } catch (error) {
      const code = error instanceof ExecChannelError ? error.code : 'EXEC_CHANNEL_MALFORMED';
      return Response.json({ error: String(error), code }, { status: 400 });
    }
    return { channel, n: opened.n, request: requestOf(opened.plaintext, headers) };
  }

  return {
    async acceptGrant(sessionId, blob) {
      const channel = await execChannelGrantDecrypt(
        blob,
        privateKey,
        executorSessionBinding({ sessionId, ...context })
      );
      channels.set(sessionId, new ExecChannelExecutor(channel, { sessionId, ...context }));
    },

    isSealed(init) {
      const headers = headersOf(init);
      return (
        !!headers[SEALED_REQUEST_HEADER.toLowerCase()] ||
        (headers['content-type'] ?? '').startsWith(SEALED_REQUEST_CONTENT_TYPE)
      );
    },

    async serve(sessionId, init, handler) {
      const opened = await openSealed(sessionId, init);
      if (opened instanceof Response) return opened;
      const answer = await handler(opened.request);
      return new Response(
        sealResponseStream(
          opened.channel,
          opened.n,
          { status: answer.status, contentType: answer.headers.get('content-type') },
          answer.body
        ),
        { status: answer.status, headers: { 'content-type': SEALED_RESPONSE_CONTENT_TYPE } }
      );
    },

    async peek(sessionId, init) {
      const opened = await openSealed(sessionId, init);
      return opened instanceof Response ? opened : opened.request;
    },

    drop(sessionId) {
      channels.delete(sessionId);
    },
  };
}
