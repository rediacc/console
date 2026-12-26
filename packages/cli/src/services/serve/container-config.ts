/**
 * Container-tier config loading.
 *
 * The daemon tier reads an enrolled config off its own disk. The container tier
 * has no disk worth the name and no enrollment: it starts with nothing, and it
 * never holds a key that opens a whole config. The config comes down the wire,
 * encrypted, and a run opens only the slice of it its request carries.
 *
 * TWO SECRETS, TWO SOURCES, ON PURPOSE:
 *
 *   the config TOKEN , "may fetch the bytes". Minted by the account server for
 *                       the executor, against the executor's OWN credential.
 *   the slice KEYS   , "may open these leaves". Sealed by the USER beside each
 *                       request on a granted session, held for that request only.
 *
 * Neither half is sufficient. An executor holding a config token and no slice
 * has an opaque blob. That split is the whole reason this tier can be defended:
 * the container never holds a durable secret, and no key outlives its request.
 *
 * WHY THE EXECUTOR MINTS ITS OWN TOKEN rather than the client handing one over:
 * config tokens ROTATE on use (three uses, then exhausted). Two holders of one
 * chain race each other and the loser's copy dies. A browser could absorb that
 * and re-bootstrap silently, but the CLI could not, bootstrap-session is
 * 2FA-gated, so a CLI whose config token died would need a human at a browser to
 * get its own `vault` access back. Lending the executor the client's
 * token would break the client as a side effect of using --proxy. Separate,
 * independently-rotating tokens keep the two apart.
 */

import type { AiConfigs } from '@rediacc/shared/ai';
import type { RunSlice } from '@rediacc/shared/config-crypto';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { memoryPolicyHighWater } from '../config/policy-record.js';
import { deadlineFetch } from './account-fetch.js';
import type { AgentGrantSessions } from './agent-grant-session.js';
import { AuthError } from './auth.js';
import { ConfigChain, type ExecutorGrant } from './config-writeback.js';
import {
  NO_SESSION_MESSAGE,
  SessionError,
  type SessionPrincipal,
  SessionStore,
  SliceRequiredError,
} from './sessions.js';
import { openSlicedConfig, sharedConfigOf, sliceRecorderOf } from './sliced-config.js';

export interface ContainerConfigLoaderOptions {
  /** Account server base URL, e.g. https://eu.rediacc.cloud */
  accountUrl: string;
  /** The executor's own account token. Must carry proxy:exec. */
  executorToken: string;
  /** The store holding the granted sessions. */
  sessions: SessionStore;
  fetchImpl?: typeof fetch;
}

/**
 * Build the `loadConfig` the container tier injects into ServeDeps.
 *
 * The container tier holds no CEK (PLAN-config-modes D1), so this loader never
 * opens a whole config: it refuses a request that names no session, and one on
 * a sealed session that carries no slice (SliceRequiredError). A run reads its
 * config through `loadSlicedConfig`.
 */
export function createContainerConfigLoader(
  options: ContainerConfigLoaderOptions
): (principal: SessionPrincipal, configSessionId?: string) => Promise<RdcConfig> {
  return createContainerConfigLoaders(options).loadConfig;
}

/** The two loaders of the container tier: the session config, and a run's config slice. */
export interface ContainerConfigLoaders {
  loadConfig: (principal: SessionPrincipal, configSessionId?: string) => Promise<RdcConfig>;
  /**
   * The document of one run cut to its slice (sliced-config.ts, PLAN-config-unlock-security E12):
   * pulled with the session's chain, opened with the slice's leaf keys only, and bound to a write
   * recorder instead of a push. The session must be the principal's and still granted.
   */
  loadSlicedConfig: (
    principal: SessionPrincipal,
    configSessionId: string,
    slice: RunSlice
  ) => Promise<RdcConfig>;
}

