/**
 * Agent-grant sessions (agent/plans/PLAN-rmcp-agent-grants.md box AG-X, Design 4): one session per grant, rebuilt from the
 * secret after a sleep, with the secret never held. The account server is a fake with real ciphertext (agent-grant-harness.ts).
 */

import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { deriveAuthTag } from '@rediacc/shared/config-crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { configLoading } from '../../../commands/serve.js';
import { boundEffectivePolicy } from '../../config/policy-record.js';
import {
  AgentGrantSessions,
  AgentSessionRefused,
  AgentSessionUnavailable,
} from '../agent-grant-session.js';
import { AuthError, resolveExecutorOrgId } from '../auth.js';
import { routeAgentPrincipals } from '../container-config.js';
import { serveCrypto } from '../crypto.js';
import type { ServeDeps } from '../deps.js';
import { createServeApp } from '../server.js';
import { SessionError, SessionStore } from '../sessions.js';
import {
  configOf,
  EXECUTOR_TOKEN,
  type FakeAccount,
  fakeAccount,
  makeGrant,
  OPEN_POLICY,
  ORG_CONFIG_ID,
  ORG_ID,
} from './agent-grant-harness.js';

afterEach(() => {
  vi.restoreAllMocks();
});

async function world() {
  // Two grants of ONE user, each on its own team's config.
  const a = await makeGrant({
    grantId: 'g_team_a',
    teamId: 'team-a',
    configId: 'cfg-a',
    machine: 'machine-a',
  });
  const b = await makeGrant({
    grantId: 'g_team_b',
    teamId: 'team-b',
    configId: 'cfg-b',
    machine: 'machine-b',
  });
  const account = fakeAccount([a, b]);
  const sessions = new AgentGrantSessions({
    accountUrl: 'https://account.test',
    executorToken: EXECUTOR_TOKEN,
    orgId: ORG_ID,
    fetchImpl: account.fetch,
  });
  return { a, b, account, sessions };
}

const machinesOf = (config: { resources?: { machines?: Record<string, unknown> } }) =>
  Object.keys(config.resources?.machines ?? {});

const principalOf = (agentGrantId: string) => ({
  orgId: ORG_ID,
  teamId: null,
  userId: 'u',
  userEmail: 'e',
  orgRole: 'member' as const,
  agentGrantId,
});

/**
 * Holds every agent-session answer until `release`, and counts the calls that reached the session lookup, so a race
 * test releases the open only once the second call is truly waiting on (or joining) it.
 */
function holdOpens(account: FakeAccount, sessions: AgentGrantSessions) {
  let release = () => {};
  account.holdOpens = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reached = 0;
  const target = sessions as unknown as {
    recordFor: (...args: unknown[]) => Promise<unknown>;
  };
  const original = target.recordFor.bind(sessions);
  vi.spyOn(target, 'recordFor').mockImplementation((...args: unknown[]) => {
    reached += 1;
    return original(...args);
  });
  const reachedRecord = (count: number) => vi.waitFor(() => expect(reached).toBe(count));
  return { release, reachedRecord };
}

