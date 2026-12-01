/**
 * Per-session CEK grants.
 *
 * The account server is zero-knowledge: it cannot hand the executor the key that
 * decrypts a config, because it does not have it. So a client who DOES have it
 * grants it, for one session, using the same CekHandoffBlob primitive that
 * member invites already use:
 *
 *   1. The client opens a session. The executor mints an ephemeral X25519
 *      keypair and returns the public half.
 *   2. The client unwraps the CEK locally (passkey PRF in the browser, or the
 *      enrolled headless key in the CLI), seals it to that public key, and posts
 *      the blob back.
 *   3. The executor opens the blob and holds the CEK in memory for the life of
 *      the session. Nothing is written to disk.
 *
 * TRUST BOUNDARY, stated plainly: a CEK that is in the executor's RAM cannot be
 * revoked by the server. Rotating tokens and SDK epochs gate re-DERIVING a key,
 * not one already held. The executor's memory is the boundary, in both the
 * container tier and the customer-hosted tier. Sessions therefore expire, and
 * they are the only thing that holds a key.
 */

import { randomUUID } from 'node:crypto';
import {
  type CekHandoffBlob,
  cekHandoffDecrypt,
  cekHandoffDecryptWithChannel,
  EXECUTOR_DEV_TARGET,
  EXECUTOR_IDENTITY_DEV_PRIVATE_KEY,
  ExecChannelExecutor,
  type ExecutorIdentity,
  executorSessionBinding,
  HANDOFF_CHANNEL_VERSION,
  HandoffBindingError,
  importAesKey,
  loadExecutorIdentity,
  SESSION_OFFER_TTL_MS,
  type SignedExecutorCert,
  type SignedSessionOffer,
} from '@rediacc/shared/config-crypto';

/** How long a granted CEK may live in memory with no activity. */
const DEFAULT_TTL_MS = 30 * 60 * 1000;
/**
 * The longest any session lives, however busy: an absolute cap beside the idle TTL, so a key a
 * client granted is not held for days by a session kept warm by traffic.
 */
export const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;
/**
 * The longest a session held for an unattended window lives (PLAN-ai-security-fixes-mobile Design C1): the longest
 * window is 24 hours, and no window session outlives this however the account answers. An ordinary session keeps
 * the idle TTL and SESSION_MAX_AGE_MS.
 */
export const WINDOW_SESSION_MAX_MS = 24 * 60 * 60 * 1000;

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
  /** The token id the command was submitted under, for audit attribution. */
  tokenId?: string;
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
  /** Ephemeral X25519 private key, discarded once the CEK arrives. */
  ephemeralPrivateKey?: CryptoKey;
  /** The granted config-encryption key. RAM only, never persisted. */
  cek?: CryptoKey;
  /**
   * The sealed exec channel a v3 grant opened (PLAN-config-unlock-security Design E2). A session
   * that has one is SEALED: every request naming it must be a sealed frame (sealed-channel.ts), and
   * the grant index never hands its key to a request that does not name it.
   */
  channel?: ExecChannelExecutor;
  createdAt: number;
  lastUsedAt: number;
  /** When the CEK arrived; orders a principal's live grants (newest wins in sessionFor). */
  grantedAt?: number;
  /**
   * Set while an unattended window holds the session ({@link SessionStore.holdForWindow}): the instant it is dropped.
   * The idle TTL and the ordinary age cap do not apply until then.
   */
  windowUntil?: number;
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
 * serves every team of its org and keeps a warm SSH pool and decrypted-config
 * cache per session.
 */
export class SessionStore {
  private readonly sessions = new Map<string, SessionEntry>();
  /** (orgId, userId, teamId) -> every live session they granted a key through. See sessionFor(). */
  private readonly grantsByUser = new Map<string, Set<string>>();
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
   * Open a session and mint the ephemeral keypair the client will seal the CEK
   * to. Returns the session id, the public key (base64 SPKI), and the offer the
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
   * Accept the sealed CEK for a session.
   *
   * OWNERSHIP: the key may be granted only by the principal who OPENED the
   * session. The session records its opener; a grant from anyone else is
   * refused, even with a valid token for the same org. Without this, a second
   * user could complete a grant on someone else's session and, because the grant
   * index is keyed by the session's opener, cause that opener's later commands to
   * run against a key the second user chose. The ephemeral key exchange already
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
   * SEALING: a v3 blob also derives the session's sealed exec channel from the
   * same ECDH, and the session is sealed from then on. A v3 blob relabelled v2
   * does not open (its HKDF info differs), so a hop cannot strip the channel.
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

