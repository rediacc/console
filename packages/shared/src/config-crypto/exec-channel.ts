/**
 * The sealed exec channel between a client (the browser) and an executor session
 * (PLAN-config-unlock-security Design E2-E3).
 *
 * The servers and the edge between client and executor are untrusted, so every request and
 * response body on a sealed session is AES-256-GCM sealed end to end. The keys come from the
 * session's key grant: the client's ECDH with the executor's signed ephemeral key (handoff v3,
 * `cekHandoffEncryptWithChannel` in handoff.ts) yields a shared secret, and HKDF derives one key
 * per direction from it (`deriveExecChannelKeys`), so neither side ever sends a channel key.
 *
 * Counters. Requests carry a counter `n` that starts at 1 and rises by exactly one per request.
 * The executor opens request `n` only when it is the one after the last it opened: a repeat
 * (replay), a gap (a dropped or held request) and a reorder all refuse. A response belongs to the
 * request it answers: its frames carry that request's `n` and a sequence `q` from 0 that rises by
 * one per frame, and the last frame says `fin`, so a frame moved between responses, a dropped
 * frame and a cut-off stream all refuse at the client. The AAD of every frame is
 * `(v, sessionId, orgId, target, direction, n, q, fin)`.
 *
 * Approvals under sealing (Design E3). The account server issues an approval challenge
 * `c = SHA-256("rediacc-approve-v1" || d || nonce)` for the digest `d = stepDigest(request)` the
 * client names, and the client puts `c` and the nonce inside the sealed request. The server, which
 * can verify the passkey but cannot read the request, consumes `c` and adds an attestation of
 * `(c, user, org, session)`. The executor opens the request, recomputes `d` and `c` from what it
 * opened, and verifies the attestation, so a request swapped after the tap fails at the executor.
 *
 * Web Crypto only: the browser, the executor (Node) and the account Worker share this file.
 */

import { fromBase64, toBase64 } from './aes.js';

/** The frame and AAD version. */
export const EXEC_CHANNEL_VERSION = 1;

/** Content type of a sealed request body (one request frame, JSON). */
export const SEALED_REQUEST_CONTENT_TYPE = 'application/x-rediacc-sealed+json';
/** Content type of a sealed response body (response frames, one JSON object per line). */
export const SEALED_RESPONSE_CONTENT_TYPE = 'application/x-rediacc-sealed+ndjson';
/** The header a bodyless (GET) sealed request carries its frame in: base64url of the frame JSON. */
export const SEALED_REQUEST_HEADER = 'X-Exec-Sealed';
/** The header the account server puts the approval attestation in, on the leg to the executor. */
export const APPROVAL_ATTESTATION_HEADER = 'X-Exec-Approval-Attestation';

/** The direction of a frame: client to executor, or executor to client. */
export type ExecDirection = 'c2e' | 'e2c';

/** The session a channel belongs to; part of every frame's AAD. */
export interface ExecChannelContext {
  sessionId: string;
  orgId: string;
  target: string;
}

/** One key per direction, both non-extractable AES-256-GCM keys. */
export interface ExecChannelKeys {
  c2e: CryptoKey;
  e2c: CryptoKey;
}

export type ExecChannelErrorCode =
  | 'EXEC_CHANNEL_MALFORMED'
  | 'EXEC_CHANNEL_WRONG_SESSION'
  | 'EXEC_CHANNEL_REPLAY'
  | 'EXEC_CHANNEL_GAP'
  | 'EXEC_CHANNEL_TAMPERED'
  | 'EXEC_CHANNEL_TRUNCATED'
  | 'EXEC_CHANNEL_CLEAR_REFUSED'
  | 'EXEC_CHANNEL_ROUTE_MISMATCH'
  | 'EXEC_RUN_DESCRIPTOR_MISMATCH'
  | 'EXEC_APPROVAL_UNBOUND'
  | 'EXEC_APPROVAL_ATTESTATION_INVALID';

/** A refused frame or binding; `code` is stable and names the check that failed. */
export class ExecChannelError extends Error {
  constructor(
    message: string,
    readonly code: ExecChannelErrorCode
  ) {
    super(message);
    this.name = 'ExecChannelError';
  }
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function buf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
}

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** base64url without padding. */
export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Decode base64url (padding optional); throws on anything else. */
export function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*={0,2}$/.test(text)) throw new Error('not base64url');
  const b64 = text.replaceAll('-', '+').replaceAll('_', '/').replace(/=+$/, '');
  return fromBase64(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
}

