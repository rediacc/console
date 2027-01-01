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
  signRunAdmission,
  verifyApprovalAttestation,
  verifyRunAdmission,
  verifySealedApproval,
} from '../exec-approval.js';
import { ExecChannelError, fromBase64Url, toBase64Url } from '../exec-channel.js';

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

it('signs an attestation as every version before did', async () => {
  const claims = { challenge: 'CHALLENGE', ...WHO, expiresAt: 1767000000000 };
  const token = await signApprovalAttestation(claims, BEARER);
  expect(JSON.parse(new TextDecoder().decode(fromBase64Url(token)))).toEqual({
    claims: { v: 1, ...claims },
    mac: 'ddeiROfQnhwY6QgOewhfXhDFQ9FcfKbXGFl5k6hGYyE',
  });
});

describe('how the account server let a run in without a passkey of its own', () => {
  const now = Date.now();
  const LET_IN = { digest: 'd'.repeat(64), ...WHO, expiresAt: now + APPROVAL_ATTESTATION_TTL_MS };
  const EXPECTED = { digest: LET_IN.digest, ...WHO, now };
  const codeOf = (token: string, expected = EXPECTED, bearer = BEARER) =>
    verifyRunAdmission(token, bearer, expected).then(
      (by) => by,
      (error: unknown) => (error as ExecChannelError).code
    );
  /** The token with some claims changed and the MAC as it was. */
  const changed = (token: string, claims: object): string => {
    const word = JSON.parse(new TextDecoder().decode(fromBase64Url(token)));
    const next = { ...word, claims: { ...word.claims, ...claims } };
    return toBase64Url(new TextEncoder().encode(JSON.stringify(next)));
  };

  it.each(['recipe', 'window'] as const)('says %s for the run that it names', async (by) => {
    const token = await signRunAdmission({ ...LET_IN, by }, BEARER);
    expect(await codeOf(token)).toBe(by);
    // Two of them are never the same.
    expect(await signRunAdmission({ ...LET_IN, by }, BEARER)).not.toBe(token);
  });

  it('is refused for another run, person, organization, session or leg, and when it is over', async () => {
    const token = await signRunAdmission({ ...LET_IN, by: 'window' }, BEARER);
    const others = [
      { digest: 'e'.repeat(64) },
      { userId: 'u-2' },
      { orgId: 'o-2' },
      { sessionId: 's-2' },
      { now: LET_IN.expiresAt },
    ];
    for (const other of others) {
      expect(await codeOf(token, { ...EXPECTED, ...other })).toBe('EXEC_RUN_ADMISSION_INVALID');
    }
    expect(await codeOf(token, EXPECTED, 'another-leg')).toBe('EXEC_RUN_ADMISSION_INVALID');
  });

  it('is refused with a changed claim, and for a way in that nobody knows', async () => {
    const token = await signRunAdmission({ ...LET_IN, by: 'window' }, BEARER);
    for (const claims of [{ by: 'recipe' }, { by: 'passkey' }, { by: undefined }, { nonce: 'x' }]) {
      expect(await codeOf(changed(token, claims))).toBe('EXEC_RUN_ADMISSION_INVALID');
    }
    const signed = await signRunAdmission({ ...LET_IN, by: 'passkey' as 'window' }, BEARER);
    expect(await codeOf(signed)).toBe('EXEC_RUN_ADMISSION_INVALID');
    expect(await codeOf('no token')).toBe('EXEC_RUN_ADMISSION_INVALID');
  });

  it('never passes for the attestation of a passkey, nor the other way round', async () => {
    const challenge = 'CHALLENGE';
    const letIn = await signRunAdmission({ ...LET_IN, by: 'window' }, BEARER);
    await expect(
      verifyApprovalAttestation(changed(letIn, { challenge }), BEARER, { ...EXPECTED, challenge })
    ).rejects.toMatchObject({ code: 'EXEC_APPROVAL_ATTESTATION_INVALID' });
    const tapped = await signApprovalAttestation({ ...LET_IN, challenge }, BEARER);
    const dressed = changed(tapped, { by: 'window', nonce: challenge });
    expect(await codeOf(dressed)).toBe('EXEC_RUN_ADMISSION_INVALID');
  });
});
