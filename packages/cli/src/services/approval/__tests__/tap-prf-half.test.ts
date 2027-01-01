/**
 * The PRF half a tap refreshes (PLAN-cli-approval-tap D8): the raise names an X25519 key only this process holds,
 * the approve page seals the PRF half to it bound to the request and its digest, and only a receipt that admits the
 * command in hand puts that half in the window (`holdPrfHalf`). A half sealed for another request, a decline or a
 * refused receipt holds nothing.
 */

import {
  type ActionReceipt,
  actionMatchCode,
  type RaiseActionRequest,
} from '@rediacc/shared/approval';
import { getCommand } from '@rediacc/shared/cli-contract';
import {
  approvalChallenge,
  cekHandoffEncrypt,
  fromBase64,
  newApprovalNonce,
  randomBytes,
  toBase64,
  toBase64Url,
} from '@rediacc/shared/config-crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { holdPrfHalf } = vi.hoisted(() => ({ holdPrfHalf: vi.fn() }));
vi.mock('../../../adapters/remote-config-adapter.js', () => ({ holdPrfHalf }));

import type { ActionRequestPoll, ActionRequestServer } from '../action-request-client.js';
import {
  newTapPrfSeal,
  prfHalfBinding,
  requestTap,
  TAP_PRF_COMMAND_MS,
  type TapDeps,
  TapRefusedError,
} from '../tap.js';

const STEP_KEY = { key: new Uint8Array(32).fill(7), configId: 'cfg-1', configKeyVersion: 1 };
const DELETE = getCommand('repo delete');
if (!DELETE) throw new Error('the contract lost repo delete');
const RUN = { params: {}, positionals: { ref: 'mail' } };
const REQUESTER = {
  kind: 'cli' as const,
  id: 'device-key-1',
  label: 'laptop',
  deviceLabel: 'laptop',
};
const KEY_ID = 'rdc:pk:split-1';
const NOW = 1_000_000;

async function receiptFor(digest: string, requestId: string): Promise<ActionReceipt> {
  const nonce = newApprovalNonce();
  const challenge = toBase64Url(await approvalChallenge(digest, nonce));
  const clientDataJSON = toBase64Url(
    new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge }))
  );
  return {
    requestId,
    digest,
    userId: 'user-1',
    requesterId: REQUESTER.id,
    nonce,
    assertion: {
      id: 'cred-1',
      response: { clientDataJSON, authenticatorData: 'AA', signature: 'AA' },
    },
    expiresAt: Date.now() + 120_000,
  };
}

/** What the approve page does: import the raise's key and seal the PRF half to it under `binding`. */
async function sealPrf(prf: Uint8Array, prfSealKey: string, binding: string) {
  const spki = fromBase64(prfSealKey);
  const key = await crypto.subtle.importKey(
    'spki',
    spki.buffer.slice(spki.byteOffset, spki.byteOffset + spki.byteLength) as ArrayBuffer,
    { name: 'X25519' },
    false,
    []
  );
  return cekHandoffEncrypt(prf, key, binding);
}

type Raised = RaiseActionRequest & { prfSealKey?: string };

function stubServer(answer: (raised: Raised) => Promise<ActionRequestPoll>) {
  const raised: Raised[] = [];
  const server: ActionRequestServer = {
    raise: vi.fn(async (body: RaiseActionRequest) => {
      raised.push(body as Raised);
      return {
        request: {
          id: 'req-1',
          status: 'pending' as const,
          requesterKind: body.requesterKind,
          requesterId: body.requesterId,
          stepDigest: body.stepDigest,
          summary: body.summary,
          step: body.step,
          matchCode: await actionMatchCode(body.stepDigest, 'req-1'),
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 600_000).toISOString(),
          decidedAt: null,
        },
        approveUrl: 'https://portal.example/account/approve/req-1',
      };
    }),
    withdraw: () => Promise.resolve(),
    poll: vi.fn(() => {
      const first = raised[0];
      if (!first) return Promise.reject(new Error('polled before a raise'));
      return answer(first);
    }),
  };
  return { server, raised };
}

