/**
 * ML-DSA-65 advisory signatures (PLAN-post-quantum S6, context `rediacc/advisory/v1`): the signed
 * bytes are the `rediacc-advisory-v1` prefix and the canonical advisory with the signing key's id
 * as a top-level `keyId`, so the key id is inside what is signed. Ed25519 entries keep verifying.
 */
import { describe, expect, it } from 'vitest';
import { generateMldsaSeed, importMldsaSeed, mldsaSign } from '../../config-crypto/mldsa65.js';
import { generateKeyPair } from '../../subscription/crypto.js';
import type { CuratedAdvisory } from '../schema.js';
import {
  advisoryMldsaSigningBytes,
  advisorySigningBytes,
  importAdvisoryPrivateKey,
  importAdvisoryPublicKey,
  signAdvisory,
  verifySignedAdvisory,
} from '../sign.js';

const FIXTURE_ADVISORY: CuratedAdvisory = {
  id: 'RDC-2026-0001',
  revision: 1,
  title: 'nginx resolver off-by-one',
  summary: 'A crafted DNS response can corrupt worker memory when a resolver is configured.',
  severity: 'high',
  cvss: '8.1',
  kev: false,
  broadcast: false,
  sourceIds: ['CVE-2021-23017'],
  components: ['nginx'],
  affected: [
    {
      component: 'nginx',
      package: { ecosystem: 'Debian:11', name: 'nginx' },
      ranges: [{ type: 'ECOSYSTEM', events: [{ introduced: '0' }, { fixed: '1.18.0-6.1' }] }],
    },
  ],
  probe: {
    version: 1,
    probes: [
      { id: 'pkg', component: 'nginx', kind: 'package-version', manager: 'dpkg', package: 'nginx' },
      {
        id: 'resolver',
        component: 'nginx',
        kind: 'config-match',
        root: '/etc',
        path: 'nginx/nginx.conf',
        pattern: '^\\s*resolver\\s',
      },
      { id: 'reach', component: 'nginx', kind: 'exposure', ports: [], traefik: true },
    ],
  },
  fixPrompt: 'Upgrade nginx to the fixed Debian build; the trigger needs a resolver directive.',
  publishedAt: '2026-12-01T15:00:00Z',
  withdrawnAt: null,
};

const b64 = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64');

describe('ML-DSA-65 advisory signatures', () => {
  it('signs with the key id inside the signed bytes, and verifies under the raw public key', async () => {
    const seed = generateMldsaSeed();
    const key = await importMldsaSeed(seed);
    const entry = await signAdvisory(
      FIXTURE_ADVISORY,
      await importAdvisoryPrivateKey(seed),
      key.keyId
    );
    expect(Buffer.from(entry.signature, 'base64').length).toBe(3309);
    const pub = await importAdvisoryPublicKey(key.publicKeyBase64);
    expect(await verifySignedAdvisory(entry, pub)).toEqual(FIXTURE_ADVISORY);
    const text = new TextDecoder().decode(advisoryMldsaSigningBytes(FIXTURE_ADVISORY, key.keyId));
    expect(text).toContain(`"keyId":"${key.keyId}"`);
  });

  it("signs whatever key id the caller passes, and every verifier refuses an id that is not the key's", async () => {
    const seed = generateMldsaSeed();
    const key = await importMldsaSeed(seed);
    const pub = await importAdvisoryPublicKey(key.publicKeyBase64);
    const wrong = await signAdvisory(
      FIXTURE_ADVISORY,
      await importAdvisoryPrivateKey(seed),
      '0000000000000000'
    );
    expect(await verifySignedAdvisory(wrong, pub)).toBeNull();
    const right = await signAdvisory(
      FIXTURE_ADVISORY,
      await importAdvisoryPrivateKey(seed),
      key.keyId
    );
    expect(await verifySignedAdvisory(right, pub)).toEqual(FIXTURE_ADVISORY);
  });

  it('refuses an entry naming another key id, or signed without the key id', async () => {
    const key = await importMldsaSeed(generateMldsaSeed());
    const pub = await importAdvisoryPublicKey(key.publicKeyBase64);
    const bare = b64(await mldsaSign('advisory', key, advisorySigningBytes(FIXTURE_ADVISORY)));
    expect(
      await verifySignedAdvisory(
        { advisory: FIXTURE_ADVISORY, signature: bare, keyId: key.keyId },
        pub
      )
    ).toBeNull();
    const other = b64(
      await mldsaSign(
        'advisory',
        key,
        advisoryMldsaSigningBytes(FIXTURE_ADVISORY, 'ffffffffffffffff')
      )
    );
    expect(
      await verifySignedAdvisory(
        { advisory: FIXTURE_ADVISORY, signature: other, keyId: 'ffffffffffffffff' },
        pub
      )
    ).toBeNull();
    const good = b64(
      await mldsaSign('advisory', key, advisoryMldsaSigningBytes(FIXTURE_ADVISORY, key.keyId))
    );
    expect(
      await verifySignedAdvisory(
        { advisory: FIXTURE_ADVISORY, signature: good, keyId: key.keyId },
        pub
      )
    ).toEqual(FIXTURE_ADVISORY);
  });

  it('refuses a signature made under another purpose', async () => {
    const key = await importMldsaSeed(generateMldsaSeed());
    const pub = await importAdvisoryPublicKey(key.publicKeyBase64);
    const signature = b64(
      await mldsaSign('report', key, advisoryMldsaSigningBytes(FIXTURE_ADVISORY, key.keyId))
    );
    expect(
      await verifySignedAdvisory({ advisory: FIXTURE_ADVISORY, signature, keyId: key.keyId }, pub)
    ).toBeNull();
  });

  it('keeps Ed25519 entries verifying (control)', async () => {
    const pair = await generateKeyPair();
    const entry = await signAdvisory(
      FIXTURE_ADVISORY,
      await importAdvisoryPrivateKey(pair.privateKey),
      'v1'
    );
    expect(
      await verifySignedAdvisory(entry, await importAdvisoryPublicKey(pair.publicKey))
    ).toEqual(FIXTURE_ADVISORY);
  });
});