describe('agent grant sessions', () => {
  it('hands each call of one grant its own config to the loader, whatever acquired after it', async () => {
    const { a, sessions } = await world();
    const first = await sessions.acquire(a.grantId, a.secret);
    const second = await sessions.acquire(a.grantId, a.secret);
    expect(first.principal).not.toBe(second.principal);
    expect(sessions.currentConfig(first.principal)).toBe(first.config);
    expect(sessions.currentConfig(second.principal)).toBe(second.config);
    expect(first.config).not.toBe(second.config);
  });

  it('holds two sessions with two configs for two grants of one user (the cross-team regression)', async () => {
    const { a, b, sessions } = await world();

    const first = await sessions.acquire(a.grantId, a.secret);
    const second = await sessions.acquire(b.grantId, b.secret);

    expect(sessions.size).toBe(2);
    expect(machinesOf(first.config)).toEqual(['machine-a']);
    expect(machinesOf(second.config)).toEqual(['machine-b']);
    expect(first.config.credentials?.ssh?.privateKey).toBe('KEY-cfg-a');
    expect(second.config.credentials?.ssh?.privateKey).toBe('KEY-cfg-b');
    // The loader's routing hands each principal its OWN grant's config.
    expect(machinesOf(sessions.currentConfig(first.principal))).toEqual(['machine-a']);
    expect(machinesOf(sessions.currentConfig(second.principal))).toEqual(['machine-b']);
    expect(first.principal.teamId).toBe('team-a');
    expect(second.principal.teamId).toBe('team-b');
    expect(first.principal.agentGrantId).toBe('g_team_a');
    expect(first.overrides).toEqual({ allowGrandRepos: false, allowClusterOps: false });
  });

  it('runs as its person: the role, email and team slug the account answered, and the policy of its records', async () => {
    const team = { version: 1 as const, defaults: { commands: { allow: ['repo *'] } } };
    const grant = await makeGrant({
      grantId: 'g_person',
      teamId: 'team-a',
      configId: 'cfg-a',
      machine: 'machine-a',
      orgRole: 'member',
      userEmail: 'ada@example.test',
      policies: { team },
    });
    const account = fakeAccount([grant]);
    const sessions = new AgentGrantSessions({
      accountUrl: 'https://account.test',
      executorToken: EXECUTOR_TOKEN,
      orgId: ORG_ID,
      fetchImpl: account.fetch,
    });

    const handle = await sessions.acquire(grant.grantId, grant.secret);
    expect(handle.principal).toMatchObject({
      orgRole: 'member',
      userEmail: 'ada@example.test',
      teamId: 'team-a',
      teamSlug: 'slug-team-a',
      agentGrantId: 'g_person',
    });
    // Two wraps for a team grant; the org record was read from the org-level config its slice names.
    expect(grant.policyKeys.map((entry) => entry.configId)).toEqual(['cfg-a', ORG_CONFIG_ID]);
    expect(account.count(`GET /configs/${ORG_CONFIG_ID}/policy`)).toBe(1);
    const effective = boundEffectivePolicy(handle.config);
    expect(effective?.org).toEqual(OPEN_POLICY);
    expect(effective?.team).toEqual(team);
  });

  it('opens a grant on the org-level config with its one policy key', async () => {
    const org = { version: 1 as const, defaults: { commands: { allow: ['machine *'] } } };
    const grant = await makeGrant({
      grantId: 'g_org',
      configId: 'cfg-org-own',
      machine: 'machine-o',
      policies: { org },
    });
    const account = fakeAccount([grant]);
    const sessions = new AgentGrantSessions({
      accountUrl: 'https://account.test',
      executorToken: EXECUTOR_TOKEN,
      orgId: ORG_ID,
      fetchImpl: account.fetch,
    });

    expect(grant.policyKeys).toHaveLength(1);
    const handle = await sessions.acquire(grant.grantId, grant.secret);
    expect(boundEffectivePolicy(handle.config)?.org).toEqual(org);
    expect(account.count('GET /configs/cfg-org-own/policy')).toBe(0);
  });

  describe('the org policy record read answers', () => {
    /** A team grant whose account answers the org-level policy route through `rewrite`; the rest passes through. */
    async function acquireWith(rewrite: (body: Record<string, unknown>) => Response) {
      const grant = await makeGrant({
        grantId: 'g_policy_route',
        teamId: 'team-a',
        configId: 'cfg-a',
        machine: 'machine-a',
      });
      const account = fakeAccount([grant]);
      const fetchImpl = (async (url: string | URL, init?: RequestInit) => {
        const answer = await account.fetch(url, init);
        if (!new URL(String(url)).pathname.endsWith(`/configs/${ORG_CONFIG_ID}/policy`)) {
          return answer;
        }
        return rewrite((await answer.json()) as Record<string, unknown>);
      }) as typeof fetch;
      const sessions = new AgentGrantSessions({
        accountUrl: 'https://account.test',
        executorToken: EXECUTOR_TOKEN,
        orgId: ORG_ID,
        fetchImpl,
      });
      return sessions.acquire(grant.grantId, grant.secret);
    }
    const reply = (body: unknown, status = 200) =>
      new Response(JSON.stringify(body), {
        status,
        headers: { 'content-type': 'application/json' },
      });

    it('200 with policy null is no org policy', async () => {
      const handle = await acquireWith(({ newServerToken }) =>
        reply({ newServerToken, policy: null })
      );
      expect(boundEffectivePolicy(handle.config)?.org ?? null).toBeNull();
    });

    it('200 without the policy key is a malformed record, never read as no policy', async () => {
      await expect(acquireWith(({ newServerToken }) => reply({ newServerToken }))).rejects.toThrow(
        /malformed policy record/
      );
    });

    it('404 (the ceiling config is gone) refuses the grant, naming the route', async () => {
      const refusal = acquireWith(({ newServerToken }) =>
        reply({ newServerToken, error: 'not found', code: 'config_not_found' }, 404)
      );
      await expect(refusal).rejects.toBeInstanceOf(AgentSessionRefused);
      await expect(refusal).rejects.toThrow(
        new RegExp(`GET /configs/${ORG_CONFIG_ID}/policy answered 404`)
      );
    });

    it('403 agent_config_scope (the chain may not read the ceiling) refuses the grant', async () => {
      const refusal = acquireWith(({ newServerToken }) =>
        reply({ newServerToken, error: 'scope', code: 'agent_config_scope' }, 403)
      );
      await expect(refusal).rejects.toBeInstanceOf(AgentSessionRefused);
    });

    it('any other refusal stays unavailable, not a refusal (control)', async () => {
      await expect(
        acquireWith(({ newServerToken }) => reply({ newServerToken, error: 'down' }, 503))
      ).rejects.toBeInstanceOf(AgentSessionUnavailable);
    });
  });

  describe('the ceiling the account recorded (ASKED:2026-12-18T15:25Z)', () => {
    async function openWith(ceilingConfigId: string | null, teamId: string | null = 'team-a') {
      const grant = await makeGrant({
        grantId: 'g_ceiling',
        teamId,
        configId: 'cfg-a',
        machine: 'machine-a',
      });
      grant.ceilingConfigId = ceilingConfigId;
      const account = fakeAccount([grant]);
      const sessions = new AgentGrantSessions({
        accountUrl: 'https://account.test',
        executorToken: EXECUTOR_TOKEN,
        orgId: ORG_ID,
        fetchImpl: account.fetch,
      });
      return { grant, sessions };
    }

    it('serves a team grant whose ceiling is the org pointer its slice carries (control)', async () => {
      const { grant, sessions } = await openWith(ORG_CONFIG_ID);
      await expect(sessions.acquire(grant.grantId, grant.secret)).resolves.toBeDefined();
      expect(sessions.has(grant.grantId)).toBe(true);
    });

    it('refuses a team grant whose ceiling differs from its slice, and does not hold it', async () => {
      const { grant, sessions } = await openWith('cfg-org-other');
      await expect(sessions.acquire(grant.grantId, grant.secret)).rejects.toThrow(
        /ceiling does not match/
      );
      expect(sessions.has(grant.grantId)).toBe(false);
    });

    it('refuses a team grant that names no ceiling', async () => {
      const { grant, sessions } = await openWith(null);
      await expect(sessions.acquire(grant.grantId, grant.secret)).rejects.toBeInstanceOf(
        AgentSessionRefused
      );
    });

    it('an org-level grant needs no ceiling (control)', async () => {
      const { grant, sessions } = await openWith(null, null);
      await expect(sessions.acquire(grant.grantId, grant.secret)).resolves.toBeDefined();
    });
  });

  it('refuses a grant with no policy key, and does not hold it', async () => {
    const grant = await makeGrant({
      grantId: 'g_nowrap',
      teamId: 'team-a',
      configId: 'cfg-a',
      machine: 'machine-a',
      wraps: false,
    });
    const account = fakeAccount([grant]);
    const sessions = new AgentGrantSessions({
      accountUrl: 'https://account.test',
      executorToken: EXECUTOR_TOKEN,
      orgId: ORG_ID,
      fetchImpl: account.fetch,
    });

    await expect(sessions.acquire(grant.grantId, grant.secret)).rejects.toBeInstanceOf(
      AgentSessionRefused
    );
    expect(sessions.has(grant.grantId)).toBe(false);
    expect(account.count('GET /configs')).toBe(0);
  });

  it('refuses a team grant missing the org-level key while the org policy record exists', async () => {
    const grant = await makeGrant({
      grantId: 'g_noorg',
      teamId: 'team-a',
      configId: 'cfg-a',
      machine: 'machine-a',
    });
    grant.policyKeys = grant.policyKeys.filter((entry) => entry.configId === 'cfg-a');
    const account = fakeAccount([grant]);
    const sessions = new AgentGrantSessions({
      accountUrl: 'https://account.test',
      executorToken: EXECUTOR_TOKEN,
      orgId: ORG_ID,
      fetchImpl: account.fetch,
    });

    // The account's recorded ceiling (cfg-org) names a pointer the slice holds no key for: refused at open,
    // before any store read.
    await expect(sessions.acquire(grant.grantId, grant.secret)).rejects.toThrow(
      /ceiling does not match/
    );
    expect(account.count('GET /configs')).toBe(0);
    expect(sessions.has(grant.grantId)).toBe(false);
  });

  it('rebuilds from S with one agent-session call after a simulated sleep, and not before', async () => {
    const { a, account, sessions } = await world();

    await sessions.acquire(a.grantId, a.secret);
    await sessions.acquire(a.grantId, a.secret);
    // Warm: one open for two calls.
    expect(account.count('POST /configs/agent-session')).toBe(1);

    // The container slept: the store is gone, the next call rebuilds from the secret it carries.
    sessions.drop(a.grantId);
    const rebuilt = await sessions.acquire(a.grantId, a.secret);
    expect(account.count('POST /configs/agent-session')).toBe(2);
    expect(machinesOf(rebuilt.config)).toEqual(['machine-a']);
    // The tag the account got is derived from S, never S itself.
    for (const body of account.openBodies) expect(JSON.stringify(body)).not.toContain(a.secret);
  });

  it('never lets S reach the session store, a log line or an error message', async () => {
    const { a, b, account, sessions } = await world();
    const logged: string[] = [];
    for (const method of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
        logged.push(args.map(String).join(' '));
      });
    }
    const written: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation((chunk: unknown) => {
      written.push(String(chunk));
      return true;
    });

    await sessions.acquire(a.grantId, a.secret);
    const wrong = await sessions.acquire(a.grantId, b.secret).catch((error: unknown) => error);
    account.refused.add(b.grantId);
    const refused = await sessions.acquire(b.grantId, b.secret).catch((error: unknown) => error);

    // What the store holds, serialized (the non-extractable keys are opaque), then searched for either secret.
    const store = (sessions as unknown as { sessions: Map<string, unknown> }).sessions;
    const held = JSON.stringify([...store.values()]);
    const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex');
    for (const grant of [a, b]) {
      for (const needle of [grant.secret, hex(grant.secretBytes)]) {
        expect(held).not.toContain(needle);
        expect(logged.join('\n')).not.toContain(needle);
        expect(written.join('\n')).not.toContain(needle);
        expect(String((wrong as Error).message)).not.toContain(needle);
        expect(String((refused as Error).message)).not.toContain(needle);
      }
    }
  });

  it('drops the session when the account refuses the grant', async () => {
    const { a, account, sessions } = await world();
    await sessions.acquire(a.grantId, a.secret);
    expect(sessions.has(a.grantId)).toBe(true);

    // The chain's token lapses and the grant was revoked meanwhile: the fresh open is refused.
    account.expireNextToken = true;
    account.refused.add(a.grantId);
    await expect(sessions.acquire(a.grantId, a.secret)).rejects.toBeInstanceOf(AgentSessionRefused);

    expect(sessions.has(a.grantId)).toBe(false);
    expect(() => sessions.currentConfig(principalOf(a.grantId))).toThrow(SessionError);
  });

  it('does not hold a grant the account refuses at the first open', async () => {
    const { b, account, sessions } = await world();
    account.refused.add(b.grantId);
    await expect(sessions.acquire(b.grantId, b.secret)).rejects.toBeInstanceOf(AgentSessionRefused);
    expect(sessions.size).toBe(0);
  });

  it('refuses a secret that is not the grant, without dropping the grant', async () => {
    const { a, b, sessions } = await world();
    await sessions.acquire(a.grantId, a.secret);
    await expect(sessions.acquire(a.grantId, b.secret)).rejects.toBeInstanceOf(AgentSessionRefused);
    await expect(sessions.acquire(a.grantId, 'not-base64url!')).rejects.toBeInstanceOf(
      AgentSessionRefused
    );
    expect(sessions.has(a.grantId)).toBe(true);
  });

  it('refuses a wrong secret that arrives while the right one is opening the grant', async () => {
    const { a, b, account, sessions } = await world();
    const { release, reachedRecord } = holdOpens(account, sessions);

    const right = sessions.acquire(a.grantId, a.secret);
    await vi.waitFor(() => expect(account.count('POST /configs/agent-session')).toBe(1));
    // The open is in flight; a call carrying another grant's secret for this grant must not join it.
    const wrong = sessions.acquire(a.grantId, b.secret).catch((error: unknown) => error);
    await reachedRecord(2);
    release();

    expect(machinesOf((await right).config)).toEqual(['machine-a']);
    expect(await wrong).toBeInstanceOf(AgentSessionRefused);
    expect(sessions.has(a.grantId)).toBe(true);
    expect(account.count('POST /configs/agent-session')).toBe(1);
  });

  it('opens the grant for the right secret after a wrong one in flight is refused', async () => {
    const { a, b, account, sessions } = await world();
    const { release, reachedRecord } = holdOpens(account, sessions);

    const wrong = sessions.acquire(a.grantId, b.secret).catch((error: unknown) => error);
    await vi.waitFor(() => expect(account.count('POST /configs/agent-session')).toBe(1));
    // The right secret does not inherit the wrong open's refusal: it waits, then opens on its own.
    const right = sessions.acquire(a.grantId, a.secret);
    await reachedRecord(2);
    release();

    expect(await wrong).toBeInstanceOf(AgentSessionRefused);
    expect(machinesOf((await right).config)).toEqual(['machine-a']);
    expect(sessions.has(a.grantId)).toBe(true);
    expect(account.count('POST /configs/agent-session')).toBe(2);
  });

  it('keys the cached config by its version: same version no pull, a new version one pull', async () => {
    const { a, account, sessions } = await world();
    await sessions.acquire(a.grantId, a.secret);
    await sessions.acquire(a.grantId, a.secret);
    // Every call reads the config by id (its version), and the cached document serves the second: the org
    // record, read only beside a pull, was read once.
    expect(account.count('GET /configs/cfg-a')).toBe(2);
    expect(account.count(`GET /configs/${ORG_CONFIG_ID}/policy`)).toBe(1);

    const moved = configOf('cfg-a', 'machine-a');
    (moved.resources?.machines?.['machine-a'] as { ip: string }).ip = '10.9.9.10';
    await account.bump(a.grantId, moved);
    const next = await sessions.acquire(a.grantId, a.secret);

    expect(account.count('GET /configs/cfg-a')).toBe(3);
    expect(account.count(`GET /configs/${ORG_CONFIG_ID}/policy`)).toBe(2);
    expect(next.config.resources?.machines?.['machine-a']?.ip).toBe('10.9.9.10');
    // Only the newest version's document is kept, under a key that names the version.
    const store = (
      sessions as unknown as { sessions: Map<string, { documents: Map<string, unknown> }> }
    ).sessions;
    const keys = [...(store.get(a.grantId)?.documents.keys() ?? [])];
    expect(keys).toEqual([`${a.grantId}\u00005`]);
  });

  it('re-opens once when the config token lapses, and keeps serving', async () => {
    const { a, account, sessions } = await world();
    await sessions.acquire(a.grantId, a.secret);
    account.expireNextToken = true;
    const again = await sessions.acquire(a.grantId, a.secret);
    expect(machinesOf(again.config)).toEqual(['machine-a']);
    expect(account.count('POST /configs/agent-session')).toBe(2);
  });

  it('reports an unavailable account as unavailable, not as a refusal, and keeps a warm session', async () => {
    const { a, b, account, sessions } = await world();
    await sessions.acquire(a.grantId, a.secret);
    account.failNextOpenWith = 503;
    await expect(sessions.acquire(b.grantId, b.secret)).rejects.toBeInstanceOf(
      AgentSessionUnavailable
    );
    expect(sessions.has(a.grantId)).toBe(true);
    expect(sessions.has(b.grantId)).toBe(false);
  });

  it('stops serving a session past the grant expiry', async () => {
    const grant = await makeGrant({
      grantId: 'g_short',
      configId: 'cfg-s',
      machine: 'm',
      expiresAt: new Date(Date.now() + 1000).toISOString(),
    });
    const account: FakeAccount = fakeAccount([grant]);
    let now = Date.now();
    const sessions = new AgentGrantSessions({
      accountUrl: 'https://account.test',
      executorToken: EXECUTOR_TOKEN,
      orgId: ORG_ID,
      fetchImpl: account.fetch,
      now: () => now,
    });
    const handle = await sessions.acquire(grant.grantId, grant.secret);
    now += 5000;
    expect(() => sessions.currentConfig(handle.principal)).toThrow(SessionError);
    account.refused.add(grant.grantId);
    await expect(sessions.acquire(grant.grantId, grant.secret)).rejects.toBeInstanceOf(
      AgentSessionRefused
    );
  });
});