// ─── Keys ────────────────────────────────────────────────────────────────────

const CHANNEL_INFO = 'rediacc-exec-channel-v1';

/**
 * The two channel keys of a session, from the grant's ECDH shared secret, the grant's HKDF salt
 * and the session binding (`executorSessionBinding`). Both sides compute the same keys; neither is
 * extractable.
 */
export async function deriveExecChannelKeys(
  sharedSecret: Uint8Array,
  salt: Uint8Array,
  binding: string
): Promise<ExecChannelKeys> {
  const ikm = await crypto.subtle.importKey('raw', buf(sharedSecret), 'HKDF', false, ['deriveKey']);
  const derive = (direction: ExecDirection) =>
    crypto.subtle.deriveKey(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: buf(salt),
        info: buf(encoder.encode(`${CHANNEL_INFO}\0${direction}\0${binding}`)),
      },
      ikm,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    ) as Promise<CryptoKey>;
  const [c2e, e2c] = await Promise.all([derive('c2e'), derive('e2c')]);
  return { c2e, e2c };
}

// ─── Frames ──────────────────────────────────────────────────────────────────

/** One sealed request: counter `n`, the session it names, and the AES-GCM output. */
export interface ExecRequestFrame {
  v: typeof EXEC_CHANNEL_VERSION;
  s: string;
  n: number;
  iv: string;
  ct: string;
}

/** One sealed response frame: the request counter `n` it answers, its sequence `q`, and `fin` on the last. */
export interface ExecResponseFrame {
  v: typeof EXEC_CHANNEL_VERSION;
  n: number;
  q: number;
  fin: boolean;
  iv: string;
  ct: string;
}

function frameAad(
  ctx: ExecChannelContext,
  direction: ExecDirection,
  n: number,
  q: number,
  fin: boolean
): Uint8Array {
  return encoder.encode(
    JSON.stringify([
      'rediacc-exec-channel',
      EXEC_CHANNEL_VERSION,
      ctx.sessionId,
      ctx.orgId,
      ctx.target,
      direction,
      n,
      q,
      fin,
    ])
  );
}

function isCounter(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isText(value: unknown): value is string {
  return typeof value === 'string';
}

/** Narrow untrusted JSON to a request frame, or throw EXEC_CHANNEL_MALFORMED. */
export function parseRequestFrame(raw: unknown): ExecRequestFrame {
  const f = raw as Partial<ExecRequestFrame> | null;
  if (
    !f ||
    f.v !== EXEC_CHANNEL_VERSION ||
    !isText(f.s) ||
    !isCounter(f.n) ||
    f.n < 1 ||
    !isText(f.iv) ||
    !isText(f.ct)
  ) {
    throw new ExecChannelError('The sealed request frame is malformed.', 'EXEC_CHANNEL_MALFORMED');
  }
  return { v: f.v, s: f.s, n: f.n, iv: f.iv, ct: f.ct };
}

/** Narrow untrusted JSON to a response frame, or throw EXEC_CHANNEL_MALFORMED. */
export function parseResponseFrame(raw: unknown): ExecResponseFrame {
  const f = raw as Partial<ExecResponseFrame> | null;
  if (
    !f ||
    f.v !== EXEC_CHANNEL_VERSION ||
    !isCounter(f.n) ||
    !isCounter(f.q) ||
    typeof f.fin !== 'boolean' ||
    !isText(f.iv) ||
    !isText(f.ct)
  ) {
    throw new ExecChannelError('The sealed response frame is malformed.', 'EXEC_CHANNEL_MALFORMED');
  }
  return { v: f.v, n: f.n, q: f.q, fin: f.fin, iv: f.iv, ct: f.ct };
}

async function seal(key: CryptoKey, plaintext: Uint8Array, aad: Uint8Array) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: buf(iv), additionalData: buf(aad) },
      key,
      buf(plaintext)
    )
  );
  return { iv: toBase64(iv), ct: toBase64(ct) };
}

async function open(
  key: CryptoKey,
  frame: { iv: string; ct: string },
  aad: Uint8Array
): Promise<Uint8Array> {
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: buf(fromBase64(frame.iv)), additionalData: buf(aad) },
        key,
        buf(fromBase64(frame.ct))
      )
    );
  } catch {
    throw new ExecChannelError(
      'The sealed frame does not open under this session: it was sealed for another session, direction or position, or it was altered.',
      'EXEC_CHANNEL_TAMPERED'
    );
  }
}

