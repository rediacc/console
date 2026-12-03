import { type E2eRequestEnvelope, openRequest, sealResponse } from '@rediacc/shared/e2e';
import { describe, expect, it } from 'vitest';
import {
  classifyFetchError,
  RemoteVersionConflictError,
} from '../../../adapters/remote-config-errors.js';
import { ConfigServerError, configServerFetch } from '../config-server-client.js';
import { formatConflictExhausted, formatStaleCacheWarning } from '../remote-cache.js';

async function failure(status: number, body: unknown): Promise<ConfigServerError> {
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
  try {
    await configServerFetch('/account/api/v1/configs/c1', {
      method: 'PUT',
      body: { a: 1 },
      configToken: 'rct_x',
      serverUrl: 'https://account.example.test',
      fetchImpl,
      serverKey: { key: pair.publicKey, keyId: 'k' },
    });
  } catch (error) {
    return error as ConfigServerError;
  }
  throw new Error('expected a throw');
}

const remote = { apiUrl: 'https://account.example.test' } as never;
const lastModified = new Date(Date.now() - 3 * 3_600_000).toISOString();

describe('409 conflict head', () => {
  it('ConfigServerError carries the head the 409 body names', async () => {
    const err = await failure(409, {
      error: 'Version conflict: remote is v9',
      currentVersion: 9,
      lastModified,
      updatedBy: 'Ada',
    });
    expect(err.head).toEqual({ currentVersion: 9, lastModified, updatedBy: 'Ada' });
  });

  it('control: a 409 without a head leaves it unset, and a malformed one too', async () => {
    expect((await failure(409, { error: 'x' })).head).toBeUndefined();
    expect((await failure(409, { error: 'x', currentVersion: 'nine' })).head).toBeUndefined();
  });

  it('RemoteVersionConflictError keeps the structured head', async () => {
    const err = await failure(409, {
      error: 'conflict',
      currentVersion: 9,
      lastModified,
      updatedBy: null,
    });
    const mapped = classifyFetchError(err, remote, 'cfg');
    expect(mapped).toBeInstanceOf(RemoteVersionConflictError);
    expect((mapped as RemoteVersionConflictError).head).toEqual({
      currentVersion: 9,
      lastModified,
      updatedBy: null,
    });
  });
});

describe('wording', () => {
  it('the exhausted message names version, author, age and rdc vault refresh', () => {
    const msg = formatConflictExhausted('cfg', {
      currentVersion: 9,
      lastModified,
      updatedBy: 'Ada',
    });
    expect(msg).toMatch(/still conflicting/);
    expect(msg).toContain('v9');
    expect(msg).toContain('Ada');
    expect(msg).toContain('3h');
    expect(msg).toMatch(/rdc .*vault refresh/);
  });

  it('control: without a head the message still says still conflicting and names refresh', () => {
    const msg = formatConflictExhausted('cfg', undefined);
    expect(msg).toMatch(/still conflicting/);
    expect(msg).toMatch(/rdc .*vault refresh/);
    expect(msg).not.toContain('undefined');
  });

  it('the offline warning says the server version is unknown', () => {
    const msg = formatStaleCacheWarning(
      { apiUrl: 'https://s', cachedVersion: 4, cachedAt: lastModified } as never,
      'cfg'
    );
    expect(msg).toMatch(/server's current version is unknown/);
  });
});
