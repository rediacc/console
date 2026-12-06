/**
 * The words `rdc` prints for the account server's 403 ORG_TWO_FACTOR_REQUIRED (PLAN-org-security-levels
 * D4, box T5), with the real English catalogue and the body the server really sends
 * (private/account/src/middleware/require-org-2fa.ts: `{error, code, orgId, setupUrl}` at the top
 * level). A suspended member's call must name the organization and the setup URL, and fail.
 */

import { type E2eRequestEnvelope, openRequest, sealResponse } from '@rediacc/shared/e2e';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../core/request-context.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../core/request-context.js')>()),
  writeStderr: vi.fn(),
}));

import { type AccountFetchError, accountServerFetch } from '../account-client.js';

async function tunnel(status: number, body: unknown) {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    const { aesKey } = await openRequest(
      pair.privateKey,
      JSON.parse(init.body as string) as E2eRequestEnvelope
    );
    const envelope = await sealResponse(aesKey, status, JSON.stringify(body));
    return new Response(JSON.stringify(envelope), { status: 200 });
  }) as unknown as typeof fetch;
  return { fetchImpl, serverKey: { key: pair.publicKey, keyId: 'test-key' } };
}

async function refuse(body: unknown): Promise<AccountFetchError> {
  const t = await tunnel(403, body);
  return (await accountServerFetch('/account/api/v1/configs/list', {
    method: 'GET',
    token: 'rdt_x',
    serverUrl: 'https://account.example.test',
    fetchImpl: t.fetchImpl,
    serverKey: t.serverKey,
  }).catch((e: unknown) => e)) as AccountFetchError;
}

describe('the org 2FA refusal, in English', () => {
  it('names the organization and the setup URL on one line', async () => {
    const setupUrl = 'https://account.example.test/account/settings';
    const error = await refuse({
      error:
        'This organization requires two-factor authentication. Enable it in your account settings to continue.',
      code: 'ORG_TWO_FACTOR_REQUIRED',
      orgId: 'org_42',
      setupUrl,
    });
    expect(error).toBeInstanceOf(Error);
    expect(error.code).toBe('ORG_TWO_FACTOR_REQUIRED');
    expect(error.status).toBe(403);
    expect(error.message).toMatch(/^The organization org_42 requires two-factor authentication/);
    expect(error.message).toContain(setupUrl);
    expect(error.message).not.toContain('\n');
  });

  it('reads the fields from details as well', async () => {
    const error = await refuse({
      error: 'x',
      code: 'ORG_TWO_FACTOR_REQUIRED',
      details: { orgId: 'org_7', setupUrl: 'https://a.test/account/settings' },
    });
    expect(error.message).toContain('org_7');
    expect(error.message).toContain('https://a.test/account/settings');
  });

  it('still names the organization when the body carries no setup URL', async () => {
    const error = await refuse({ error: 'x', code: 'ORG_TWO_FACTOR_REQUIRED', orgId: 'org_9' });
    expect(error.code).toBe('ORG_TWO_FACTOR_REQUIRED');
    expect(error.message).toContain('org_9');
    expect(error.message).not.toContain('undefined');
    expect(error.message).not.toContain('{{');
  });

  it('names the setup URL with no organization when the body carries no orgId', async () => {
    const setupUrl = 'https://b.test/account/settings';
    const error = await refuse({ error: 'x', code: 'ORG_TWO_FACTOR_REQUIRED', setupUrl });
    expect(error.code).toBe('ORG_TWO_FACTOR_REQUIRED');
    expect(error.message).toMatch(/^This organization requires two-factor authentication/);
    expect(error.message).toContain(setupUrl);
    expect(error.message).not.toContain('undefined');
    expect(error.message).not.toContain('{{');
  });

  it('falls back to the account settings line when the body carries neither field', async () => {
    const error = await refuse({ error: 'x', code: 'ORG_TWO_FACTOR_REQUIRED' });
    expect(error.code).toBe('ORG_TWO_FACTOR_REQUIRED');
    expect(error.message).toMatch(/^This organization requires two-factor authentication/);
    expect(error.message).toContain('in your account settings');
    expect(error.message).not.toContain('undefined');
    expect(error.message).not.toContain('{{');
  });
});