/**
 * The client half of a session's channel: seals requests with a rising counter and opens the
 * frames of each response in order.
 */
export class ExecChannelClient {
  private sent = 0;

  constructor(
    private readonly keys: ExecChannelKeys,
    readonly context: ExecChannelContext
  ) {}

  /** Seal one request body; the frame carries the next counter. */
  async sealRequest(plaintext: Uint8Array): Promise<ExecRequestFrame> {
    const n = this.sent + 1;
    this.sent = n;
    const sealed = await seal(this.keys.c2e, plaintext, frameAad(this.context, 'c2e', n, 0, true));
    return { v: EXEC_CHANNEL_VERSION, s: this.context.sessionId, n, ...sealed };
  }

  /**
   * Give back request `n`, the last one sealed, when its answer proved the executor never opened
   * it (a clear refusal from a hop before the executor). The next request reuses `n`.
   */
  rewind(n: number): void {
    if (n === this.sent && n > 0) this.sent = n - 1;
  }

  /** A reader of the response to request `n`: frames must arrive in sequence, the last saying `fin`. */
  responseReader(n: number): ExecResponseReader {
    return new ExecResponseReader(this.keys.e2c, this.context, n);
  }
}

/** Opens the frames of one response in order; `finish()` refuses a stream that stopped before `fin`. */
export class ExecResponseReader {
  /** The sequence of the next frame, and whether the frame that says `fin` was opened. */
  private readonly state: { next: number; done: boolean } = { next: 0, done: false };

  constructor(
    private readonly key: CryptoKey,
    private readonly context: ExecChannelContext,
    private readonly n: number
  ) {}

  async open(raw: unknown): Promise<{ bytes: Uint8Array; fin: boolean }> {
    const frame = parseResponseFrame(raw);
    if (this.state.done) {
      throw new ExecChannelError(
        'A sealed response frame arrived after the last one.',
        'EXEC_CHANNEL_GAP'
      );
    }
    if (frame.n !== this.n) {
      throw new ExecChannelError(
        `The sealed response answers request ${frame.n}, not ${this.n}.`,
        'EXEC_CHANNEL_WRONG_SESSION'
      );
    }
    if (frame.q < this.state.next) {
      throw new ExecChannelError('A sealed response frame repeated.', 'EXEC_CHANNEL_REPLAY');
    }
    if (frame.q > this.state.next) {
      throw new ExecChannelError(
        'A sealed response frame is missing or out of order.',
        'EXEC_CHANNEL_GAP'
      );
    }
    const bytes = await open(
      this.key,
      frame,
      frameAad(this.context, 'e2c', frame.n, frame.q, frame.fin)
    );
    this.state.next = frame.q + 1;
    this.state.done = frame.fin;
    return { bytes, fin: frame.fin };
  }

  /** Throws EXEC_CHANNEL_TRUNCATED when the stream ended before the frame that says `fin`. */
  finish(): void {
    if (!this.state.done) {
      throw new ExecChannelError(
        'The sealed response stopped before its last frame.',
        'EXEC_CHANNEL_TRUNCATED'
      );
    }
  }
}

/**
 * The executor half of a session's channel: opens requests strictly in counter order and seals
 * the frames of each response.
 */
export class ExecChannelExecutor {
  private opened = 0;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly keys: ExecChannelKeys,
    readonly context: ExecChannelContext
  ) {}

  /**
   * Open request `frame`: refused unless it names this session and its counter is exactly one
   * past the last opened. A frame that fails to open does not advance the counter. Opens run one
   * at a time, so two requests racing for the same counter cannot both pass.
   */
  openRequest(raw: unknown): Promise<{ n: number; plaintext: Uint8Array }> {
    const run = this.queue.then(() => this.openNow(raw));
    this.queue = run.catch(() => undefined);
    return run;
  }

  private async openNow(raw: unknown): Promise<{ n: number; plaintext: Uint8Array }> {
    const frame = parseRequestFrame(raw);
    if (frame.s !== this.context.sessionId) {
      throw new ExecChannelError(
        'The sealed request names another session.',
        'EXEC_CHANNEL_WRONG_SESSION'
      );
    }
    if (frame.n <= this.opened) {
      throw new ExecChannelError(
        `Sealed request ${frame.n} was already received (last ${this.opened}); a repeat is refused.`,
        'EXEC_CHANNEL_REPLAY'
      );
    }
    if (frame.n > this.opened + 1) {
      throw new ExecChannelError(
        `Sealed request ${frame.n} arrived after ${this.opened}; the requests between are missing.`,
        'EXEC_CHANNEL_GAP'
      );
    }
    const plaintext = await open(
      this.keys.c2e,
      frame,
      frameAad(this.context, 'c2e', frame.n, 0, true)
    );
    this.opened = frame.n;
    return { n: frame.n, plaintext };
  }

  /** Seal frame `q` of the response to request `n`. */
  async sealResponse(
    n: number,
    q: number,
    fin: boolean,
    plaintext: Uint8Array
  ): Promise<ExecResponseFrame> {
    const sealed = await seal(this.keys.e2c, plaintext, frameAad(this.context, 'e2c', n, q, fin));
    return { v: EXEC_CHANNEL_VERSION, n, q, fin, ...sealed };
  }
}

