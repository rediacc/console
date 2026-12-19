/**
 * The signed org policy object (PLAN-fu-foundation FD14, rulings I5 and F6'): an org-wide setting signed by an org admin in the browser, carried by the account server, and verified offline by renet from the last valid copy it cached. The Go twin is private/renet/pkg/orgpolicy, and both read and write the same envelope with the same refusal codes.
 *
 * - The signature is pure ML-DSA-65 under the FIPS 204 context `ORG_POLICY_CONTEXT` (ruling I6: new signatures are built on the post-quantum scheme alone, so no Ed25519 key is a signer). The signed bytes are the base64 payload text, as for every S6 artifact, and the payload names the signing key id inside itself.
 * - The verifier pins admin keys it already trusts and never takes a key from the envelope, so a compromised account server can withhold a policy but cannot loosen a limit. A serial below the highest ever accepted is refused (`checkOrgPolicySerial`), and a policy past `expiresAt` stops authorising unattended work.
 * - Refusals are stable codes, never English sentences, so each surface renders its own text.
 * - `settings` is the open part: each consumer (the standing approval rule of PLAN-fu-apply FA3, the renet enforcement opt-in of PLAN-cli-approval-tap AP13) owns one key inside it.
 *
 * Runs wherever WebCrypto has ML-DSA-65: Node 26.10+, workerd with `webcrypto_modern_algorithms`, Chromium 155+.
 */

import { z } from 'zod';
import {
  importMldsaPublicKey,
  MLDSA65_ALGORITHM,
  MLDSA65_SIGNATURE_BYTES,
  type MldsaSigningKey,
} from '../config-crypto/mldsa65.js';

/** The FIPS 204 context of an org policy signature. It is not one of the S6 examples in `MLDSA_CONTEXTS`, so a signature made for any of those purposes never verifies as an org policy and the reverse. */
export const ORG_POLICY_CONTEXT = 'rediacc/org-policy/v1';

export const ORG_POLICY_ENVELOPE_VERSION = 1;
export const ORG_POLICY_VERSION = 1;
/** What a verifier parses at most, the same bound renet applies. */
export const ORG_POLICY_MAX_ENVELOPE_BYTES = 64 << 10;
/** The largest serial a JavaScript signer and a Go reader share exactly. */
export const ORG_POLICY_MAX_SERIAL = Number.MAX_SAFE_INTEGER;
/** How far ahead of the verifier's clock an issue time may sit. */
export const ORG_POLICY_CLOCK_SKEW_SECONDS = 10 * 60;

/** Every refusal, the same identifiers as the `Code*` constants of private/renet/pkg/orgpolicy. */
export const ORG_POLICY_CODES = [
  'bad_envelope',
  'unknown_key',
  'bad_signature',
  'key_id_mismatch',
  'bad_payload',
  'wrong_org',
  'expired',
  'not_yet_valid',
  'serial_lowered',
  'serial_reused',
] as const;
export type OrgPolicyCode = (typeof ORG_POLICY_CODES)[number];

const envelopeSchema = z.strictObject({
  v: z.literal(ORG_POLICY_ENVELOPE_VERSION),
  keyId: z.string().min(1),
  payload: z.string().min(1),
  signature: z.string().min(1),
});

const policySchema = z.strictObject({
  keyId: z.string(),
  version: z.literal(ORG_POLICY_VERSION),
  orgId: z.string().min(1),
  serial: z.number().int().min(1).max(ORG_POLICY_MAX_SERIAL),
  issuedAt: z.number().int().min(1),
  expiresAt: z.number().int(),
  settings: z.record(z.string(), z.unknown()).nullish(),
});

/** The signed envelope a policy travels in. `payload` is the base64 of the policy JSON, `signature` the base64 ML-DSA-65 signature over the `payload` text, and `keyId` only picks the verifying key. */
export interface OrgPolicyEnvelope {
  v: typeof ORG_POLICY_ENVELOPE_VERSION;
  keyId: string;
  payload: string;
  signature: string;
}

/** The signed content. Times are Unix seconds. */
export interface OrgPolicy {
  keyId: string;
  version: typeof ORG_POLICY_VERSION;
  orgId: string;
  serial: number;
  issuedAt: number;
  expiresAt: number;
  settings: Record<string, unknown>;
}

/** What an admin supplies: the key id and the version are filled from the signing key. */
export interface OrgPolicyDraft {
  orgId: string;
  serial: number;
  issuedAt: number;
  expiresAt: number;
  settings?: Record<string, unknown>;
}

export type OrgPolicyVerdict =
  { ok: true; policy: OrgPolicy; payload: string } | { ok: false; code: OrgPolicyCode };

const encoder = new TextEncoder();

function bytes(view: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(view.length));
  out.set(view);
  return out;
}

