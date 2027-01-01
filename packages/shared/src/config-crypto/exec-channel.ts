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
 * `c = SHA-256("rediacc-approve-v1" || d || nonce)` for the keyed step digest
 * `d = keyedStepDigest(request)` (AP17) the client names, and the client puts `c` and the nonce inside the sealed request. The server, which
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
/** The account server's word how it let a run in that carries no passkey of its own (exec-approval.ts `signRunAdmission`). */
export const RUN_ADMISSION_HEADER = 'X-Exec-Run-Admission';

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
  | 'EXEC_APPROVAL_ATTESTATION_INVALID'
  | 'EXEC_RUN_ADMISSION_INVALID';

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

function buf(data: Uint8Array): ArrayBuffer {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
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
