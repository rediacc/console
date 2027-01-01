/**
 * Executor sessions and their grants.
 *
 * The account server is zero-knowledge: it cannot hand the executor a key that
 * decrypts a config, because it does not have one. A client grants a session:
 *
 *   1. The client opens a session. The executor mints an ephemeral X25519
 *      keypair and returns the public half, in an offer its identity signs.
 *   2. The client seals a grant to that public key and posts the blob back.
 *   3. The executor opens the blob. Only a v3 grant opens: it opens the
 *      session's sealed exec channel and carries NO key. Each request on the
 *      session carries the config slice and the scoped keys it needs (shared
 *      config-crypto run-slice.ts, scoped-keys.ts), and the executor holds
 *      those for that request alone (PLAN-config-unlock-security Design E4).
 *      A v2 grant, which carried the whole CEK, is refused unopened
 *      (EXECUTOR_GRANT_V2_RETIRED, PLAN-config-modes D1).
 *
 * TRUST BOUNDARY, stated plainly: a key in the executor's RAM cannot be revoked
 * by the server, so the executor never holds a CEK. A session holds only its
 * channel keys, in memory, and nothing is written to disk. Sessions expire.
 */

import { randomUUID } from 'node:crypto';
import {
  type CekHandoffBlob,
  EXECUTOR_DEV_TARGET,
  EXECUTOR_IDENTITY_DEV_PRIVATE_KEY,
  ExecChannelExecutor,
  type ExecutorIdentity,
  execChannelGrantDecrypt,
  executorSessionBinding,
  HANDOFF_CHANNEL_VERSION,
  HandoffBindingError,
  loadExecutorIdentity,
  SESSION_OFFER_TTL_MS,
  type SignedExecutorCert,
  type SignedSessionOffer,
} from '@rediacc/shared/config-crypto';

/** How long a granted session may live in memory with no activity. */
const DEFAULT_TTL_MS = 30 * 60 * 1000;
/**
 * The longest any session lives, however busy: an absolute cap beside the idle TTL, so a key a
 * client granted is not held for days by a session kept warm by traffic.
 */
export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;

let devIdentity: Promise<ExecutorIdentity> | undefined;
/** The `dev` target's identity, signing with the public dev key: the store's default outside `rdc serve`. */
export function devExecutorIdentity(): Promise<ExecutorIdentity> {
  devIdentity ??= loadExecutorIdentity(EXECUTOR_IDENTITY_DEV_PRIVATE_KEY, EXECUTOR_DEV_TARGET);
  return devIdentity;
}

/** The identity an executor acts for, resolved from the account server. */
export interface SessionPrincipal {
  orgId: string;
  teamId: string | null;
  /**
   * Slug of the principal's team, as the account server reported it; the key
   * policy `teams` rules match on. Absent for a principal with no team.
   */
  teamSlug?: string;
  userId: string;
  userEmail: string;
  orgRole: 'owner' | 'admin' | 'member';
  /** What the owner of the organization allows, as the account server reported it; absent means nothing. */
  telemetry?: { servers?: boolean; statistics?: boolean };
  /** The token id the command was submitted under, for audit attribution. */
  tokenId?: string;
  /** The account server takes a daemon's account calls in the caller's name (a customer's own server says so). */
  callerRoutes?: true;
  /**
   * Set only on the principal an agent grant runs as (agent-grant-session.ts): the config loader
   * routes it to that grant's own session, never to a user-keyed one.
   */
  agentGrantId?: string;
  /**
   * Set when the bearer is the account server's own executor leg (its token carries
   * `proxy:attest`, which no member can mint): only then does the executor trust a field the
   * account attests in the body, such as the answerer's approver role on a fix question card.
   */
  attested?: true;
}

interface SessionEntry {
  id: string;
  principal: SessionPrincipal;
  /** The org that opened the session. A grant or an exec from another org never reaches it. */
  orgId: string;
  /** Ephemeral X25519 private key, discarded once the grant arrives. */
  ephemeralPrivateKey?: CryptoKey;
  /**
   * The sealed exec channel a v3 grant opened (PLAN-config-unlock-security Design E2). A session
   * that has one is SEALED and holds no key: every request naming it must be a sealed frame
   * (sealed-channel.ts) carrying its own slice and scoped keys, and the grant index never returns it.
   */
  channel?: ExecChannelExecutor;
  /** Whether the grant arrived (a v3 grant leaves no key behind, so no key can say so). */
  granted?: true;
  createdAt: number;
  lastUsedAt: number;
  /** The target the offer was signed for; part of the grant's binding. */
  target: string;
  /** Until when the signed offer lets a grant arrive; a session still keyless after it is dropped. */
  offerExpiresAt: number;
}

