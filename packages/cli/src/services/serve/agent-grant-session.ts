/**
 * The executor's agent-grant sessions (agent/plans/PLAN-rmcp-agent-grants.md Design 4).
 *
 * One session per GRANT, never per user: two grants of one user hold two sessions with two configs, so a
 * call under the team-B grant can never run against team A's config (the cross-team regression the
 * user-keyed sessions of sessions.ts cannot rule out).
 *
 * The agent secret `S` arrives with every call (the MCP Worker passes it through the Durable Object) and is
 * used for exactly two things inside one call: proving it is the grant's secret, and, when the session is
 * missing, opening it. It is never stored, never logged and never part of an error message. What a session
 * holds is what the account server's `POST /configs/agent-session` answered, with `S` already spent:
 *
 *   - the grant's SLICE (PLAN-config-unlock-security E10): the leaf keys of the leaves the grant's scope covers,
 *     the version they were cut from, and the policy keys of its records, unwrapped with `S` alone. Never the org
 *     CEK (D56) and never the config's content key, so the session opens those leaves and nothing else;
 *   - the rotating config-token chain the answer carried (`X-Config-Token`), which fetches that one config;
 *   - the SHA-256 of the auth tag, so a later call is checked against the grant without keeping `S`;
 *   - the grant's scope and overrides, and its expiry.
 *
 * The decrypted config is cached under `(grantId, configVersion)`. Every call reads the grant's config by
 * its id (`GET /configs/:id`, the one config the account's agent scope admits: the listing is refused to an
 * agent chain with 403 `agent_config_scope`) and decrypts it only when its version is not the cached one.
 * After a container sleep the store is empty and the next call rebuilds the session from its `S`, one
 * `agent-session` call.
 *
 * A REFUSED open (the account's one indistinguishable 403) drops the session: a grant the account will not
 * serve is not held. An unavailable account server is not a refusal, it throws {@link AgentSessionUnavailable}
 * and the session is kept.
 *
 * NO PUSH. The session holds leaf keys, which could never seal a push. Each call is handed its own copy of the
 * document with a write-intent recorder bound (sliced-config.ts `SliceIntentRecorder`): a write applies to that
 * copy only, and the call's net change leaves as write intents beside its result (`configIntents`), for a browser
 * holding the key to check, apply and push.
 *
 * POLICY. The agent is judged as its person, narrowed by the grant (operator ruling ASKED:2026-11-25T19:55Z).
 * The principal carries the grant user's real org role, email and team slug from the `agent-session` answer,
 * and `authorize` makes it an agent through the grant's overrides. The policy is read from the records, as
 * the user-keyed loader reads it (config-writeback.ts): the org-level config's record as the ceiling, the
 * grant config's own record narrowing it. The grant holds no CEK, so each record opens under the policy key
 * its slice carries for that one pointer (imported at open into non-extractable keys): the grant config's
 * and the org-level config's, and no other. The slice's org-level pointer is also how a team grant learns
 * which config is its ceiling, since its chain may not list the store. A grant whose slice carries no policy key for its own config is
 * refused (clean break), and a record whose pointer the grant holds no key for refuses the grant too, since
 * nothing about it could be judged. The effective policy is bound to every document the
 * session pulls, so the authorizer reads the records' verdict and never a `policy` field in the document.
 */