// ─── HTTP payloads ───────────────────────────────────────────────────────────

/** An approval bound inside a sealed request: the issued challenge and its nonce, both base64url. */
export interface SealedApproval {
  challenge: string;
  nonce: string;
}

/**
 * What a sealed request carries: the executor route and query it is for, its body and content
 * type, and an approval when the run was approved with a tap. The executor serves the sealed
 * method, path and query, never the clear ones.
 */
export interface SealedRequestPayload {
  method: string;
  /** The executor path with its query, e.g. `/v1/jobs/<id>/poll?machine=m&sinceLine=0`. */
  path: string;
  contentType?: string;
  /** base64 of the body bytes. */
  body?: string;
  approval?: SealedApproval;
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
  return p as SealedRequestPayload;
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
 * (EXEC_CHANNEL_TRUNCATED, _GAP, _TAMPERED) on any frame out of place.
 */
export async function openResponseStream(
  channel: ExecChannelClient,
  n: number,
  sealed: ReadableStream<Uint8Array>
): Promise<{ head: SealedResponseHead; body: ReadableStream<Uint8Array> }> {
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
  return { head, body };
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

// ─── Approvals ───────────────────────────────────────────────────────────────

const APPROVE_DOMAIN = 'rediacc-approve-v1';

/** The bytes of a nonce: 32 random bytes. */
export const APPROVAL_NONCE_BYTES = 32;

/** A fresh approval nonce, base64url. */
export function newApprovalNonce(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(APPROVAL_NONCE_BYTES)));
}

/**
 * The approval challenge for one run: SHA-256("rediacc-approve-v1" || d || nonce), with `d` the
 * lowercase hex step digest and the nonce its raw bytes. The account server issues it, the client
 * signs it with the passkey, and the executor recomputes it from the request it opened.
 */
export async function approvalChallenge(digest: string, nonce: string): Promise<Uint8Array> {
  const bytes = concat(
    encoder.encode(APPROVE_DOMAIN),
    encoder.encode(digest),
    fromBase64Url(nonce)
  );
  return new Uint8Array(await crypto.subtle.digest('SHA-256', buf(bytes)));
}

