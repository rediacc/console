/**
 * The headers a caller adds to an account request (the receipt of an approval) travel on each of its three ways, and take
 * the place of none that the client sets itself.
 */
import { type E2eRequestEnvelope, openRequest, sealResponse } from '@rediacc/shared/e2e';
import { describe, expect, it } from 'vitest';
import { accountServerFetch, ON_BEHALF_OF_HEADER } from '../account-client.js';
import { withExecutorPrincipal } from '../executor-principal.js';

const PATH = '/account/api/v1/backups/lineages/11111111-1111-4111-8111-111111111111';
const added = { 'X-Console-Receipt': 'the-receipt', Authorization: 'Bearer another' };
type Sent = Record<string, string>;

async function tunnel() {
  const pair = (await crypto.subtle.generateKey({ name: 'X25519' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const sent: Sent[] = [];
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    const envelope = JSON.parse(init.body as string) as E2eRequestEnvelope;
    const { innerRequest, aesKey } = await openRequest(pair.privateKey, envelope);
    // The receipt is for the account server alone: the outer request does not show it.
    expect(JSON.stringify(init.headers)).not.toContain('the-receipt');
    sent.push(innerRequest.headers as Sent);
    return new Response(JSON.stringify(await sealResponse(aesKey, 200, '{}')));
  }) as unknown as typeof fetch;
  const options = { serverKey: { key: pair.publicKey, keyId: 'k' }, fetchImpl };
  return { sent, options };
}
const base = { method: 'DELETE', token: 'mine', serverUrl: 'https://acct.example', headers: added };

describe('a header the caller adds', () => {
  it('goes through the tunnel', async () => {
    const { sent, options } = await tunnel();
    await accountServerFetch(PATH, { ...base, ...options });
    expect(sent[0]).toMatchObject({
      'X-Console-Receipt': 'the-receipt',
      Authorization: 'Bearer mine',
    });
  });

  it('goes over the executor route of a served command', async () => {
    const sent: Sent[] = [];
    const fetchImpl = ((_url: string, init: RequestInit) => {
      sent.push(init.headers as Sent);
      return Promise.resolve(new Response('{}'));
    }) as unknown as typeof fetch;
    const headers = { ...added, [ON_BEHALF_OF_HEADER]: 'tok-2' };
    await withExecutorPrincipal({ tokenId: 'tok-1' }, () =>
      accountServerFetch(PATH, { ...base, headers, fetchImpl })
    );
    expect(sent[0]).toMatchObject({
      'X-Console-Receipt': 'the-receipt',
      Authorization: 'Bearer mine',
      [ON_BEHALF_OF_HEADER]: 'tok-1',
    });
  });

  it('goes through the tunnel of a daemon', async () => {
    const { sent, options } = await tunnel();
    await withExecutorPrincipal({ tokenId: 'tok-1', sealed: true }, () =>
      accountServerFetch(PATH, { ...base, ...options })
    );
    expect(sent[0]).toMatchObject({
      'X-Console-Receipt': 'the-receipt',
      [ON_BEHALF_OF_HEADER]: 'tok-1',
    });
  });
});