import type { StepKey } from '@rediacc/shared/advisory';
import type {
  EncryptedConfigPayload,
  RunSlicePolicyKey,
  RunSliceStepKey,
} from '@rediacc/shared/config-crypto';
import {
  deriveAuthTag,
  ENVELOPE_VERSION,
  fromBase64,
  hashAuthTag,
  importAesKey,
  importRunSlicePolicyKey,
  type PolicyKey,
  parseAgentIntentKey,
  selectiveDecryptSlice,
  unwrapSliceForAgentGrant,
} from '@rediacc/shared/config-crypto';
import { fullConfigToRdcConfig } from '@rediacc/shared/config-crypto/rotation';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import {
  loadEffectivePolicy,
  memoryPolicyHighWater,
  type PolicyHighWater,
  type PolicyPointer,
  parsePolicyRecordField,
} from '../config/policy-record.js';
import { deadlineFetch, describeFetchError } from './account-fetch.js';
import {
  type AgentGrantHandle,
  type AgentGrantSessionsOptions,
  AgentSessionRefused,
  AgentSessionUnavailable,
  type OpenedDocument,
  type SessionRecord,
} from './agent-grant-session-types.js';
import {
  type AgentSessionAnswer,
  documentKey,
  overridesOf,
  parseSecret,
  pointerKey,
  principalOf,
  tokenLapsed,
} from './agent-grant-wire.js';
import { SessionError, type SessionPrincipal } from './sessions.js';
import { SliceIntentRecorder } from './sliced-config.js';

export {
  type AgentGrantHandle,
  type AgentGrantScopeAnswer,
  type AgentGrantSessionsOptions,
  AgentSessionRefused,
  AgentSessionUnavailable,
} from './agent-grant-session-types.js';

const API = '/account/api/v1';

/** How long a pushed revocation is remembered: the longest grant lifetime (D54, 30 days). */
const REVOKED_MEMORY_MS = 30 * 24 * 60 * 60 * 1000;

const ORG_ROLES = new Set<SessionPrincipal['orgRole']>(['owner', 'admin', 'member']);

/** ` <code>` of an account error body that carries one, else empty: the reason a refusal names. */
function codeOf(body: Record<string, unknown>): string {
  return typeof body.code === 'string' && body.code ? ` ${body.code}` : '';
}

/**
 * The `agent-session` answer with the ceiling the account recorded for a team grant: the org-level config whose
 * policy record bounds it (null for an org-level grant, or a team grant that recorded none).
 */
type OpenAnswer = AgentSessionAnswer & { ceilingConfigId: string | null };

/**
 * Whether a team grant's recorded ceiling is the org-level pointer its slice carries a policy key for. The account
 * admits the ceiling's policy record to the grant's chain and the slice opens it; a grant whose two disagree, or
 * that names no ceiling, could not be judged, so it is refused.
 */
function ceilingMatches(answer: OpenAnswer, policy: RunSlicePolicyKey[]): boolean {
  if (answer.teamId === null) return true;
  const slicePointer = policy.find((entry) => (entry.teamId ?? null) === null)?.configId ?? null;
  return answer.ceilingConfigId !== null && answer.ceilingConfigId === slicePointer;
}

/** The step key a grant's slice carries, with its raw bytes. */
function stepKeyOf(carried: RunSliceStepKey | undefined): StepKey | undefined {
  if (!carried) return undefined;
  const { configId, configKeyVersion, key } = carried;
  return { configId, configKeyVersion, key: fromBase64(key) };
}

/**
 * The executor's grant sessions, one per grant id. RAM only; nothing here is written anywhere.
 */
export class AgentGrantSessions {
  private readonly sessions = new Map<string, SessionRecord>();
  /**
   * Opens in flight, so concurrent first calls of one grant share one `agent-session` call. Each carries the
   * hash of the auth tag it was started with: only a call whose secret derives the same tag joins it.
   */
  private readonly opening = new Map<
    string,
    { authTagHash: string; record: Promise<SessionRecord> }
  >();
  /**
   * Grants revoked by a push (box AG-S5), grant id -> when the entry may go. A revoked grant is refused
   * here without asking the account, and an open still in flight when the push arrives cannot bring the
   * session back. An entry outlives the longest grant (30 days), so it is never needed after that.
   */
  private readonly revoked = new Map<string, number>();
  /**
   * The org-level config a team grant's ceiling is read from, by session record: the one org-level pointer its
   * slice carries a policy key for (null when it carries none, or for an org-level grant).
   */
  private readonly orgConfigIds = new WeakMap<SessionRecord, string | null>();
  /** The config each call's principal object was handed, by identity (see `acquire`). */
  private readonly callConfigs = new WeakMap<SessionPrincipal, RdcConfig>();
  private readonly accountUrl: string;
  private readonly fetch: typeof fetch;
  private readonly now: () => number;
  private readonly policyHighWater: PolicyHighWater;

