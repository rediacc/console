/**
 * How a command service redeems the approval of a run: once, at the account server, for the person and the organization that it
 * looked up itself and for the run that it opened. Whatever is no clear yes for exactly that lets nothing in.
 */

import { relayedRunDigest } from '@rediacc/shared/approval';
import { approvalChallenge, newApprovalNonce, toBase64Url } from '@rediacc/shared/config-crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { REDEEM_TIMEOUT_MS, type RelayedRun, redeemPass } from '../relayed-pass.js';

const RUN = '11111111-2222-4333-8444-555555555555';
const REQUEST = '99999999-2222-4333-8444-555555555555';
const SECRET = 'a'.repeat(43);
const STEP = 'b'.repeat(64);

const runOf = async (): Promise<RelayedRun> => ({
  pass: { requestId: REQUEST, pollSecret: SECRET },
  digest: await relayedRunDigest(STEP, RUN),
  runRequestId: RUN,
  principal: { userId: 'ann', orgId: 'org-1', tokenId: 'token-of-the-run' } as never,
});

async function receiptOf(run: RelayedRun, over: object = {}) {
  const nonce = newApprovalNonce();
  const challenge = toBase64Url(await approvalChallenge(run.digest, nonce));
  const clientDataJSON = toBase64Url(new TextEncoder().encode(JSON.stringify({ challenge })));
  return {
    requestId: REQUEST,
    digest: run.digest,
    userId: 'ann',
    orgId: 'org-1',
    requesterId: 'device-1',
    runRequestId: RUN,
    nonce,
    assertion: { id: 'c', response: { clientDataJSON, authenticatorData: 'a', signature: 's' } },
    expiresAt: Date.now() + 60_000,
    ...over,
  };
}

/** An account server that answers as told, and what it was asked. */
function account(answer: (init: RequestInit) => Response | Promise<Response>) {
  const asked: { url: string; headers: Headers; body: unknown }[] = [];
  const fetchImpl = ((url: string | URL, init: RequestInit = {}) => {
    const body = JSON.parse(String(init.body)) as unknown;
    asked.push({ url: String(url), headers: new Headers(init.headers), body });
    return Promise.resolve(answer(init));
  }) as typeof fetch;
  return { asked, fetchImpl };
}

describe('redeemPass', () => {
  beforeEach(() => {
    vi.stubEnv('REDIACC_TOKEN', 'rdt_executor');
    vi.stubEnv('REDIACC_ACCOUNT_SERVER', 'https://account.test');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('asks once, at the request of the pass, for the person and organization of the bearer', async () => {
    const run = await runOf();
    const receipt = await receiptOf(run);
    const { asked, fetchImpl } = account(() => Response.json({ status: 'consumed', receipt }));
    expect(await redeemPass(run, fetchImpl)).toBe(true);
    expect(asked).toHaveLength(1);
    expect(new URL(asked[0].url).pathname).toBe(
      `/account/api/v1/proxy/account/action-requests/${REQUEST}/poll`
    );
    expect(asked[0].headers.get('X-Rediacc-On-Behalf-Of')).toBe('token-of-the-run');
    expect(asked[0].body).toEqual({
      pollSecret: SECRET,
      expected: { digest: run.digest, userId: 'ann', orgId: 'org-1' },
    });
  });

  it.each([
    ['another person', { userId: 'bob' }],
    ['another organization', { orgId: 'org-2' }],
    ['another sending', { runRequestId: '11111111-2222-4333-8444-555555555556' }],
    ['a run that is over', { expiresAt: 1 }],
  ])('takes no receipt for %s', async (_what, over) => {
    const run = await runOf();
    const receipt = await receiptOf(run, over);
    const { fetchImpl } = account(() => Response.json({ status: 'consumed', receipt }));
    expect(await redeemPass(run, fetchImpl)).toBe(false);
  });

  it.each([
    ['approved, and not handed over', () => Response.json({ status: 'approved' })],
    ['used before', () => Response.json({ code: 'ACTION_REQUEST_CONSUMED' }, { status: 409 })],
    ['unknown', () => Response.json({ code: 'ACTION_REQUEST_NOT_FOUND' }, { status: 404 })],
    ['a fault', () => new Response('no', { status: 503 })],
    ['no JSON', () => new Response('<html>', { status: 200 })],
    ['without a receipt', () => Response.json({ status: 'consumed' })],
    ['no connection', () => Promise.reject(new TypeError('fetch failed'))],
  ])('is no yes when the answer is %s, and it does not ask again', async (_what, answer) => {
    const { asked, fetchImpl } = account(answer);
    expect(await redeemPass(await runOf(), fetchImpl)).toBe(false);
    expect(asked).toHaveLength(1);
  });

  it('takes a receipt only with the answer that it was handed over now', async () => {
    const run = await runOf();
    const receipt = await receiptOf(run);
    const { fetchImpl } = account(() => Response.json({ status: 'approved', receipt }));
    expect(await redeemPass(run, fetchImpl)).toBe(false);
  });

  it('waits five seconds for the answer and no longer', async () => {
    const given = vi.spyOn(AbortSignal, 'timeout');
    const ended = new AbortController();
    given.mockReturnValue(ended.signal);
    const { fetchImpl } = account(
      (init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
        })
    );
    const answer = redeemPass(await runOf(), fetchImpl);
    expect(given).toHaveBeenCalledWith(5_000);
    expect(REDEEM_TIMEOUT_MS).toBe(5_000);
    await new Promise((resolve) => setTimeout(resolve, 20));
    ended.abort();
    expect(await answer).toBe(false);
    given.mockRestore();
  });
});