function toBase64(view: Uint8Array): string {
  let binary = '';
  for (const b of view) binary += String.fromCharCode(b);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> | undefined {
  try {
    const binary = atob(value);
    const out = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return undefined;
  }
}

function algorithm(): { name: string; context: Uint8Array<ArrayBuffer> } {
  return { name: MLDSA65_ALGORITHM, context: bytes(encoder.encode(ORG_POLICY_CONTEXT)) };
}

/** Signs a policy as the org admin whose key is `key`, under the org policy context. The admin's browser calls this after unlocking the key. */
export async function signOrgPolicy(
  key: Pick<MldsaSigningKey, 'privateKey' | 'keyId'>,
  draft: OrgPolicyDraft
): Promise<OrgPolicyEnvelope> {
  const policy: OrgPolicy = {
    keyId: key.keyId,
    version: ORG_POLICY_VERSION,
    orgId: draft.orgId,
    serial: draft.serial,
    issuedAt: draft.issuedAt,
    expiresAt: draft.expiresAt,
    settings: draft.settings ?? {},
  };
  const payload = toBase64(encoder.encode(JSON.stringify(policy)));
  const signature = new Uint8Array(
    await crypto.subtle.sign(algorithm(), key.privateKey, bytes(encoder.encode(payload)))
  );
  return {
    v: ORG_POLICY_ENVELOPE_VERSION,
    keyId: key.keyId,
    payload,
    signature: toBase64(signature),
  };
}

export interface VerifyOrgPolicyOptions {
  /** Base64 raw ML-DSA-65 public keys the verifier pins. An invalid key throws: a pinned key is configuration, not input. */
  trustedKeys: readonly string[];
  /** The org the verifier belongs to. */
  orgId: string;
  /** The verifier's clock, in Unix seconds. */
  nowSeconds: number;
}

/** The envelope from its object or JSON text, or undefined when it is neither within the size bound nor the closed envelope shape. */
function parseEnvelope(envelope: unknown): OrgPolicyEnvelope | undefined {
  let value = envelope;
  if (typeof value === 'string') {
    if (value.length === 0 || encoder.encode(value).length > ORG_POLICY_MAX_ENVELOPE_BYTES)
      return undefined;
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  const parsed = envelopeSchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

async function pinnedKey(
  trustedKeys: readonly string[],
  keyId: string
): Promise<CryptoKey | undefined> {
  for (const b64 of trustedKeys) {
    const imported = await importMldsaPublicKey(b64);
    if (imported.keyId === keyId) return imported.publicKey;
  }
  return undefined;
}

/** Why the signature over the payload text does not hold, or undefined when it does. A signature of any other length than ML-DSA-65's is a bad signature without arithmetic. */
async function signatureRefusal(
  publicKey: CryptoKey,
  env: OrgPolicyEnvelope
): Promise<OrgPolicyCode | undefined> {
  const signature = fromBase64(env.signature);
  if (!signature) return 'bad_envelope';
  if (signature.length !== MLDSA65_SIGNATURE_BYTES) return 'bad_signature';
  try {
    const holds = await crypto.subtle.verify(
      algorithm(),
      publicKey,
      bytes(signature),
      bytes(encoder.encode(env.payload))
    );
    return holds ? undefined : 'bad_signature';
  } catch {
    return 'bad_signature';
  }
}

/** The policy inside a payload text, or the code of the refusal. */
function decodePolicy(payload: string): OrgPolicy | OrgPolicyCode {
  const raw = fromBase64(payload);
  if (!raw) return 'bad_envelope';
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  } catch {
    return 'bad_payload';
  }
  const body = policySchema.safeParse(json);
  if (!body.success || body.data.expiresAt <= body.data.issuedAt) return 'bad_payload';
  return { ...body.data, settings: body.data.settings ?? {} };
}

/** The refusal a decoded policy earns from the signing key, the org and the clock, in renet's order, or undefined. */
function policyRefusal(
  policy: OrgPolicy,
  signingKeyId: string,
  options: VerifyOrgPolicyOptions
): OrgPolicyCode | undefined {
  if (policy.keyId !== signingKeyId) return 'key_id_mismatch';
  if (policy.orgId !== options.orgId) return 'wrong_org';
  if (options.nowSeconds >= policy.expiresAt) return 'expired';
  if (policy.issuedAt > options.nowSeconds + ORG_POLICY_CLOCK_SKEW_SECONDS) return 'not_yet_valid';
  return undefined;
}

/** Verifies an envelope (the object or its JSON text) against the pinned keys, the org and the clock, in the order renet does: shape, signing key, signature, payload schema, key id inside the payload, org, expiry, issue time. It reads no state, so the serial floor is `checkOrgPolicySerial`'s. Only a pinned key that is not an ML-DSA-65 key throws. */
export async function verifyOrgPolicy(
  envelope: unknown,
  options: VerifyOrgPolicyOptions
): Promise<OrgPolicyVerdict> {
  const env = parseEnvelope(envelope);
  if (!env) return { ok: false, code: 'bad_envelope' };
  const publicKey = await pinnedKey(options.trustedKeys, env.keyId);
  if (!publicKey) return { ok: false, code: 'unknown_key' };
  const signature = await signatureRefusal(publicKey, env);
  if (signature) return { ok: false, code: signature };
  const policy = decodePolicy(env.payload);
  if (typeof policy === 'string') return { ok: false, code: policy };
  const refusal = policyRefusal(policy, env.keyId, options);
  if (refusal) return { ok: false, code: refusal };
  return { ok: true, policy, payload: env.payload };
}

export type OrgPolicySerialVerdict =
  { ok: true; replaces: boolean } | { ok: false; code: 'serial_lowered' | 'serial_reused' };

/**
 * The serial rule renet's store applies, for a surface that holds a copy too: a serial below the floor (the highest ever accepted) is refused, the same serial is a re-delivery when its payload is the one held (`replaces: false`) and a second policy under one number otherwise, and a higher serial replaces. `heldPayload` is the payload text of the copy at the floor, undefined when none is held.
 */
export function checkOrgPolicySerial(
  floor: number,
  heldPayload: string | undefined,
  candidate: { serial: number; payload: string }
): OrgPolicySerialVerdict {
  if (candidate.serial < floor) return { ok: false, code: 'serial_lowered' };
  if (candidate.serial === floor) {
    if (heldPayload !== candidate.payload) return { ok: false, code: 'serial_reused' };
    return { ok: true, replaces: false };
  }
  return { ok: true, replaces: true };
}
