/** A passkey's signature is judged without the account server's word: key, challenge, origin, person, and nothing else will do. */
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type PasskeyVerifyKey, rawFromDer, verifyPasskeySignature } from '../passkey-signature.js';

const b64 = (bytes: Uint8Array | string) => Buffer.from(bytes).toString('base64url');
const sha = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest();
const ORIGIN = 'https://mcp.eu.example.test';
const RP = 'eu.example.test';
const CHALLENGE = b64(randomBytes(32));
const newPair = {
  ES256: () => generateKeyPairSync('ec', { namedCurve: 'P-256' }),
  RS256: () => generateKeyPairSync('rsa', { modulusLength: 2048 }),
};
type Algorithm = keyof typeof newPair;
const pairs = { ES256: newPair.ES256(), RS256: newPair.RS256() };

interface Made {
  signedBy?: ReturnType<typeof newPair.ES256>;
  type?: string;
  challenge?: string;
  origin?: string;
  crossOrigin?: boolean;
  rp?: string;
  flags?: number;
}

function make(algorithm: Algorithm, made: Made = {}) {
  const client = JSON.stringify({
    type: made.type ?? 'webauthn.get',
    challenge: made.challenge ?? CHALLENGE,
    origin: made.origin ?? ORIGIN,
    crossOrigin: made.crossOrigin ?? false,
  });
  const data = Buffer.concat([sha(made.rp ?? RP), Buffer.from([made.flags ?? 0x05, 0, 0, 0, 0])]);
  const { privateKey } = made.signedBy ?? pairs[algorithm];
  const signature = sign('sha256', Buffer.concat([data, sha(client)]), privateKey);
  const spki = pairs[algorithm].publicKey.export({ type: 'spki', format: 'der' });
  const key: PasskeyVerifyKey = {
    credentialId: 'cred',
    algorithm,
    spki: b64(spki),
    rpId: RP,
    origin: ORIGIN,
  };
  const response = {
    clientDataJSON: b64(client),
    authenticatorData: b64(data),
    signature: b64(signature),
  };
  return { key, signature, assertion: { id: 'cred', response } };
}

async function judged(algorithm: Algorithm, made?: Made, id = 'cred') {
  const { assertion, key } = make(algorithm, made);
  const result = await verifyPasskeySignature({ ...assertion, id }, key, CHALLENGE);
  return result.ok ? 'ok' : result.why;
}

describe.each(['ES256', 'RS256'] as const)('%s', (algorithm) => {
  it('takes the signature of the key, and of no other', async () => {
    expect(await judged(algorithm)).toBe('ok');
    const signedBy = newPair[algorithm]() as Made['signedBy'];
    expect(await judged(algorithm, { signedBy })).toBe('signature');
  });

  it('refuses data that was changed after it was signed', async () => {
    const { assertion, key } = make(algorithm);
    const data = Buffer.from(assertion.response.authenticatorData, 'base64url');
    data[36] ^= 1;
    const response = { ...assertion.response, authenticatorData: b64(data) };
    expect(await verifyPasskeySignature({ ...assertion, response }, key, CHALLENGE)).toEqual({
      ok: false,
      why: 'signature',
    });
  });
});

describe('what the signature is about', () => {
  it.each([
    ['another challenge', { challenge: b64(randomBytes(32)) }, 'other-challenge'],
    ['the portal, or any other page', { origin: 'https://eu.example.test' }, 'other-origin'],
    ['a page inside another one', { crossOrigin: true }, 'other-origin'],
    ['another relying party', { rp: 'evil.test' }, 'other-origin'],
    ['a person who was not verified', { flags: 0x01 }, 'not-verified-person'],
    ['a person who was not present', { flags: 0x04 }, 'not-verified-person'],
    ['a registration', { type: 'webauthn.create' }, 'malformed'],
  ])('%s is refused', async (_name, made, why) => {
    expect(await judged('ES256', made)).toBe(why);
  });

  it('another credential is refused', async () => {
    expect(await judged('ES256', {}, 'other')).toBe('other-credential');
  });
});

describe('the DER form of a signature', () => {
  /** A signature whose first number has the wanted length: 33 with a leading zero, under 32 once in 256. */
  function madeWith(wanted: (length: number) => boolean) {
    for (let round = 0; round < 8000; round++) {
      const made = make('ES256');
      if (wanted(made.signature[3])) return made;
    }
    throw new Error('no such signature in 8000 rounds');
  }

  it.each([
    ['with a leading zero', (length: number) => length === 33],
    ['of 32 bytes', (length: number) => length === 32],
    ['that is shorter', (length: number) => length < 32],
  ])('reads a number %s', async (_name, wanted) => {
    const { assertion, key, signature } = madeWith(wanted);
    expect(rawFromDer(signature)).toHaveLength(64);
    expect((await verifyPasskeySignature(assertion, key, CHALLENGE)).ok).toBe(true);
  });

  it.each([
    [[]],
    [[0x30]],
    [[0x30, 0]],
    [[0x30, 6, 2, 1, 1, 2, 1]],
    [[0x30, 7, 2, 1, 1, 2, 1, 1, 9]],
    [[0x30, 6, 2, 1, 0x81, 2, 1, 1]],
  ])('refuses %j', (junk) => {
    expect(() => rawFromDer(Uint8Array.from(junk))).toThrow();
  });
});
