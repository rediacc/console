/**
 * A sliced run's config change, saved by the client BEFORE the machine acts on it
 * (PLAN-config-unlock-security Design E4).
 *
 * A run on a config slice cannot push: the executor holds no key that seals one. Its writes stay in
 * the run's document (sliced-config.ts) and leave as write intents for the client to save. Sent only
 * on the result line, a change the machine already acted on (a created repo's credential, its
 * network id) is lost when the stream drops after the machine call. So before each machine call the
 * run flushes: it writes a `config-intents` line with a fresh flush id, and waits until the client,
 * on the same sealed session and as the same user, answers `POST /v1/command/intents` saying the
 * change is saved (with the config version its push produced) or that it could not be. A refusal, or
 * no answer within the wait, fails the run before the machine call.
 */

import { randomUUID } from 'node:crypto';
import {
  type ConfigIntentsAck,
  ConfigIntentsAckSchema,
  PROXY_ROUTES,
  type StreamLine,
} from '@rediacc/shared/cli-contract/wire';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { Hono } from 'hono';
import { authenticateBearer } from './auth.js';
import type { ServeDeps } from './deps.js';
import { statusFor } from './error-status.js';
import { sealedContextOf } from './sealed-channel.js';
import type { SessionPrincipal } from './sessions.js';
import { sliceRecorderOf } from './sliced-config.js';

/** How long a run waits for the client to save a flush before it fails, by default. */
export const INTENT_ACK_TIMEOUT_MS = 60_000;

/** A flush the client could not save, or did not answer in time: the run fails before its machine call. */
export class IntentSaveError extends Error {
  readonly code = 'CONFIG_INTENTS_NOT_SAVED';

  constructor(message: string) {
    super(message);
    this.name = 'IntentSaveError';
  }
}

/** Who may answer a flush: the session and user that sent the run. */
interface FlushOwner {
  sessionId: string;
  userId: string;
  orgId: string;
}

interface PendingFlush extends FlushOwner {
  resolve: (ack: ConfigIntentsAck) => void;
  timer: NodeJS.Timeout;
}

/** The flushes waiting for their client's answer, one per executor process. */
export class IntentAcks {
  private readonly pending = new Map<string, PendingFlush>();

  constructor(private readonly timeoutMs = INTENT_ACK_TIMEOUT_MS) {}

  /** Register a flush and answer its id and the wait for its answer (an ok:false on timeout). */
  expect(owner: FlushOwner): { flushId: string; answer: Promise<ConfigIntentsAck> } {
    const flushId = randomUUID();
    const answer = new Promise<ConfigIntentsAck>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(flushId);
        resolve({
          flushId,
          ok: false,
          message: `the console did not confirm the config change within ${Math.round(this.timeoutMs / 1000)} s`,
        });
      }, this.timeoutMs);
      timer.unref?.();
      this.pending.set(flushId, { ...owner, resolve, timer });
    });
    return { flushId, answer };
  }

  /** Deliver a client's answer; false when no flush of this owner waits under its id. */
  answer(ack: ConfigIntentsAck, owner: FlushOwner): boolean {
    const flush = this.pending.get(ack.flushId);
    const same =
      flush?.sessionId === owner.sessionId &&
      flush.userId === owner.userId &&
      flush.orgId === owner.orgId;
    if (!flush || !same) return false;
    this.pending.delete(ack.flushId);
    clearTimeout(flush.timer);
    flush.resolve(ack);
    return true;
  }

  /** Flushes still waiting. Diagnostics and tests. */
  size(): number {
    return this.pending.size;
  }
}

/** What a run's flush needs. */
export interface IntentFlushOptions {
  /** The document the run was served; a run on no slice flushes nothing. */
  config: RdcConfig | undefined;
  acks: IntentAcks;
  /** The sealed session the run came in on, and its principal. */
  sessionId: string | undefined;
  principal: SessionPrincipal;
  /** Write one line to the run's stream. */
  emit: (line: StreamLine) => Promise<void>;
}

/**
 * The flush of one run: hand its pending change to the client and wait until it is saved. A no-op
 * for a run on no slice, or with no change since the last save.
 */
export function intentFlusher(options: IntentFlushOptions): () => Promise<void> {
  return async () => {
    const recorder = options.config ? sliceRecorderOf(options.config) : undefined;
    const intents = recorder?.intents();
    if (!recorder || !intents) return;
    if (!options.sessionId) {
      throw new IntentSaveError(
        'a run on a config slice names no session to confirm its change on'
      );
    }
    const { flushId, answer } = options.acks.expect({
      sessionId: options.sessionId,
      userId: options.principal.userId,
      orgId: options.principal.orgId,
    });
    await options.emit({ kind: 'config-intents', flushId, intents });
    const ack = await answer;
    if (!ack.ok) {
      throw new IntentSaveError(
        `The config change was not saved (${ack.message}), so the run stopped before its next step on the machine.`
      );
    }
    recorder.markSaved(ack.version, intents);
  };
}

/**
 * `POST /v1/command/intents`: a client's answer to a flush. Only a sealed request answers (the
 * session is the run's), and only the user who sent the run; an unknown flush id is a 404.
 */
export function registerIntentAckRoute(app: Hono, deps: ServeDeps, acks: IntentAcks): void {
  app.post(PROXY_ROUTES.commandIntents, async (c) => {
    try {
      const principal = await authenticateBearer(c.req.header('authorization'), deps.auth);
      const answer = deliverAck(acks, c.req.raw, principal, await c.req.json().catch(() => null));
      return c.json(answer.body, answer.status);
    } catch (error) {
      const { status, message, code } = statusFor(error);
      return c.json({ error: message, ...(code ? { code } : {}) }, status);
    }
  });
}

/** Deliver one answer to the flush it names, or say why it was not delivered. */
function deliverAck(
  acks: IntentAcks,
  request: Request,
  principal: SessionPrincipal,
  body: unknown
): { status: 200 | 400 | 404; body: Record<string, unknown> } {
  const sealed = sealedContextOf(request);
  if (!sealed) {
    return {
      status: 400,
      body: {
        error: 'A config change is confirmed on its sealed session only.',
        code: 'EXEC_CHANNEL_CLEAR_REFUSED',
      },
    };
  }
  const parsed = ConfigIntentsAckSchema.safeParse(body);
  if (!parsed.success)
    return { status: 400, body: { error: 'Malformed config change confirmation.' } };
  const owner = { sessionId: sealed.sessionId, userId: principal.userId, orgId: principal.orgId };
  if (!acks.answer(parsed.data, owner)) {
    return {
      status: 404,
      body: { error: 'No run waits for this config change.', code: 'CONFIG_INTENTS_UNKNOWN' },
    };
  }
  return { status: 200, body: { ok: true } };
}