describe('pushed revocation (box AG-S5)', () => {
  it('drops the session and refuses the next call without asking the account, leaving the other grant alone', async () => {
    const { a, b, account, sessions } = await world();
    const handle = await sessions.acquire(a.grantId, a.secret);
    await sessions.acquire(b.grantId, b.secret);
    const opens = account.count('POST /configs/agent-session');

    expect(sessions.revoke(a.grantId)).toBe(true);

    expect(sessions.has(a.grantId)).toBe(false);
    expect(() => sessions.currentConfig(handle.principal)).toThrow(SessionError);
    await expect(sessions.acquire(a.grantId, a.secret)).rejects.toBeInstanceOf(AgentSessionRefused);
    expect(account.count('POST /configs/agent-session')).toBe(opens);
    expect(sessions.has(b.grantId)).toBe(true);
    expect(machinesOf((await sessions.acquire(b.grantId, b.secret)).config)).toEqual(['machine-b']);
  });

  it('keeps a call that already holds the handle usable, and answers false when no session was held', async () => {
    const { a, sessions } = await world();
    const handle = await sessions.acquire(a.grantId, a.secret);
    sessions.revoke(a.grantId);
    expect(machinesOf(handle.config)).toEqual(['machine-a']);
    expect(sessions.revoke('g_never_opened')).toBe(false);
  });

  it('does not let an open in flight bring the session back', async () => {
    const { a, account, sessions } = await world();
    const { release } = holdOpens(account, sessions);
    const open = sessions.acquire(a.grantId, a.secret).catch((error: unknown) => error);
    await vi.waitFor(() => expect(account.count('POST /configs/agent-session')).toBe(1));
    sessions.revoke(a.grantId);
    release();
    expect(await open).toBeInstanceOf(AgentSessionRefused);
    expect(sessions.has(a.grantId)).toBe(false);
  });

  it('forgets the revocation after the longest grant lifetime', async () => {
    const { a } = await world();
    const account = fakeAccount([a]);
    let now = Date.now();
    const sessions = new AgentGrantSessions({
      accountUrl: 'https://account.test',
      executorToken: EXECUTOR_TOKEN,
      orgId: ORG_ID,
      fetchImpl: account.fetch,
      now: () => now,
    });
    sessions.revoke(a.grantId);
    await expect(sessions.acquire(a.grantId, a.secret)).rejects.toBeInstanceOf(AgentSessionRefused);
    now += 31 * 24 * 60 * 60 * 1000;
    sessions.revoke('g_other');
    expect(machinesOf((await sessions.acquire(a.grantId, a.secret)).config)).toEqual(['machine-a']);
  });
});

