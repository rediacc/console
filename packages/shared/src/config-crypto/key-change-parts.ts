/**
 * What binds the parts of an org key change to the person's last tap (private/account config-key-change-parts.service.ts).
 *
 * The history of a vault goes up in parts, each re-encrypted version on its own, and only the last step changes the vault.
 * A part needs no tap, so a stolen session could send one. The browser therefore keeps the digest of everything it sent,
 * the server computes the same from what it holds, and the digest of all of them is a target of the tap for the last
 * step: one version more, less or different, and the step is refused.
 */

/** One re-encrypted version, as it is sent. */
export interface KeyChangePart {
  configId: string;
  teamId: string | null;
  version: number;
  sdkEpoch: number;
  /** Base64, sealed by the client. */
  encryptedBlob: string;
  /** The envelope as JSON text: the digest covers the very text, so no other writing of the same values passes. */
  envelope: string;
}

/** Which version a digest is of. */
export interface KeyChangePartRef {
  configId: string;
  teamId: string | null;
  version: number;
  digest: string;
}

async function sha256Hex(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** The digest of one part of the change `rotationId`. */
export async function keyChangePartDigest(
  rotationId: string,
  { configId, teamId, version, sdkEpoch, encryptedBlob, envelope }: KeyChangePart
): Promise<string> {
  const contents = [await sha256Hex(encryptedBlob), await sha256Hex(envelope)];
  return sha256Hex(
    JSON.stringify([
      'rediacc-key-change-part-v1',
      rotationId,
      configId,
      teamId,
      version,
      sdkEpoch,
      ...contents,
    ])
  );
}

const orderOf = ({ configId, teamId, version }: KeyChangePartRef): string =>
  JSON.stringify([teamId ?? '', configId, version]);

/** All parts of a change as the target of a tap: how many, and one digest over them, in whatever order they went up. */
export async function keyChangePartsTarget(
  rotationId: string,
  parts: readonly KeyChangePartRef[]
): Promise<string> {
  if (parts.length === 0) return '0';
  const lines = parts.map((part) => `${orderOf(part)} ${part.digest}`);
  lines.sort((a, b) => (a < b ? -1 : 1));
  return `${parts.length}:${await sha256Hex([rotationId, ...lines].join('\n'))}`;
}
