/**
 * The signed authority notice (install, rotate, cut-off) and pass pre-signing with the authority
 * sealed to admins.
 */

import { describe, expect, it } from 'vitest';
import { ownMemberKey } from '../../config-crypto/compared-key.js';
import { generateMemberKeyPair } from '../../config-crypto/member-key.js';
import {
  AuthorityNoticeError,
  authorityLine,
  clampHorizonDays,
  formatPublicKeyLine,
  generateEd25519KeyPair,
  openAuthoritySeal,
  parseCertificate,
  passWindows,
  presignPasses,
  readAuthorityNotice,
  resealAuthority,
  sealAuthorityToAdmin,
  signAuthorityNotice,
  verifyAuthorityNotice,
} from '../index.js';

describe('authority notice', () => {
  it('a rotation signed by the trusted authority verifies and names the new one', async () => {
    const current = await generateEd25519KeyPair();
    const next = await generateEd25519KeyPair();
    const env = await signAuthorityNotice({
      orgId: 'org-1',
      serial: 2,
      kind: 'rotate',
      authorities: [next.publicKey],
      from: ['10.0.0.0/8'],
      signerPrivateKey: current.privateKey,
      signerPublicKey: current.publicKey,
    });
    const payload = await verifyAuthorityNotice(env, {
      trusted: [formatPublicKeyLine(current.publicKey)],
      orgId: 'org-1',
      appliedSerial: 1,
    });
    expect(payload.authorities).toEqual([formatPublicKeyLine(next.publicKey)]);
    expect(payload.principals).toEqual([
      'rediacc-member',
      'rediacc-job',
      'rediacc-agent',
      'rediacc-console',
    ]);
    expect(payload.from).toEqual(['10.0.0.0/8']);
  });

  async function cutoff(serial = 5) {
    const ca = await generateEd25519KeyPair();
    const env = await signAuthorityNotice({
      orgId: 'org-1',
      serial,
      kind: 'cutoff',
      authorities: [],
      signerPrivateKey: ca.privateKey,
      signerPublicKey: ca.publicKey,
    });
    return { ca, env };
  }

  it('refuses an untrusted signer, a stale serial, another org and a tampered payload', async () => {
    const { ca, env } = await cutoff();
    const trusted = [formatPublicKeyLine(ca.publicKey)];
    const stranger = await generateEd25519KeyPair();
    const codeOf = (p: Promise<unknown>) =>
      p.then(
        () => 'accepted',
        (e: unknown) => (e instanceof AuthorityNoticeError ? e.code : String(e))
      );
    expect(
      await codeOf(
        verifyAuthorityNotice(env, {
          trusted: [formatPublicKeyLine(stranger.publicKey)],
          orgId: 'org-1',
          appliedSerial: 0,
        })
      )
    ).toBe('NOTICE_UNTRUSTED_SIGNER');
    expect(
      await codeOf(verifyAuthorityNotice(env, { trusted, orgId: 'org-1', appliedSerial: 5 }))
    ).toBe('NOTICE_STALE');
    expect(
      await codeOf(verifyAuthorityNotice(env, { trusted, orgId: 'org-2', appliedSerial: 0 }))
    ).toBe('NOTICE_WRONG_ORG');
    const parsed = JSON.parse(env);
    const payload = JSON.parse(Buffer.from(parsed.payload, 'base64').toString());
    payload.serial = 99;
    parsed.payload = Buffer.from(JSON.stringify(payload)).toString('base64');
    expect(
      await codeOf(
        verifyAuthorityNotice(JSON.stringify(parsed), { trusted, orgId: 'org-1', appliedSerial: 0 })
      )
    ).toBe('NOTICE_BAD_SIGNATURE');
  });

  it('a cut-off must name no authority and a rotation must name one', async () => {
    const ca = await generateEd25519KeyPair();
    const base = {
      orgId: 'o',
      serial: 1,
      signerPrivateKey: ca.privateKey,
      signerPublicKey: ca.publicKey,
    };
    await expect(
      signAuthorityNotice({ ...base, kind: 'cutoff', authorities: [ca.publicKey] })
    ).rejects.toThrow(AuthorityNoticeError);
    await expect(signAuthorityNotice({ ...base, kind: 'rotate', authorities: [] })).rejects.toThrow(
      AuthorityNoticeError
    );
  });

  it('readAuthorityNotice refuses a malformed envelope', () => {
    expect(() => readAuthorityNotice('{"v":1}')).toThrow(AuthorityNoticeError);
    expect(() => readAuthorityNotice('not json')).toThrow(AuthorityNoticeError);
  });

  it('authorityLine writes the cert-authority line with exact principals and from', async () => {
    const ca = await generateEd25519KeyPair();
    const key = formatPublicKeyLine(ca.publicKey);
    expect(
      authorityLine(key, { from: ['10.0.0.0/8', '192.168.0.0/16'], comment: 'rediacc-sshca:o:3' })
    ).toBe(
      `cert-authority,principals="rediacc-member,rediacc-job,rediacc-agent,rediacc-console",from="10.0.0.0/8,192.168.0.0/16" ${key} rediacc-sshca:o:3`
    );
    expect(authorityLine(key)).toBe(
      `cert-authority,principals="rediacc-member,rediacc-job,rediacc-agent,rediacc-console" ${key}`
    );
  });
});

