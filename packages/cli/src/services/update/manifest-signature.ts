/**
 * The signature on the CLI release manifest, the file that names the version to install and the hash of every binary.
 *
 * `rediacc_ci.release.sign_manifest` adds one member, `signed`, beside the plain fields of the manifest. Its payload is the base64 of the exact bytes signed: the JSON of those fields plus the `keyId` of the signing key, under the FIPS 204 context `RELEASE_MANIFEST_CONTEXT`. Once a manifest carries `signed`, everything is read from that payload and the plain fields are ignored; they are there for clients older than this check.
 *
 * The trusted keys are part of the binary. A config that names another release server changes where the bytes come from, never which key vouches for them.
 *
 * A manifest with no `signed` member is still accepted, so a client keeps updating until every channel publishes a signed one (PLAN-fu-signed-updates UM5 ends that).
 */

import { WK_RELEASE_MANIFEST_CONTEXT } from '@rediacc/shared/config/well-known.generated';
import {
  importMldsaPublicKey,
  MLDSA65_ALGORITHM,
  MLDSA65_SIGNATURE_BYTES,
} from '@rediacc/shared/config-crypto/mldsa65';
import type { UpdateManifest } from '../../types/index.js';
import { debugLog } from '../../utils/debug.js';

export const RELEASE_MANIFEST_CONTEXT = WK_RELEASE_MANIFEST_CONTEXT;

type PinnedKeys = Readonly<Record<string, string>>;

/** Key id -> base64 raw ML-DSA-65 public key, the same table as `PINNED_KEYS` in .ci/rediacc_ci/release/sign_manifest.py. A new key ships here before it signs anything. */
export const PINNED_RELEASE_KEYS: PinnedKeys = {
  '33aae8135d84c062':
    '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',
};

/** A signed manifest that is refused. The message is a text key, as for the other update errors; the exact reason goes to the debug log. */
export class ManifestSignatureError extends Error {
  constructor(readonly reason: string) {
    super('commands.update.errors.badSignature');
    this.name = 'ManifestSignatureError';
    debugLog(`release manifest refused: ${reason}`, 'update');
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface SignedBlock {
  keyId: string;
  payload: string;
  signature: string;
}

function signedBlock(signed: unknown): SignedBlock {
  if (!isRecord(signed)) throw new ManifestSignatureError('malformed signature block');
  const { algorithm, keyId, payload, signature } = signed;
  if (typeof keyId !== 'string' || typeof payload !== 'string' || typeof signature !== 'string') {
    throw new ManifestSignatureError('malformed signature block');
  }
  if (algorithm !== MLDSA65_ALGORITHM) throw new ManifestSignatureError('unknown algorithm');
  return { keyId, payload, signature };
}

async function signatureHolds(
  publicKeyBase64: string,
  payload: Uint8Array<ArrayBuffer>,
  signature: Uint8Array<ArrayBuffer>
): Promise<boolean> {
  if (signature.length !== MLDSA65_SIGNATURE_BYTES) return false;
  try {
    const { publicKey } = await importMldsaPublicKey(publicKeyBase64);
    const algorithm = {
      name: MLDSA65_ALGORITHM,
      context: new TextEncoder().encode(RELEASE_MANIFEST_CONTEXT),
    };
    return await crypto.subtle.verify(algorithm, publicKey, signature, payload);
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    throw new ManifestSignatureError(`the signature cannot be checked: ${why}`);
  }
}

function parsePayload(bytes: Uint8Array): unknown {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    throw new ManifestSignatureError('the signed payload is not JSON');
  }
}

/** The manifest a parsed release manifest vouches for: the signed payload when there is a signature, the document itself when there is none. A signature that does not hold throws `ManifestSignatureError`. */
export async function verifiedManifest(
  data: unknown,
  keys: PinnedKeys = PINNED_RELEASE_KEYS
): Promise<UpdateManifest> {
  if (!isRecord(data) || !('signed' in data)) return data as UpdateManifest;

  const { keyId, payload, signature } = signedBlock(data.signed);
  if (!Object.hasOwn(keys, keyId)) throw new ManifestSignatureError(`key ${keyId} is not pinned`);
  const bytes = Buffer.from(payload, 'base64');
  if (!(await signatureHolds(keys[keyId], bytes, Buffer.from(signature, 'base64')))) {
    throw new ManifestSignatureError(`the signature does not verify against key ${keyId}`);
  }

  const manifest = parsePayload(bytes);
  if (!isRecord(manifest) || manifest.keyId !== keyId) {
    throw new ManifestSignatureError('the signed payload does not name its signing key');
  }
  if (typeof manifest.version !== 'string' || !isRecord(manifest.binaries)) {
    throw new ManifestSignatureError('the signed payload is not a release manifest');
  }
  return manifest as unknown as UpdateManifest;
}
