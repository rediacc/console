/**
 * The headless password login requests `delegation:issue` (so `rdc server install` can mint the
 * delegation cert) alongside the other privileged scopes, and drops it for a plain member.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../i18n/index.js', () => ({ t: (key: string) => key }));
vi.mock('../../core/output.js', () => ({
  outputService: { warn: vi.fn(), info: vi.fn() },
}));

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { outputService } from '../../core/output.js';
import {
  LOGIN_TOKEN_DAYS,
  loginDeviceKey,
  loginWithPassword,
  resolvePasswordLoginInput,
} from '../subscription-password-auth.js';

interface Call {
  url: string;
  scopes?: string[];
  deviceKey?: unknown;
  expiresInDays?: unknown;
}

function reply(status: number, body: unknown, cookie?: string): Response {
  return {
    status,
    headers: {
      getSetCookie: () => (cookie ? [`access_token=${cookie}; Path=/`] : []),
    },
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

/** A server that refuses the first (privileged) mint with `refusal`, if given, then accepts. */
function stubServer(refusal?: { status: number; body: unknown }): Call[] {
  const calls: Call[] = [];
  let mints = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init?: { body?: string }) => {
      const body = init?.body ? (JSON.parse(init.body) as Omit<Call, 'url'>) : {};
      calls.push({
        url,
        scopes: body.scopes,
        deviceKey: body.deviceKey,
        expiresInDays: body.expiresInDays,
      });
      if (url.endsWith('/auth/login')) return reply(200, {}, 'sess');
      if (url.endsWith('/portal/me')) return reply(200, { subscription: { id: 'sub' } });
      mints += 1;
      if (refusal && mints === 1) return reply(refusal.status, refusal.body);
      return reply(200, { token: 'tok' });
    })
  );
  return calls;
}

const mintScopes = (calls: Call[]) =>
  calls.filter((c) => c.url.endsWith('/api-tokens')).map((c) => c.scopes ?? []);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe('loginWithPassword scopes', () => {
  it('requests delegation:issue with the privileged scopes', async () => {
    const calls = stubServer();
    await expect(loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' })).resolves.toBe(
      'tok'
    );
    const [first] = mintScopes(calls);
    expect(first).toEqual(
      expect.arrayContaining(['delegation:issue', 'backup:manage', 'audit:write'])
    );
  });

  it('requests campaign:redeem in the full, the member and the no-2FA mints (headless login redeems codes)', async () => {
    const full = stubServer();
    await loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' });
    expect(mintScopes(full)[0]).toContain('campaign:redeem');
    const member = stubServer({ status: 403, body: { code: 'INSUFFICIENT_ORG_ROLE' } });
    await loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' });
    expect(mintScopes(member)[1]).toContain('campaign:redeem');
    const noTwoFa = stubServer({ status: 403, body: { twoFactorRequired: true } });
    await loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' });
    expect(mintScopes(noTwoFa)[1]).toContain('campaign:redeem');
  });

  it('drops delegation:issue when the account is a plain member', async () => {
    const calls = stubServer({
      status: 403,
      body: { code: 'INSUFFICIENT_ORG_ROLE' },
    });
    await loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' });
    const [, retry] = mintScopes(calls);
    expect(retry).toContain('license:activate');
    expect(retry).not.toContain('delegation:issue');
    expect(retry).not.toContain('backup:manage');
  });

  it('drops delegation:issue together with backup:manage when 2FA is missing', async () => {
    const calls = stubServer({
      status: 403,
      body: { twoFactorRequired: true },
    });
    await loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' });
    const [, retry] = mintScopes(calls);
    expect(retry).toContain('audit:write');
    expect(retry).not.toContain('delegation:issue');
    expect(retry).not.toContain('backup:manage');
  });
});

interface OrgSpec {
  id: string;
  name: string;
  status: string;
}

