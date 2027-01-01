/**
 * A relayed request (a command that rdc sends to a command service): what its raise body may hold, which commands its page can
 * show in full, and the receipt check of the command service. Every refusal stands beside the form that is taken.
 */
import { describe, expect, it } from 'vitest';
import { type DigestStep, hashedStepDigest } from '../../advisory/step-digest.js';
import { getCommand } from '../../cli-contract/index.js';
import { approvalChallenge, newApprovalNonce } from '../../config-crypto/exec-approval.js';
import { toBase64Url } from '../../config-crypto/exec-channel.js';
import {
  checkRelayedReceipt,
  RaiseRelayedRequestSchema,
  relayedNotShowable,
  relayedRunDigest,
  relayedTargets,
} from '../relayed.js';
import {
  checkActionReceipt,
  hashedRaiseStep,
  newActionPollSecret,
  summaryCommandLine,
  summaryTargets,
} from '../request.js';

const KEY = { key: new Uint8Array(32).fill(7), configId: 'cfg-1', configKeyVersion: 1 };
const RUN = '11111111-2222-4333-8444-555555555555';
const OTHER_RUN = '11111111-2222-4333-8444-555555555556';

const wire = (step: DigestStep) => hashedRaiseStep(step, KEY);

async function body(step: DigestStep) {
  const sent = await wire(step);
  const entry = getCommand(step.pathKey);
  return {
    requesterId: 'device-1',
    step: sent,
    stepDigest: await hashedStepDigest(sent),
    summary: {
      command: summaryCommandLine(entry, sent),
      ...relayedTargets(entry, sent),
      requesterLabel: 'laptop',
      deviceLabel: 'laptop',
    },
    pollVerifier: (await newActionPollSecret()).pollVerifier,
    runRequestId: RUN,
  };
}

const DELETE = { pathKey: 'repo delete', params: {}, positionals: { ref: 'mail@web-1' } };
const PRUNE = { pathKey: 'machine prune', params: {}, positionals: { name: 'web-1' } };

describe('the raise body of a relayed request', () => {
  it('is taken for an app and for a whole server, whose machine is named as the argument', async () => {
    expect(RaiseRelayedRequestSchema.safeParse(await body(DELETE)).success).toBe(true);
    const prune = await body(PRUNE);
    expect(prune.summary.machine).toBe('web-1');
    expect(RaiseRelayedRequestSchema.safeParse(prune).success).toBe(true);
    // The plain raise keeps its own targets, which older versions of rdc state.
    expect(summaryTargets(getCommand('machine prune'), prune.step).machine).toBeNull();
  });

  it.each([
    ['a requester kind', { requesterKind: 'portal' }],
    ['a mark of its own', { relayed: true }],
    ['no run request id', { runRequestId: undefined }],
    ['a run request id in capitals', { runRequestId: 'AAAAAAAA-2222-4333-8444-555555555555' }],
    ['a run request id with more after it', { runRequestId: `${RUN}:r` }],
  ])('is refused with %s', async (_what, over) => {
    expect(RaiseRelayedRequestSchema.safeParse({ ...(await body(DELETE)), ...over }).success).toBe(
      false
    );
  });

  it('is refused when its summary names another machine than the step', async () => {
    const prune = await body(PRUNE);
    const other = { ...prune, summary: { ...prune.summary, machine: 'web-2' } };
    expect(RaiseRelayedRequestSchema.safeParse(other).success).toBe(false);
  });

  it('is refused for a command that no command service runs, and for one that does not exist', async () => {
    const local = { pathKey: 'vault rotate-key', params: {}, positionals: {} };
    expect(getCommand(local.pathKey)?.proxyCapable).not.toBe(true);
    for (const step of [local, { ...local, pathKey: 'no such command' }]) {
      const parsed = RaiseRelayedRequestSchema.safeParse(await body(step));
      expect(parsed.error?.issues.map(({ message }) => message)).toContain(
        'No command service runs this command'
      );
    }
  });
});

describe('what the page of a relayed request can show', () => {
  async function judge(step: DigestStep) {
    return relayedNotShowable(getCommand(step.pathKey), await wire(step));
  }

  it('takes a command whose every value is drawn, and one whose hidden value is a declared secret', async () => {
    expect(await judge(DELETE)).toBeNull();
    expect(await judge(PRUNE)).toBeNull();
    const secret = { 'cf-dns-token': 'made-up-token' };
    expect(
      await judge({
        pathKey: 'machine infra set',
        params: secret,
        positionals: { machine: 'web-1' },
      })
    ).toBeNull();
  });

  it('refuses a free text, and names the field without its value', async () => {
    const found = await judge({
      pathKey: 'repo exec',
      params: {},
      positionals: { ref: 'mail@web-1', cmd: 'rm -rf /data' },
    });
    expect(found).toEqual({ reason: 'hidden-value', slots: ['cmd'] });
    expect(
      await judge({
        pathKey: 'machine prune',
        params: { 'grace-days': '1' },
        positionals: PRUNE.positionals,
      })
    ).toEqual({ reason: 'hidden-value', slots: ['grace-days'] });
  });

  it('refuses a value of an option that the contract does not know, even under the name of a secret', async () => {
    const odd = {
      pathKey: 'repo delete',
      params: { password: 'x' },
      positionals: DELETE.positionals,
    };
    expect(await judge(odd)).toEqual({ reason: 'hidden-value', slots: ['password'] });
  });

  it('refuses an app whose machine is not named', async () => {
    expect(await judge({ ...DELETE, positionals: { ref: 'mail' } })).toEqual({
      reason: 'no-machine',
      slots: [],
    });
  });
});

