import { ed25519Sign } from '../ssh-ca/keys.js';
import { WireReader, WireWriter } from '../ssh-ca/wire.js';
import { type Allowance, allowanceDigest, decodeAllowance, encodeAllowance } from './allowance.js';
import {
  ALLOWANCE_DOMAIN,
  checkClass,
  checkFingerprint,
  checkFixed,
  checkRepository,
  checkSignature,
  checkTime,
  checkTrustedSigner,
  checkUint,
  checkWindow,
  concat,
  decodeCanonical,
  encoder,
  equalBytes,
  HOLDER_SIGNATURE_DOMAIN,
  HOLDER_SIGNATURE_MAX_LIFETIME_SECONDS,
  HOLDER_TAG,
  MachineProofError,
  malformed,
  readEnvelope,
  readFixed,
  readTag,
  readUint64,
  writeEnvelope,
} from './shared.js';

/** The decoded body of a holder's per-command signature. */
export interface HolderSignature {
  allowanceDigest: Uint8Array;
  hostKeyFingerprint: string;
  commandDigest: Uint8Array;
  commandClass: string;
  /** `null` for a machine-level command. */
  repository: string | null;
  counter: number;
  issuedAt: number;
  expiresAt: number;
}

function encodeHolder(h: HolderSignature): Uint8Array {
  return new WireWriter()
    .string(HOLDER_TAG)
    .bytes(h.allowanceDigest)
    .string(h.hostKeyFingerprint)
    .bytes(h.commandDigest)
    .string(h.commandClass)
    .string(h.repository ?? '')
    .uint64(BigInt(h.counter))
    .uint64(BigInt(h.issuedAt))
    .uint64(BigInt(h.expiresAt))
    .finish();
}

function checkHolder(h: HolderSignature): void {
  checkFixed('allowanceDigest', h.allowanceDigest, 32);
  checkFingerprint(h.hostKeyFingerprint);
  checkFixed('commandDigest', h.commandDigest, 32);
  checkClass(h.commandClass);
  if (h.repository !== null) checkRepository(h.repository);
  checkUint('counter', h.counter);
  if (h.counter === 0) throw malformed('a holder counter starts at 1');
  checkWindow(h.issuedAt, h.expiresAt, HOLDER_SIGNATURE_MAX_LIFETIME_SECONDS);
}

function decodeHolder(r: WireReader): HolderSignature {
  readTag(r, HOLDER_TAG);
  const allowanceDigestBytes = readFixed(r, 32, 'allowanceDigest');
  const hostKeyFingerprint = r.string();
  const commandDigestBytes = readFixed(r, 32, 'commandDigest');
  const commandClass = r.string();
  const repo = r.string();
  const h: HolderSignature = {
    allowanceDigest: allowanceDigestBytes,
    hostKeyFingerprint,
    commandDigest: commandDigestBytes,
    commandClass,
    repository: repo === '' ? null : repo,
    counter: readUint64(r),
    issuedAt: readUint64(r),
    expiresAt: readUint64(r),
  };
  checkHolder(h);
  return h;
}

export interface SignHolderSignatureInput {
  /** The allowance envelope this holder was given. */
  allowance: string;
  hostKeyFingerprint: string;
  commandDigest: Uint8Array;
  commandClass: string;
  repository: string | null;
  /** Strictly above the last counter this holder used on this machine; starts at 1. */
  counter: number;
  issuedAt?: number;
  /** Defaults to `issuedAt` + 2 minutes; never later. */
  expiresAt?: number;
  holderPrivateKey: CryptoKey;
}

/** Sign one command under an allowance with its holder key; returns the envelope as JSON text. */
export async function signHolderSignature(input: SignHolderSignatureInput): Promise<string> {
  const allowanceEnv = readEnvelope(input.allowance);
  decodeCanonical(allowanceEnv.body, decodeAllowance, encodeAllowance);
  const issuedAt = input.issuedAt ?? Math.floor(Date.now() / 1000);
  const h: HolderSignature = {
    allowanceDigest: await allowanceDigest(allowanceEnv.body),
    hostKeyFingerprint: input.hostKeyFingerprint,
    commandDigest: input.commandDigest,
    commandClass: input.commandClass,
    repository: input.repository,
    counter: input.counter,
    issuedAt,
    expiresAt: input.expiresAt ?? issuedAt + HOLDER_SIGNATURE_MAX_LIFETIME_SECONDS,
  };
  checkHolder(h);
  const body = encodeHolder(h);
  const signature = await ed25519Sign(
    input.holderPrivateKey,
    concat(encoder.encode(HOLDER_SIGNATURE_DOMAIN), body)
  );
  // No self-check against the allowance's holder key: a mismatched key is the verifier's to refuse.
  return writeEnvelope(body, signature);
}

