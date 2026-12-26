/**
 * resolveLoginOrgId: a stored token's org is used as recorded; a REDIACC_TOKEN env token records
 * none, so the token's own introspection names it once and the answer is reused. The env token on
 * the proxy path is the proxy:exec token `rdc auth token` mints, which carries no license:read, so
 * the license report refused it (bench, 2026-12-02: "Missing required scope: license:read").
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockState = vi.hoisted(() => ({ current: undefined as unknown }));
const mockFetch = vi.hoisted(() => vi.fn());

vi.mock('../subscription-auth.js', () => ({
  getSubscriptionTokenState: () => mockState.current,
}));
vi.mock('../account-client.js', () => ({ accountServerFetch: mockFetch }));
vi.mock('../../telemetry/telemetry.js', () => ({
  telemetryService: { setUserContext: vi.fn(), trackError: vi.fn() },
}));

import { resolveLoginOrgId } from '../license.js';

const ready = (token: string, orgId?: string) => ({
  kind: 'ready',
  token: { token, serverUrl: 'https://acct.test', ...(orgId ? { orgId } : {}) },
  serverUrl: 'https://acct.test',
});

describe('resolveLoginOrgId', () => {
  beforeEach(() => mockFetch.mockReset());

  it('uses the org a stored token recorded, without a request', async () => {
    mockState.current = ready('t-stored', 'org-1');
    expect(await resolveLoginOrgId()).toBe('org-1');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('asks the server once for an env token that records no org', async () => {
    mockState.current = ready('t-env');
    mockFetch.mockResolvedValue({ active: true, orgId: 'org-2' });
    expect(await resolveLoginOrgId()).toBe('org-2');
    expect(await resolveLoginOrgId()).toBe('org-2');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('asks through the proxy:exec self-introspection, never the license:read report', async () => {
    mockState.current = ready('t-proxy');
    mockFetch.mockResolvedValue({ active: true, orgId: 'org-p' });
    expect(await resolveLoginOrgId()).toBe('org-p');
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('/account/api/v1/proxy/introspect', {
      method: 'POST',
      body: { token: 'self', self: true },
    });
  });

  it('is undefined when the server reports the token inactive', async () => {
    mockState.current = ready('t-dead');
    mockFetch.mockResolvedValue({ active: false });
    expect(await resolveLoginOrgId()).toBeUndefined();
  });

  it('does not cache a failed lookup: the next call asks again', async () => {
    mockState.current = ready('t-failing');
    mockFetch.mockRejectedValueOnce(new Error('server error'));
    await expect(resolveLoginOrgId()).rejects.toThrow('server error');
    mockFetch.mockResolvedValue({ active: true, orgId: 'org-3' });
    expect(await resolveLoginOrgId()).toBe('org-3');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('does not keep the org of a login that changed while the lookup was in flight', async () => {
    mockState.current = ready('t-old');
    mockFetch.mockImplementationOnce(() => {
      mockState.current = ready('t-new');
      return Promise.resolve({ active: true, orgId: 'org-old' });
    });
    mockFetch.mockResolvedValueOnce({ active: true, orgId: 'org-new' });
    expect(await resolveLoginOrgId()).toBe('org-new');
  });

  it('is undefined when there is no login', async () => {
    mockState.current = { kind: 'missing' };
    expect(await resolveLoginOrgId()).toBeUndefined();
  });
});