describe('pass windows', () => {
  it('aligns 8-hour windows to UTC and covers the horizon', () => {
    const now = new Date('2026-12-01T10:30:00Z');
    const w = passWindows(now, 1);
    expect(w[0].start.toISOString()).toBe('2026-12-01T08:00:00.000Z');
    expect(w[0].validAfter.toISOString()).toBe('2026-12-01T07:55:00.000Z');
    expect(w[0].validBefore.toISOString()).toBe('2026-12-01T16:00:00.000Z');
    expect(w.at(-1)?.start.toISOString()).toBe('2026-12-02T08:00:00.000Z');
    expect(w).toHaveLength(4);
    expect(passWindows(now, 7)).toHaveLength(22);
  });

  it('clamps the horizon to 1..30 days with 7 as the default', () => {
    expect(clampHorizonDays(0)).toBe(1);
    expect(clampHorizonDays(45)).toBe(30);
    // A numeric string is not an integer: it is ignored for the default (7), never parsed ('9' would give 9).
    expect(clampHorizonDays('9')).toBe(7);
    expect(clampHorizonDays('30')).toBe(7);
    expect(clampHorizonDays(9)).toBe(9);
    expect(clampHorizonDays(undefined)).toBe(7);
    expect(clampHorizonDays(14)).toBe(14);
  });
});

