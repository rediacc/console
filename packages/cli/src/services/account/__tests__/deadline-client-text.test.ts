/**
 * The words `rdc` prints when the account server answers HTTP 504 `{error: 'deadline'}` from its request
 * deadline (private/account/src/middleware/deadline.ts). The bare word `deadline` named no step and no cause.
 */

import { type E2eRequestEnvelope, openRequest, sealResponse } from '@rediacc/shared/e2e';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../core/request-context.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../core/request-context.js')>()),
  writeStderr: vi.fn(),
}));

import { ACCOUNT_DEADLINE, type AccountFetchError, accountServerFetch } from '../account-client.js';

async function expire(path: string, method: string, body: unknown): Promise<AccountFetchError> {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    const { aesKey } = await openRequest(
      pair.privateKey,
      JSON.parse(init.body as string) as E2eRequestEnvelope
    );
    const envelope = await sealResponse(aesKey, 504, JSON.stringify(body));
    return new Response(JSON.stringify(envelope), { status: 200 });
  }) as unknown as typeof fetch;
  return (await accountServerFetch(path, {
    method,
    token: 'rdt_x',
    serverUrl: 'https://account.example.test',
    fetchImpl,
    serverKey: { key: pair.publicKey, keyId: 'test-key' },
  }).catch((e: unknown) => e)) as AccountFetchError;
}

describe('the request deadline, in English', () => {
  it('names the retention preview step, the server as the cause, and a retry hint', async () => {
    const error = await expire('/account/api/v1/backups/retention/preview?lineage=g', 'GET', {
      error: 'deadline',
    });
    expect(error.status).toBe(504);
    expect(error.code).toBe(ACCOUNT_DEADLINE);
    expect(error.message).toContain('request deadline during the backup retention preview');
    expect(error.message).toContain('not the connection');
    expect(error.message).toContain('Try again');
    expect(error.message).not.toBe('deadline');
  });

  it('names an unlisted call by its request line', async () => {
    const error = await expire('/account/api/v1/backups/stores/s1/verify', 'POST', {
      error: 'deadline',
      writeOutcome: 'unknown',
    });
    expect(error.message).toContain('during POST /backups/stores/s1/verify');
  });

  it('says a write may have gone through when the server reports its outcome unknown', async () => {
    const error = await expire('/account/api/v1/backups/stores/s1/verify', 'POST', {
      error: 'deadline',
      writeOutcome: 'unknown',
    });
    expect(error.message).toContain('outcome of this change is unknown');
    expect(error.message).not.toContain('Nothing was changed');
  });

  it('tells a read with an unknown outcome that repeating it is safe', async () => {
    const error = await expire('/account/api/v1/backups/usage', 'GET', {
      error: 'deadline',
      writeOutcome: 'unknown',
    });
    expect(error.message).toContain('Try again');
    expect(error.message).not.toContain('check its state');
  });

  it('leaves a 504 with another body alone', async () => {
    const error = await expire('/account/api/v1/backups/usage', 'GET', { error: 'upstream down' });
    expect(error.message).toBe('upstream down');
    expect(error.code).toBeUndefined();
  });
});
