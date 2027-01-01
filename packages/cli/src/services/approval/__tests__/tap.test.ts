/**
 * The CLI's approval tap (PLAN-cli-approval-tap D4, box AP4): a gated command with no receipt raises and waits, a
 * declined request exits non-zero with the decline reason, a receipt for another digest is refused before
 * dispatch, and a non-gated command raises nothing. The account server is a stub that answers like the real
 * routes; the receipt's assertion is built over the real `approvalChallenge`, so the digest binding is the one the
 * account and the executor check.
 */

import { hashedStepDigest } from '@rediacc/shared/advisory';
import {
  type ActionReceipt,
  actionMatchCode,
  type RaiseActionRequest,
  RaiseActionRequestSchema,
  runStepDigest,
  statedDigestMatches,
} from '@rediacc/shared/approval';
import { getCommand } from '@rediacc/shared/cli-contract';
import { approvalChallenge, newApprovalNonce, toBase64Url } from '@rediacc/shared/config-crypto';
import { describe, expect, it, vi } from 'vitest';
import type { ActionRequestPoll, ActionRequestServer } from '../action-request-client.js';
import { requestTap, type TapDeps, TapRefusedError } from '../tap.js';

const STEP_KEY = { key: new Uint8Array(32).fill(7), configId: 'cfg-1', configKeyVersion: 1 };
const DELETE = getCommand('repo delete');
const LIST = getCommand('repo list');
if (!DELETE || !LIST) throw new Error('the contract lost repo delete or repo list');

const RUN = { params: {}, positionals: { ref: 'mail' } };
const REQUESTER = {
  kind: 'cli' as const,
  id: 'device-key-1',
  label: 'laptop',
  deviceLabel: 'laptop',
};

/** A receipt the approver's tap would redeem for `digest`, signed over the real challenge. */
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

/** A server stub: the raise is recorded, and each poll answers the next scripted status. */
function stubServer(polls: Array<(raised: RaiseActionRequest) => Promise<ActionRequestPoll>>) {
  const raised: RaiseActionRequest[] = [];
  let polled = 0;
  const server: ActionRequestServer = {
    raise: vi.fn(async (body: RaiseActionRequest) => {
      // What the account server does before it stores a raise: the wire schema, then the digest recomputed from the
      // submitted step.
      const parsed = RaiseActionRequestSchema.safeParse(body);
      if (!parsed.success) throw new Error(`raise refused: ${parsed.error.message}`);
      if (!(await statedDigestMatches(parsed.data.step, parsed.data.stepDigest))) {
        throw new Error('raise refused: ACTION_REQUEST_DIGEST_MISMATCH');
      }
      raised.push(body);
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
      const next = polls[Math.min(polled, polls.length - 1)];
      polled += 1;
      if (!next || !raised[0]) return Promise.reject(new Error('polled before a raise'));
      return next(raised[0]);
    }),
  };
  return { server, raised };
}

function deps(server: ActionRequestServer) {
  const lines: string[] = [];
  const slept: number[] = [];
  const d: TapDeps = {
    server,
    write: (line) => lines.push(line),
    sleep: (ms) => {
      slept.push(ms);
      return Promise.resolve();
    },
    now: () => Date.now(),
    stepKey: () => Promise.resolve(STEP_KEY),
  };
  return { d, lines, slept };
}

