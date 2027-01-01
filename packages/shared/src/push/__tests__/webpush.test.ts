/**
 * Web Push (PLAN-ai-security-fixes-mobile Design J1, box PU1): the RFC 8291 section 5 / appendix A
 * vector reproduced byte for byte, a fresh-key round trip, the VAPID JWT verified against its own
 * public key, the endpoint allowlist and the ids-only payload rule.
 */
import { describe, expect, it } from 'vitest';
import {
  buildWebPushRequest,
  decryptWebPush,
  encodePushPayload,
  encryptWebPush,
  fromBase64Url,
  generateVapidKeys,
  isAllowedPushEndpoint,
  isGoneStatus,
  p256PrivateJwk,
  toBase64Url,
  vapidAuthorization,
  vapidJwt,
  WEBPUSH_MAX_PLAINTEXT,
} from '../webpush.js';

// RFC 8291 section 5 and appendix A, quoted from rfc-editor.org/rfc/rfc8291.txt.
const RFC = {
  plaintext: 'When I grow up, I want to be a watermelon',
  asPrivate: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw',
  asPublic:
    'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8',
  uaPrivate: 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94',
  uaPublic:
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  salt: 'DGv6ra1nlYgDCS1FRnbzlw',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
  body:
    'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27ml' +
    'mlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPT' +
    'pK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
};

const dec = new TextDecoder();

async function freshReceiver() {
  const pair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const privateJwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const auth = crypto.getRandomValues(new Uint8Array(16));
  return {
    privateJwk,
    publicRaw,
    auth,
    keys: { p256dh: toBase64Url(publicRaw), auth: toBase64Url(auth) },
  };
}

describe('RFC 8291 aes128gcm encryption', () => {
  it('reproduces the RFC 8291 section 5 message body byte for byte', async () => {
    const body = await encryptWebPush(
      new TextEncoder().encode(RFC.plaintext),
      { p256dh: RFC.uaPublic, auth: RFC.auth },
      {
        testVector: {
          senderPrivateJwk: p256PrivateJwk(
            fromBase64Url(RFC.asPrivate),
            fromBase64Url(RFC.asPublic)
          ),
          senderPublic: fromBase64Url(RFC.asPublic),
          salt: fromBase64Url(RFC.salt),
        },
      }
    );
    expect(toBase64Url(body)).toBe(RFC.body);
  });

  it('decrypts the RFC 8291 body with the user agent key', async () => {
    const plain = await decryptWebPush(fromBase64Url(RFC.body), {
      privateJwk: p256PrivateJwk(fromBase64Url(RFC.uaPrivate), fromBase64Url(RFC.uaPublic)),
      publicRaw: fromBase64Url(RFC.uaPublic),
      auth: fromBase64Url(RFC.auth),
    });
    expect(dec.decode(plain)).toBe(RFC.plaintext);
  });

  it('round-trips with a fresh sender key and salt each time', async () => {
    const r = await freshReceiver();
    const msg = new TextEncoder().encode('{"type":"approval","id":"a1"}');
    const a = await encryptWebPush(msg, r.keys);
    const b = await encryptWebPush(msg, r.keys);
    expect(toBase64Url(a)).not.toBe(toBase64Url(b));
    expect(new DataView(a.buffer).getUint32(16)).toBe(4096);
    expect(a[20]).toBe(65);
    expect(dec.decode(await decryptWebPush(a, r))).toBe(dec.decode(msg));
  });

  it('refuses a payload above the 4096-byte body budget and malformed keys', async () => {
    const r = await freshReceiver();
    await expect(
      encryptWebPush(new Uint8Array(WEBPUSH_MAX_PLAINTEXT), r.keys)
    ).resolves.toHaveLength(4096);
    await expect(encryptWebPush(new Uint8Array(WEBPUSH_MAX_PLAINTEXT + 1), r.keys)).rejects.toThrow(
      /above/
    );
    await expect(
      encryptWebPush(new Uint8Array(1), { p256dh: r.keys.p256dh, auth: 'AAAA' })
    ).rejects.toThrow(/auth secret/);
    await expect(
      encryptWebPush(new Uint8Array(1), {
        p256dh: toBase64Url(new Uint8Array(33)),
        auth: r.keys.auth,
      })
    ).rejects.toThrow(/uncompressed/);
  });
});

