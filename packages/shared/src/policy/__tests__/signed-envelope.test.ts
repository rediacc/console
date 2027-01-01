/**
 * The signed org policy object (PLAN-fu-foundation FD14): what verifies, what each refusal code means, the serial floor, and the byte-for-byte agreement with renet's Go twin (private/renet/pkg/orgpolicy) through two signed fixtures, one made by each side and read by the other.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  generateMldsaSeed,
  importMldsaSeed,
  MLDSA_CONTEXTS,
  type MldsaPurpose,
  type MldsaSigningKey,
  mldsaSign,
} from '../../config-crypto/mldsa65.js';
import {
  checkOrgPolicySerial,
  ORG_POLICY_CLOCK_SKEW_SECONDS,
  ORG_POLICY_CODES,
  ORG_POLICY_CONTEXT,
  ORG_POLICY_MAX_ENVELOPE_BYTES,
  type OrgPolicyDraft,
  type OrgPolicyEnvelope,
  signOrgPolicy,
  verifyOrgPolicy,
} from '../signed-envelope.js';

const NOW = 1_800_000_000;
const ORG = 'org-0123456789abcdef';
const encoder = new TextEncoder();

/** The same derivation the Go tests use (a sha256 seed from a label), so the key of a label is one key in both languages. */
function adminKey(label: string): Promise<MldsaSigningKey> {
  const seed = createHash('sha256')
    .update(`rediacc test org-policy admin key: ${label}`)
    .digest()
    .toString('base64');
  return importMldsaSeed(seed);
}

function draft(serial: number, overrides: Partial<OrgPolicyDraft> = {}): OrgPolicyDraft {
  return {
    orgId: ORG,
    serial,
    issuedAt: NOW - 3600,
    expiresAt: NOW + 24 * 3600,
    settings: { renetEnforcement: true },
    ...overrides,
  };
}

function options(trusted: MldsaSigningKey[], nowSeconds = NOW) {
  return { trustedKeys: trusted.map((k) => k.publicKeyBase64), orgId: ORG, nowSeconds };
}

function b64(value: string): string {
  return Buffer.from(value, 'utf-8').toString('base64');
}

/** A forged envelope: arbitrary payload text, signed under any context and naming any envelope key id. */
async function forge(
  key: MldsaSigningKey,
  context: string,
  envelopeKeyId: string,
  payloadJson: string
): Promise<OrgPolicyEnvelope> {
  const payload = b64(payloadJson);
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ML-DSA-65', context: encoder.encode(context) } as AlgorithmIdentifier,
      key.privateKey,
      encoder.encode(payload)
    )
  );
  return {
    v: 1,
    keyId: envelopeKeyId,
    payload,
    signature: Buffer.from(signature).toString('base64'),
  };
}

function body(key: MldsaSigningKey, changes: Record<string, unknown> = {}): string {
  return JSON.stringify({
    keyId: key.keyId,
    version: 1,
    orgId: ORG,
    serial: 2,
    issuedAt: NOW - 60,
    expiresAt: NOW + 3600,
    settings: {},
    ...changes,
  });
}

async function code(envelope: unknown, trusted: MldsaSigningKey[], nowSeconds = NOW) {
  const verdict = await verifyOrgPolicy(envelope, options(trusted, nowSeconds));
  return verdict.ok ? 'ok' : verdict.code;
}