describe('the receipt of a relayed request', () => {
  async function given() {
    const digest = await relayedRunDigest('a'.repeat(64), RUN);
    const nonce = newApprovalNonce();
    const challenge = toBase64Url(await approvalChallenge(digest, nonce));
    const clientDataJSON = toBase64Url(new TextEncoder().encode(JSON.stringify({ challenge })));
    const receipt = {
      requestId: 'req-1',
      digest,
      userId: 'ann',
      orgId: 'org-1',
      requesterId: 'device-1',
      runRequestId: RUN,
      nonce,
      assertion: {
        id: 'cred',
        response: { clientDataJSON, authenticatorData: 'a', signature: 's' },
      },
      expiresAt: 2_000,
    };
    const expected = { digest, userId: 'ann', orgId: 'org-1', runRequestId: RUN, now: 1_000 };
    return { receipt, expected, challenge };
  }

  it('lets in the run that it was given for', async () => {
    const { receipt, expected, challenge } = await given();
    expect(await checkRelayedReceipt(receipt, expected)).toEqual({
      ok: true,
      approval: { challenge, nonce: receipt.nonce },
    });
  });

  it('refuses another person, organization, run, command and time', async () => {
    const { receipt, expected } = await given();
    const refused = async (over: object, of: object = {}) => {
      const checked = await checkRelayedReceipt({ ...receipt, ...of }, { ...expected, ...over });
      return checked.ok ? 'taken' : checked.reason;
    };
    expect(await refused({ userId: 'bob' })).toBe('other-person');
    expect(await refused({ orgId: 'org-2' })).toBe('other-person');
    expect(await refused({ runRequestId: OTHER_RUN })).toBe('other-run');
    expect(await refused({ digest: 'b'.repeat(64) })).toBe('digest-mismatch');
    expect(await refused({ now: 2_000 })).toBe('expired');
    // A receipt that only claims the digest of this run carries a signature over another challenge.
    const other = await relayedRunDigest('b'.repeat(64), RUN);
    expect(await refused({ digest: other }, { digest: other })).toBe('challenge-mismatch');
    // The receipt of a plain request names neither the organization nor the run.
    expect(await refused({}, { orgId: undefined, runRequestId: undefined })).toBe('other-person');
    expect(await refused({}, { runRequestId: undefined })).toBe('other-run');
  });

  it('does not let in the same command that runs without a command service', async () => {
    const { receipt } = await given();
    const plain = { digest: 'a'.repeat(64), requesterId: 'device-1', now: 1_000 };
    expect(await checkActionReceipt(receipt, plain)).toEqual({
      ok: false,
      reason: 'digest-mismatch',
    });
  });
});

describe('relayedRunDigest', () => {
  const STEP = 'a'.repeat(64);
  const RUN = '11111111-2222-4333-8444-555555555555';

  it('has the value that every reader of it works out', async () => {
    expect(await relayedRunDigest(STEP, RUN)).toBe(
      '6dfdba700487d8e3553aab5363a1e7e31e5666866e86f9e697ab39dc7f0420d0'
    );
  });

  it('is another one for another command and for another sending of the same command', async () => {
    const one = await relayedRunDigest(STEP, RUN);
    expect(await relayedRunDigest('b'.repeat(64), RUN)).not.toBe(one);
    expect(await relayedRunDigest(STEP, '11111111-2222-4333-8444-555555555556')).not.toBe(one);
    expect(one).not.toBe(STEP);
  });

  it.each([
    ['a short digest', 'a'.repeat(63), RUN],
    ['a long digest', 'a'.repeat(65), RUN],
    ['a digest in capitals', 'A'.repeat(64), RUN],
    ['a digest before a newline', `${STEP}\n`, RUN],
    ['no digest', '', RUN],
    ['an id in capitals', STEP, 'AAAAAAAA-2222-4333-8444-555555555555'],
    ['an id before a newline', STEP, `${RUN}\n`],
    ['an id with more after it', STEP, `${RUN}:r`],
    ['an id without its dashes', STEP, RUN.replaceAll('-', '')],
    ['no id', STEP, ''],
  ])('refuses %s', async (_form, digest, run) => {
    await expect(relayedRunDigest(digest, run)).rejects.toThrow(TypeError);
  });
});