export interface SessionStoreOptions {
  ttlMs?: number;
  /** The absolute session lifetime; SESSION_MAX_AGE_MS when absent. */
  maxAgeMs?: number;
  /** Injectable clock for tests. */
  now?: () => number;
  /**
   * The executor identity that signs each session offer. Absent, the `dev` identity: `rdc serve`
   * passes the one its environment provisions (identity.ts `serveExecutorIdentity`).
   */
  identity?: () => Promise<ExecutorIdentity>;
}

/** What `open` hands the client: the session id and the signed offer carrying the key to seal to. */
export interface OpenedSession {
  sessionId: string;
  /** The ephemeral X25519 public key, base64 SPKI; the same value the signed offer carries. */
  publicKey: string;
  offer: SignedSessionOffer;
}

/**
 * In-memory session store. One per executor process.
 *
 * Keyed by session id, and a session is always scoped to one (org, team). The
 * container tier keys its Durable Object by org and placement
 * (workers/proxy/src/placement.ts `executorName`), so one executor process
 * serves every team of its org and keeps a warm SSH pool per session.
 */
export class SessionStore {
  private readonly sessions = new Map<string, SessionEntry>();
  private readonly ttlMs: number;
  private readonly maxAgeMs: number;
  private readonly now: () => number;
  private readonly identity: () => Promise<ExecutorIdentity>;

  constructor(options: SessionStoreOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS;
    this.maxAgeMs = options.maxAgeMs ?? SESSION_MAX_AGE_MS;
    this.now = options.now ?? Date.now;
    this.identity = options.identity ?? devExecutorIdentity;
  }

  /**
   * Open a session and mint the ephemeral keypair the client will seal its
   * channel grant to. Returns the session id, the public key (base64 SPKI), and the offer the
   * executor identity signed over that key, the session, the org and the target:
   * a client seals only to a key whose offer verifies against its pinned keys,
   * or, for a company executor, under the regional `certificate` the account
   * Worker handed over, which the offer carries.
   * An executor without a usable identity refuses (ExecutorIdentityError) before
   * any session exists.
   */
  async open(
    principal: SessionPrincipal,
    generateKeyPair: () => Promise<{ publicKey: CryptoKey; privateKey: CryptoKey }>,
    exportPublicKey: (key: CryptoKey) => Promise<string>,
    certificate?: SignedExecutorCert
  ): Promise<OpenedSession> {
    this.evictExpired();

    const identity = await this.identity();
    const keyPair = await generateKeyPair();
    const id = randomUUID();
    const at = this.now();
    const publicKey = await exportPublicKey(keyPair.publicKey);
    const offerExpiresAt = at + SESSION_OFFER_TTL_MS;
    // A company identity attaches the certificate the account Worker handed over, once it certifies this very key; every other identity ignores it.
    const offer = await identity.sign(
      {
        ephemeralPub: publicKey,
        // chat-archive.ts
        refusesWithoutArchive: true,
        sessionId: id,
        orgId: principal.orgId,
        expiresAt: offerExpiresAt,
      },
      { certificate, now: at }
    );

    this.sessions.set(id, {
      id,
      principal,
      orgId: principal.orgId,
      ephemeralPrivateKey: keyPair.privateKey,
      createdAt: at,
      lastUsedAt: at,
      target: identity.target,
      offerExpiresAt,
    });

    return { sessionId: id, publicKey, offer };
  }