  constructor(private readonly options: AgentGrantSessionsOptions) {
    this.accountUrl = options.accountUrl.replace(/\/+$/, '');
    this.fetch = deadlineFetch(options.fetchImpl ?? globalThis.fetch);
    this.now = options.now ?? Date.now;
    this.policyHighWater = options.policyHighWater ?? memoryPolicyHighWater();
  }

  /** The org the sessions' principals carry. */
  get orgId(): string {
    return this.options.orgId;
  }

  /** Grants holding a session now (tests and the revoke push read it). */
  get size(): number {
    return this.sessions.size;
  }

  /** Whether a session is held for `grantId`. */
  has(grantId: string): boolean {
    return this.sessions.has(grantId);
  }

  /** Drop a grant's session and every config decrypted under it (a refusal, an expiry). */
  drop(grantId: string): void {
    this.sessions.delete(grantId);
  }

  /**
   * A pushed revocation (box AG-S5, Design 5): drop the session and its cached config, and refuse the grant
   * from now on without an account call. A call already holding the session record finishes with it; the
   * next `acquire` is refused. Returns whether a session was held.
   */
  revoke(grantId: string): boolean {
    const now = this.now();
    for (const [id, until] of this.revoked) if (until <= now) this.revoked.delete(id);
    this.revoked.set(grantId, now + REVOKED_MEMORY_MS);
    const held = this.sessions.has(grantId);
    this.drop(grantId);
    return held;
  }

  private isRevoked(grantId: string): boolean {
    const until = this.revoked.get(grantId);
    if (until === undefined) return false;
    if (until > this.now()) return true;
    this.revoked.delete(grantId);
    return false;
  }

  /**
   * What sealing a call's write intents needs of a live grant session (agent-grant-intents.ts): its config binding,
   * the slice's base version and its intent key (undefined for a grant whose slice carries none). Undefined for a
   * grant with no live session.
   */
  intentContext(grantId: string):
    | {
        storeId: string;
        configId: string;
        teamId: string | null;
        configKeyVersion: number;
        baseVersion: number;
        intentKey: Uint8Array | undefined;
      }
    | undefined {
    const record = this.sessions.get(grantId);
    if (!record) return undefined;
    const { storeId, configId, teamId, configKeyVersion, baseVersion, intentKey } = record;
    return { storeId, configId, teamId, configKeyVersion, baseVersion, intentKey };
  }

  /** The step key of a live grant session, for a command its person is asked to approve; undefined when its slice carries none. */
  stepKey(grantId: string): StepKey | undefined {
    return this.sessions.get(grantId)?.stepKey;
  }

  /** The account server base URL and executor token the grant sessions call with. */
  accountClient(): { accountUrl: string; executorToken: string; fetch: typeof fetch } {
    return {
      accountUrl: this.accountUrl,
      executorToken: this.options.executorToken,
      fetch: this.fetch,
    };
  }

  /**
   * The session of `grantId` for one call, opened or rebuilt from `secret` when none is held, with its
   * config brought to the store's current version.
   *
   * @throws AgentSessionRefused when `secret` is not the grant's, or the account will not open the grant.
   * @throws AgentSessionUnavailable when the account server could not answer.
   */
  async acquire(grantId: string, secret: string): Promise<AgentGrantHandle> {
    const bytes = parseSecret(secret);
    if (!bytes || this.isRevoked(grantId)) throw new AgentSessionRefused();
    try {
      const authTagHash = await hashAuthTag(await deriveAuthTag(bytes));
      const record = await this.recordFor(grantId, bytes, authTagHash);
      const opened = await this.settled(record, bytes);
      // Each call writes to its own copy, so its intents never carry another call's change.
      const config = new SliceIntentRecorder(
        structuredClone(opened.config),
        { storeId: record.storeId, configId: record.configId, teamId: record.teamId },
        record.baseVersion,
        opened.effective
      ).config;
      record.live = config;
      // The call's own principal object keys its own copy, so a second acquire on the same grant
      // between this call's acquire and its loader read cannot hand it the other call's document.
      const principal = { ...record.principal };
      this.callConfigs.set(principal, config);
      return {
        grantId,
        principal,
        scope: record.scope,
        overrides: record.overrides,
        config,
      };
    } finally {
      bytes.fill(0);
    }
  }

