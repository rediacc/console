import { type E2eRequestEnvelope, openRequest, sealResponse } from '@rediacc/shared/e2e';
import { describe, expect, it } from 'vitest';
import { ConfigServerError, configServerFetch } from '../config-server-client.js';

/** A tunnel server that answers every request with the given inner status and body. */
async function answering(status: number, body: unknown) {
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

async function failure(status: number, body: unknown): Promise<ConfigServerError> {
  const seam = await answering(status, body);
  try {
    await configServerFetch('/account/api/v1/configs/c1', {
      method: 'PUT',
      body: { a: 1 },
      configToken: 'rct_x',
      serverUrl: 'https://account.example.test',
      ...seam,
    });
  } catch (error) {
    expect(error).toBeInstanceOf(ConfigServerError);
    return error as ConfigServerError;
  }
  throw new Error('expected configServerFetch to throw');
}

describe('configServerFetch fills existingConfigId from a 409 body', () => {
  it.each(['config_exists_for_team', 'config_name_taken'])(
    '%s with a string configId carries it',
    async (code) => {
      const err = await failure(409, {
        error: 'held',
        code,
        configId: 'cfg-1',
        newServerToken: 't2',
      });
      expect(err.status).toBe(409);
      expect(err.code).toBe(code);
      expect(err.existingConfigId).toBe('cfg-1');
      expect(err.newServerToken).toBe('t2');
    }
  );

  it('control: another code with a configId leaves existingConfigId unset', async () => {
    const err = await failure(409, { error: 'x', code: 'precondition_failed', configId: 'cfg-1' });
    expect(err.existingConfigId).toBeUndefined();
  });

  it('control: a non-string configId leaves existingConfigId unset', async () => {
    const err = await failure(409, { error: 'x', code: 'config_exists_for_team', configId: 7 });
    expect(err.existingConfigId).toBeUndefined();
  });

  it('control: a 409 without a code leaves existingConfigId unset', async () => {
    const err = await failure(409, { error: 'Version conflict', configId: 'cfg-1' });
    expect(err.existingConfigId).toBeUndefined();
  });
});