  /**
   * Accept the sealed channel grant for a session.
   *
   * OWNERSHIP: the grant may come only from the principal who OPENED the
   * session. The session records its opener; a grant from anyone else is
   * refused, even with a valid token for the same org. Without this, a second
   * user could complete a grant on someone else's session and hold the channel
   * the opener's later requests on it are sealed under. The ephemeral key exchange already
   * makes this hard to exploit blind, but a security boundary must not rest on an
   * attacker not knowing a public key.
   *
   * The ephemeral private key is dropped immediately afterwards: it exists only
   * to open this one blob, and keeping it would widen the window in which a
   * memory disclosure yields anything reusable.
   *
   * BINDING: only a blob bound to this session, its org and the target the
   * offer was signed for opens (executorSessionBinding). A v1 blob is refused,
   * and a blob sealed for another session or org fails to decrypt, so a grant
   * a client meant for one session cannot be replayed into another.
   *
   * SEALING: a v3 blob derives the session's sealed exec channel from the same
   * ECDH and carries no key, and the session is sealed and keyless from then on.
   * A v3 blob sealing anything but the grant marker is refused
   * (HANDOFF_CARRIES_KEY).
   *
   * V2 RETIRED: a blob of any other version (a v2 blob carries the whole CEK) is
   * refused with EXECUTOR_GRANT_V2_RETIRED before it is opened, and the session
   * stays open and ungranted for a v3 grant (PLAN-config-modes D1).
   */
  async grantCek(
    sessionId: string,
    blob: CekHandoffBlob,
    grantingPrincipal: SessionPrincipal
  ): Promise<void> {
    const session = this.require(sessionId);
    if (!ownedBy(session, grantingPrincipal)) {
      // Deliberately the same message require() gives for an unknown session, so a caller cannot probe which session ids exist by whether the error changes from "unknown" to "not yours".
      throw new SessionError('Unknown or expired session. Open a new one.', SESSION_UNKNOWN_CODE);
    }
    if (!session.ephemeralPrivateKey) {
      throw new SessionError('This session has already received its key.');
    }

    if (blob.v !== HANDOFF_CHANNEL_VERSION) {
      throw new GrantRefusedError(
        'This executor no longer accepts a grant carrying the config key: reload the console, which grants a sealed channel instead.',
        'EXECUTOR_GRANT_V2_RETIRED'
      );
    }

    const binding = executorSessionBinding({
      sessionId: session.id,
      orgId: session.orgId,
      target: session.target,
    });
    try {
      const channel = await execChannelGrantDecrypt(blob, session.ephemeralPrivateKey, binding);
      session.channel = new ExecChannelExecutor(channel, {
        sessionId: session.id,
        orgId: session.orgId,
        target: session.target,
      });
    } catch (error) {
      if (error instanceof HandoffBindingError)
        throw new GrantRefusedError(error.message, error.code);
      throw new GrantRefusedError(
        'The key grant does not open for this session: it was sealed to another session, organization or target.',
        'EXECUTOR_GRANT_UNBOUND'
      );
    }
    session.granted = true;
    session.ephemeralPrivateKey = undefined;
    session.lastUsedAt = this.now();
  }

  /**
   * The sealed channel of a session, or undefined when the session is unknown or unsealed. Does
   * not check ownership: the caller authenticates and calls `channelFor` before opening anything.
   */
  sealedChannel(sessionId: string): ExecChannelExecutor | undefined {
    this.evictExpired();
    return this.sessions.get(sessionId)?.channel;
  }

  /**
   * The sealed channel of a session the principal owns. Refused with the same message as an
   * unknown session when another principal names it, so ownership cannot be probed.
   */
  channelFor(sessionId: string, principal: SessionPrincipal): ExecChannelExecutor | undefined {
    const session = this.require(sessionId);
    if (!ownedBy(session, principal)) {
      throw new SessionError('Unknown or expired session. Open a new one.', SESSION_UNKNOWN_CODE);
    }
    return session.channel;
  }

  /** Whether a session is sealed (a v3 grant): it holds no key, and its requests carry their slice. */
  isSealed(sessionId: string | undefined): boolean {
    if (!sessionId) return false;
    return this.sessions.get(sessionId)?.channel !== undefined;
  }

  /** The identity a session acts for. */
  principal(sessionId: string): SessionPrincipal {
    return this.require(sessionId).principal;
  }

  /**
   * The session a request names (its X-Config-Session header), checked.
   *
   * The named session must exist and belong to the request principal, the same
   * ownership rule grantCek enforces, refused with the same deliberately
   * indistinguishable message, so a caller cannot probe which session ids exist.
   * There is no lookup by principal: every session is sealed, and a sealed
   * session serves only the requests that name it (PLAN-config-modes D1), so a
   * request that names none is refused by its loader (NO_SESSION_MESSAGE).
   */
  sessionForExec(principal: SessionPrincipal, requestedId: string): string {
    const session = this.require(requestedId);
    if (!ownedBy(session, principal)) {
      throw new SessionError('Unknown or expired session. Open a new one.', SESSION_UNKNOWN_CODE);
    }
    session.lastUsedAt = this.now();
    return requestedId;
  }

