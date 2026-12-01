/**
 * Seal a CEK the way a client does after verifying a session offer: to the offer's ephemeral key,
 * bound to the offer's session, org and target (handoff blob v2). The tests that need a granted
 * session use it; the refusal tests build their blobs by hand.
 */
import {
  type CekHandoffBlob,
  cekHandoffEncrypt,
  cekHandoffEncryptWithChannel,
  type ExecChannelKeys,
  type ExecutorSessionClaims,
  executorSessionBinding,
  fromBase64,
  type SignedSessionOffer,
} from '@rediacc/shared/config-crypto';

/** The claims of an offer, read without verifying it (the verify path has its own tests). */
export function offerClaims(offer: SignedSessionOffer): ExecutorSessionClaims {
  return JSON.parse(offer.payload) as ExecutorSessionClaims;
}

/** The session's ephemeral X25519 public key, imported from the offer. */
export function offerKey(offer: SignedSessionOffer): Promise<CryptoKey> {
  const raw = fromBase64(offerClaims(offer).ephemeralPub);
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);
  return crypto.subtle.importKey('spki', copy.buffer, { name: 'X25519' }, false, []);
}

/** A bound v2 blob carrying `rawCek` for the offer's session. */
export async function sealToOffer(
  rawCek: Uint8Array,
  offer: SignedSessionOffer
): Promise<CekHandoffBlob> {
  return cekHandoffEncrypt(
    rawCek,
    await offerKey(offer),
    executorSessionBinding(offerClaims(offer))
  );
}

/** A v3 blob carrying `rawCek` for the offer's session, and the sealed exec channel keys it opens. */
export async function sealToOfferWithChannel(
  rawCek: Uint8Array,
  offer: SignedSessionOffer
): Promise<{ blob: CekHandoffBlob; channel: ExecChannelKeys }> {
  return cekHandoffEncryptWithChannel(
    rawCek,
    await offerKey(offer),
    executorSessionBinding(offerClaims(offer))
  );
}