/** A multi-org account: /portal/me without an org asks for a selection, with ?orgId= it answers per org. */
function stubOrgs(orgs: OrgSpec[]): string[] {
  const urls: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      urls.push(url);
      if (url.endsWith('/auth/login')) return reply(200, {}, 'sess');
      if (url.endsWith('/portal/org/list')) return reply(200, { organizations: orgs });
      if (url.includes('/portal/me')) {
        const id = new URL(url).searchParams.get('orgId');
        if (!id) return reply(200, { subscription: null, orgSelectionRequired: true });
        const org = orgs.find((o) => o.id === id);
        return reply(200, {
          subscription: { id: `sub-${id}`, status: org?.status },
        });
      }
      return reply(200, { token: 'tok' });
    })
  );
  return urls;
}

const mintUrls = (urls: string[]) => urls.filter((u) => u.includes('/api-tokens'));

describe('loginWithPassword with several orgs', () => {
  it('single org: mints without an orgId', async () => {
    const calls = stubServer();
    await loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' });
    expect(calls.filter((c) => c.url.includes('orgId'))).toEqual([]);
    expect(calls.some((c) => c.url.endsWith('/portal/org/list'))).toBe(false);
    // Control for the multi-org notice: a single org announces no choice.
    expect(outputService.info).not.toHaveBeenCalled();
  });

  it('two orgs, one active: mints for the active org with ?orgId=', async () => {
    const urls = stubOrgs([
      { id: 'org-a', name: 'Rediacc', status: 'inactive' },
      { id: 'org-b', name: 'Biz', status: 'active' },
    ]);
    await expect(loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' })).resolves.toBe(
      'tok'
    );
    expect(mintUrls(urls)[0]).toMatch(/\/api-tokens\?orgId=org-b$/);
    // The chosen org is announced, since the pick is made without asking.
    expect(outputService.info).toHaveBeenCalledTimes(1);
    expect(outputService.info).toHaveBeenCalledWith('commands.auth.login.orgChosen');
  });

  it('two active orgs: the first listed wins', async () => {
    const urls = stubOrgs([
      { id: 'org-a', name: 'A', status: 'active' },
      { id: 'org-b', name: 'B', status: 'active' },
    ]);
    await loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' });
    expect(mintUrls(urls)[0]).toMatch(/orgId=org-a$/);
  });

  describe('an org whose /portal/me fails', () => {
    /** The per-org /portal/me answer: org-a fails with 503, org-b carries the given status. */
    function meAnswer(url: string, orgBStatus: string) {
      const id = new URL(url).searchParams.get('orgId');
      if (!id) return reply(200, { subscription: null, orgSelectionRequired: true });
      if (id === 'org-a') return reply(503, { error: 'upstream down' });
      return reply(200, { subscription: { id: 'sub-b', status: orgBStatus } });
    }

    const orgList = {
      organizations: [
        { id: 'org-a', name: 'A' },
        { id: 'org-b', name: 'B' },
      ],
    };

    function route(url: string, orgBStatus: string) {
      if (url.endsWith('/auth/login')) return reply(200, {}, 'sess');
      if (url.endsWith('/portal/org/list')) return reply(200, orgList);
      if (url.includes('/portal/me')) return meAnswer(url, orgBStatus);
      return reply(200, { token: 'tok' });
    }

    function stubFailingOrg(orgBStatus: string): string[] {
      const urls: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn((url: string) => {
          urls.push(url);
          return route(url, orgBStatus);
        })
      );
      return urls;
    }

    it('is the refusal, not noSubscription, when no other org is active', async () => {
      const urls = stubFailingOrg('inactive');
      await expect(
        loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' })
      ).rejects.toThrow('commands.auth.login.passwordRefused');
      expect(mintUrls(urls)).toEqual([]);
    });

    it('control: another active org still wins', async () => {
      const urls = stubFailingOrg('active');
      await expect(
        loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' })
      ).resolves.toBe('tok');
      expect(mintUrls(urls)[0]).toMatch(/orgId=org-b$/);
    });
  });

  it('two orgs, none active: noSubscription and no mint', async () => {
    const urls = stubOrgs([
      { id: 'org-a', name: 'A', status: 'inactive' },
      { id: 'org-b', name: 'B', status: 'expired' },
    ]);
    await expect(
      loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' })
    ).rejects.toThrow('commands.auth.login.noSubscription');
    expect(mintUrls(urls)).toEqual([]);
  });
});

