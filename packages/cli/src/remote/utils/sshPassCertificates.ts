/**
 * The member pass certificate that belongs to a private key held in this process.
 *
 * A machine identity travels through the CLI as private key TEXT (`sshPrivateKey`, a vault's
 * `SSH_PRIVATE_KEY`, `ConnectionDetails.privateKey`). When that key is the member pass key, its
 * OpenSSH certificate is recorded here once, where the pass is loaded, and each transport looks it
 * up by the key: ssh2 (exec, SFTP) presents the certificate, and the OpenSSH paths (ssh, rsync,
 * ssh-add, VS Code) write it beside the key file as `<keyfile>-cert.pub`.
 *
 * Kept out of remote/ssh for the reason sshKeyText.ts is: remote/ssh is a machine-plane marker for
 * check:ci-command-planes, and the config service records the pass here.
 */

const certificates = new Map<string, string>();

function keyId(privateKey: string): string {
  return privateKey.replaceAll('\r\n', '\n').trim();
}

/** Record the certificate line (`ssh-ed25519-cert-v01@openssh.com AAAA...`) issued for `privateKey`. */
export function rememberPassCertificate(privateKey: string, certificate: string): void {
  certificates.set(keyId(privateKey), certificate.trim());
}

/** The certificate line recorded for `privateKey`, or undefined for a plain key. */
export function passCertificateFor(privateKey: string | undefined): string | undefined {
  if (!privateKey) return undefined;
  return certificates.get(keyId(privateKey));
}

/** Test seam: forget every recorded certificate. */
export function forgetPassCertificates(): void {
  certificates.clear();
}