  /**
   * The config a grant's session holds right now, for the loader (`routeAgentPrincipals`): the document
   * `acquire` settled for the call in flight. No secret is involved; a session that is gone is an error.
   */
  currentConfig(principal: SessionPrincipal): RdcConfig {
    const record = principal.agentGrantId ? this.sessions.get(principal.agentGrantId) : undefined;
    const held = this.callConfigs.get(principal) ?? record?.live;
    if (!record || !held || this.now() >= record.expiresAtMs) {
      throw new SessionError(
        'This agent grant has no open session. Open it again with its secret.'
      );
    }
    return held;
  }

  /**
   * The unexpired record held for `grantId` when `authTagHash` is its tag; undefined when none is held (an
   * expired one is dropped first).
   *
   * @throws AgentSessionRefused when a record is held under another tag.
   */
  private heldFor(grantId: string, authTagHash: string): SessionRecord | undefined {
    const held = this.sessions.get(grantId);
    if (!held) return undefined;
    if (this.now() >= held.expiresAtMs) {
      this.drop(grantId);
      return undefined;
    }
    if (held.authTagHash !== authTagHash) throw new AgentSessionRefused();
    return held;
  }

  /**
   * The record of `grantId`, checked against `secret`'s tag, or a fresh open when none is held.
   *
   * A call joins an open in flight only when its tag matches the one that open was started with. Any other
   * call waits for that open to settle and is then judged against what it left: refused by the held
   * record's tag when the open succeeded, or opening on its own when it failed. It never starts a second
   * `agent-session` call beside the first, so a wrong secret can neither share the session nor, through the
   * account's refusal, drop the session the right secret is opening.
   */
  private async recordFor(
    grantId: string,
    secret: Uint8Array,
    authTagHash: string
  ): Promise<SessionRecord> {
    for (;;) {
      const held = this.heldFor(grantId, authTagHash);
      if (held) return held;
      const pending = this.opening.get(grantId);
      if (!pending) break;
      if (pending.authTagHash === authTagHash) return await pending.record;
      await pending.record.catch(() => undefined);
    }
    const opened = this.open(grantId, secret, authTagHash);
    this.opening.set(grantId, { authTagHash, record: opened });
    try {
      return await opened;
    } finally {
      this.opening.delete(grantId);
    }
  }

  /** One `agent-session` call, and the session it answers. */
  private async open(
    grantId: string,
    secret: Uint8Array,
    authTagHash: string
  ): Promise<SessionRecord> {
    const answer = await this.agentSession(grantId, await deriveAuthTag(secret));
    let grantSlice: Awaited<ReturnType<typeof unwrapSliceForAgentGrant>>;
    try {
      grantSlice = await unwrapSliceForAgentGrant(answer.wrappedSlice, secret, {
        grantId,
        storeId: answer.storeId,
        configId: answer.configId,
        teamId: answer.teamId,
        configKeyVersion: answer.configKeyVersion,
        cekGeneration: answer.cekGeneration,
      });
    } catch {
      // A wrap that does not open under this grant's slot key is a grant the executor cannot serve: refused, and not held.
      throw new AgentSessionRefused();
    }
    if (!ceilingMatches(answer, grantSlice.policy)) {
      throw new AgentSessionRefused(
        "This agent grant's org-level ceiling does not match the config its slice carries a policy key for. Create the grant again."
      );
    }
    const policyKeys = await this.importPolicyKeys(answer, grantSlice.policy);
    const record: SessionRecord = {
      grantId,
      authTagHash,
      storeId: answer.storeId,
      configId: answer.configId,
      teamId: answer.teamId,
      slice: grantSlice.slice,
      baseVersion: grantSlice.baseVersion,
      configKeyVersion: answer.configKeyVersion,
      intentKey:
        grantSlice.intentKey === undefined ? undefined : parseAgentIntentKey(grantSlice.intentKey),
      stepKey: stepKeyOf(grantSlice.stepKey),
      token: answer.configToken,
      expiresAtMs: Date.parse(answer.expiresAt),
      overrides: overridesOf(answer.overrides),
      scope: answer.scope,
      principal: principalOf(this.options.orgId, grantId, answer),
      policyKeys,
      documents: new Map(),
      live: undefined,
      current: undefined,
      tail: Promise.resolve(),
    };
    this.orgConfigIds.set(
      record,
      answer.teamId === null
        ? null
        : (grantSlice.policy.find((entry) => (entry.teamId ?? null) === null)?.configId ?? null)
    );
    // A revocation pushed while this open was in flight wins: the session is never held.
    if (this.isRevoked(grantId)) throw new AgentSessionRefused();
    this.sessions.set(grantId, record);
    return record;
  }

