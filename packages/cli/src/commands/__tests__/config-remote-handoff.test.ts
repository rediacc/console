/**
 * Handoff blob contract round-trip (CLI side), REAL X25519 crypto.
 *
 * This is the executable contract between the CLI and the portal enrollment
 * pages: the portal builds exactly this payload shape and seals it with
 * `cekHandoffEncrypt` to the X25519 public key from the link fragment, then
 * posts it to the server relay; the CLI decrypts
 * with `decryptHandoff`. The web-side mirror fixture lives at
 * `private/account/web/src/lib/__tests__/config-handoff.test.ts`, keep the
 * two payload fixtures textually identical.
 */

import { cekHandoffEncrypt } from '@rediacc/shared/config-crypto';
import { describe, expect, it } from 'vitest';
import {
  decryptHandoff,
  exportPublicKeyBase64,
  generateX25519KeyPair,
  type HandoffPayload,
} from '../config-remote-handoff.js';

/** Seal a payload exactly as the portal pages do (JSON → bytes → X25519 blob). */
function seal(payload: HandoffPayload, publicKey: CryptoKey) {
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  return cekHandoffEncrypt(bytes, publicKey);
}

// Mirror of the web fixture, keep textually identical with private/account/web/src/lib/__tests__/config-handoff.test.ts.
const BASE_PAYLOAD = {
  passkey_secret: 'cGFzc2tleV9zZWNyZXRfMzJfYnl0ZXNfYjY0',
  token: 'rct_rotated_latest',
  storageKeyId: 'rdc:pk:55555555-5555-4555-8555-555555555555',
  wrappedCek: 'd3JhcHBlZF9jZWtfb3BhcXVl',
  storeId: '11111111-1111-4111-8111-111111111111',
  apiUrl: 'https://account.example.com',
  handoffNonce: 'bm9uY2VfZnJvbV90aGVfbGlua19mcmFnbWVudA',
};

describe('handoff blob contract round-trip (real X25519)', () => {
  it('round-trips a full payload (existing store: configId + teamId pinned)', async () => {
    const keyPair = await generateX25519KeyPair();
    const payload: HandoffPayload = {
      ...BASE_PAYLOAD,
      configId: '22222222-2222-4222-8222-222222222222',
      teamId: '33333333-3333-4333-8333-333333333333',
    };

    const blob = await seal(payload, keyPair.publicKey);
    const decrypted = await decryptHandoff(blob, keyPair.privateKey);

    expect(decrypted).toEqual(payload);
  });

  it('round-trips a fresh-store payload (configId omitted → CLI mints + seeds)', async () => {
    const keyPair = await generateX25519KeyPair();
    const payload: HandoffPayload = { ...BASE_PAYLOAD };

    const blob = await seal(payload, keyPair.publicKey);
    const decrypted = await decryptHandoff(blob, keyPair.privateKey);

    expect(decrypted).toEqual(payload);
    expect(decrypted.configId).toBeUndefined();
    expect(decrypted.teamId).toBeUndefined();
  });

  it('the exported public key imports back as a usable X25519 recipient key', async () => {
    // The CLI puts exportPublicKeyBase64(publicKey) in the URL; the portal
    // imports it as spki and seals to it. Prove that leg with the same import the portal uses.
    const keyPair = await generateX25519KeyPair();
    const pubBase64 = await exportPublicKeyBase64(keyPair.publicKey);

    const { fromBase64 } = await import('@rediacc/shared/config-crypto');
    const spki = fromBase64(pubBase64);
    const imported = await crypto.subtle.importKey(
      'spki',
      spki.buffer.slice(spki.byteOffset, spki.byteOffset + spki.byteLength) as ArrayBuffer,
      { name: 'X25519' },
      false,
      []
    );

    const payload: HandoffPayload = { ...BASE_PAYLOAD };
    const blob = await seal(payload, imported);
    const decrypted = await decryptHandoff(blob, keyPair.privateKey);
    expect(decrypted).toEqual(payload);
  });

  it('does not decrypt with the wrong private key', async () => {
    const keyPair = await generateX25519KeyPair();
    const otherPair = await generateX25519KeyPair();
    const blob = await seal({ ...BASE_PAYLOAD }, keyPair.publicKey);

    await expect(decryptHandoff(blob, otherPair.privateKey)).rejects.toThrow();
  });

  it('explains a wrong-key handoff instead of leaking the WebCrypto error', async () => {
    // A blob sealed to a key this run did not generate (a relay-side or link swap). Raw, that reached the user as "OperationError: The operation failed for an operation-specific reason".
    const keyPair = await generateX25519KeyPair();
    const otherPair = await generateX25519KeyPair();
    const blob = await seal({ ...BASE_PAYLOAD }, keyPair.publicKey);

    const error = await decryptHandoff(blob, otherPair.privateKey).then(
      () => null,
      (e: unknown) => e as Error
    );

    expect(error).not.toBeNull();
    expect(error?.message).toMatch(/cannot open/i);
    expect(error?.message).toMatch(/open only the link it prints/i);
  });
});