async function deps(server: ActionRequestServer, split = true): Promise<TapDeps> {
  return {
    server,
    write: () => {},
    sleep: () => Promise.resolve(),
    now: () => NOW,
    stepKey: () => Promise.resolve(STEP_KEY),
    ...(split ? { prfSeal: await newTapPrfSeal(KEY_ID) } : {}),
  };
}

const input = { entry: DELETE, run: RUN, requester: REQUESTER };

describe('requestTap: the refreshed PRF half', () => {
  beforeEach(() => holdPrfHalf.mockReset());

  it('raises with a seal key and holds the PRF half a checked receipt brings, for the window', async () => {
    const prf = randomBytes(32);
    const { server, raised } = stubServer(async (r) => ({
      status: 'consumed',
      receipt: await receiptFor(r.stepDigest, 'req-1'),
      sealedPrfHalf: await sealPrf(prf, r.prfSealKey ?? '', prfHalfBinding('req-1', r.stepDigest)),
      windowMinutes: 15,
    }));

    await requestTap(input, await deps(server));

    expect(typeof raised[0]?.prfSealKey).toBe('string');
    expect(holdPrfHalf).toHaveBeenCalledTimes(1);
    expect(holdPrfHalf).toHaveBeenCalledWith(KEY_ID, toBase64(prf), 15 * 60_000, NOW);
  });

  it('a per-command setting (window 0) holds the half for the command in hand only', async () => {
    const prf = randomBytes(32);
    const { server } = stubServer(async (r) => ({
      status: 'consumed',
      receipt: await receiptFor(r.stepDigest, 'req-1'),
      sealedPrfHalf: await sealPrf(prf, r.prfSealKey ?? '', prfHalfBinding('req-1', r.stepDigest)),
      windowMinutes: 0,
    }));

    await requestTap(input, await deps(server));

    expect(holdPrfHalf).toHaveBeenCalledWith(KEY_ID, toBase64(prf), TAP_PRF_COMMAND_MS, NOW);
  });

  it('a PRF half sealed for another request is refused and nothing is held', async () => {
    const { server } = stubServer(async (r) => ({
      status: 'consumed',
      receipt: await receiptFor(r.stepDigest, 'req-1'),
      sealedPrfHalf: await sealPrf(
        randomBytes(32),
        r.prfSealKey ?? '',
        prfHalfBinding('req-2', r.stepDigest)
      ),
      windowMinutes: 15,
    }));

    const error = await requestTap(input, await deps(server)).then(
      () => null,
      (e: unknown) => e
    );

    expect(error).toBeInstanceOf(TapRefusedError);
    expect((error as TapRefusedError).reason).toBe('prf-half-unopened');
    expect(holdPrfHalf).not.toHaveBeenCalled();
  });

  it('a receipt for another digest holds nothing, even with a sealed half beside it', async () => {
    const { server } = stubServer(async (r) => ({
      status: 'consumed',
      receipt: await receiptFor('another-digest', 'req-1'),
      sealedPrfHalf: await sealPrf(
        randomBytes(32),
        r.prfSealKey ?? '',
        prfHalfBinding('req-1', r.stepDigest)
      ),
      windowMinutes: 15,
    }));

    await expect(requestTap(input, await deps(server))).rejects.toBeInstanceOf(TapRefusedError);
    expect(holdPrfHalf).not.toHaveBeenCalled();
  });

  it('a decline holds nothing', async () => {
    const { server } = stubServer(async () => ({ status: 'declined' }));
    await expect(requestTap(input, await deps(server))).rejects.toBeInstanceOf(TapRefusedError);
    expect(holdPrfHalf).not.toHaveBeenCalled();
  });

  it('an unsplit device raises no seal key and holds nothing', async () => {
    const { server, raised } = stubServer(async (r) => ({
      status: 'consumed',
      receipt: await receiptFor(r.stepDigest, 'req-1'),
    }));

    await requestTap(input, await deps(server, false));

    expect(raised[0]?.prfSealKey).toBeUndefined();
    expect(holdPrfHalf).not.toHaveBeenCalled();
  });
});