/** The signed claims of an approval attestation. */
export interface ApprovalAttestationClaims {
  v: 1;
  /** The consumed challenge, base64url. */
  challenge: string;
  userId: string;
  orgId: string;
  /** The executor session the approved request runs in. */
  sessionId: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

/** How long an attestation admits its request: the relay hop, with room for a slow executor. */
export const APPROVAL_ATTESTATION_TTL_MS = 2 * 60_000;

const ATTESTATION_INFO = 'rediacc-approval-attestation-v1';

/**
 * The attestation key: HMAC-SHA256 under HKDF of the executor leg's bearer token. The account
 * server mints that token and the executor introspects it, so the two share it and the browser
 * never sees it. The attestation adds the account server's word that the passkey verified; the
 * binding that holds against a hostile hop is the challenge inside the sealed request.
 */
async function attestationKey(bearer: string): Promise<CryptoKey> {
  const ikm = await crypto.subtle.importKey('raw', buf(encoder.encode(bearer)), 'HKDF', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    {
      name: 'HKDF',
      hash: 'SHA-256',
      salt: new ArrayBuffer(0),
      info: buf(encoder.encode(ATTESTATION_INFO)),
    },
    ikm,
    { name: 'HMAC', hash: 'SHA-256', length: 256 },
    false,
    ['sign', 'verify']
  ) as Promise<CryptoKey>;
}

function claimsBytes(claims: ApprovalAttestationClaims): Uint8Array {
  return encoder.encode(
    JSON.stringify([
      ATTESTATION_INFO,
      claims.v,
      claims.challenge,
      claims.userId,
      claims.orgId,
      claims.sessionId,
      claims.expiresAt,
    ])
  );
}

/** Sign an attestation; the token is base64url of `{claims, mac}`. */
export async function signApprovalAttestation(
  claims: Omit<ApprovalAttestationClaims, 'v'>,
  bearer: string
): Promise<string> {
  const full: ApprovalAttestationClaims = { v: 1, ...claims };
  const mac = new Uint8Array(
    await crypto.subtle.sign('HMAC', await attestationKey(bearer), buf(claimsBytes(full)))
  );
  return toBase64Url(encodeJson({ claims: full, mac: toBase64Url(mac) }));
}

/**
 * Verify an attestation for the request the executor opened: the MAC under the leg bearer, then
 * the challenge, user, org and session, then the expiry. Throws EXEC_APPROVAL_ATTESTATION_INVALID.
 */
export async function verifyApprovalAttestation(
  token: string,
  bearer: string,
  expected: { challenge: string; userId: string; orgId: string; sessionId: string; now: number }
): Promise<ApprovalAttestationClaims> {
  const refuse = (why: string) =>
    new ExecChannelError(`The approval attestation ${why}.`, 'EXEC_APPROVAL_ATTESTATION_INVALID');
  let parsed: { claims?: Partial<ApprovalAttestationClaims>; mac?: unknown };
  try {
    parsed = JSON.parse(decoder.decode(fromBase64Url(token)));
  } catch {
    throw refuse('is malformed');
  }
  const c = parsed.claims;
  if (
    c?.v !== 1 ||
    !isText(c.challenge) ||
    !isText(c.userId) ||
    !isText(c.orgId) ||
    !isText(c.sessionId) ||
    typeof c.expiresAt !== 'number' ||
    !isText(parsed.mac)
  ) {
    throw refuse('is malformed');
  }
  const claims = c as ApprovalAttestationClaims;
  let mac: Uint8Array;
  try {
    mac = fromBase64Url(parsed.mac as string);
  } catch {
    throw refuse('is malformed');
  }
  const valid = await crypto.subtle.verify(
    'HMAC',
    await attestationKey(bearer),
    buf(mac),
    buf(claimsBytes(claims))
  );
  if (!valid) throw refuse('does not verify under this leg');
  if (claims.challenge !== expected.challenge) throw refuse('names another challenge');
  if (claims.userId !== expected.userId || claims.orgId !== expected.orgId) {
    throw refuse('names another user or organization');
  }
  if (claims.sessionId !== expected.sessionId) throw refuse('names another session');
  if (claims.expiresAt <= expected.now) throw refuse('has expired');
  return claims;
}

/**
 * The executor's check of a sealed approval (Design E3): the challenge recomputed from the digest
 * of the request it opened and the sealed nonce must equal the sealed challenge, and the account
 * server's attestation must name that challenge, the principal and the session. A request swapped
 * after the tap recomputes another challenge and is refused.
 */
export async function verifySealedApproval(input: {
  approval: SealedApproval | undefined;
  attestation: string | undefined;
  digest: string;
  bearer: string;
  userId: string;
  orgId: string;
  sessionId: string;
  now: number;
}): Promise<boolean> {
  if (!input.approval && !input.attestation) return false;
  if (!input.approval) {
    throw new ExecChannelError(
      'The account server attests an approval the sealed request does not carry.',
      'EXEC_APPROVAL_UNBOUND'
    );
  }
  if (!input.attestation) {
    throw new ExecChannelError(
      'The sealed request carries an approval no attestation vouches for.',
      'EXEC_APPROVAL_UNBOUND'
    );
  }
  let recomputed: string;
  try {
    recomputed = toBase64Url(await approvalChallenge(input.digest, input.approval.nonce));
  } catch {
    throw new ExecChannelError('The sealed approval nonce is malformed.', 'EXEC_APPROVAL_UNBOUND');
  }
  if (recomputed !== input.approval.challenge) {
    throw new ExecChannelError(
      'The approval was given for a different command than the one sealed.',
      'EXEC_APPROVAL_UNBOUND'
    );
  }
  await verifyApprovalAttestation(input.attestation, input.bearer, {
    challenge: recomputed,
    userId: input.userId,
    orgId: input.orgId,
    sessionId: input.sessionId,
    now: input.now,
  });
  return true;
}