describe('presignPasses and the authority seal', () => {
  it('an admin opens the sealed authority and signs member and job passes', async () => {
    const authority = await generateEd25519KeyPair(true);
    const admin = await generateMemberKeyPair();
    const ctx = {
      storeId: 's-1',
      userId: 'admin-1',
      authorityGeneration: 1,
      memberKeyGeneration: 1,
    };
    const sealed = await sealAuthorityToAdmin(
      authority.privateKey,
      await ownMemberKey(admin.privateKey, 'admin-1'),
      ctx
    );
    const signer = await openAuthoritySeal(sealed, admin.privateKey, ctx);
    expect(signer.extractable).toBe(false);

    const member = await generateEd25519KeyPair();
    const job = await generateEd25519KeyPair();
    const windows = passWindows(new Date('2026-12-01T10:30:00Z'), 1);
    const passes = await presignPasses({
      authorityPrivateKey: signer,
      authorityPublicKey: authority.publicKey,
      sourceRanges: ['10.0.0.0/8'],
      windows,
      keys: [
        {
          passKeyId: 'k-m',
          kind: 'member',
          principal: 'member:u-1',
          publicKey: formatPublicKeyLine(member.publicKey),
        },
        {
          passKeyId: 'k-j',
          kind: 'job',
          principal: 'job:nightly',
          publicKey: formatPublicKeyLine(job.publicKey),
          forceCommand: 'renet backup push',
        },
      ],
    });
    expect(passes).toHaveLength(windows.length * 2);
    expect(new Set(passes.map((p) => p.serial)).size).toBe(passes.length);
    const m = await parseCertificate(passes[0].certificate, authority.publicKey);
    expect(m.principals).toEqual(['member:u-1', 'rediacc-member']);
    expect(m.extensions).toEqual(['permit-port-forwarding', 'permit-pty']);
    expect(m.forceCommand).toBeUndefined();
    expect(m.sourceAddress).toEqual(['10.0.0.0/8']);
    const j = await parseCertificate(passes.at(-1)?.certificate ?? '', authority.publicKey);
    expect(j.principals).toEqual(['job:nightly', 'rediacc-job']);
    expect(j.forceCommand).toBe('renet backup push');
    expect(j.extensions).toEqual([]);
  });

  it('refuses a key whose principal prefix does not match its kind', async () => {
    const authority = await generateEd25519KeyPair();
    const key = await generateEd25519KeyPair();
    const attempt = (kind: 'member' | 'job' | 'agent', principal: string) =>
      presignPasses({
        authorityPrivateKey: authority.privateKey,
        authorityPublicKey: authority.publicKey,
        windows: passWindows(new Date(), 1),
        keys: [
          {
            passKeyId: 'k',
            kind,
            principal,
            publicKey: formatPublicKeyLine(key.publicKey),
            forceCommand: 'renet backup push',
          },
        ],
      });
    await expect(attempt('member', 'job:x')).rejects.toThrow(/member:<id>/);
    await expect(attempt('job', 'member:u-1')).rejects.toThrow(/job:<id>/);
    await expect(attempt('agent', 'job:x')).rejects.toThrow(/agent:<id>/);
    // Controls: the matching pairs sign.
    await expect(attempt('member', 'member:u-1')).resolves.toBeDefined();
    await expect(attempt('agent', 'agent:a-1')).resolves.toBeDefined();
  });

  it('refuses a job pass with no forced command', async () => {
    const authority = await generateEd25519KeyPair();
    const job = await generateEd25519KeyPair();
    await expect(
      presignPasses({
        authorityPrivateKey: authority.privateKey,
        authorityPublicKey: authority.publicKey,
        windows: passWindows(new Date(), 1),
        keys: [
          {
            passKeyId: 'k',
            kind: 'job',
            principal: 'job:x',
            publicKey: formatPublicKeyLine(job.publicKey),
          },
        ],
      })
    ).rejects.toThrow(/forced command/);
  });

  it('a seal opens only for the admin and the context it was made for', async () => {
    const authority = await generateEd25519KeyPair(true);
    const admin = await generateMemberKeyPair();
    const other = await generateMemberKeyPair();
    const ctx = {
      storeId: 's-1',
      userId: 'admin-1',
      authorityGeneration: 2,
      memberKeyGeneration: 1,
    };
    const sealed = await sealAuthorityToAdmin(
      authority.privateKey,
      await ownMemberKey(admin.privateKey, 'admin-1'),
      ctx
    );
    await expect(openAuthoritySeal(sealed, other.privateKey, ctx)).rejects.toThrow();
    await expect(
      openAuthoritySeal(sealed, admin.privateKey, { ...ctx, authorityGeneration: 1 })
    ).rejects.toThrow();
    await expect(
      openAuthoritySeal(sealed, admin.privateKey, { ...ctx, userId: 'admin-2' })
    ).rejects.toThrow();
  });

  it('resealAuthority opens a seal and seals the same authority to another admin', async () => {
    const authority = await generateEd25519KeyPair(true);
    const admin = await generateMemberKeyPair();
    const second = await generateMemberKeyPair();
    const ctx = {
      storeId: 's-1',
      userId: 'admin-1',
      authorityGeneration: 3,
      memberKeyGeneration: 1,
    };
    const sealed = await sealAuthorityToAdmin(
      authority.privateKey,
      await ownMemberKey(admin.privateKey, 'admin-1'),
      ctx
    );
    const { signer, seals } = await resealAuthority(sealed, admin.privateKey, ctx, [
      { key: await ownMemberKey(second.privateKey, 'admin-2'), memberKeyGeneration: 4 },
    ]);
    expect(signer.extractable).toBe(false);
    expect(seals.map((s) => [s.userId, s.memberKeyGeneration])).toEqual([['admin-2', 4]]);
    const reopened = await openAuthoritySeal(seals[0].sealedPrivateKey, second.privateKey, {
      storeId: 's-1',
      userId: 'admin-2',
      authorityGeneration: 3,
      memberKeyGeneration: 4,
    });
    const member = await generateEd25519KeyPair();
    const [pass] = await presignPasses({
      authorityPrivateKey: reopened,
      authorityPublicKey: authority.publicKey,
      windows: passWindows(new Date(), 1).slice(0, 1),
      keys: [
        {
          passKeyId: 'k',
          kind: 'member',
          principal: 'member:u',
          publicKey: formatPublicKeyLine(member.publicKey),
        },
      ],
    });
    await expect(parseCertificate(pass.certificate, authority.publicKey)).resolves.toBeTruthy();
    await expect(
      openAuthoritySeal(seals[0].sealedPrivateKey, admin.privateKey, {
        ...ctx,
        userId: 'admin-2',
        memberKeyGeneration: 4,
      })
    ).rejects.toThrow();
  });

  it('resealAuthority binds each of several seals to its own admin and key generation', async () => {
    const authority = await generateEd25519KeyPair(true);
    const admin = await generateMemberKeyPair();
    const second = await generateMemberKeyPair();
    const third = await generateMemberKeyPair();
    const ctx = {
      storeId: 's-1',
      userId: 'admin-1',
      authorityGeneration: 5,
      memberKeyGeneration: 1,
    };
    const sealed = await sealAuthorityToAdmin(
      authority.privateKey,
      await ownMemberKey(admin.privateKey, 'admin-1'),
      ctx
    );
    const { seals } = await resealAuthority(sealed, admin.privateKey, ctx, [
      { key: await ownMemberKey(second.privateKey, 'admin-2'), memberKeyGeneration: 4 },
      { key: await ownMemberKey(third.privateKey, 'admin-3'), memberKeyGeneration: 7 },
    ]);
    expect(seals.map((s) => [s.userId, s.memberKeyGeneration])).toEqual([
      ['admin-2', 4],
      ['admin-3', 7],
    ]);
    const bound = (userId: string, memberKeyGeneration: number) => ({
      storeId: 's-1',
      userId,
      authorityGeneration: 5,
      memberKeyGeneration,
    });
    const [toSecond, toThird] = seals;
    await expect(
      openAuthoritySeal(toSecond.sealedPrivateKey, second.privateKey, bound('admin-2', 4))
    ).resolves.toBeTruthy();
    await expect(
      openAuthoritySeal(toThird.sealedPrivateKey, third.privateKey, bound('admin-3', 7))
    ).resolves.toBeTruthy();
    // Each target opens only its own seal: neither the other admin's key nor its binding opens it.
    await expect(
      openAuthoritySeal(toSecond.sealedPrivateKey, third.privateKey, bound('admin-3', 7))
    ).rejects.toThrow();
    await expect(
      openAuthoritySeal(toThird.sealedPrivateKey, second.privateKey, bound('admin-2', 4))
    ).rejects.toThrow();
    await expect(
      openAuthoritySeal(toSecond.sealedPrivateKey, second.privateKey, bound('admin-3', 7))
    ).rejects.toThrow();
    await expect(
      openAuthoritySeal(toThird.sealedPrivateKey, third.privateKey, bound('admin-2', 4))
    ).rejects.toThrow();
    await expect(
      openAuthoritySeal(toThird.sealedPrivateKey, third.privateKey, bound('admin-3', 4))
    ).rejects.toThrow();
  });
});