describe('routeAgentPrincipals', () => {
  it('sends a grant principal to its session and every other principal to the user loader', async () => {
    const { a, sessions } = await world();
    const handle = await sessions.acquire(a.grantId, a.secret);
    const userConfig = configOf('user-config', 'user-machine');
    const userLoader = vi.fn(() => Promise.resolve(userConfig));
    const load = routeAgentPrincipals(userLoader, sessions);

    expect(machinesOf(await load(handle.principal))).toEqual(['machine-a']);
    expect(userLoader).not.toHaveBeenCalled();

    const human = {
      orgId: ORG_ID,
      teamId: null,
      userId: 'u1',
      userEmail: 'u@x',
      orgRole: 'owner' as const,
    };
    expect(await load(human, 'sess-1')).toBe(userConfig);
    expect(userLoader).toHaveBeenCalledWith(human, 'sess-1');
  });

  it('refuses a grant principal when the executor serves no grants, never falling to the user loader', async () => {
    const userLoader = vi.fn(() => Promise.resolve(configOf('c', 'm')));
    const load = routeAgentPrincipals(userLoader, undefined);
    await expect(load(principalOf('g'))).rejects.toBeInstanceOf(SessionError);
    expect(userLoader).not.toHaveBeenCalled();
  });
});

describe('the version check against the account agent scope (bench LB-eu, 403 agent_config_scope)', () => {
  /** A team grant behind the fake account, with the store's answers to the grant's own config optionally rewritten. */
  async function teamGrant(rewrite?: (response: Response) => Response | undefined) {
    const a = await makeGrant({
      grantId: 'g_scope',
      teamId: 'team-a',
      configId: 'cfg-a',
      machine: 'machine-a',
    });
    const account = fakeAccount([a]);
    const fetchImpl: typeof fetch = async (input, init) => {
      const response = await account.fetch(input, init);
      const url = new URL(typeof input === 'string' ? input : (input as Request).url);
      if (!rewrite || !url.pathname.endsWith('/configs/cfg-a')) return response;
      return rewrite(response) ?? response;
    };
    const sessions = new AgentGrantSessions({
      accountUrl: 'https://account.test',
      executorToken: EXECUTOR_TOKEN,
      orgId: ORG_ID,
      fetchImpl,
    });
    return { a, account, sessions };
  }

  it('never asks for the bare /configs listing the account refuses an agent chain, and serves every call', async () => {
    const { a, account, sessions } = await teamGrant();
    await sessions.acquire(a.grantId, a.secret);
    const again = await sessions.acquire(a.grantId, a.secret);
    expect(machinesOf(again.config)).toEqual(['machine-a']);
    // Control: the fake account refuses the listing exactly as the real one does, so a request to it fails the call.
    expect(account.calls.filter((call) => call === 'GET /configs')).toEqual([]);
    expect(account.calls.filter((call) => call.startsWith('GET '))).toEqual([
      'GET /configs/cfg-a',
      `GET /configs/${ORG_CONFIG_ID}/policy`,
      'GET /configs/cfg-a',
    ]);
  });

  it('the fake account refuses the listing to an agent chain with the code the real one answers', async () => {
    const { a, account } = await teamGrant();
    const opened = await account.fetch(
      'https://account.test/account/api/v1/configs/agent-session',
      {
        method: 'POST',
        headers: { authorization: `Bearer ${EXECUTOR_TOKEN}`, 'content-type': 'application/json' },
        body: JSON.stringify({ grantId: a.grantId, authTag: await deriveAuthTag(a.secretBytes) }),
      }
    );
    const { configToken } = (await opened.json()) as { configToken: string };
    const listing = await account.fetch('https://account.test/account/api/v1/configs', {
      method: 'GET',
      headers: { 'X-Config-Token': configToken },
    });
    expect(listing.status).toBe(403);
    expect(((await listing.json()) as { code: string }).code).toBe('agent_config_scope');
  });

  it('names the account error code when the version check is refused', async () => {
    const { a, sessions } = await teamGrant(
      () =>
        new Response(
          JSON.stringify({ error: 'refused', code: 'agent_config_scope', newServerToken: 'next' }),
          { status: 403, headers: { 'content-type': 'application/json' } }
        )
    );
    const failure = sessions.acquire(a.grantId, a.secret);
    await expect(failure).rejects.toBeInstanceOf(AgentSessionUnavailable);
    await expect(failure).rejects.toThrow(/answered 403 agent_config_scope/);
  });

  it('refuses and drops the grant when its config is gone from the store (404)', async () => {
    const state: { gone: boolean } = { gone: false };
    const { a, sessions } = await teamGrant(() =>
      state.gone
        ? new Response(JSON.stringify({ error: 'not found', newServerToken: 'next' }), {
            status: 404,
            headers: { 'content-type': 'application/json' },
          })
        : undefined
    );
    // Control: served while the config is there, cached at the same version.
    await sessions.acquire(a.grantId, a.secret);
    expect(sessions.has(a.grantId)).toBe(true);
    state.gone = true;
    await expect(sessions.acquire(a.grantId, a.secret)).rejects.toBeInstanceOf(AgentSessionRefused);
    expect(sessions.has(a.grantId)).toBe(false);
  });

  it('an account that does not admit the org-level policy read refuses a team grant and drops it', async () => {
    const { a, account, sessions } = await teamGrant();
    account.admitOrgPolicy = false;
    const failure = sessions.acquire(a.grantId, a.secret);
    await expect(failure).rejects.toBeInstanceOf(AgentSessionRefused);
    await expect(failure).rejects.toThrow(
      new RegExp(`GET /configs/${ORG_CONFIG_ID}/policy answered 403 agent_config_scope`)
    );
    expect(sessions.has(a.grantId)).toBe(false);
  });
});