describe('verifyOrgPolicy', () => {
  it('verifies what signOrgPolicy signed and returns the policy as signed', async () => {
    const admin = await adminKey('admin');
    const envelope = await signOrgPolicy(admin, draft(5));
    const verdict = await verifyOrgPolicy(envelope, options([admin]));
    expect(verdict.ok).toBe(true);
    if (!verdict.ok) return;
    expect(verdict.policy).toEqual({
      keyId: admin.keyId,
      version: 1,
      orgId: ORG,
      serial: 5,
      issuedAt: NOW - 3600,
      expiresAt: NOW + 24 * 3600,
      settings: { renetEnforcement: true },
    });
    expect(verdict.payload).toBe(envelope.payload);
  });

  it('reads the envelope as JSON text too', async () => {
    const admin = await adminKey('admin');
    const envelope = await signOrgPolicy(admin, draft(5));
    expect(await code(JSON.stringify(envelope), [admin])).toBe('ok');
  });

  it('refuses a policy at its expiry second and accepts the second before', async () => {
    const admin = await adminKey('admin');
    const envelope = await signOrgPolicy(admin, draft(2));
    expect(await code(envelope, [admin], NOW + 24 * 3600 - 1)).toBe('ok');
    expect(await code(envelope, [admin], NOW + 24 * 3600)).toBe('expired');
    expect(await code(envelope, [admin], NOW + 48 * 3600)).toBe('expired');
  });

  it('refuses an issue time past the clock skew and accepts one within it', async () => {
    const admin = await adminKey('admin');
    const late = await signOrgPolicy(
      admin,
      draft(2, { issuedAt: NOW + ORG_POLICY_CLOCK_SKEW_SECONDS + 60 })
    );
    expect(await code(late, [admin])).toBe('not_yet_valid');
    const near = await signOrgPolicy(
      admin,
      draft(2, { issuedAt: NOW + ORG_POLICY_CLOCK_SKEW_SECONDS - 60 })
    );
    expect(await code(near, [admin])).toBe('ok');
  });

  it('refuses a policy of another org', async () => {
    const admin = await adminKey('admin');
    const envelope = await signOrgPolicy(admin, draft(2, { orgId: 'org-ffffffffffffffff' }));
    expect(await code(envelope, [admin])).toBe('wrong_org');
  });

  it('refuses a key the verifier does not pin', async () => {
    const admin = await adminKey('admin');
    const stranger = await adminKey('stranger');
    expect(await code(await signOrgPolicy(stranger, draft(2)), [admin])).toBe('unknown_key');
  });

  it('refuses a signature made for any other purpose, by the same key', async () => {
    const admin = await adminKey('admin');
    const payload = b64(body(admin));
    for (const purpose of Object.keys(MLDSA_CONTEXTS) as MldsaPurpose[]) {
      const signature = await mldsaSign(purpose, admin, encoder.encode(payload));
      const envelope = {
        v: 1,
        keyId: admin.keyId,
        payload,
        signature: Buffer.from(signature).toString('base64'),
      };
      expect(await code(envelope, [admin])).toBe('bad_signature');
    }
    expect(
      await code(await forge(admin, ORG_POLICY_CONTEXT, admin.keyId, body(admin)), [admin])
    ).toBe('ok');
  });

  it('refuses a payload that does not name the verifying key inside itself', async () => {
    const admin = await adminKey('admin');
    const other = await adminKey('other');
    const trusted = [admin, other];
    const wrong = await forge(
      admin,
      ORG_POLICY_CONTEXT,
      admin.keyId,
      body(admin, { keyId: other.keyId })
    );
    expect(await code(wrong, trusted)).toBe('key_id_mismatch');
    const none = await forge(admin, ORG_POLICY_CONTEXT, admin.keyId, body(admin, { keyId: '' }));
    expect(await code(none, trusted)).toBe('key_id_mismatch');
    const named = await forge(admin, ORG_POLICY_CONTEXT, other.keyId, body(admin));
    expect(await code(named, trusted)).toBe('bad_signature');
  });

  it('refuses a tampered payload, a tampered signature and a truncated signature', async () => {
    const admin = await adminKey('admin');
    const envelope = await signOrgPolicy(admin, draft(2));
    const flip = (value: string) => {
      const raw = Buffer.from(value, 'base64');
      raw[Math.floor(raw.length / 2)] ^= 1;
      return raw.toString('base64');
    };
    expect(await code({ ...envelope, payload: flip(envelope.payload) }, [admin])).toBe(
      'bad_signature'
    );
    expect(await code({ ...envelope, signature: flip(envelope.signature) }, [admin])).toBe(
      'bad_signature'
    );
    expect(await code({ ...envelope, signature: envelope.signature.slice(0, -8) }, [admin])).toBe(
      'bad_signature'
    );
  });

  it('refuses malformed payloads under a valid signature', async () => {
    const admin = await adminKey('admin');
    const cases: Record<string, Record<string, unknown>> = {
      'an unknown member': { loosen: true },
      'a future version': { version: 2 },
      'serial zero': { serial: 0 },
      'a negative serial': { serial: -1 },
      'a fractional serial': { serial: 1.5 },
      'a serial past 2^53': { serial: 2 ** 54 },
      'an expiry not after the issue': { expiresAt: NOW - 60 },
      'an issue time of zero': { issuedAt: 0 },
      'no org': { orgId: '' },
      'settings as an array': { settings: [1] },
    };
    for (const [name, changes] of Object.entries(cases)) {
      const envelope = await forge(admin, ORG_POLICY_CONTEXT, admin.keyId, body(admin, changes));
      expect(await code(envelope, [admin]), name).toBe('bad_payload');
    }
    const notJson = await forge(admin, ORG_POLICY_CONTEXT, admin.keyId, 'not json');
    expect(await code(notJson, [admin])).toBe('bad_payload');
  });

  it('reads settings that are null or missing as empty', async () => {
    const admin = await adminKey('admin');
    for (const settings of [null, undefined]) {
      const envelope = await forge(
        admin,
        ORG_POLICY_CONTEXT,
        admin.keyId,
        body(admin, { settings })
      );
      const verdict = await verifyOrgPolicy(envelope, options([admin]));
      expect(verdict.ok && verdict.policy.settings).toEqual({});
    }
  });

  it('refuses malformed envelopes', async () => {
    const admin = await adminKey('admin');
    const envelope = await signOrgPolicy(admin, draft(2));
    const cases: Record<string, unknown> = {
      empty: '',
      'not json': '{',
      'a number': 7,
      'a null': null,
      'a wrong version': { ...envelope, v: 2 },
      'an unknown member': { ...envelope, extra: 1 },
      'a missing key id': { ...envelope, keyId: '' },
      'an oversized text': `{"v":1,"payload":"${'A'.repeat(ORG_POLICY_MAX_ENVELOPE_BYTES)}"}`,
    };
    for (const [name, value] of Object.entries(cases)) {
      expect(await code(value, [admin]), name).toBe('bad_envelope');
    }
    expect(await code({ ...envelope, signature: '!!!' }, [admin])).toBe('bad_envelope');
  });

  it('throws on a pinned key that is not an ML-DSA-65 public key', async () => {
    const admin = await adminKey('admin');
    const envelope = await signOrgPolicy(admin, draft(2));
    const ed25519 = Buffer.alloc(32, 7).toString('base64');
    await expect(
      verifyOrgPolicy(envelope, { trustedKeys: [ed25519], orgId: ORG, nowSeconds: NOW })
    ).rejects.toThrow();
  });

  // The Go store adds three codes of its own (no copy held, an unreadable state file, a locked state), which the TypeScript verdicts never carry.
  it('answers with the codes the Go side defines for the same checks', () => {
    const goSource = new URL(
      '../../../../../private/renet/pkg/orgpolicy/orgpolicy.go',
      import.meta.url
    );
    expect(existsSync(goSource)).toBe(true);
    const goCodes = [
      ...readFileSync(fileURLToPath(goSource), 'utf-8').matchAll(/^\tCode\w+\s*=\s*"([a-z_]+)"$/gm),
    ]
      .map((match) => match[1] as string)
      .filter((name) => !['no_policy', 'bad_state', 'busy'].includes(name));
    expect(goCodes.length).toBeGreaterThan(0);
    expect([...goCodes].sort((a, b) => a.localeCompare(b))).toEqual(
      [...ORG_POLICY_CODES].sort((a, b) => a.localeCompare(b))
    );
  });
});

