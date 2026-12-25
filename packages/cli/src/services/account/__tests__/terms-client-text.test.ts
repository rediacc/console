/**
 * The words `rdc` prints for the account server's 403 TERMS_ACCEPTANCE_REQUIRED, with the real
 * English catalogue and the body the server really sends (top-level fields, as
 * private/account/tests/integration/terms-pending-config-unlock.test.ts pins it). A config enroll
 * or device-token renewal refused while a new Terms version is pending must name the cause and the
 * accept page, not only "Read them at ...".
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

describe('the Terms refusal of a config enroll, in English', () => {
  it('names the unaccepted Terms, the document and the accept page on one line', async () => {
    const acceptUrl = 'https://account.example.test/account/terms';
    const url = 'https://www.example.test/en/terms/';
    const t = await tunnel(403, {
      error: `Accept the Terms of Service (version 2026-12-01) to continue: ${url}`,
      code: 'TERMS_ACCEPTANCE_REQUIRED',
      version: '2026-12-01',
      sha256: 'a'.repeat(64),
      url,
      acceptUrl,
    });
    const error = (await accountServerFetch('/account/api/v1/configs/machine-enroll', {
      method: 'POST',
      body: { machineSecretId: 'm1' },
      token: 'rdt_x',
      serverUrl: 'https://account.example.test',
      fetchImpl: t.fetchImpl,
      serverKey: t.serverKey,
    }).catch((e: unknown) => e)) as AccountFetchError;
    expect(error.code).toBe('TERMS_ACCEPTANCE_REQUIRED');
    expect(error.message).toMatch(/^The Terms of Service in force have not been accepted/);
    expect(error.message).toContain(url);
    expect(error.message).toContain(acceptUrl);
    expect(error.message).not.toContain('\n');
  });
});

describe('the refusal of a text that the server does not show now', () => {
  it.each([
    ['TERMS_VERSION_NOT_PUBLISHED', /published version is 2026-11-11\..*rdc update/],
    ['TEXT_VERSION_CHANGED', /statement about Russia.*rdc update/],
  ])('%s says what to do, and not to load a page', async (code, words) => {
    const error = 'This version is not published. Load the page again.';
    const t = await tunnel(409, { error, code, version: '2026-11-11' });
    const thrown = (await accountServerFetch('/account/api/v1/licenses/free', {
      ...{ method: 'POST', body: {}, noAuth: true },
      ...{ serverUrl: 'https://account.example.test' },
      ...{ fetchImpl: t.fetchImpl, serverKey: t.serverKey },
    }).catch((e: unknown) => e)) as AccountFetchError;
    expect(thrown).toMatchObject({ status: 409, code });
    expect(thrown.message).toMatch(words);
    expect(thrown.message).not.toContain('page');
  });
});