describe('daemon-mode revoke route (box AG-OP1)', () => {
  async function daemon(role: 'owner' | 'admin' | 'member' = 'admin', orgId = ORG_ID) {
    const { a, b, sessions } = await world();
    const deps = {
      mode: 'daemon',
      auth: {
        verify: (token: string) =>
          token === 'good'
            ? Promise.resolve({ orgId, teamId: null, userId: 'u', userEmail: 'u@x', orgRole: role })
            : Promise.reject(new AuthError('bad token', 401)),
      } as unknown as ServeDeps['auth'],
      sessions: new SessionStore(),
      crypto: serveCrypto,
      agentGrants: sessions,
    } as unknown as ServeDeps;
    const app = createServeApp(deps);
    const post = (body: unknown, token = 'good') =>
      app.request(PROXY_ROUTES.mcpRevoke, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
      });
    return { a, b, sessions, post };
  }

  it('drops the named grant for an org admin and leaves the other grant alone', async () => {
    const { a, b, sessions, post } = await daemon();
    await sessions.acquire(a.grantId, a.secret);
    await sessions.acquire(b.grantId, b.secret);
    const response = await post({ grantId: a.grantId });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ dropped: true });
    expect(sessions.has(a.grantId)).toBe(false);
    expect(sessions.has(b.grantId)).toBe(true);
    await expect(sessions.acquire(a.grantId, a.secret)).rejects.toBeInstanceOf(AgentSessionRefused);
  });

  it('refuses no bearer, an unknown bearer, a member and another org, each leaving the session held', async () => {
    const { a, sessions, post } = await daemon();
    await sessions.acquire(a.grantId, a.secret);
    expect((await post({ grantId: a.grantId }, '')).status).toBe(401);
    expect((await post({ grantId: a.grantId }, 'nope')).status).toBe(401);
    expect(sessions.has(a.grantId)).toBe(true);
    for (const world of [await daemon('member'), await daemon('owner', 'org-other')]) {
      await world.sessions.acquire(world.a.grantId, world.a.secret);
      expect((await world.post({ grantId: world.a.grantId })).status).toBe(403);
      expect(world.sessions.has(world.a.grantId)).toBe(true);
    }
  });

  it('refuses a malformed body', async () => {
    const { post } = await daemon();
    expect((await post({ grantId: 'a b' })).status).toBe(400);
    expect((await post({ grantId: 'g', extra: 1 })).status).toBe(400);
  });
});

