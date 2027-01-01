/**
 * The words `rdc` prints for the account server's organization-session refusals, with the real English
 * catalogue and the bodies the server really sends (top-level fields beside `error` and `code`, as
 * private/account/src/middleware/org-gate.ts, routes/organization.ts and routes/auth.ts build them).
 * Each refusal names the organization or the sign-in URL on one line and rejects, so the command exits
 * non-zero.
 */

import { type E2eRequestEnvelope, openRequest, sealResponse } from '@rediacc/shared/e2e';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../core/request-context.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../core/request-context.js')>()),
  writeStderr: vi.fn(),
}));

import { type AccountFetchError, accountServerFetch } from '../account-client.js';

async function refused(status: number, body: unknown, path: string): Promise<AccountFetchError> {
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
  return (await accountServerFetch(path, {
    method: 'GET',
    token: 'rdt_x',
    serverUrl: 'https://account.example.test',
    fetchImpl,
    serverKey: { key: pair.publicKey, keyId: 'test-key' },
  }).catch((e: unknown) => e)) as AccountFetchError;
}

describe('the organization-session refusals, in English', () => {
  it('ORG_SESSION_MISMATCH names the organization the session is bound to', async () => {
    const error = await refused(
      403,
      {
        error: 'The request names an organization this session is not bound to',
        code: 'ORG_SESSION_MISMATCH',
        sessionOrgId: 'org_bound_1',
      },
      '/account/api/v1/organization?orgId=org_other'
    );
    expect(error).toBeInstanceOf(Error);
    expect(error.status).toBe(403);
    expect(error.code).toBe('ORG_SESSION_MISMATCH');
    expect(error.message).toContain('org_bound_1');
    expect(error.message).not.toContain('{{');
    expect(error.message).not.toContain('\n');
  });

  it('SSO_REQUIRED names the organization sign-in URL', async () => {
    const loginUrl = 'https://account.example.test/account/login/acme';
    const error = await refused(
      403,
      { error: 'This organization requires its own sign-in', code: 'SSO_REQUIRED', loginUrl },
      '/account/api/v1/organization/switch'
    );
    expect(error.status).toBe(403);
    expect(error.code).toBe('SSO_REQUIRED');
    expect(error.message).toContain(loginUrl);
    expect(error.message).not.toContain('{{');
    expect(error.message).not.toContain('\n');
  });

  it('SSO_REQUIRED without a URL still says to sign in to the organization', async () => {
    const error = await refused(
      403,
      { error: 'This organization requires its own sign-in', code: 'SSO_REQUIRED' },
      '/account/api/v1/organization/switch'
    );
    expect(error.code).toBe('SSO_REQUIRED');
    expect(error.message).toMatch(/sign in/i);
    expect(error.message).not.toContain('{{');
    expect(error.message).not.toContain('undefined');
  });

  it('SESSION_REBIND names the reason and the way back in', async () => {
    const error = await refused(
      401,
      {
        error: 'The session must sign in again',
        code: 'SESSION_REBIND',
        reason: 'membership_removed',
      },
      '/account/api/v1/auth/refresh'
    );
    expect(error.status).toBe(401);
    expect(error.code).toBe('SESSION_REBIND');
    expect(error.message).toContain('membership_removed');
    expect(error.message).toContain('rdc auth login');
    expect(error.message).not.toContain('{{');
    expect(error.message).not.toContain('\n');
  });

  it('reads the fields from under `details` when the server nests them', async () => {
    const error = await refused(
      403,
      {
        error: 'The request names an organization this session is not bound to',
        code: 'ORG_SESSION_MISMATCH',
        details: { sessionOrgId: 'org_nested_1' },
      },
      '/account/api/v1/organization?orgId=org_other'
    );
    expect(error.message).toContain('org_nested_1');
  });

  it('keeps a top-level field when `details` is present but lacks it', async () => {
    const loginUrl = 'https://account.example.test/account/login/acme';
    const error = await refused(
      403,
      { error: 'x', code: 'SSO_REQUIRED', loginUrl, details: { other: 1 } },
      '/account/api/v1/organization/switch'
    );
    expect(error.message).toContain(loginUrl);
  });

  it('keeps a top-level sessionOrgId when `details` is present but lacks it', async () => {
    const error = await refused(
      403,
      {
        error: 'x',
        code: 'ORG_SESSION_MISMATCH',
        sessionOrgId: 'org_top_1',
        details: { other: 1 },
      },
      '/account/api/v1/organization?orgId=org_other'
    );
    expect(error.message).toContain('org_top_1');
    expect(error.message).not.toContain('{{');
  });

  it('ORG_SESSION_MISMATCH without an organization id prints no empty slot', async () => {
    const error = await refused(
      403,
      { error: 'x', code: 'ORG_SESSION_MISMATCH' },
      '/account/api/v1/organization?orgId=org_other'
    );
    expect(error.message).toContain('another organization');
    expect(error.message).not.toContain('{{');
  });

  it('SESSION_REBIND without a reason does not invent one', async () => {
    const error = await refused(
      401,
      { error: 'x', code: 'SESSION_REBIND' },
      '/account/api/v1/auth/refresh'
    );
    expect(error.message).not.toContain('unbound');
    expect(error.message).not.toContain('()');
    expect(error.message).toContain('rdc auth login');
    expect(error.message).not.toContain('{{');
  });
});

describe('refusal fields split between the top level and `details`', () => {
  it('TERMS_ACCEPTANCE_REQUIRED reads flag and env from the top level beside a details object', async () => {
    const error = await refused(
      403,
      {
        error: 'Terms acceptance required',
        code: 'TERMS_ACCEPTANCE_REQUIRED',
        flag: '--accept-terms',
        env: 'REDIACC_ACCEPT_TERMS',
        details: { url: 'https://account.example.test/terms/7' },
      },
      '/account/api/v1/subscription'
    );
    expect(error.code).toBe('TERMS_ACCEPTANCE_REQUIRED');
    expect(error.message).toContain('https://account.example.test/terms/7');
    expect(error.message).toContain('--accept-terms');
    expect(error.message).toContain('REDIACC_ACCEPT_TERMS');
  });

  it('a generic refusal keeps the top-level fields and the details fields on error.details', async () => {
    const error = await refused(
      403,
      { error: 'No', code: 'SOME_REFUSAL', rebind: 'relogin', details: { reason: 'x' } },
      '/account/api/v1/subscription'
    );
    expect(error.details?.rebind).toBe('relogin');
    expect(error.details?.reason).toBe('x');
  });
});
