import { describe, expect, it } from 'vitest';
import { WK_APEX_DOMAIN } from '../../config/well-known.generated.js';
import {
  type AdminSignature,
  type ApproverEntry,
  ApproverEntrySchema,
  approverEntryChallenge,
  approverEntryDigest,
  approverEntryStatus,
  trustedApprovers,
} from '../approver-list.js';

const base: ApproverEntry = {
  id: 'e1',
  orgId: 'org-1',
  memberId: 'user-1',
  credentialId: 'Y3JlZDE',
  publicKey: 'cGtleTE',
  rpId: WK_APEX_DOMAIN,
  createdAt: '2026-12-07T10:00:00Z',
  signature: null,
  revokedAt: null,
};

async function signedBy(entry: ApproverEntry, digestOf = entry): Promise<ApproverEntry> {
  const signature: AdminSignature = {
    adminId: 'admin-1',
    adminCredentialId: 'YWRtaW4',
    entryDigest: await approverEntryDigest(digestOf),
    assertion: { authenticatorData: 'YQ', clientDataJSON: 'Yg', signature: 'Yw' },
    signedAt: '2026-12-07T10:05:00Z',
  };
  return { ...entry, signature };
}

describe('approver list entry status', () => {
  it('reports an entry added without an admin signature as pending, never signed', async () => {
    expect(await approverEntryStatus(base)).toBe('pending');
  });

  it('reports an entry carrying a signature over its own digest as signed (control)', async () => {
    expect(await approverEntryStatus(await signedBy(base))).toBe('signed');
  });

  it('reports a signature made over another entry as pending', async () => {
    const other = { ...base, credentialId: 'b3RoZXI' };
    expect(await approverEntryStatus(await signedBy(base, other))).toBe('pending');
  });

  it('reports a signed entry whose key was swapped afterwards as pending', async () => {
    const signed = await signedBy(base);
    expect(await approverEntryStatus({ ...signed, publicKey: 'c3dhcA' })).toBe('pending');
  });

  it('reports a revoked entry as revoked even with a valid signature', async () => {
    const signed = await signedBy(base);
    expect(await approverEntryStatus({ ...signed, revokedAt: '2026-12-08T00:00:00Z' })).toBe(
      'revoked'
    );
  });

  it('trusts only signed, unrevoked entries of the list own org', async () => {
    const signed = await signedBy(base);
    const foreign = await signedBy({ ...base, id: 'e2', orgId: 'org-2' });
    const list = { orgId: 'org-1', entries: [base, signed, foreign] };
    expect((await trustedApprovers(list)).map((e) => e.id)).toEqual(['e1']);
    expect(await trustedApprovers({ orgId: 'org-1', entries: [base] })).toEqual([]);
  });
});

describe('approver entry digest and challenge', () => {
  it('moves with every identifying field and is stable otherwise', async () => {
    const d = await approverEntryDigest(base);
    expect(d).toMatch(/^[0-9a-f]{64}$/);
    expect(await approverEntryDigest({ ...base })).toBe(d);
    for (const change of [
      { orgId: 'org-2' },
      { memberId: 'user-2' },
      { credentialId: 'eA' },
      { publicKey: 'eA' },
      { rpId: 'example.com' },
    ]) {
      expect(await approverEntryDigest({ ...base, ...change })).not.toBe(d);
    }
  });

  it('does not let a field boundary move collide two entries', async () => {
    const a = await approverEntryDigest({ ...base, memberId: 'ab', credentialId: 'c' });
    const b = await approverEntryDigest({ ...base, memberId: 'a', credentialId: 'bc' });
    expect(a).not.toBe(b);
  });

  it('derives a 32-byte challenge that differs per digest', async () => {
    const one = await approverEntryChallenge(await approverEntryDigest(base));
    const two = await approverEntryChallenge(await approverEntryDigest({ ...base, rpId: 'x.io' }));
    expect(one).toHaveLength(32);
    expect(Buffer.from(one).equals(Buffer.from(two))).toBe(false);
  });

  it('rejects an entry with unknown keys or a malformed credential id', () => {
    expect(ApproverEntrySchema.safeParse({ ...base, status: 'signed' }).success).toBe(false);
    expect(ApproverEntrySchema.safeParse({ ...base, credentialId: 'not base64!' }).success).toBe(
      false
    );
    expect(ApproverEntrySchema.safeParse(base).success).toBe(true);
  });
});
