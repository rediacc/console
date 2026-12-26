/**
 * The container tier's config-token chain (agent/plans/PLAN-rmcp-writeback.md Design 5).
 *
 * ConfigChain is one config-token chain per container instance per (user, team). Every
 * config-store request goes through it, one at a time, presenting the newest token and keeping the
 * token the store rotates to (an error body carries it too). A token the store calls spent, expired
 * or unknown is replaced by a fresh mint, once per operation; a second refusal fails the request.
 *
 * The executor only reads through it: it holds no CEK (PLAN-config-modes D1), so it cannot seal a
 * push. A sliced run's config change leaves as write intents for the client to push
 * (sliced-config.ts).
 */

import { DEFAULTS } from '@rediacc/shared/config';
import { ENVELOPE_VERSION } from '@rediacc/shared/config-crypto';
import { deadlineFetch, describeFetchError } from './account-fetch.js';
import { ConfigStoreError, SESSION_UNKNOWN_CODE, SessionError } from './sessions.js';

/**
 * The 401 reasons a fresh mint cures: the token was spent, expired, or is unknown to the store, or
 * the grant it was minted under has ended. One chain serves every session of a user and team
 * (container-config.ts chainFor), so its token may name another session's grant; the re-mint asks
 * under the requesting session's own grant, and a refused one means that grant has ended too.
 */
const REMINT_REASONS = new Set([
  'token_exhausted',
  'token_expired',
  'invalid_token',
  'executor_grant_revoked',
]);

/** The code the account server gives a mint refused because no live grant names the session. */
const GRANT_NOT_LIVE_CODE = 'executor_grant_not_live';

/** What the account server hands an executor for one session: a config token and the configs it may reach. */
export interface ExecutorGrant {
  token: string;
  storeId: string;
  serverSecret: string;
  configs: { configId: string; teamId: string | null; version: number }[];
}

/** Runs async sections one at a time, in arrival order. A failed section does not stop the next. */
class SerialQueue {
  private tail: Promise<unknown> = Promise.resolve();

  run<T>(section: () => Promise<T>): Promise<T> {
    const result = this.tail.then(section);
    this.tail = result.catch(() => undefined);
    return result;
  }
}

/** One write's budget across its requests: a chain is re-minted at most once per operation. */
export interface ChainOperation {
  sessionId: string;
  reminted: boolean;
}

/** A config-store answer: the status and the parsed JSON body (an empty object when it had none). */
interface StoreAnswer {
  status: number;
  body: Record<string, unknown>;
}

/**
 * A request the account server never answered (a raw fetch rejection, the deadline included): a
 * config-store fault (502) naming its cause, never an unknown session.
 */
function storeFetch(fetchImpl: typeof globalThis.fetch): typeof globalThis.fetch {
  return async (input, init) => {
    try {
      return await fetchImpl(input, init);
    } catch (error) {
      throw new ConfigStoreError(
        `The executor could not reach config storage: ${describeFetchError(error)}.`
      );
    }
  };
}

/** A chain the store refused again after its one re-mint: a config-store fault (502). */
class ChainExhaustedError extends ConfigStoreError {
  constructor(readonly reason: string) {
    super(
      `The executor could not use config storage: its config token chain was refused (${reason}) again after a fresh mint.`
    );
    this.name = 'ChainExhaustedError';
  }
}

export interface ConfigChainOptions {
  accountUrl: string;
  /** The executor's own account token, which mints the chain. */
  executorToken: string;
  userId: string;
  fetchImpl: typeof fetch;
}

/**
 * One config-token chain (see the module doc). Requests are serialized, so the
 * chain never has two holders racing one token, which is what spends a token's
 * grace uses and exhausts it.
 */
export class ConfigChain {
  private token: string | undefined;
  private readonly queue = new SerialQueue();
  private readonly accountUrl: string;
  private readonly fetch: typeof fetch;

  constructor(private readonly options: ConfigChainOptions) {
    this.accountUrl = options.accountUrl.replace(/\/+$/, '');
    this.fetch = storeFetch(deadlineFetch(options.fetchImpl));
  }

  /**
   * Mint a read-only chain under `sessionId`'s grant and make it this chain's
   * token: the executor never pushes (it holds no CEK). Every new session mints, because the mint is where the account
   * server checks that the user granted THIS session; the previous token is
   * dropped, so the chain keeps one live token.
   */
  mint(sessionId: string): Promise<ExecutorGrant> {
    return this.queue.run(() => this.mintUnlocked(sessionId));
  }

  /** One config-store request on this chain; see ConfigChain. */
  request(path: string, init: { method?: string; body?: unknown }, op: ChainOperation) {
    return this.queue.run(() => this.requestUnlocked(path, init, op));
  }

  private async mintUnlocked(sessionId: string): Promise<ExecutorGrant> {
    const response = await this.fetch(`${this.accountUrl}/account/api/v1/configs/executor-token`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.options.executorToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ userId: this.options.userId, sessionId }),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => '');
      const message = describeBody(response.status, body, 'could not obtain a config token');
      // The grant lapsed or its grantor was revoked: the key this session holds serves nothing more, so the client is told the session is unknown and grants a new one (the console does that transparently once, web/src/lib/ai/config-session.ts).
      if (response.status === 403 && codeOf(body) === GRANT_NOT_LIVE_CODE) {
        throw new SessionError(message, SESSION_UNKNOWN_CODE);
      }
      throw new ConfigStoreError(message);
    }
    const grant = (await response.json()) as ExecutorGrant;
    this.token = grant.token;
    return grant;
  }

  private async requestUnlocked(
    path: string,
    init: { method?: string; body?: unknown },
    op: ChainOperation
  ): Promise<StoreAnswer> {
    if (!this.token) await this.mintUnlocked(op.sessionId);
    for (;;) {
      const answer = await this.send(path, init);
      const reason = typeof answer.body.code === 'string' ? answer.body.code : '';
      if (answer.status !== 401 || !REMINT_REASONS.has(reason)) return answer;
      if (op.reminted) throw new ChainExhaustedError(reason);
      op.reminted = true;
      await this.mintUnlocked(op.sessionId);
    }
  }

  /** One request with the chain's current token; keeps the token the store rotated to. */
  private async send(
    path: string,
    init: { method?: string; body?: unknown }
  ): Promise<StoreAnswer> {
    const json = init.body === undefined ? undefined : JSON.stringify(init.body);
    const response = await this.fetch(`${this.accountUrl}${path}`, {
      method: init.method ?? DEFAULTS.PROTOCOL.HTTP_METHOD,
      headers: {
        'X-Config-Token': this.token ?? '',
        'x-config-envelope': String(ENVELOPE_VERSION),
        ...(json === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(json === undefined ? {} : { body: json }),
    });
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    // The store rotated the token before it answered, error or not: the old one is spent.
    if (typeof body.newServerToken === 'string') this.token = body.newServerToken;
    return { status: response.status, body };
  }
}

/** An account server refusal in its own words: the status and the start of its body. */
function describeBody(status: number, body: string, what: string): string {
  const detail = body.slice(0, 200);
  return `The executor ${what} from the account server (${status})${detail ? `: ${detail}` : ''}.`;
}

/** The `code` of a JSON error body, or undefined. */
function codeOf(body: string): unknown {
  try {
    return (JSON.parse(body) as { code?: unknown } | null)?.code;
  } catch {
    return undefined;
  }
}