describe('VAPID (RFC 8292)', () => {
  const endpoint = 'https://fcm.googleapis.com/fcm/send/abc:def';

  it('signs an ES256 JWT for the endpoint origin that verifies with the published key', async () => {
    const keys = await generateVapidKeys();
    expect(fromBase64Url(keys.publicKey)).toHaveLength(65);
    const now = new Date('2026-12-01T12:00:00Z');
    const jwt = await vapidJwt(endpoint, { keys, subject: 'mailto:ops@example.com', now });
    const [h, c, s] = jwt.split('.') as [string, string, string];
    expect(JSON.parse(dec.decode(fromBase64Url(h)))).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(JSON.parse(dec.decode(fromBase64Url(c)))).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: now.getTime() / 1000 + 12 * 3600,
      sub: 'mailto:ops@example.com',
    });
    const sig = fromBase64Url(s);
    expect(sig).toHaveLength(64);
    const pub = await crypto.subtle.importKey(
      'raw',
      fromBase64Url(keys.publicKey),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const ok = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pub,
      sig,
      new TextEncoder().encode(`${h}.${c}`)
    );
    expect(ok).toBe(true);
    const other = await generateVapidKeys();
    const otherPub = await crypto.subtle.importKey(
      'raw',
      fromBase64Url(other.publicKey),
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    expect(
      await crypto.subtle.verify(
        { name: 'ECDSA', hash: 'SHA-256' },
        otherPub,
        sig,
        new TextEncoder().encode(`${h}.${c}`)
      )
    ).toBe(false);
  });

  it('caps the expiry at 24 hours, refuses a bad subject and formats the header', async () => {
    const keys = await generateVapidKeys();
    const now = new Date('2026-12-01T00:00:00Z');
    const jwt = await vapidJwt(endpoint, {
      keys,
      subject: 'https://account.example.com',
      now,
      ttlSeconds: 7 * 86400,
    });
    const claims = JSON.parse(dec.decode(fromBase64Url(jwt.split('.')[1] as string)));
    expect(claims.exp).toBe(now.getTime() / 1000 + 86400);
    await expect(vapidJwt(endpoint, { keys, subject: 'ops@example.com' })).rejects.toThrow(
      /subject/
    );
    const header = await vapidAuthorization(endpoint, { keys, subject: 'mailto:a@b.c' });
    expect(header).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/);
    expect(header.endsWith(`k=${keys.publicKey}`)).toBe(true);
  });
});

describe('push request', () => {
  it('builds an encrypted POST whose payload carries ids only', async () => {
    const r = await freshReceiver();
    const keys = await generateVapidKeys();
    const req = await buildWebPushRequest(
      { endpoint: 'https://updates.push.services.mozilla.com/wpush/v2/xyz', keys: r.keys },
      { type: 'approval', id: 'appr_123', orgId: 'org-1' },
      { vapid: { keys, subject: 'mailto:a@b.c' }, urgency: 'high', topic: 'appr_123' }
    );
    expect(req.init.headers['Content-Encoding']).toBe('aes128gcm');
    expect(req.init.headers.TTL).toBe('86400');
    expect(req.init.headers.Urgency).toBe('high');
    expect(req.init.headers.Topic).toBe('appr_123');
    expect(JSON.parse(dec.decode(await decryptWebPush(req.init.body, r)))).toEqual({
      type: 'approval',
      id: 'appr_123',
      orgId: 'org-1',
    });
  });

  it('refuses free text or extra fields in a payload', () => {
    expect(() => encodePushPayload({ type: 'case', id: 'nginx on shop is down' })).toThrow(
      /not an id/
    );
    expect(() =>
      encodePushPayload({ type: 'case', detail: 'x' } as unknown as { type: string })
    ).toThrow(/not an id field/);
  });

  it('keeps a repository-name-shaped value out of a payload', () => {
    for (const bad of ['prod-db', 'mail', 'nginx']) {
      expect(() => encodePushPayload({ type: 'case', id: bad })).toThrow(/not an id/);
    }
    expect(() => encodePushPayload({ type: 'Case 1', id: 'a1' })).toThrow(/not an id/);
    expect(() => encodePushPayload({ type: 'case', id: 'c4f2-9a' })).not.toThrow();
  });

  it('holds orgId to the same opaque-id shape as id (review 22911810.1)', () => {
    // An org id is a generated token (a UUID), so it carries digits and passes.
    expect(() =>
      encodePushPayload({
        type: 'approval',
        id: 'appr_123',
        orgId: '3f2b8c1e-5d4a-4e7f-9a6b-0c1d2e3f4a5b',
      })
    ).not.toThrow();
    // A digit-less name never rides in a payload, for orgId as for id.
    for (const bad of ['acme', 'shop floor', '']) {
      expect(() => encodePushPayload({ type: 'approval', id: 'appr_123', orgId: bad })).toThrow(
        /"orgId" is not an id/
      );
    }
  });

  it('refuses a VAPID subject with no address or host', async () => {
    const keys = await generateVapidKeys();
    const endpoint = 'https://fcm.googleapis.com/fcm/send/x';
    for (const subject of ['mailto:', 'https://', 'mailto:nobody', 'http://a.b']) {
      await expect(vapidJwt(endpoint, { keys, subject })).rejects.toThrow(/VAPID subject/);
    }
    await expect(
      vapidJwt(endpoint, { keys, subject: 'https://ops.example.com' })
    ).resolves.toBeTruthy();
  });

  it('posts only to known push services', async () => {
    for (const ok of [
      'https://fcm.googleapis.com/fcm/send/x',
      'https://updates.push.services.mozilla.com/wpush/v2/x',
      'https://wns2-db5p.notify.windows.com/w/?token=x',
      'https://web.push.apple.com/QGx',
    ]) {
      expect(isAllowedPushEndpoint(ok), ok).toBe(true);
    }
    for (const bad of [
      'http://fcm.googleapis.com/fcm/send/x',
      'https://evilfcm.googleapis.com.attacker.net/x',
      'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x',
      'https://169.254.169.254/latest',
      'https://localhost/x',
      'not a url',
    ]) {
      expect(isAllowedPushEndpoint(bad), bad).toBe(false);
    }
    const r = await freshReceiver();
    await expect(
      buildWebPushRequest(
        { endpoint: 'https://10.0.0.1/push', keys: r.keys },
        { type: 'test' },
        { vapid: { keys: await generateVapidKeys(), subject: 'mailto:a@b.c' } }
      )
    ).rejects.toThrow(/known push service/);
  });

  it('names 404 and 410 as gone', () => {
    expect([200, 201, 400, 404, 410, 429, 500].filter(isGoneStatus)).toEqual([404, 410]);
  });
});
