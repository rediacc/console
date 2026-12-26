import { WireReader, WireWriter } from '../ssh-ca/wire.js';
import {
  checkFingerprint,
  checkFixed,
  checkOrg,
  checkSignature,
  checkTime,
  checkTrustedSigner,
  checkUint,
  checkWindow,
  decodeCanonical,
  equalBytes,
  MachineProofError,
  NONCE_BYTES,
  randomBytes,
  readEnvelope,
  readFixed,
  readTag,
  readUint64,
  signBody,
  TURN_TAG,
  TURN_TOKEN_DOMAIN,
  TURN_TOKEN_MAX_LIFETIME_SECONDS,
} from './shared.js';

/** The decoded body of a turn token. */
export interface TurnToken {
  orgId: string;
  authorityGeneration: number;
  signerKey: Uint8Array;
  hostKeyFingerprint: string;
  commandDigest: Uint8Array;
  holderKey: Uint8Array;
  issuedAt: number;
  expiresAt: number;
  nonce: Uint8Array;
}

function encodeTurn(t: TurnToken): Uint8Array {
  return new WireWriter()
    .string(TURN_TAG)
    .string(t.orgId)
    .uint64(BigInt(t.authorityGeneration))
    .bytes(t.signerKey)
    .string(t.hostKeyFingerprint)
    .bytes(t.commandDigest)
    .bytes(t.holderKey)
    .uint64(BigInt(t.issuedAt))
    .uint64(BigInt(t.expiresAt))
    .bytes(t.nonce)
    .finish();
}

function checkTurn(t: TurnToken): void {
  checkOrg(t.orgId);
  checkUint('authorityGeneration', t.authorityGeneration);
  checkFixed('signerKey', t.signerKey, 32);
  checkFingerprint(t.hostKeyFingerprint);
  checkFixed('commandDigest', t.commandDigest, 32);
  checkFixed('holderKey', t.holderKey, 32);
  checkWindow(t.issuedAt, t.expiresAt, TURN_TOKEN_MAX_LIFETIME_SECONDS);
  checkFixed('nonce', t.nonce, NONCE_BYTES);
}

function decodeTurn(r: WireReader): TurnToken {
  readTag(r, TURN_TAG);
  const t: TurnToken = {
    orgId: r.string(),
    authorityGeneration: readUint64(r),
    signerKey: readFixed(r, 32, 'signerKey'),
    hostKeyFingerprint: r.string(),
    commandDigest: readFixed(r, 32, 'commandDigest'),
    holderKey: readFixed(r, 32, 'holderKey'),
    issuedAt: readUint64(r),
    expiresAt: readUint64(r),
    nonce: readFixed(r, NONCE_BYTES, 'nonce'),
  };
  checkTurn(t);
  return t;
}

export interface SignTurnTokenInput {
  orgId: string;
  authorityGeneration: number;
  hostKeyFingerprint: string;
  commandDigest: Uint8Array;
  /** The raw public key of the session's console pass, the key the SSH connection presents. */
  holderKey: Uint8Array;
  issuedAt?: number;
  /** Defaults to `issuedAt` + 2 minutes; never later. */
  expiresAt?: number;
  /** Drawn at random unless given (fixed only for test vectors). */
  nonce?: Uint8Array;
  signerPrivateKey: CryptoKey;
  signerPublicKey: Uint8Array;
}

/** Sign a turn token; returns the envelope as JSON text. */
export async function signTurnToken(input: SignTurnTokenInput): Promise<string> {
  const issuedAt = input.issuedAt ?? Math.floor(Date.now() / 1000);
  const t: TurnToken = {
    orgId: input.orgId,
    authorityGeneration: input.authorityGeneration,
    signerKey: input.signerPublicKey,
    hostKeyFingerprint: input.hostKeyFingerprint,
    commandDigest: input.commandDigest,
    holderKey: input.holderKey,
    issuedAt,
    expiresAt: input.expiresAt ?? issuedAt + TURN_TOKEN_MAX_LIFETIME_SECONDS,
    nonce: input.nonce ?? randomBytes(NONCE_BYTES),
  };
  checkTurn(t);
  return await signBody(
    TURN_TOKEN_DOMAIN,
    encodeTurn(t),
    input.signerPrivateKey,
    input.signerPublicKey
  );
}

/** What the machine knows when a command arrives with a turn token. */
export interface TurnTokenContext {
  orgId: string;
  authorityGeneration: number;
  /** This machine's own host key fingerprint, read from its host key, never from the request. */
  hostKeyFingerprint: string;
  /** The digest of the command actually about to run. */
  commandDigest: Uint8Array;
  /** The public key the SSH connection authenticated with (the console pass key). */
  holderKey: Uint8Array;
  /** Device keys whose certificates the caller has verified under the trusted authority. */
  signerKeys: readonly Uint8Array[];
  /** Unix seconds. */
  now: number;
}

/**
 * Verify a turn token for one command on this machine. Returns the decoded token; the caller burns
 * `nonce` in its store and refuses a nonce already burned.
 */
export async function verifyTurnToken(
  envelopeJson: string,
  ctx: TurnTokenContext
): Promise<TurnToken> {
  const env = readEnvelope(envelopeJson);
  const t = decodeCanonical(env.body, decodeTurn, encodeTurn);
  checkTrustedSigner(t.signerKey, ctx.signerKeys);
  await checkSignature(TURN_TOKEN_DOMAIN, env, t.signerKey);
  if (t.orgId !== ctx.orgId)
    throw new MachineProofError('the proof names another org', 'WRONG_ORG');
  if (t.authorityGeneration !== ctx.authorityGeneration)
    throw new MachineProofError('the proof names another authority generation', 'WRONG_GENERATION');
  if (t.hostKeyFingerprint !== ctx.hostKeyFingerprint)
    throw new MachineProofError('the proof names another machine', 'WRONG_MACHINE');
  if (!equalBytes(t.commandDigest, ctx.commandDigest))
    throw new MachineProofError('the proof names another command', 'WRONG_COMMAND');
  if (!equalBytes(t.holderKey, ctx.holderKey))
    throw new MachineProofError('the proof names another holder key', 'WRONG_HOLDER');
  checkTime(t.issuedAt, t.expiresAt, ctx.now);
  return t;
}