    const binding = executorSessionBinding({
      sessionId: session.id,
      orgId: session.orgId,
      target: session.target,
    });
    let raw: Uint8Array;
    try {
      if (blob.v === HANDOFF_CHANNEL_VERSION) {
        const opened = await cekHandoffDecryptWithChannel(
          blob,
          session.ephemeralPrivateKey,
          binding
        );
        raw = opened.cek;
        session.channel = new ExecChannelExecutor(opened.channel, {
          sessionId: session.id,
          orgId: session.orgId,
          target: session.target,
        });
      } else {
        raw = await cekHandoffDecrypt(blob, session.ephemeralPrivateKey, binding);
      }
    } catch (error) {
      if (error instanceof HandoffBindingError)
        throw new GrantRefusedError(error.message, error.code);
      throw new GrantRefusedError(
        'The key grant does not open for this session: it was sealed to another session, organization or target.',
        'EXECUTOR_GRANT_UNBOUND'
      );
    }
    session.cek = await importAesKey(raw);
    raw.fill(0);
    session.ephemeralPrivateKey = undefined;
    session.lastUsedAt = this.now();
    session.grantedAt = session.lastUsedAt;

    // Index the grant so sessionFor() can find it. See that method for why the key is (orgId, userId, teamId): never org alone, never user alone. A second grant joins the first instead of replacing it.
    const key = grantKeyOf(session);
    const granted = this.grantsByUser.get(key) ?? new Set<string>();
    granted.add(sessionId);
    this.grantsByUser.set(key, granted);
  }

  /** The CEK for a session, or an error naming the fix if it has none yet. */
  requireCek(sessionId: string): CryptoKey {
    const session = this.require(sessionId);
    if (!session.cek) {
      throw new SessionError(
        'This session has no config key yet. Complete the key grant before running commands.'
      );
    }
    session.lastUsedAt = this.now();
    return session.cek;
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

  /**
   * The raw CEK bytes of a session, for sealing a run tail, or undefined when the session is
   * unknown or holds no key. Never throws and does not refresh the idle clock: a recorder
   * reading it must not keep a session alive.
   */
  async cekBytes(sessionId: string | undefined): Promise<Uint8Array | undefined> {
    if (!sessionId) return undefined;
    const cek = this.sessions.get(sessionId)?.cek;
    if (!cek) return undefined;
    try {
      return new Uint8Array(await crypto.subtle.exportKey('raw', cek));
    } catch {
      return undefined;
    }
  }

  /** The identity a session acts for. */
  principal(sessionId: string): SessionPrincipal {
    return this.require(sessionId).principal;
  }

  /**
   * The live session through which this principal granted a key, if any.
   *
   * The container tier needs this because the exec wire carries no session id: a
   * command arrives as a bearer token, which resolves to a principal, and
   * nothing else. The key, meanwhile, is held per session. A store that cannot
   * answer "which session holds this user's key" is an incomplete store, so the
   * lookup lives here rather than being bolted on from outside.
   *
   * KEYED BY (ORG, USER, TEAM), NEVER BY ORG ALONE, and that is a security
   * property, not a detail. Config-store membership is per user: someone who
   * cannot decrypt the config on their own must not have it decrypted for them
   * just because a colleague in the same org happens to have a live session.
   * Matching on org alone would hand one member's key to another. The user id
   * stays part of the key, the org id keeps one user's sessions in two orgs
   * apart, and the team id keeps a user's grant under team A from serving a
   * team-B request.
   *
   * Each key holds every live grant, so a second grant (another device, another
   * client) never silently replaces the first; the most recently granted live
   * session wins the lookup, and closing it falls back to the next one.
   *
   * Sessions expire, so each candidate is re-validated against the live map
   * and a stale index entry is dropped rather than returned.
   *
   * A SEALED session is never returned here: its key serves only requests that
   * name it and arrive as sealed frames, so a clear request that names no
   * session cannot reach it through the index.
   */
  sessionFor(principal: SessionPrincipal): string | undefined {
    this.evictExpired();
    const key = grantKey(principal.orgId, principal.userId, principal.teamId);
    const granted = this.grantsByUser.get(key);
    if (!granted) return undefined;

    const newest = this.newestLiveGrant(granted, principal);
    if (granted.size === 0) this.grantsByUser.delete(key);
    return newest?.id;
  }

  /** The most recently granted session in `granted` that still holds a key and belongs to `principal`; drops the key-less ones. */
  private newestLiveGrant(
    granted: Set<string>,
    principal: SessionPrincipal
  ): SessionEntry | undefined {
    let newest: SessionEntry | undefined;
    for (const sessionId of granted) {
      const session = this.sessions.get(sessionId);
      if (!session?.cek) {
        granted.delete(sessionId);
      } else if (
        // A sealed session serves only requests that name it and arrive sealed.
        !session.channel &&
        ownedBy(session, principal) &&
        (session.grantedAt ?? 0) >= (newest?.grantedAt ?? 0)
      ) {
        newest = session;
      }
    }
    return newest;
  }

  /**
   * The session a command should draw its config key from.
   *
   * When the request NAMES a session (the web console's X-Config-Session
   * header), the named session must exist and belong to the request principal ,
   * the same ownership rule grantCek enforces, refused with the same
   * deliberately indistinguishable message, so a caller cannot probe which
   * session ids exist. The named session wins over the grant index: a user with
   * two live sessions (say, a browser grant and a CLI grant) gets the one they
   * asked for, not whichever granted last.
   *
   * Without a named session this is exactly sessionFor(): the CLI proxy path,
   * unchanged.
   */
  sessionForExec(principal: SessionPrincipal, requestedId?: string): string | undefined {
    if (!requestedId) return this.sessionFor(principal);

    const session = this.require(requestedId);
    if (!ownedBy(session, principal)) {
      throw new SessionError('Unknown or expired session. Open a new one.', SESSION_UNKNOWN_CODE);
    }
    session.lastUsedAt = this.now();
    return requestedId;
  }

  /**
   * Keep a granted session alive for an unattended window until `untilMs`, bounded to WINDOW_SESSION_MAX_MS from
   * now: the idle TTL and the ordinary SESSION_MAX_AGE_MS stop applying to it, and the session is dropped at that
   * instant. Only a session that holds a key and belongs to `principal` may be held (the same indistinguishable
   * refusal as grantCek). Answers the instant the session will be dropped.
   */
  holdForWindow(sessionId: string, principal: SessionPrincipal, untilMs: number): number {
    const session = this.require(sessionId);
    if (!ownedBy(session, principal)) {
      throw new SessionError('Unknown or expired session. Open a new one.', SESSION_UNKNOWN_CODE);
    }
    if (!session.cek) {
      throw new SessionError(
        'This session has no config key yet. Complete the key grant before running commands.'
      );
    }
    const now = this.now();
    const until = Math.min(untilMs, now + WINDOW_SESSION_MAX_MS);
    session.windowUntil = until;
    session.lastUsedAt = now;
    return until;
  }

  /** Drop a session and the key it holds. */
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
   * offer window closed with no grant: the only mechanism that removes a CEK
   * from memory short of the process exiting. A session held for an unattended
   * window is dropped at its window instant instead.
   */
  private evictExpired(): void {
    const now = this.now();
    const idleCutoff = now - this.ttlMs;
    const ageCutoff = now - this.maxAgeMs;
    for (const [id, session] of this.sessions) {
      if (session.windowUntil !== undefined) {
        if (now >= session.windowUntil) this.forget(id);
        continue;
      }
      const keylessPastOffer = !session.cek && now > session.offerExpiresAt;
      if (session.lastUsedAt < idleCutoff || session.createdAt < ageCutoff || keylessPastOffer) {
        this.forget(id);
      }
    }
  }

  /**
   * Remove a session and every trace of it, index included. One place, so a
   * future eviction path cannot drop the session and leave the grant index
   * pointing at a key that is gone.
   */
  private forget(sessionId: string): void {
    const session = this.sessions.get(sessionId);
    if (session) {
      const key = grantKeyOf(session);
      const granted = this.grantsByUser.get(key);
      granted?.delete(sessionId);
      if (granted?.size === 0) this.grantsByUser.delete(key);
    }
    this.sessions.delete(sessionId);
  }
}

/** Grant-index key: one slot per (org, user, team), so a user's live sessions in two orgs or two teams stay independently reachable. Still never shared between users. */
function grantKey(orgId: string, userId: string, teamId: string | null): string {
  return `${orgId}\0${userId}\0${teamId ?? ''}`;
}

/** The grant-index key of a session: its opener's org, user and team. */
function grantKeyOf(session: SessionEntry): string {
  return grantKey(session.orgId, session.principal.userId, session.principal.teamId);
}

/** A session belongs to the user AND the org that opened it; both must match, so another org's principal is refused as an unknown session. */
function ownedBy(session: SessionEntry, principal: SessionPrincipal): boolean {
  return session.principal.userId === principal.userId && session.orgId === principal.orgId;
}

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

/** Wire codes of a refused key grant: an unbound (v1) or wrongly bound blob, or a bound blob on an unbound route. */
export type GrantRefusedCode =
  | 'HANDOFF_UNBOUND_REFUSED'
  | 'HANDOFF_BOUND_UNEXPECTED'
  | 'EXECUTOR_GRANT_UNBOUND';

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