describe('a daemon builds grant sessions for the org of its own token (box AG-OP1, Design 8)', () => {
  /** The account's answer to the daemon's `self` introspection, else the fake account's routes. */
  function withSelfIntrospection(account: FakeAccount, answer: Response | Error) {
    const seen: unknown[] = [];
    const fetchImpl: typeof fetch = (input, init) => {
      const url = typeof input === 'string' ? input : (input as Request).url;
      if (url.endsWith('/proxy/introspect')) {
        seen.push(JSON.parse(String(init?.body)));
        return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer.clone());
      }
      return account.fetch(input, init);
    };
    return { fetchImpl, seen };
  }

  it('learns its org from its own token, opens a grant and drops it through the daemon revoke route', async () => {
    const a = await makeGrant({ grantId: 'g_daemon', configId: 'cfg-a', machine: 'machine-a' });
    const account = fakeAccount([a]);
    const { fetchImpl, seen } = withSelfIntrospection(
      account,
      Response.json({ active: true, orgId: ORG_ID, scopes: ['proxy:exec'] })
    );
    const own = { accountUrl: 'https://account.test', executorToken: EXECUTOR_TOKEN, fetchImpl };
    const orgId = await resolveExecutorOrgId('daemon', {}, own);
    expect(orgId).toBe(ORG_ID);
    expect(seen).toEqual([{ token: EXECUTOR_TOKEN, self: true }]);

    const { agentGrants, loadConfig } = configLoading({
      mode: 'daemon',
      accountUrl: own.accountUrl,
      executorToken: EXECUTOR_TOKEN,
      sessions: new SessionStore(),
      orgId,
      fetchImpl,
    });
    expect(agentGrants.orgId).toBe(ORG_ID);
    const handle = await agentGrants.acquire(a.grantId, a.secret);
    expect(handle.principal.orgId).toBe(ORG_ID);
    expect(machinesOf(await loadConfig(principalOf(a.grantId)))).toEqual(['machine-a']);

    const app = createServeApp({
      mode: 'daemon',
      auth: {
        verify: () =>
          Promise.resolve({ orgId, teamId: null, userId: 'o', userEmail: 'o@x', orgRole: 'owner' }),
      } as unknown as ServeDeps['auth'],
      sessions: new SessionStore(),
      crypto: serveCrypto,
      agentGrants,
    } as unknown as ServeDeps);
    const revoked = await app.request(PROXY_ROUTES.mcpRevoke, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer push' },
      body: JSON.stringify({ grantId: a.grantId }),
    });
    expect(revoked.status).toBe(200);
    expect(await revoked.json()).toEqual({ dropped: true });
    expect(agentGrants.has(a.grantId)).toBe(false);
  });

  it('refuses to boot when the account will not name the org of its own token', async () => {
    const account = fakeAccount([]);
    const answers: [Response | Error, RegExp][] = [
      [Response.json({ active: false }), /not active/],
      [Response.json({ active: true }), /named no organization/],
      [new Response('no', { status: 401 }), /answered 401/],
      [new TypeError('fetch failed'), /could not be asked/],
    ];
    for (const [answer, why] of answers) {
      const { fetchImpl } = withSelfIntrospection(account, answer);
      await expect(
        resolveExecutorOrgId(
          'daemon',
          {},
          {
            accountUrl: 'https://account.test',
            executorToken: EXECUTOR_TOKEN,
            fetchImpl,
          }
        )
      ).rejects.toThrow(why);
    }
  });

  it('pins a container by its environment and asks the account nothing', async () => {
    const fetchImpl = vi.fn();
    const own = {
      accountUrl: 'https://account.test',
      executorToken: EXECUTOR_TOKEN,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    };
    await expect(
      resolveExecutorOrgId('container', { REDIACC_EXECUTOR_ORG_ID: 'org-c' }, own)
    ).resolves.toBe('org-c');
    await expect(resolveExecutorOrgId('container', {}, own)).rejects.toThrow(
      /REDIACC_EXECUTOR_ORG_ID/
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
