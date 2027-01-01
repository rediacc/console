import { packStrings, unpackStrings, WireReader, WireWriter } from '../ssh-ca/wire.js';
import {
  ALLOWANCE_DOMAIN,
  ALLOWANCE_ID_BYTES,
  ALLOWANCE_MAX_LIFETIME_SECONDS,
  ALLOWANCE_TAG,
  checkClass,
  checkFingerprint,
  checkFixed,
  checkOrg,
  checkRepository,
  checkUint,
  checkWindow,
  concat,
  encoder,
  inWireOrder,
  isIrreversibleClass,
  malformed,
  randomBytes,
  readFixed,
  readTag,
  readUint64,
  sha256,
  signBody,
  sortedUnique,
} from './shared.js';

/** The decoded body of a standing allowance. */
export interface Allowance {
  orgId: string;
  authorityGeneration: number;
  signerKey: Uint8Array;
  allowanceId: Uint8Array;
  hostKeyFingerprints: string[];
  repositories: string[];
  classes: string[];
  holderKey: Uint8Array;
  issuedAt: number;
  expiresAt: number;
  capPerMachine: number;
}

export function encodeAllowance(a: Allowance): Uint8Array {
  return new WireWriter()
    .string(ALLOWANCE_TAG)
    .string(a.orgId)
    .uint64(BigInt(a.authorityGeneration))
    .bytes(a.signerKey)
    .bytes(a.allowanceId)
    .bytes(packStrings(a.hostKeyFingerprints))
    .bytes(packStrings(a.repositories))
    .bytes(packStrings(a.classes))
    .bytes(a.holderKey)
    .uint64(BigInt(a.issuedAt))
    .uint64(BigInt(a.expiresAt))
    .uint32(a.capPerMachine)
    .finish();
}

function checkAllowance(a: Allowance): void {
  checkOrg(a.orgId);
  checkUint('authorityGeneration', a.authorityGeneration);
  checkFixed('signerKey', a.signerKey, 32);
  checkFixed('allowanceId', a.allowanceId, ALLOWANCE_ID_BYTES);
  if (a.hostKeyFingerprints.length === 0)
    throw malformed('an allowance names at least one machine');
  a.hostKeyFingerprints.forEach(checkFingerprint);
  a.repositories.forEach(checkRepository);
  if (a.classes.length === 0) throw malformed('an allowance names at least one command class');
  a.classes.forEach(checkClass);
  if (a.classes.some(isIrreversibleClass))
    throw malformed('no allowance covers an irreversible command');
  checkFixed('holderKey', a.holderKey, 32);
  checkWindow(a.issuedAt, a.expiresAt, ALLOWANCE_MAX_LIFETIME_SECONDS);
  checkUint('capPerMachine', a.capPerMachine, 0xffff_ffff);
  if (a.capPerMachine === 0) throw malformed('an allowance cap is at least 1');
}

export function decodeAllowance(r: WireReader): Allowance {
  readTag(r, ALLOWANCE_TAG);
  const a: Allowance = {
    orgId: r.string(),
    authorityGeneration: readUint64(r),
    signerKey: readFixed(r, 32, 'signerKey'),
    allowanceId: readFixed(r, ALLOWANCE_ID_BYTES, 'allowanceId'),
    hostKeyFingerprints: unpackStrings(r.bytes()),
    repositories: unpackStrings(r.bytes()),
    classes: unpackStrings(r.bytes()),
    holderKey: readFixed(r, 32, 'holderKey'),
    issuedAt: readUint64(r),
    expiresAt: readUint64(r),
    capPerMachine: r.uint32(),
  };
  checkAllowance(a);
  // Sorted and unique on the wire. The canonical re-encode writes the lists in the order they were
  // read, so it cannot catch an out-of-order list; this comparison does.
  inWireOrder('hostKeyFingerprints', a.hostKeyFingerprints);
  inWireOrder('repositories', a.repositories);
  inWireOrder('classes', a.classes);
  return a;
}

export interface SignAllowanceInput {
  orgId: string;
  authorityGeneration: number;
  /** Drawn at random unless given; the id the signed notice revokes. */
  allowanceId?: Uint8Array;
  hostKeyFingerprints: readonly string[];
  /** Repositories a command may name; a command naming none (machine level) is always in scope. */
  repositories: readonly string[];
  classes: readonly string[];
  holderKey: Uint8Array;
  issuedAt?: number;
  expiresAt: number;
  capPerMachine: number;
  signerPrivateKey: CryptoKey;
  signerPublicKey: Uint8Array;
}

/** Sign a standing allowance; returns the envelope as JSON text. */
export async function signAllowance(input: SignAllowanceInput): Promise<string> {
  const a: Allowance = {
    orgId: input.orgId,
    authorityGeneration: input.authorityGeneration,
    signerKey: input.signerPublicKey,
    allowanceId: input.allowanceId ?? randomBytes(ALLOWANCE_ID_BYTES),
    hostKeyFingerprints: sortedUnique('hostKeyFingerprints', input.hostKeyFingerprints),
    repositories: sortedUnique('repositories', input.repositories),
    classes: sortedUnique('classes', input.classes),
    holderKey: input.holderKey,
    issuedAt: input.issuedAt ?? Math.floor(Date.now() / 1000),
    expiresAt: input.expiresAt,
    capPerMachine: input.capPerMachine,
  };
  checkAllowance(a);
  return await signBody(
    ALLOWANCE_DOMAIN,
    encodeAllowance(a),
    input.signerPrivateKey,
    input.signerPublicKey
  );
}

/** SHA-256 over an allowance's signed bytes, the value a holder signature binds to. */
export async function allowanceDigest(body: Uint8Array): Promise<Uint8Array> {
  return await sha256(concat(encoder.encode(ALLOWANCE_DOMAIN), body));
}
