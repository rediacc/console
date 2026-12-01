import { chmod, writeFile } from 'node:fs/promises';
import { decodeSSHKey } from '../utils/sshKeyText.js';
import { passCertificateFor } from '../utils/sshPassCertificates.js';
import { createSecureTempFile, removeTempFile } from '../utils/tempFiles.js';

/** The path OpenSSH loads a key file's certificate from: `ssh -i`, `ssh-add` and `IdentityFile` all read `<key>-cert.pub`. */
export function certificatePathFor(keyFilePath: string): string {
  return `${keyFilePath}-cert.pub`;
}

/**
 * Write `certificate` beside a key file as `<key>-cert.pub` (mode 0600), so OpenSSH presents it
 * with the key. No-op without a certificate.
 */
export async function writeCertificateBeside(
  keyFilePath: string,
  certificate: string | undefined
): Promise<void> {
  if (!certificate) return;
  const certPath = certificatePathFor(keyFilePath);
  await writeFile(certPath, `${certificate.trim()}\n`, { mode: 0o600 });
  await chmod(certPath, 0o600);
}

/**
 * Creates a temporary SSH key file with proper permissions. A member pass key gets its
 * certificate beside it (`<key>-cert.pub`), which every `ssh -i <key>` caller then presents.
 *
 * @param sshKey - SSH private key content (plain text)
 * @param certificate - OpenSSH certificate line for the key; looked up by the key when omitted
 * @returns Path to the temporary key file
 */
export async function createTempSSHKeyFile(
  sshKey: string,
  certificate: string | undefined = passCertificateFor(sshKey)
): Promise<string> {
  const normalizedKey = decodeSSHKey(sshKey);
  const keyFilePath = await createSecureTempFile(normalizedKey, {
    prefix: 'ssh-key',
    extension: '.pem',
  });
  try {
    await writeCertificateBeside(keyFilePath, certificate);
  } catch (error) {
    await removeTempFile(keyFilePath);
    throw error;
  }
  return keyFilePath;
}

/**
 * Safely removes a temporary SSH key file and the certificate beside it
 *
 * @param keyFilePath - Path to the key file to remove
 */
export async function removeTempSSHKeyFile(keyFilePath: string): Promise<void> {
  await Promise.all([removeTempFile(keyFilePath), removeTempFile(certificatePathFor(keyFilePath))]);
}

/**
 * Validates an SSH key without decoding
 * Returns true if the key appears to be valid
 *
 * @param sshKey - SSH key to validate
 * @returns true if key appears valid
 */
export function isValidSSHKey(sshKey: string): boolean {
  try {
    decodeSSHKey(sshKey);
    return true;
  } catch {
    return false;
  }
}