describe('loginWithPassword bounds the token', () => {
  it('every mint sends the config device key and a 30-day lifetime', async () => {
    const calls = stubServer({ status: 403, body: { code: 'INSUFFICIENT_ORG_ROLE' } });
    await loginWithPassword('https://srv', { email: 'a@b.c', password: 'p' });
    const mints = calls.filter((c) => c.url.endsWith('/api-tokens'));
    expect(mints).toHaveLength(2);
    expect(LOGIN_TOKEN_DAYS).toBe(30);
    for (const mint of mints) {
      expect(mint.deviceKey).toMatch(/^[0-9a-f]{64}$/);
      expect(mint.expiresInDays).toBe(30);
    }
    expect(mints[0]?.deviceKey).toBe(mints[1]?.deviceKey);
  });
});

describe('loginDeviceKey', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });

  it('is stable for one config, differs per config id and per config, and holds no secret', () => {
    dir = mkdtempSync(join(tmpdir(), 'rdc-devkey-'));
    writeFileSync(join(dir, 'one.json'), JSON.stringify({ id: 'cfg-1', secret: 'hunter2' }));
    writeFileSync(join(dir, 'two.json'), JSON.stringify({ id: 'cfg-2' }));
    const one = loginDeviceKey('one', dir);
    expect(one).toMatch(/^[0-9a-f]{64}$/);
    expect(loginDeviceKey('one', dir)).toBe(one);
    expect(loginDeviceKey('two', dir)).not.toBe(one);
    expect(one).not.toContain('cfg-1');
    // Only the id and the token file feed the key: rewriting every other field leaves it as it was.
    writeFileSync(join(dir, 'one.json'), JSON.stringify({ id: 'cfg-1', secret: 'another-secret' }));
    expect(loginDeviceKey('one', dir)).toBe(one);
    // The same id under another config name writes another token file, so it is another key.
    writeFileSync(join(dir, 'three.json'), JSON.stringify({ id: 'cfg-1' }));
    expect(loginDeviceKey('three', dir)).not.toBe(one);
    // A config with no file yet still gets a key, from its token file.
    expect(loginDeviceKey('absent', dir)).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe('loginWithPassword with a named org', () => {
  const ORG = '35eb74dc-f9b7-baed-363f-ab09c20f9c71';
  const AGENT_ORG = '5bea9645-0000-4000-8000-000000000000';

  /** The `me` read: without an org it asks for a selection. */
  function meReply(url: string): Response {
    const id = new URL(url).searchParams.get('orgId');
    if (!id) return reply(200, { subscription: null, orgSelectionRequired: true });
    return reply(200, { subscription: { id: `sub-${id.slice(0, 4)}`, status: 'active' } });
  }

  function multiOrgReply(url: string): Response {
    if (url.includes('/auth/login'))
      return reply(200, { requiresTwoFactor: true, challengeToken: 'c' });
    if (url.includes('/auth/2fa/verify')) return reply(200, {}, 'sess');
    if (url.includes('/portal/org/list')) {
      return reply(200, {
        organizations: [
          { id: AGENT_ORG, name: 'Agent bench' },
          { id: ORG, name: 'Operator' },
        ],
      });
    }
    if (url.includes('/portal/me')) return meReply(url);
    return reply(200, { token: 'tok' });
  }

  /** A multi-org account whose newest session is the agent org: /portal/me without an org asks for a selection. */
  function stubMultiOrg(): string[] {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url);
        return multiOrgReply(url);
      })
    );
    return urls;
  }

  it('names the org on the sign-in, the 2FA verify, the me read and the mint, and never picks one', async () => {
    const urls = stubMultiOrg();
    await loginWithPassword('https://srv', {
      email: 'a@b.c',
      password: 'p',
      totp: '123456',
      orgId: ORG,
    });
    const q = `?orgId=${ORG}`;
    expect(urls.filter((u) => u.includes('/auth/login'))).toEqual([
      `https://srv/account/api/v1/auth/login${q}`,
    ]);
    expect(urls.filter((u) => u.includes('/auth/2fa/verify'))).toEqual([
      `https://srv/account/api/v1/auth/2fa/verify${q}`,
    ]);
    expect(urls.some((u) => u.includes('/portal/org/list'))).toBe(false);
    expect(urls.filter((u) => u.includes('/portal/me'))).toEqual([
      `https://srv/account/api/v1/portal/me${q}`,
    ]);
    expect(urls.filter((u) => u.includes('/api-tokens')).every((u) => u.endsWith(q))).toBe(true);
  });

  it('without an org keeps the old path: no orgId on the sign-in, a pick from the list', async () => {
    const urls = stubMultiOrg();
    await loginWithPassword('https://srv', { email: 'a@b.c', password: 'p', totp: '123456' });
    expect(urls.find((u) => u.includes('/auth/login'))).toBe(
      'https://srv/account/api/v1/auth/login'
    );
    expect(urls.some((u) => u.includes('/portal/org/list'))).toBe(true);
  });
});