// A split handoff (PLAN-cli-approval-tap D8) carries the device half in `device_half` and never the whole slot
// secret: the PRF half stays with the approve page.
describe('split handoff: device_half', () => {
  async function opened(payload: Record<string, unknown>) {
    const keyPair = await generateX25519KeyPair();
    const blob = await seal(payload as unknown as HandoffPayload, keyPair.publicKey);
    return decryptHandoff(blob, keyPair.privateKey);
  }

  it('keeps the device half of a split payload that carries no whole secret', async () => {
    const decrypted = await opened({
      ...BASE_PAYLOAD,
      passkey_secret: '',
      device_half: 'ZGV2aWNl',
    });
    expect(decrypted.device_half).toBe('ZGV2aWNl');
    expect(decrypted.passkey_secret).toBe('');
  });

  it('refuses a split payload that also carries the whole slot secret', async () => {
    await expect(opened({ ...BASE_PAYLOAD, device_half: 'ZGV2aWNl' })).rejects.toThrow(
      /could not be read/i
    );
  });

  it('refuses a device half that is empty or not a string', async () => {
    for (const device_half of ['', 42, null]) {
      await expect(opened({ ...BASE_PAYLOAD, passkey_secret: '', device_half })).rejects.toThrow(
        /could not be read/i
      );
    }
  });
});

// A split handoff may carry the config's step key (worklist #9ff2a369): the device cannot derive it without the PRF
// half, and it needs it to raise the tap that delivers that half.
describe('split handoff: step_key', () => {
  const STEP_KEY = {
    key: Buffer.alloc(32, 9).toString('base64'),
    configId: '22222222-2222-4222-8222-222222222222',
    configKeyVersion: 3,
  };
  const SPLIT = {
    ...BASE_PAYLOAD,
    passkey_secret: '',
    device_half: 'ZGV2aWNl',
    configId: STEP_KEY.configId,
  };

  async function opened(payload: Record<string, unknown>) {
    const keyPair = await generateX25519KeyPair();
    const blob = await seal(payload as unknown as HandoffPayload, keyPair.publicKey);
    return decryptHandoff(blob, keyPair.privateKey);
  }

  it('keeps the step key of a split payload', async () => {
    const decrypted = await opened({ ...SPLIT, step_key: STEP_KEY });
    expect(decrypted.step_key).toEqual(STEP_KEY);
  });

  it('refuses a step key on an unsplit payload', async () => {
    await expect(opened({ ...BASE_PAYLOAD, step_key: STEP_KEY })).rejects.toThrow(
      /could not be read/i
    );
  });

  it('refuses a step key that is malformed or names another config', async () => {
    for (const step_key of [
      null,
      { ...STEP_KEY, key: '' },
      { ...STEP_KEY, key: Buffer.alloc(16, 1).toString('base64') },
      { ...STEP_KEY, configKeyVersion: -1 },
      { ...STEP_KEY, configKeyVersion: '3' },
      { ...STEP_KEY, configId: '' },
      { ...STEP_KEY, configId: '33333333-3333-4333-8333-333333333333' },
    ]) {
      await expect(opened({ ...SPLIT, step_key })).rejects.toThrow(/could not be read/i);
    }
  });

  it('an unsplit payload without a step key opens as before (control)', async () => {
    const decrypted = await opened({ ...BASE_PAYLOAD });
    expect(decrypted.step_key).toBeUndefined();
    expect(decrypted.passkey_secret).toBe(BASE_PAYLOAD.passkey_secret);
  });
});

// The device relay stores the sealed blob as a JSON STRING (device-code.dto.ts `configHandoff: z.string()`); before 2026-09-24 the CLI treated it as an object and decryption of the string failed.
describe('device relay: parseHandoff', () => {
  it('parses the stringified blob the relay returns, which then decrypts', async () => {
    const { parseHandoff } = await import('../config-remote-relay.js');
    const keyPair = await generateX25519KeyPair();
    const blob = await seal(BASE_PAYLOAD, keyPair.publicKey);
    const decrypted = await decryptHandoff(parseHandoff(JSON.stringify(blob)), keyPair.privateKey);
    expect(decrypted).toEqual(BASE_PAYLOAD);
  });

  it('fails with a ValidationError on an unreadable handoff instead of polling on', async () => {
    const { parseHandoff } = await import('../config-remote-relay.js');
    const { ValidationError } = await import('../../utils/errors.js');
    expect(() => parseHandoff('{not json')).toThrow(ValidationError);
  });
});