/** What the machine knows when a command arrives under an allowance. */
export interface AllowanceContext {
  orgId: string;
  authorityGeneration: number;
  /** This machine's own host key fingerprint, read from its host key, never from the request. */
  hostKeyFingerprint: string;
  /** The digest of the command actually about to run. */
  commandDigest: Uint8Array;
  /** The class of the command about to run, as the machine classifies it. */
  commandClass: string;
  /** The repository the command acts on, or `null` for a machine-level command. */
  repository: string | null;
  /** Device keys whose certificates the caller has verified under the trusted authority. */
  signerKeys: readonly Uint8Array[];
  /** Unix seconds. */
  now: number;
}

export interface AllowanceUse {
  allowance: Allowance;
  allowanceId: Uint8Array;
  use: HolderSignature;
  /** The caller refuses unless this is above the last counter stored for (allowanceId, machine). */
  counter: number;
  /** The caller refuses once this many uses are stored for (allowanceId, machine). */
  capPerMachine: number;
}

/**
 * Verify one command run under a standing allowance with its holder signature, on this machine.
 * The caller then checks the allowance id against the notice's revocations, the counter against the
 * last one stored and the use count against the cap, all per machine.
 */
export async function verifyAllowanceUse(
  allowanceJson: string,
  holderJson: string,
  ctx: AllowanceContext
): Promise<AllowanceUse> {
  const aEnv = readEnvelope(allowanceJson);
  const a = decodeCanonical(aEnv.body, decodeAllowance, encodeAllowance);
  checkTrustedSigner(a.signerKey, ctx.signerKeys);
  await checkSignature(ALLOWANCE_DOMAIN, aEnv, a.signerKey);

  const hEnv = readEnvelope(holderJson);
  const h = decodeCanonical(hEnv.body, decodeHolder, encodeHolder);
  if (!equalBytes(h.allowanceDigest, await allowanceDigest(aEnv.body)))
    throw new MachineProofError('the holder signature names another allowance', 'WRONG_ALLOWANCE');
  await checkSignature(HOLDER_SIGNATURE_DOMAIN, hEnv, a.holderKey);

  if (a.orgId !== ctx.orgId)
    throw new MachineProofError('the allowance names another org', 'WRONG_ORG');
  if (a.authorityGeneration !== ctx.authorityGeneration)
    throw new MachineProofError(
      'the allowance names another authority generation',
      'WRONG_GENERATION'
    );
  if (
    !a.hostKeyFingerprints.includes(ctx.hostKeyFingerprint) ||
    h.hostKeyFingerprint !== ctx.hostKeyFingerprint
  )
    throw new MachineProofError('the proof names another machine', 'WRONG_MACHINE');
  if (
    !equalBytes(h.commandDigest, ctx.commandDigest) ||
    h.commandClass !== ctx.commandClass ||
    h.repository !== ctx.repository
  )
    throw new MachineProofError('the holder signature names another command', 'WRONG_COMMAND');
  if (!a.classes.includes(h.commandClass))
    throw new MachineProofError(
      `the allowance does not cover class ${h.commandClass}`,
      'CLASS_NOT_ALLOWED'
    );
  if (h.repository !== null && !a.repositories.includes(h.repository))
    throw new MachineProofError(
      `the allowance does not cover repository ${h.repository}`,
      'REPOSITORY_NOT_ALLOWED'
    );
  checkTime(a.issuedAt, a.expiresAt, ctx.now);
  checkTime(h.issuedAt, h.expiresAt, ctx.now);
  return {
    allowance: a,
    allowanceId: a.allowanceId,
    use: h,
    counter: h.counter,
    capPerMachine: a.capPerMachine,
  };
}