describe('resolvePasswordLoginInput org', () => {
  it('takes --org over REDIACC_LOGIN_ORG, and the environment alone otherwise', async () => {
    vi.stubEnv('REDIACC_LOGIN_EMAIL', 'a@b.c');
    vi.stubEnv('REDIACC_LOGIN_PASSWORD', 'p');
    vi.stubEnv('REDIACC_LOGIN_ORG', 'org-env');
    expect((await resolvePasswordLoginInput(false)).orgId).toBe('org-env');
    expect((await resolvePasswordLoginInput(false, 'org-flag')).orgId).toBe('org-flag');
    vi.stubEnv('REDIACC_LOGIN_ORG', '');
    expect((await resolvePasswordLoginInput(false)).orgId).toBeUndefined();
    vi.unstubAllEnvs();
  });
});

describe('loginWithPassword of a member the org suspends for two-factor', () => {
  const setupUrl = 'https://srv/account/settings/account/security';
  const suspendedMe = { subscription: null, orgTwoFactorRequired: { setupUrl } };
  const input = { email: 'a@b.c', password: 'p' };

  /** `me` answers /portal/me for the org the request names (null: none named). */
  function stub(me: (orgId: string | null) => unknown, orgs: string[] = []): string[] {
    const urls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        urls.push(url);
        if (url.includes('/auth/login')) return reply(200, {}, 'sess');
        if (url.endsWith('/portal/org/list')) {
          return reply(200, { organizations: orgs.map((id) => ({ id, name: id })) });
        }
        if (url.includes('/portal/me')) {
          return reply(200, me(new URL(url).searchParams.get('orgId')));
        }
        return reply(200, { token: 'tok' });
      })
    );
    return urls;
  }

  const refused = (orgId?: string) =>
    loginWithPassword('https://srv', { ...input, ...(orgId ? { orgId } : {}) }).catch(
      (e: unknown) => e
    );

  it('names the setup page, not a missing subscription, and mints nothing', async () => {
    const urls = stub(() => suspendedMe);
    expect(await refused()).toMatchObject({
      message: 'errors.orgTwoFactor.requiredNoOrg',
      code: 'ORG_TWO_FACTOR_REQUIRED',
      details: { setupUrl },
    });
    expect(mintUrls(urls)).toEqual([]);
  });

  it('names the organization too when the login asked for one', async () => {
    stub(() => suspendedMe);
    expect(await refused('org-a')).toMatchObject({
      message: 'errors.orgTwoFactor.required',
      details: { orgId: 'org-a', setupUrl },
    });
  });

  const severalOrgs = (orgBStatus: string) => (orgId: string | null) => {
    if (!orgId) return { subscription: null, orgSelectionRequired: true };
    if (orgId === 'org-a') return suspendedMe;
    return { subscription: { id: 'sub-b', status: orgBStatus } };
  };

  it('several orgs, none active: names the suspending one', async () => {
    const urls = stub(severalOrgs('inactive'), ['org-a', 'org-b']);
    expect(await refused()).toMatchObject({
      message: 'errors.orgTwoFactor.required',
      details: { orgId: 'org-a', setupUrl },
    });
    expect(mintUrls(urls)).toEqual([]);
  });

  it('control: another active org still wins', async () => {
    const urls = stub(severalOrgs('active'), ['org-a', 'org-b']);
    await expect(loginWithPassword('https://srv', input)).resolves.toBe('tok');
    expect(mintUrls(urls)[0]).toMatch(/orgId=org-b$/);
  });

  /**
   * The account server as it binds a session: the sign-in lands in `orgs[0]` (or `faults.landed`), `me` answers the
   * bound org, a request that names another one is 403 ORG_SESSION_MISMATCH, and POST /portal/org/switch answers a
   * new session's cookie. `faults` breaks one org's switch or read.
   */
  function stubBound(
    orgs: string[],
    me: Record<string, unknown>,
    switchRefusals: Record<string, unknown> = {},
    faults: { landed?: string; noCookie?: string; unreachable?: string } = {}
  ): { method: string; path: string; cookie?: string }[] {
    const calls: { method: string; path: string; cookie?: string }[] = [];
    const switchTo = (orgId: string) => {
      if (switchRefusals[orgId]) return reply(403, switchRefusals[orgId]);
      return reply(200, {}, orgId === faults.noCookie ? undefined : `sess-${orgId}`);
    };
    const meIn = (url: URL, bound: string) => {
      if (url.searchParams.get('orgId') === faults.unreachable) throw new TypeError('fetch failed');
      return inOrg(url, bound, () => reply(200, me[bound]));
    };
    const inOrg = (url: URL, bound: string, ok: () => Response) => {
      const named = url.searchParams.get('orgId');
      if (!named || named === bound) return ok();
      return reply(403, { code: 'ORG_SESSION_MISMATCH', sessionOrgId: bound });
    };
    const routes: Record<string, (url: URL, bound: string, orgId: string) => Response> = {
      '/auth/login': () => reply(200, {}, `sess-${faults.landed ?? orgs[0]}`),
      '/portal/org/list': () => reply(200, { organizations: orgs.map((id) => ({ id, name: id })) }),
      '/portal/org/switch': (_url, _bound, orgId) => switchTo(orgId),
      '/portal/me': (url, bound) => meIn(url, bound),
      '/api-tokens': (url, bound) => inOrg(url, bound, () => reply(200, { token: `tok-${bound}` })),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (
          url: string,
          init?: { method?: string; headers?: Record<string, string>; body?: string }
        ) => {
          const parsed = new URL(url);
          const cookie = init?.headers?.Cookie;
          const path = parsed.pathname.replace('/account/api/v1', '');
          calls.push({ method: init?.method ?? 'GET', path, cookie });
          const { orgId } = (init?.body ? JSON.parse(init.body) : {}) as { orgId?: string };
          return routes[path](parsed, cookie?.replace('access_token=sess-', '') ?? '', orgId ?? '');
        }
      )
    );
    return calls;
  }

  const active = (id: string) => ({ subscription: { id: `sub-${id}`, status: 'active' } });
  const minted = (calls: { path: string; cookie?: string }[]) =>
    calls.filter((c) => c.path === '/api-tokens');

  it('no org named and the first one suspends: signs in to another active org', async () => {
    const calls = stubBound(['org-a', 'org-b', 'org-c'], {
      'org-a': suspendedMe,
      'org-b': { subscription: { id: 'sub-b', status: 'inactive' } },
      'org-c': active('c'),
    });
    await expect(loginWithPassword('https://srv', input)).resolves.toBe('tok-org-c');
    expect(minted(calls).map((c) => c.cookie)).toEqual(['access_token=sess-org-c']);
    expect(outputService.info).toHaveBeenCalledWith('commands.auth.login.orgChosen');
  });

  it('no org named, the first one suspends and none is active: names the requirement', async () => {
    const calls = stubBound(['org-a', 'org-b'], {
      'org-a': suspendedMe,
      'org-b': { subscription: { id: 'sub-b', status: 'inactive' } },
    });
    expect(await refused()).toMatchObject({
      message: 'errors.orgTwoFactor.required',
      code: 'ORG_TWO_FACTOR_REQUIRED',
      details: { orgId: 'org-a', setupUrl },
    });
    expect(minted(calls)).toEqual([]);
  });

  it('an org that refuses the switch is passed over', async () => {
    const orgs = ['org-a', 'org-b', 'org-c'];
    const me = { 'org-a': suspendedMe, 'org-b': active('b'), 'org-c': active('c') };
    stubBound(orgs, me, { 'org-b': { code: 'SSO_REQUIRED', error: 'own sign-in' } });
    await expect(loginWithPassword('https://srv', input)).resolves.toBe('tok-org-c');
  });

  const inactive = { subscription: { id: 'sub-x', status: 'inactive' } };

  it('two orgs suspend and none is active: names the one the sign-in landed in', async () => {
    const me = { 'org-a': suspendedMe, 'org-b': suspendedMe };
    stubBound(['org-b', 'org-a'], me, {}, { landed: 'org-a' });
    expect(await refused()).toMatchObject({ details: { orgId: 'org-a', setupUrl } });
  });

  it('a switch without a cookie is reported, not passed over silently', async () => {
    const me = { 'org-a': suspendedMe, 'org-b': active('b'), 'org-c': inactive };
    stubBound(['org-a', 'org-b', 'org-c'], me, {}, { noCookie: 'org-b' });
    expect(await refused()).toMatchObject({ details: { orgId: 'org-a', setupUrl } });
    expect(outputService.warn).toHaveBeenCalledWith('commands.auth.login.passwordRefused');
  });

  it('an org that cannot be reached leaves the requirement named', async () => {
    const me = { 'org-a': suspendedMe, 'org-b': inactive };
    stubBound(['org-a', 'org-b'], me, {}, { unreachable: 'org-b' });
    expect(await refused()).toMatchObject({
      code: 'ORG_TWO_FACTOR_REQUIRED',
      details: { orgId: 'org-a', setupUrl },
    });
    expect(outputService.warn).toHaveBeenCalledWith('commands.auth.login.passwordRefused');
  });

  it('an org that cannot be reached does not hide a later active one', async () => {
    const me = { 'org-a': suspendedMe, 'org-b': active('b'), 'org-c': active('c') };
    stubBound(['org-a', 'org-b', 'org-c'], me, {}, { unreachable: 'org-b' });
    await expect(loginWithPassword('https://srv', input)).resolves.toBe('tok-org-c');
  });

  it('control: a named org that suspends is the refusal, and no other org is tried', async () => {
    const calls = stubBound(['org-a', 'org-b'], { 'org-a': suspendedMe, 'org-b': active('b') });
    expect(await refused('org-a')).toMatchObject({ details: { orgId: 'org-a', setupUrl } });
    expect(calls.some((c) => c.path.startsWith('/portal/org/'))).toBe(false);
  });

  it('control: no subscription and no suspension is still noSubscription', async () => {
    stub(() => ({ subscription: null }));
    expect(await refused()).toMatchObject({ message: 'commands.auth.login.noSubscription' });
  });
});
