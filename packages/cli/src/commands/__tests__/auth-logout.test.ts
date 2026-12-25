/**
 * `auth logout`: the login leaves this device whatever the account server answers, the server is asked to revoke exactly
 * that login, and one line says so when it did not.
 */
import { Command } from 'commander';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  fetch: vi.fn(),
  removed: vi.fn(),
  order: [] as string[],
  lines: [] as string[],
  stored: true,
  readable: true,
  env: false,
  keeps: false,
}));

vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof import('node:fs')>()),
  existsSync: () => h.stored,
}));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, unknown>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: {
    success: (m: string) => h.lines.push(m),
    info: (m: string) => h.lines.push(m),
    warn: (m: string) => h.lines.push(m),
  },
}));
vi.mock('../../services/account/account-client.js', () => ({
  accountServerFetch: h.fetch,
  fetchServerInfo: vi.fn(),
}));
vi.mock('../../services/account/subscription-auth.js', () => ({
  deleteStoredSubscriptionToken: h.removed,
  getNamedTokenServerUrl: () => 'https://acct.example',
  getSubscriptionScopeMismatch: vi.fn(),
  getSubscriptionServerUrl: () => 'https://acct.example',
  getSubscriptionTokenFile: () => '/none/api-token-work.json',
  getSubscriptionTokenState: () =>
    h.readable
      ? { kind: 'ready', serverUrl: 'https://acct.example', token: { token: 'rdt_mine' } }
      : { kind: 'missing' },
  loadEnvSubscriptionToken: () => (h.env ? { token: 'rdt_env' } : null),
  normalizeServerUrl: (url: string) => url,
  saveStoredSubscriptionToken: vi.fn(),
}));
vi.mock('../../services/config/config-name.js', () => ({ getEffectiveConfigName: () => 'work' }));
vi.mock('../../services/config/config-resources.js', () => ({ configService: {} }));
vi.mock('../../services/config/synced-write.js', () => ({
  updateConfigAtPointer: (_name: string, pointer: string) => {
    h.order.push(pointer);
    return Promise.resolve();
  },
}));

vi.mock('../../services/account/server-change-guard.js', () => ({
  assertAgentKeepsServer: vi.fn(),
  logoutKeepsServer: async () => h.keeps,
}));

import { registerAuthCommands } from '../auth.js';

async function logout(): Promise<string> {
  const program = new Command().exitOverride();
  registerAuthCommands(program);
  await program.parseAsync(['auth', 'logout'], { from: 'user' });
  return h.lines.join('\n');
}

const REVOKED = 'commands.auth.logout.revoked';
const KEPT = 'commands.auth.logout.notRevoked';
const refusal = (status: number, code?: string) =>
  Object.assign(new Error('refused'), { status, ...(code ? { code } : {}) });

beforeEach(() => {
  h.order.length = 0;
  h.lines.length = 0;
  h.stored = true;
  h.readable = true;
  h.env = false;
  h.keeps = false;
  h.removed.mockReset().mockImplementation(() => h.order.push('removed'));
  h.fetch.mockReset().mockImplementation(() => {
    h.order.push('revoke');
    return Promise.resolve({ revoked: true });
  });
});

describe('auth logout', () => {
  it('removes the login first, revokes that login, then clears the server identity', async () => {
    const said = await logout();
    expect(h.order).toEqual([
      'removed',
      'revoke',
      '/account/accountServer',
      '/account/e2ePublicKey',
    ]);
    expect(h.fetch).toHaveBeenCalledTimes(1);
    expect(h.fetch.mock.calls[0][0]).toBe('/account/api/v1/auth/logout/cli');
    expect(h.fetch.mock.calls[0][1]).toMatchObject({
      method: 'POST',
      token: 'rdt_mine',
      serverUrl: 'https://acct.example',
      ipRebind: false,
    });
    expect(h.fetch.mock.calls[0][1].body).toBeUndefined();
    expect(said).toContain(REVOKED);
    expect(said).not.toContain(KEPT);
  });

  it('leaves the server where the config is to keep it', async () => {
    h.keeps = true;
    await logout();
    expect(h.order).toEqual(['removed', 'revoke']);
  });

  it('counts a login the server no longer knows as revoked', async () => {
    h.fetch.mockRejectedValue(refusal(401));
    expect(await logout()).toContain(REVOKED);
  });

  it.each([
    ['an unreachable server', new TypeError('fetch failed')],
    ['a timeout', new DOMException('timed out', 'TimeoutError')],
    ['a server without the route', refusal(404)],
    ['a login bound to another address', refusal(403, 'TOKEN_IP_MISMATCH')],
    ['a token made by hand', refusal(403, 'TOKEN_NOT_A_LOGIN')],
  ])('on %s the login goes anyway and one line says the server side stays', async (_l, error) => {
    h.fetch.mockRejectedValue(error);
    const said = await logout();
    expect(h.removed).toHaveBeenCalledTimes(1);
    expect(said).toContain('commands.auth.logout.success');
    expect(h.lines.filter((line) => line.startsWith(KEPT))).toHaveLength(1);
    expect(said).toContain('https://acct.example/account/settings');
  });

  it('a login whose key is lost is removed and never sent', async () => {
    h.readable = false;
    expect(await logout()).toContain(KEPT);
    expect(h.removed).toHaveBeenCalledTimes(1);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('never revokes the token of REDIACC_TOKEN', async () => {
    h.env = true;
    expect(await logout()).toContain(KEPT);
    expect(h.fetch).not.toHaveBeenCalled();
  });

  it('with no login stored it asks nothing of the server', async () => {
    h.stored = false;
    const said = await logout();
    expect(h.fetch).not.toHaveBeenCalled();
    expect(said).toBe('commands.auth.logout.success');
  });
});