/** Both container-tier loaders over one set of chains (see `createContainerConfigLoader`). */
export function createContainerConfigLoaders(
  options: ContainerConfigLoaderOptions
): ContainerConfigLoaders {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const { sessions, executorToken } = options;

  /** The cache key of what a session's grant names for one team (`grants` below). */
  const storeKey = (sessionId: string, teamId: string | null): string =>
    `${sessionId}\u0000${teamId ?? ''}`;
  /** `${userId}\0${teamId}` -> the one config-token chain this container holds for that user and team. */
  const chains = new Map<string, ConfigChain>();
  /** The newest version of each policy record this container opened: an older one is a replay. */
  const policyHighWater = memoryPolicyHighWater();

  /** Drop cached grants whose session has gone. Nothing outlives its session. */
  const pruneDeadSessions = (): void => {
    for (const key of grants.keys()) {
      const sessionId = key.slice(0, key.indexOf('\u0000'));
      try {
        sessions.principal(sessionId);
      } catch {
        grants.delete(key);
      }
    }
  };

  const chainFor = (principal: SessionPrincipal): ConfigChain => {
    const key = `${principal.userId}\u0000${principal.teamId ?? ''}`;
    let chain = chains.get(key);
    if (!chain) {
      chain = new ConfigChain({
        accountUrl: options.accountUrl,
        executorToken,
        userId: principal.userId,
        fetchImpl,
      });
      chains.set(key, chain);
    }
    return chain;
  };

  /** `${sessionId}\0${teamId}` -> what the session's grant names: the store, the target and the org config. */
  const grants = new Map<
    string,
    Promise<{
      storeId: string;
      target: { configId: string; teamId: string | null };
      orgConfigId: string | null;
    }>
  >();

  const grantFor = (principal: SessionPrincipal, sessionId: string) => {
    const key = storeKey(sessionId, principal.teamId);
    let grant = grants.get(key);
    if (!grant) {
      grant = chainFor(principal)
        .mint(sessionId)
        .then((minted) => ({
          storeId: minted.storeId,
          target: pickConfig(minted.configs, principal.teamId),
          orgConfigId: minted.configs.find((entry) => entry.teamId === null)?.configId ?? null,
        }));
      grants.set(key, grant);
      grant.catch(() => {
        if (grants.get(key) === grant) grants.delete(key);
      });
    }
    return grant;
  };

  const loadSlicedConfig = async (
    principal: SessionPrincipal,
    configSessionId: string,
    slice: RunSlice
  ): Promise<RdcConfig> => {
    pruneDeadSessions();
    // Ownership first, as for the session config: a session another user opened is unknown here.
    const sessionId = sessions.sessionForExec(principal, configSessionId);
    if (!sessions.isSealed(sessionId)) {
      throw new SessionError(
        'This session is not granted. Complete the key grant before running commands.'
      );
    }
    try {
      const grant = await grantFor(principal, sessionId);
      const recorder = await openSlicedConfig({
        chain: chainFor(principal),
        sessionId,
        target: { storeId: grant.storeId, ...grant.target },
        orgConfigId: grant.orgConfigId,
        policyHighWater,
        slice,
      });
      return recorder.config;
    } catch (error) {
      // The account no longer grants this session (its grant lapsed or its grantor was revoked): it is closed with its cached grant, and the coded 404 sends the client to grant a new session.
      if (error instanceof SessionError && error.code) {
        sessions.close(sessionId);
        pruneDeadSessions();
      }
      throw error;
    }
  };

  /**
   * The executor holds no CEK (PLAN-config-modes D1): a session is granted only through a sealed
   * channel, so the whole config never opens here. A request that reads the config carries its
   * slice (`loadSlicedConfig`); one that does not is refused, naming the fix.
   */
  const refuseWholeConfig = (principal: SessionPrincipal, configSessionId?: string): never => {
    pruneDeadSessions();
    if (!configSessionId) throw new SessionError(NO_SESSION_MESSAGE);
    // Ownership first: a session another user opened is unknown here, with the store's own message.
    const sessionId = sessions.sessionForExec(principal, configSessionId);
    if (sessions.isSealed(sessionId)) throw new SliceRequiredError();
    throw new SessionError(
      'This session is not granted. Complete the key grant before running commands.'
    );
  };
  const loadConfig = (principal: SessionPrincipal, configSessionId?: string): Promise<RdcConfig> =>
    new Promise<RdcConfig>(() => refuseWholeConfig(principal, configSessionId));
  return { loadConfig, loadSlicedConfig };
}

/**
 * Route an agent-grant principal to its own grant session instead of the user-keyed `loadConfig`
 * (PLAN-rmcp-agent-grants.md Design 4). The principal of a grant (`agentGrantId` set) names a session of
 * `agentSessions`, which holds the one config the grant opens; every other principal goes to `userLoader`.
 * A grant principal never reaches the user-keyed loader, even when the grant sessions are absent: it is
 * refused, because that loader would look up the grant's synthetic user and say nothing useful.
 */
export function routeAgentPrincipals(
  userLoader: (principal: SessionPrincipal, configSessionId?: string) => Promise<RdcConfig>,
  agentSessions: AgentGrantSessions | undefined
): (principal: SessionPrincipal, configSessionId?: string) => Promise<RdcConfig> {
  return async (principal, configSessionId) => {
    if (!principal.agentGrantId) return await userLoader(principal, configSessionId);
    if (!agentSessions) throw new SessionError('This executor does not serve agent grants.');
    return agentSessions.currentConfig(principal);
  };
}