describe('checkOrgPolicySerial', () => {
  const held = 'held-payload';

  // The FD14 control: a lower serial, correctly signed, must not replace the policy held.
  it('refuses a serial below the floor', () => {
    expect(checkOrgPolicySerial(5, held, { serial: 4, payload: 'older' })).toEqual({
      ok: false,
      code: 'serial_lowered',
    });
    expect(checkOrgPolicySerial(5, undefined, { serial: 1, payload: 'older' })).toEqual({
      ok: false,
      code: 'serial_lowered',
    });
  });

  it('takes the same serial again only as the same payload', () => {
    expect(checkOrgPolicySerial(5, held, { serial: 5, payload: held })).toEqual({
      ok: true,
      replaces: false,
    });
    expect(checkOrgPolicySerial(5, held, { serial: 5, payload: 'another' })).toEqual({
      ok: false,
      code: 'serial_reused',
    });
    expect(checkOrgPolicySerial(5, undefined, { serial: 5, payload: held })).toEqual({
      ok: false,
      code: 'serial_reused',
    });
  });

  it('replaces on a higher serial, and a first policy replaces nothing held', () => {
    expect(checkOrgPolicySerial(5, held, { serial: 6, payload: 'newer' })).toEqual({
      ok: true,
      replaces: true,
    });
    expect(checkOrgPolicySerial(0, undefined, { serial: 1, payload: 'first' })).toEqual({
      ok: true,
      replaces: true,
    });
  });
});

