/**
 * The CLI's advisory trust under an ML-DSA-65 key (PLAN-post-quantum S6): a shipped key whose
 * `publicKeySpki` holds the raw 1952-byte key, chosen by the entry's `keyId`, verifies an entry
 * signed under `rediacc/advisory/v1` with the key id inside the signed bytes; an entry naming the
 * key while signed by another is refused at `signature`.
 */
import { importAdvisoryPrivateKey, signAdvisory } from '@rediacc/shared/advisory';
import { generateMldsaSeed, importMldsaSeed } from '@rediacc/shared/config-crypto/mldsa65';
import { describe, expect, it } from 'vitest';
import { verifyAdvisoryEntry } from '../trust.js';
import { OPENSSH_ADVISORY } from './fixture.js';

describe('advisory trust under ML-DSA-65', () => {
  it('verifies an entry from a shipped ML-DSA-65 key and refuses a stranger naming it', async () => {
    const seed = generateMldsaSeed();
    const key = await importMldsaSeed(seed);
    const keys = [{ keyId: key.keyId, publicKeySpki: key.publicKeyBase64 }];
    const entry = await signAdvisory(
      OPENSSH_ADVISORY,
      await importAdvisoryPrivateKey(seed),
      key.keyId
    );
    expect(await verifyAdvisoryEntry(entry, keys)).toMatchObject({ ok: true, keyId: key.keyId });

    const stranger = generateMldsaSeed();
    const forged = await signAdvisory(
      OPENSSH_ADVISORY,
      await importAdvisoryPrivateKey(stranger),
      key.keyId
    );
    expect(await verifyAdvisoryEntry(forged, keys)).toMatchObject({
      ok: false,
      reason: 'signature',
    });
  });
});