/**
 * The AI profile sources of a chat, team over shared (D3 of PLAN-console-ai-providers): the config
 * the request runs against, and the org's shared config beside it, opened through the same loader
 * under the same session. A principal with no team runs against the shared config already, and an
 * agent grant's principal has only its grant's config, so both get the one source. A team with no
 * config of its own falls back to the shared one in `pickConfig`, which makes both sources the same
 * document and changes nothing. A shared config that cannot be opened fails the request, as the
 * team config would: a profile is never resolved against half of what the store holds.
 */
export function teamOverSharedAiConfigs(
  loadConfig: (principal: SessionPrincipal, configSessionId?: string) => Promise<RdcConfig>
): (
  principal: SessionPrincipal,
  config: RdcConfig,
  configSessionId?: string
) => Promise<AiConfigs> {
  return async (principal, config, configSessionId) => {
    if (principal.agentGrantId || !principal.teamId) return { team: config.ai };
    const sliced = slicedAiSources(config);
    if (sliced) return sliced;
    const shared = await loadConfig({ ...principal, teamId: null }, configSessionId);
    return { team: config.ai, shared: shared.ai };
  };
}

/**
 * The AI profile sources of a turn on a slice, or undefined for a turn on no slice: the shared
 * profiles come from the shared slice sealed beside it, and a slice of the shared config itself (a
 * team with no config of its own) is both sources. A team slice with no shared slice is refused.
 */
function slicedAiSources(config: RdcConfig): AiConfigs | undefined {
  const sliced = sliceRecorderOf(config);
  if (!sliced) return undefined;
  const shared = sharedConfigOf(config) ?? (sliced.target.teamId === null ? config : undefined);
  if (!shared) {
    throw new SliceRequiredError(
      "This AI turn runs on a team config's slice and carries no slice of the shared config, whose AI profiles it reads. Send the turn again from an unlocked console."
    );
  }
  return { team: config.ai, shared: shared.ai };
}

export interface ExecutorGrantRecorderOptions {
  /** Account server base URL, e.g. https://eu.rediacc.cloud */
  accountUrl: string;
  /** The executor's own account token. Must carry proxy:exec. */
  executorToken: string;
  fetchImpl?: typeof fetch;
}

/**
 * Build the `recordGrant` the container tier injects into ServeDeps.
 *
 * The account server mints a config token for a user only under a session that
 * user granted (PLAN-backup-program S7). The proof is the user's own bearer at
 * the moment it completes the CEK grant leg: the executor presents it (the same
 * token it just introspected) next to its own credential, and the server
 * records {session, executor token, grantor} for one idle window. Without that
 * record an admin-created executor could mint a config token for any member.
 */
export function createExecutorGrantRecorder(
  options: ExecutorGrantRecorderOptions
): (sessionId: string, bearerToken: string) => Promise<void> {
  const accountUrl = options.accountUrl.replace(/\/+$/, '');
  const doFetch = deadlineFetch(options.fetchImpl ?? globalThis.fetch);

  return async function recordGrant(sessionId: string, bearerToken: string): Promise<void> {
    const response = await doFetch(`${accountUrl}/account/api/v1/configs/executor-grant`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${options.executorToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ sessionId, token: bearerToken }),
    });
    if (!response.ok) {
      const message = await describe(response, 'could not record the key grant');
      // Only a refusal is a 401/403; an unavailable account server (5xx, 429) surfaces as a server fault, not as a refused grant.
      if (response.status === 401 || response.status === 403) {
        throw new AuthError(message, response.status);
      }
      throw new Error(message);
    }
  };
}

/**
 * The config a principal's commands run against.
 *
 * Prefer the one scoped to their team; fall back to the org-wide (team-less)
 * config. A store with neither is a misconfiguration, and saying so beats
 * running commands against an arbitrary tenant's config.
 */
function pickConfig(
  configs: ExecutorGrant['configs'],
  teamId: string | null
): { configId: string; teamId: string | null } {
  const forTeam = teamId ? configs.find((entry) => entry.teamId === teamId) : undefined;
  const shared = configs.find((entry) => entry.teamId === null);
  const chosen = forTeam ?? shared;

  if (!chosen) {
    throw new SessionError(
      teamId
        ? `Config storage holds no config for team "${teamId}" and no shared config to fall back to.`
        : 'Config storage holds no shared config for this organization.'
    );
  }
  return { configId: chosen.configId, teamId: chosen.teamId };
}

async function describe(response: Response, what: string): Promise<string> {
  const body = await response.text().catch(() => '');
  const detail = body.slice(0, 200);
  return `The executor ${what} from the account server (${response.status})${detail ? `: ${detail}` : ''}.`;
}