describe('cross-language fixtures', () => {
  interface Fixture {
    publicKey: string;
    orgId: string;
    nowSeconds: number;
    serial: number;
    envelope: OrgPolicyEnvelope;
  }

  const tsSigned = new URL('../__fixtures__/org-policy-ts-signed.json', import.meta.url);
  const goSigned = new URL('../__fixtures__/org-policy-go-signed.json', import.meta.url);
  const renetTestdata = (name: string) =>
    new URL(`../../../../../private/renet/pkg/orgpolicy/testdata/${name}`, import.meta.url);

  for (const [name, url] of [
    ['TypeScript', tsSigned],
    ['Go', goSigned],
  ] as const) {
    it(`verifies the ${name}-signed fixture and reads its policy`, async () => {
      const fixture = JSON.parse(readFileSync(fileURLToPath(url), 'utf-8')) as Fixture;
      const verdict = await verifyOrgPolicy(fixture.envelope, {
        trustedKeys: [fixture.publicKey],
        orgId: fixture.orgId,
        nowSeconds: fixture.nowSeconds,
      });
      expect(verdict.ok).toBe(true);
      if (!verdict.ok) return;
      expect(verdict.policy.serial).toBe(fixture.serial);
      expect(verdict.policy.settings).toEqual({ renetEnforcement: true });
    });
  }

  it('refuses the fixtures once they expire, the same as renet does', async () => {
    const fixture = JSON.parse(readFileSync(fileURLToPath(goSigned), 'utf-8')) as Fixture;
    const verdict = await verifyOrgPolicy(fixture.envelope, {
      trustedKeys: [fixture.publicKey],
      orgId: fixture.orgId,
      nowSeconds: fixture.nowSeconds + 48 * 3600,
    });
    expect(verdict).toEqual({ ok: false, code: 'expired' });
  });

  it('keeps each fixture byte-identical to its copy in renet', () => {
    const goUpstream = renetTestdata('go-signed.json');
    const tsUpstream = renetTestdata('ts-signed.json');
    expect(existsSync(goUpstream)).toBe(true);
    expect(existsSync(tsUpstream)).toBe(true);
    expect(readFileSync(fileURLToPath(goSigned)).equals(readFileSync(goUpstream))).toBe(true);
    expect(readFileSync(fileURLToPath(tsSigned)).equals(readFileSync(tsUpstream))).toBe(true);
  });

  it('writes a TS-signed fixture with the writer script that verifies and keeps the tracked key', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'org-policy-fixture-'));
    try {
      const out = join(dir, 'ts-signed.json');
      const script = fileURLToPath(
        new URL('../../../scripts/write-org-policy-fixture.ts', import.meta.url)
      );
      execFileSync('npx', ['tsx', script, out], { stdio: 'pipe' });
      const written = JSON.parse(readFileSync(out, 'utf-8')) as Fixture;
      const tracked = JSON.parse(readFileSync(fileURLToPath(tsSigned), 'utf-8')) as Fixture;
      expect(written.publicKey).toBe(tracked.publicKey);
      const verdict = await verifyOrgPolicy(written.envelope, {
        trustedKeys: [written.publicKey],
        orgId: written.orgId,
        nowSeconds: written.nowSeconds,
      });
      expect(verdict.ok).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 60_000);

  it('derives the same key from a label as the Go tests', async () => {
    const fixture = JSON.parse(readFileSync(fileURLToPath(goSigned), 'utf-8')) as Fixture;
    expect((await adminKey('fixture')).publicKeyBase64).toBe(fixture.publicKey);
  });

  it('shares nothing with a fresh random seed', async () => {
    const random = await importMldsaSeed(generateMldsaSeed());
    const fixture = JSON.parse(readFileSync(fileURLToPath(goSigned), 'utf-8')) as Fixture;
    const verdict = await verifyOrgPolicy(fixture.envelope, {
      trustedKeys: [random.publicKeyBase64],
      orgId: fixture.orgId,
      nowSeconds: fixture.nowSeconds,
    });
    expect(verdict).toEqual({ ok: false, code: 'unknown_key' });
  });
});
