import { describe, expect, it } from 'vitest';
import { keyedStepDigest } from '../../advisory/step-digest.js';
import {
  APPROVAL_ATTESTATION_TTL_MS,
  approvalChallenge,
  EXEC_APPROVAL_PURPOSES,
  isExecApprovalPurpose,
  newApprovalNonce,
  REMOTE_ACTION_PURPOSE,
  signApprovalAttestation,
  verifySealedApproval,
} from '../exec-approval.js';
import { ExecChannelError, toBase64Url } from '../exec-channel.js';

const BEARER = 'leg-bearer';
const WHO = { userId: 'u-1', orgId: 'o-1', sessionId: 's-1' };
const STEP_KEY = { key: new Uint8Array(32).fill(9), configId: 'cfg-1', configKeyVersion: 1 };
/** The keyed step digest (AP17) a tap is issued for. */
const stepDigest = (step: Parameters<typeof keyedStepDigest>[0]) => keyedStepDigest(step, STEP_KEY);

async function tapFor(digest: string) {
  const nonce = newApprovalNonce();
  const challenge = toBase64Url(await approvalChallenge(digest, nonce));
  const attestation = await signApprovalAttestation(
    { challenge, ...WHO, expiresAt: Date.now() + APPROVAL_ATTESTATION_TTL_MS },
    BEARER
  );
  return { approval: { challenge, nonce }, attestation };
}

describe('the remote-action purpose', () => {
  it('is an exec approval purpose beside approve-action, and nothing else is', () => {
    expect(REMOTE_ACTION_PURPOSE).toBe('remote-action');
    expect(EXEC_APPROVAL_PURPOSES).toEqual(['approve-action', 'remote-action']);
    expect(isExecApprovalPurpose('remote-action')).toBe(true);
    expect(isExecApprovalPurpose('approve-action')).toBe(true);
    expect(isExecApprovalPurpose('login')).toBe(false);
  });

  it('the challenge is the digest and the nonce only, so purpose separation is the fresh nonce the server issues', async () => {
    // The executor recomputes the challenge from these two inputs alone; a third (a purpose) would be unverifiable.
    expect(approvalChallenge.length).toBe(2);
    const digest = await stepDigest({ pathKey: 'repo delete', positionals: { ref: 'app:t1' } });
    const nonce = newApprovalNonce();
    const once = toBase64Url(await approvalChallenge(digest, nonce));
    expect(toBase64Url(await approvalChallenge(digest, nonce))).toBe(once);
    // Two issuances for one digest (whatever their purposes) never share a challenge: the nonce is mixed in.
    expect(toBase64Url(await approvalChallenge(digest, newApprovalNonce()))).not.toBe(once);
  });

  it('a remote tap for digest A admits the sealed run of A and is refused for digest B', async () => {
    const a = await stepDigest({ pathKey: 'repo delete', positionals: { ref: 'app:t1' } });
    const b = await stepDigest({ pathKey: 'repo delete', positionals: { ref: 'app' } });
    const tap = await tapFor(a);
    const base = { ...tap, bearer: BEARER, ...WHO, now: Date.now() };
    await expect(verifySealedApproval({ ...base, digest: a })).resolves.toBe(true);
    const refused = await verifySealedApproval({ ...base, digest: b }).catch((e: unknown) => e);
    expect(refused).toBeInstanceOf(ExecChannelError);
    expect((refused as ExecChannelError).code).toBe('EXEC_APPROVAL_UNBOUND');
  });
});