  /** Drop a session and the channel it holds. */
  close(sessionId: string): void {
    this.forget(sessionId);
  }

  /** Number of live sessions. Diagnostics and tests. */
  size(): number {
    this.evictExpired();
    return this.sessions.size;
  }

  private require(sessionId: string): SessionEntry {
    this.evictExpired();
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new SessionError('Unknown or expired session. Open a new one.', SESSION_UNKNOWN_CODE);
    }
    return session;
  }

  /**
   * Drop idle sessions, sessions past the absolute cap, and sessions whose
   * offer window closed with no grant: the only mechanism that removes a
   * session's channel keys from memory short of the process exiting.
   */
  private evictExpired(): void {
    const now = this.now();
    const idleCutoff = now - this.ttlMs;
    const ageCutoff = now - this.maxAgeMs;
    for (const [id, session] of this.sessions) {
      const keylessPastOffer = !session.granted && now > session.offerExpiresAt;
      if (session.lastUsedAt < idleCutoff || session.createdAt < ageCutoff || keylessPastOffer) {
        this.forget(id);
      }
    }
  }

  /** Remove a session and the channel it holds. */
  private forget(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}

/** A session belongs to the user AND the org that opened it; both must match, so another org's principal is refused as an unknown session. */
function ownedBy(session: SessionEntry, principal: SessionPrincipal): boolean {
  return session.principal.userId === principal.userId && session.orgId === principal.orgId;
}

/**
 * The refusal of a request that names no config session: there is no session to look up by
 * principal, because a sealed session serves only the requests that name it.
 */
export const NO_SESSION_MESSAGE =
  'This request names no config session. Open and grant a session, then send the request again with its id (X-Config-Session).';

/** Wire code on the 404 for a session id the store does not hold (never opened, expired, wiped by a redeploy, or not the caller's). */
export const SESSION_UNKNOWN_CODE = 'EXECUTOR_SESSION_UNKNOWN';

export class SessionError extends Error {
  constructor(
    message: string,
    readonly code?: typeof SESSION_UNKNOWN_CODE
  ) {
    super(message);
    this.name = 'SessionError';
  }
}

/** Wire codes of a refused key grant: an unbound (v1) or wrongly bound blob, a bound blob on an unbound route, a channel grant that seals a key, or a retired v2 grant carrying the CEK. */
export type GrantRefusedCode =
  | 'HANDOFF_UNBOUND_REFUSED'
  | 'HANDOFF_BOUND_UNEXPECTED'
  | 'HANDOFF_CARRIES_KEY'
  | 'EXECUTOR_GRANT_UNBOUND'
  | 'EXECUTOR_GRANT_V2_RETIRED';

/** Wire code of a request on a sealed session that carries no config slice. */
export const SLICE_REQUIRED_CODE = 'EXEC_SLICE_REQUIRED';

/**
 * A request on a sealed session that needs the config and carries no slice: the session holds no
 * key, so the executor has nothing to open the config with (400, coded).
 */
export class SliceRequiredError extends Error {
  readonly code = SLICE_REQUIRED_CODE;

  constructor(
    message = 'This sealed session holds no config key: a request that reads the config carries its config slice. Run the command again from an unlocked console.'
  ) {
    super(message);
    this.name = 'SliceRequiredError';
  }
}

/** A key grant the session refused to open (400): the session stays open for a correctly bound grant. */
export class GrantRefusedError extends Error {
  constructor(
    message: string,
    readonly code: GrantRefusedCode
  ) {
    super(message);
    this.name = 'GrantRefusedError';
  }
}

/**
 * The account server's config store refused, or did not answer, a request the session's config
 * needed. The session and its key are still held, so this is a gateway failure (502), not the 404
 * of a missing session: the store's own status stays in the message, and the answer's status no
 * longer claims the session is unknown when the store said something else.
 */
export class ConfigStoreError extends SessionError {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigStoreError';
  }
}