describe('requestTap', () => {
  it('a gated command with no receipt raises, prints the URL and match code, and waits for the tap', async () => {
    const { server, raised } = stubServer([
      async () => ({ status: 'pending' }),
      async () => ({ status: 'pending' }),
      async (r) => ({ status: 'consumed', receipt: await receiptFor(r.stepDigest, 'req-1') }),
    ]);
    const { d, lines, slept } = deps(server);
    d.qr = (url) => [`QR of ${url}`];
    const tap = await requestTap({ entry: DELETE, run: RUN, requester: REQUESTER }, d);

    expect(server.raise).toHaveBeenCalledTimes(1);
    const body = raised[0];
    expect(body?.stepDigest).toBe(
      await runStepDigest(
        { pathKey: 'repo delete', params: {}, positionals: { ref: 'mail' } },
        STEP_KEY
      )
    );
    expect(body?.summary).toMatchObject({
      command: 'rdc repo delete mail',
      repo: 'mail',
      grand: true,
    });
    expect(body?.pollVerifier).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(lines.join('\n')).toContain('https://portal.example/account/approve/req-1');
    expect(lines).toContain('QR of https://portal.example/account/approve/req-1');
    const code = await actionMatchCode(body?.stepDigest ?? '', 'req-1');
    expect(lines).toContain(`Match code: ${code}`);
    // It waited: three polls, each after a growing pause of at least the server's one second.
    expect(server.poll).toHaveBeenCalledTimes(3);
    expect(slept[0]).toBeGreaterThanOrEqual(1_000);
    expect(slept[2]).toBeGreaterThan(slept[0] ?? 0);
    expect(tap?.digest).toBe(body?.stepDigest);
    expect(tap?.approval.nonce).toBe(tap?.receipt.nonce);
  });

  it('the link and the code of the server are shown without a sequence that drives the terminal', async () => {
    const { server } = stubServer([
      async (r) => ({ status: 'consumed', receipt: await receiptFor(r.stepDigest, 'req-1') }),
    ]);
    const raise = async (body: RaiseActionRequest) => {
      const { request, approveUrl } = await server.raise(body);
      const matchCode = `${request.matchCode}\u001b[2J`;
      return {
        request: { ...request, matchCode },
        approveUrl: `${approveUrl}\u001b]0;title\u0007`,
      };
    };
    const { d, lines } = deps({ ...server, raise });
    d.qr = (url) => [`QR of ${url}`];
    const tap = await requestTap({ entry: DELETE, run: RUN, requester: REQUESTER }, d);

    expect(lines.filter((line) => /\p{Cc}/u.test(line))).toEqual([]);
    expect(lines).toContain('QR of https://portal.example/account/approve/req-1');
    expect(lines).toContain(`Match code: ${await actionMatchCode(tap?.digest ?? '', 'req-1')}`);
  });

  it('a declined request exits non-zero with the decline reason, and the command never dispatches', async () => {
    const { server } = stubServer([async () => ({ status: 'declined' })]);
    const dispatch = vi.fn();
    const outcome = await requestTap(
      { entry: DELETE, run: RUN, requester: REQUESTER },
      deps(server).d
    )
      .then(dispatch)
      .catch((error: unknown) => error);
    expect(dispatch).not.toHaveBeenCalled();
    expect(outcome).toBeInstanceOf(TapRefusedError);
    const refused = outcome as TapRefusedError;
    expect(refused.reason).toBe('declined');
    expect(refused.message).toMatch(/declined/);
    expect(refused.exitCode).not.toBe(0);
    expect(refused.details?.[0]).toBe('APPROVAL_DECLINED');
  });

  it('a decline from the notification is reported as such, and the command never dispatches', async () => {
    const { server } = stubServer([async () => ({ status: 'declined', declinedVia: 'link' })]);
    const outcome = await requestTap(
      { entry: DELETE, run: RUN, requester: REQUESTER },
      deps(server).d
    ).catch((error: unknown) => error);
    expect(outcome).toBeInstanceOf(TapRefusedError);
    const refused = outcome as TapRefusedError;
    expect(refused.reason).toBe('declined');
    expect(refused.message).toMatch(/declined this command from the notification/);
    expect(refused.exitCode).not.toBe(0);
    expect(refused.details?.[0]).toBe('APPROVAL_DECLINED');
  });

  it('a receipt for another digest is refused before dispatch', async () => {
    const other = await runStepDigest(
      { pathKey: 'repo delete', positionals: { ref: 'other' } },
      STEP_KEY
    );
    const { server } = stubServer([
      async () => ({ status: 'consumed', receipt: await receiptFor(other, 'req-1') }),
    ]);
    const dispatch = vi.fn();
    const outcome = await requestTap(
      { entry: DELETE, run: RUN, requester: REQUESTER },
      deps(server).d
    )
      .then(dispatch)
      .catch((error: unknown) => error);
    expect(dispatch).not.toHaveBeenCalled();
    expect((outcome as TapRefusedError).reason).toBe('digest-mismatch');
  });

  it('a receipt minted for another requester is refused', async () => {
    const { server } = stubServer([
      async (r) => ({
        status: 'consumed',
        receipt: { ...(await receiptFor(r.stepDigest, 'req-1')), requesterId: 'device-key-2' },
      }),
    ]);
    const outcome = await requestTap(
      { entry: DELETE, run: RUN, requester: REQUESTER },
      deps(server).d
    ).catch((error: unknown) => error);
    expect((outcome as TapRefusedError).reason).toBe('other-requester');
  });

  it('an expired request ends the wait with a refusal', async () => {
    const { server } = stubServer([async () => ({ status: 'expired' })]);
    const outcome = await requestTap(
      { entry: DELETE, run: RUN, requester: REQUESTER },
      deps(server).d
    ).catch((error: unknown) => error);
    expect((outcome as TapRefusedError).reason).toBe('expired');
  });

  it('a 429 from a poll that came too fast is waited out, not fatal', async () => {
    const tooFast = Object.assign(new Error('Poll at most once a second'), { status: 429 });
    const { server } = stubServer([
      () => Promise.reject(tooFast),
      async (r) => ({ status: 'consumed', receipt: await receiptFor(r.stepDigest, 'req-1') }),
    ]);
    const tap = await requestTap({ entry: DELETE, run: RUN, requester: REQUESTER }, deps(server).d);
    expect(tap?.requestId).toBe('req-1');
  });

  it('a non-gated command raises nothing', async () => {
    const { server } = stubServer([async () => ({ status: 'pending' })]);
    expect(
      await requestTap({ entry: LIST, run: { params: {} }, requester: REQUESTER }, deps(server).d)
    ).toBeNull();
    // A preview of a destructive command cannot act, so it raises nothing either.
    expect(
      await requestTap(
        {
          entry: DELETE,
          run: { params: { 'dry-run': true }, positionals: { ref: 'mail' } },
          requester: REQUESTER,
        },
        deps(server).d
      )
    ).toBeNull();
    expect(server.raise).not.toHaveBeenCalled();
  });

  it('masks a sensitive param in the command line the approve page draws', async () => {
    const { server, raised } = stubServer([
      async (r) => ({ status: 'consumed', receipt: await receiptFor(r.stepDigest, 'req-1') }),
    ]);
    const rotate = getCommand('config field rotate');
    if (!rotate) throw new Error('the contract lost config field rotate');
    await requestTap(
      { entry: rotate, run: { params: { new: 'hunter2' } }, requester: REQUESTER },
      deps(server).d
    );
    expect(raised[0]?.summary.command).toBe('rdc config field rotate --new __redacted__');
  });

  it('a sensitive param travels hashed: never plain on the wire, the server digest equals ours, and the receipt admits the run (AP15)', async () => {
    const { server, raised } = stubServer([
      async (r) => ({ status: 'consumed', receipt: await receiptFor(r.stepDigest, 'req-1') }),
    ]);
    const rotate = getCommand('config field rotate');
    if (!rotate) throw new Error('the contract lost config field rotate');
    const run = { params: { new: 'hunter2', pointer: '/db/password' }, positionals: {} };
    const tap = await requestTap({ entry: rotate, run, requester: REQUESTER }, deps(server).d);

    const body = raised[0];
    if (!body) throw new Error('nothing was raised');
    expect(JSON.stringify(body)).not.toContain('hunter2');
    expect(JSON.stringify(body)).not.toContain('/db/password');
    expect(Object.keys(body.step.params ?? {}).toSorted((a, b) => a.localeCompare(b))).toEqual([
      'new',
      'pointer',
    ]);
    // The digest the executor recomputes from the raw run is the one stated, and the server recomputes it from the
    // hashed step it holds.
    const executorDigest = await runStepDigest(
      { pathKey: 'config field rotate', ...run },
      STEP_KEY
    );
    expect(body.stepDigest).toBe(executorDigest);
    expect(await hashedStepDigest(body.step)).toBe(executorDigest);
    expect(tap?.digest).toBe(executorDigest);
    expect(tap?.approval.nonce).toBe(tap?.receipt.nonce);
  });

  /** A clock the stubbed sleep advances, so a wait that never ends shows up as a test that never ends. */
  function clockedDeps(server: ActionRequestServer) {
    let now = Date.now();
    const d: TapDeps = {
      server,
      write: () => undefined,
      sleep: (ms) => {
        now += ms;
        return Promise.resolve();
      },
      now: () => now,
      stepKey: () => Promise.resolve(STEP_KEY),
    };
    return d;
  }

  it('a server that answers 429 forever ends the wait at the expiry (review 8a89f5a1.2)', async () => {
    const tooFast = Object.assign(new Error('Poll at most once a second'), { status: 429 });
    const { server } = stubServer([() => Promise.reject(tooFast)]);
    const outcome = await requestTap(
      { entry: DELETE, run: RUN, requester: REQUESTER },
      clockedDeps(server)
    ).catch((error: unknown) => error);
    expect(outcome).toBeInstanceOf(TapRefusedError);
    expect((outcome as TapRefusedError).reason).toBe('expired');
    // The stub's request lives ten minutes; polls at most every 5 s bound the count.
    expect((server.poll as ReturnType<typeof vi.fn>).mock.calls.length).toBeLessThan(200);
  });

  it('a request whose expiry does not parse ends the wait as expired, never polls forever', async () => {
    const { server } = stubServer([async () => ({ status: 'pending' })]);
    const raise = server.raise;
    server.raise = async (body) => {
      const raised = await raise(body);
      return { ...raised, request: { ...raised.request, expiresAt: 'not a date' } };
    };
    const outcome = await requestTap(
      { entry: DELETE, run: RUN, requester: REQUESTER },
      clockedDeps(server)
    ).catch((error: unknown) => error);
    expect((outcome as TapRefusedError).reason).toBe('expired');
  });
});