  /**
   * The grant's policy keys, as its slice carries them, each for its own pointer. A grant with no key for its own
   * config is refused (clean break: no grant is served without the policy its person is judged by).
   */
  private async importPolicyKeys(
    answer: AgentSessionAnswer,
    policy: RunSlicePolicyKey[]
  ): Promise<Map<string, PolicyKey>> {
    const own = pointerKey(answer.configId, answer.teamId);
    if (!policy.some((entry) => pointerKey(entry.configId, entry.teamId) === own)) {
      throw new AgentSessionRefused(
        'This agent grant carries no policy key for its config, so its policy cannot be read. Create the grant again.'
      );
    }
    const keys = new Map<string, PolicyKey>();
    for (const entry of policy) {
      try {
        keys.set(pointerKey(entry.configId, entry.teamId), await importRunSlicePolicyKey(entry));
      } catch {
        // A policy key that does not unwrap is a grant the executor cannot serve: refused, never a raw error.
        throw new AgentSessionRefused();
      }
    }
    return keys;
  }

  /** `POST /configs/agent-session` under the executor's bearer. A refusal drops any session held for the grant. */
  private async agentSession(grantId: string, authTag: string): Promise<OpenAnswer> {
    let response: Response;
    try {
      response = await this.fetch(`${this.accountUrl}${API}/configs/agent-session`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${this.options.executorToken}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ grantId, authTag }),
      });
    } catch (error) {
      throw new AgentSessionUnavailable(
        `The executor could not reach the account server to open the grant: ${describeFetchError(error)}.`
      );
    }
    if (response.status === 403) {
      this.drop(grantId);
      throw new AgentSessionRefused();
    }
    if (!response.ok) {
      throw new AgentSessionUnavailable(
        `The account server answered ${response.status} to the grant's session request.`
      );
    }
    const body = (await response.json().catch(() => null)) as
      | (AgentSessionAnswer & { ceilingConfigId?: unknown })
      | null;
    if (
      !body ||
      (body.ceilingConfigId !== undefined &&
        body.ceilingConfigId !== null &&
        typeof body.ceilingConfigId !== 'string') ||
      typeof body.wrappedSlice !== 'string' ||
      typeof body.configToken !== 'string' ||
      typeof body.configId !== 'string' ||
      Number.isNaN(Date.parse(body.expiresAt)) ||
      !ORG_ROLES.has(body.orgRole) ||
      typeof body.userEmail !== 'string' ||
      (body.teamSlug !== null && typeof body.teamSlug !== 'string')
    ) {
      throw new AgentSessionUnavailable('The account server answered a malformed grant session.');
    }
    return {
      ...body,
      ceilingConfigId: (body.ceilingConfigId as string | null | undefined) ?? null,
    };
  }

  /** The record's config at the store's current version, serialized with every other request of the session. */
  private settled(record: SessionRecord, secret: Uint8Array): Promise<OpenedDocument> {
    const run = record.tail.then(() => this.revalidate(record, secret));
    record.tail = run.catch(() => undefined);
    return run;
  }

  /**
   * The grant's config at the store's current version: one `GET /configs/:id` read on every request, the only
   * config route the account's agent scope admits (private/account/src/middleware/config-token.ts
   * `enforceAgentScope`), decrypted only when its version is not the one cached.
   */
  private async revalidate(record: SessionRecord, secret: Uint8Array): Promise<OpenedDocument> {
    const orgConfigId = this.orgConfigIds.get(record) ?? null;
    // A team grant's policy has the org-level record as its ceiling: a grant whose slice names none cannot be judged, so it is refused rather than served without the ceiling.
    if (record.teamId !== null && orgConfigId === null) {
      this.drop(record.grantId);
      throw new AgentSessionRefused(
        'This agent grant is on a team, and its slice names no org-level config whose policy applies to it.'
      );
    }
    const query = record.teamId ? `?teamId=${encodeURIComponent(record.teamId)}` : '';
    const route = `/configs/${encodeURIComponent(record.configId)}`;
    const answer = await this.storeRequest(record, secret, `${API}${route}${query}`);
    if (answer.status === 404) {
      // The grant's one config is gone from the store: nothing is served from a copy that cannot be checked.
      this.drop(record.grantId);
      throw new AgentSessionRefused();
    }
    if (answer.status >= 400) {
      throw new AgentSessionUnavailable(
        `The config store refused the version check (GET ${route} answered ${answer.status}${codeOf(answer.body)}).`
      );
    }
    const envelope = answer.body.envelope as { version?: unknown } | undefined;
    const version = envelope?.version;
    if (typeof version !== 'number') {
      throw new AgentSessionUnavailable('The config store answered a config with no version.');
    }
    const key = documentKey(record.grantId, version);
    const cached = record.documents.get(key);
    if (cached) return this.seat(record, version, key, cached);
    return this.seat(
      record,
      version,
      key,
      await this.opened(record, secret, answer.body, orgConfigId)
    );
  }

  /** Make `config` the session's current document, evicting the one it replaces. */
  private seat(
    record: SessionRecord,
    version: number,
    key: string,
    opened: OpenedDocument
  ): OpenedDocument {
    if (record.current && record.current.key !== key) record.documents.delete(record.current.key);
    record.documents.set(key, opened);
    record.current = { version, key };
    return opened;
  }

  /** The pulled config opened under the grant's slice, with the effective policy of its records. */
  private async opened(
    record: SessionRecord,
    secret: Uint8Array,
    body: Record<string, unknown>,
    orgConfigId: string | null
  ): Promise<OpenedDocument> {
    const pulled = body as unknown as {
      configData: string;
      sdk_derived: string;
      envelope: EncryptedConfigPayload['envelope'];
      hmac: string | null;
      policy?: unknown;
    };
    const payload: EncryptedConfigPayload = {
      envelope: pulled.envelope,
      encryptedBlob: pulled.configData,
      hmac: pulled.hmac,
    };
    const decrypted = await selectiveDecryptSlice(
      payload,
      record.slice,
      await importAesKey(fromBase64(pulled.sdk_derived)),
      { storeId: record.storeId, configId: record.configId, teamId: record.teamId }
    ).catch(() => {
      throw new AgentSessionUnavailable(
        'The pulled config did not open under this grant: it was not sealed for it.'
      );
    });
    const effective = await this.effectivePolicy(record, secret, orgConfigId, pulled.policy);
    const config: RdcConfig = {
      ...fullConfigToRdcConfig(decrypted),
      version: pulled.envelope.version,
    };
    return { config, effective };
  }

  /**
   * The effective policy of the grant's config, from the records only: the one that rode with the pull and
   * the org-level config's, each opened under the policy key the grant holds for its pointer.
   */
  private async effectivePolicy(
    record: SessionRecord,
    secret: Uint8Array,
    orgConfigId: string | null,
    pulledPolicy: unknown
  ): Promise<EffectivePolicy> {
    const keyFor = (pointer: PolicyPointer): Promise<PolicyKey> => {
      const key = record.policyKeys.get(pointerKey(pointer.configId, pointer.teamId));
      if (key) return Promise.resolve(key);
      // A record the grant cannot open would leave its rules unread: the grant cannot be judged, so it is not served.
      this.drop(record.grantId);
      return Promise.reject(
        new AgentSessionRefused(
          `This agent grant holds no policy key for config ${pointer.configId}, whose policy applies to it. Create the grant again.`
        )
      );
    };
    try {
      return await loadEffectivePolicy({
        storeId: record.storeId,
        config: { configId: record.configId, teamId: record.teamId },
        ...(pulledPolicy === undefined ? {} : { pulled: parsePolicyRecordField(pulledPolicy) }),
        orgConfigId,
        fetchRecord: (configId, teamId) => this.fetchPolicyRecord(record, secret, configId, teamId),
        key: keyFor,
        highWater: this.policyHighWater,
      });
    } catch (error) {
      if (error instanceof AgentSessionRefused || error instanceof AgentSessionUnavailable) {
        throw error;
      }
      throw new AgentSessionUnavailable(
        `The grant's policy could not be read: ${(error as Error).message}`
      );
    }
  }

  /** `GET /configs/:id/policy` on the grant's chain: the record, or null when none is saved for that config. */
  private async fetchPolicyRecord(
    record: SessionRecord,
    secret: Uint8Array,
    configId: string,
    teamId: string | null
  ) {
    const query = teamId ? `?teamId=${encodeURIComponent(teamId)}` : '';
    const route = `/configs/${encodeURIComponent(configId)}/policy`;
    const answer = await this.storeRequest(record, secret, `${API}${route}${query}`);
    // A config that is gone, or one the grant's chain may not read, leaves a policy that applies to the grant unread:
    // the grant cannot be judged, so it is refused and not held.
    if (
      answer.status === 404 ||
      (answer.status === 403 && answer.body.code === 'agent_config_scope')
    ) {
      this.drop(record.grantId);
      throw new AgentSessionRefused(
        `This agent grant cannot read a policy that applies to it (GET ${route} answered ${answer.status}${codeOf(answer.body)}). Create the grant again.`
      );
    }
    if (answer.status >= 400) {
      throw new AgentSessionUnavailable(
        `The config store refused the policy record read (GET ${route} answered ${answer.status}${codeOf(answer.body)}).`
      );
    }
    return parsePolicyRecordField(answer.body.policy);
  }

  /**
   * One config-store request on the session's chain: the newest token, the token the store rotates to kept
   * (an error body carries it too), and one fresh `agent-session` open when the token was spent or expired.
   */
  private async storeRequest(
    record: SessionRecord,
    secret: Uint8Array,
    path: string
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    const first = await this.send(record, path);
    if (!tokenLapsed(first)) return first;
    const fresh = await this.agentSession(record.grantId, await deriveAuthTag(secret));
    record.token = fresh.configToken;
    const second = await this.send(record, path);
    if (tokenLapsed(second)) {
      throw new AgentSessionUnavailable('The grant chain was refused again after a fresh open.');
    }
    return second;
  }

  private async send(
    record: SessionRecord,
    path: string
  ): Promise<{ status: number; body: Record<string, unknown> }> {
    let response: Response;
    try {
      response = await this.fetch(`${this.accountUrl}${path}`, {
        method: 'GET',
        headers: { 'X-Config-Token': record.token, 'x-config-envelope': String(ENVELOPE_VERSION) },
      });
    } catch (error) {
      throw new AgentSessionUnavailable(
        `The executor could not reach the config store: ${describeFetchError(error)}.`
      );
    }
    const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    // The store rotated the token before it answered, error or not: the old one is spent.
    if (typeof body.newServerToken === 'string') record.token = body.newServerToken;
    return { status: response.status, body };
  }
}
