/**
 * OpenSSH certificate login for ssh2 (exec and SFTP).
 *
 * ssh2 1.17 has no client support for OpenSSH certificates, and its `authPK` writes ONE algorithm
 * name into both places a publickey request carries one: the request's public-key algorithm and
 * the name inside the signature blob. A certificate login needs them apart. The request names
 * `ssh-ed25519-cert-v01@openssh.com` and carries the certificate blob, while sshd's Ed25519
 * verifier (ssh-ed25519.c) refuses a signature blob not named `ssh-ed25519`.
 *
 * So the certificate key is a real ssh2 parsed key (it signs with the pass's Ed25519 private key)
 * whose `type` and `getPublicSSH()` answer for the certificate, and one wrapper around
 * `Protocol.prototype.authPK` sends the signed request for such a key with the plain inner name.
 * Every other key takes ssh2's own path untouched. The unsigned probe needs no change: it carries
 * no signature blob, and ssh2 already writes the certificate name and blob there.
 */

import { SSH_ED25519_CERT } from '@rediacc/shared/ssh-ca';
import type { ConnectConfig, ParsedKey, PublicKeyAuthMethod } from 'ssh2';
import ssh2 from 'ssh2';
import Protocol from 'ssh2/lib/protocol/Protocol.js';
import protocolUtils from 'ssh2/lib/protocol/utils.js';

const SSH_ED25519 = 'ssh-ed25519';
const USERAUTH_REQUEST = 50;
const CERT_KEY = Symbol('rediacc.sshCertificateKey');

type CertificateKey = ParsedKey & { [CERT_KEY]: true };

interface ProtocolInternals {
  _kex: { sessionID: Buffer };
  _packetRW: {
    write: { allocStart: number; alloc(n: number): Buffer; finalize(b: Buffer): Buffer };
  };
  _authsQueue: string[];
  _debug?: (msg: string) => void;
}

type SignCallback = (data: Buffer, done: (signature: Buffer) => void) => void;

function sshString(value: Buffer | string): Buffer {
  const body = typeof value === 'string' ? Buffer.from(value, 'utf8') : value;
  const len = Buffer.allocUnsafe(4);
  len.writeUInt32BE(body.length, 0);
  return Buffer.concat([len, body]);
}

function readSshString(buf: Buffer, offset: number): { value: Buffer; next: number } {
  if (offset + 4 > buf.length) throw new Error('truncated SSH string');
  const len = buf.readUInt32BE(offset);
  const end = offset + 4 + len;
  if (end > buf.length) throw new Error('truncated SSH string');
  return { value: buf.subarray(offset + 4, end), next: end };
}

/** The raw 32-byte subject key a `ssh-ed25519-cert-v01` blob certifies (type, nonce, key). */
function certificateSubjectKey(blob: Buffer): Buffer {
  const type = readSshString(blob, 0);
  if (type.value.toString('utf8') !== SSH_ED25519_CERT) {
    throw new Error(`not an ${SSH_ED25519_CERT} certificate`);
  }
  const nonce = readSshString(blob, type.next);
  return readSshString(blob, nonce.next).value;
}

/** The raw 32-byte key of an `ssh-ed25519` public blob. */
function ed25519RawKey(publicBlob: Buffer): Buffer {
  const type = readSshString(publicBlob, 0);
  return readSshString(publicBlob, type.next).value;
}

/**
 * A parsed key ssh2 can authenticate with that presents `certificateLine` as its public key and
 * signs with `privateKey`. Throws unless the key is Ed25519 and the certificate certifies it.
 */
export function certificateAuthKey(privateKey: string, certificateLine: string): ParsedKey {
  const parsed = ssh2.utils.parseKey(privateKey);
  if (parsed instanceof Error) throw new Error(`pass key unreadable: ${parsed.message}`);
  const key = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!key || key.type !== SSH_ED25519) throw new Error('a pass key is an Ed25519 key');
  const [type, b64] = certificateLine.trim().split(/\s+/);
  if (type !== SSH_ED25519_CERT || !b64) {
    throw new Error(`a pass certificate is an ${SSH_ED25519_CERT} line`);
  }
  const blob = Buffer.from(b64, 'base64');
  if (!certificateSubjectKey(blob).equals(ed25519RawKey(key.getPublicSSH()))) {
    throw new Error('the pass certificate does not certify the pass key');
  }
  const certKey = Object.create(key) as CertificateKey;
  Object.defineProperty(certKey, 'type', { value: SSH_ED25519_CERT });
  Object.defineProperty(certKey, 'getPublicSSH', { value: () => blob });
  Object.defineProperty(certKey, CERT_KEY, { value: true });
  return certKey;
}

function isCertificateKey(key: unknown): key is CertificateKey {
  return typeof key === 'object' && key !== null && (key as CertificateKey)[CERT_KEY] === true;
}

/** RFC 4252 section 7: the bytes a publickey request signs, for a certificate key. */
export function certificateSignedData(
  sessionId: Buffer,
  username: string,
  certBlob: Buffer
): Buffer {
  return Buffer.concat([sshString(sessionId), certificateRequestHead(username, certBlob)]);
}

function certificateRequestHead(username: string, certBlob: Buffer): Buffer {
  return Buffer.concat([
    Buffer.from([USERAUTH_REQUEST]),
    sshString(username),
    sshString('ssh-connection'),
    sshString('publickey'),
    Buffer.from([1]),
    sshString(SSH_ED25519_CERT),
    sshString(certBlob),
  ]);
}

/** The signed USERAUTH_REQUEST payload: the certificate algorithm outside, `ssh-ed25519` in the signature blob. */
export function certificateUserauthRequest(
  username: string,
  certBlob: Buffer,
  signature: Buffer
): Buffer {
  return Buffer.concat([
    certificateRequestHead(username, certBlob),
    sshString(Buffer.concat([sshString(SSH_ED25519), sshString(signature)])),
  ]);
}

let installed = false;

/** Wrap `Protocol.prototype.authPK` once so a certificate key's signed request carries the plain inner name. */
export function installCertificateAuth(): void {
  if (installed) return;
  installed = true;
  const proto = Protocol.prototype;
  const original = proto.authPK;
  proto.authPK = function authPK(
    this: ProtocolInternals,
    username: string,
    pubKey: unknown,
    keyAlgo?: unknown,
    cbSign?: unknown
  ): void {
    const sign = (typeof keyAlgo === 'function' ? keyAlgo : cbSign) as SignCallback | undefined;
    if (!isCertificateKey(pubKey) || typeof sign !== 'function') {
      original.call(this, username, pubKey, keyAlgo, cbSign);
      return;
    }
    const blob = pubKey.getPublicSSH();
    sign(certificateSignedData(this._kex.sessionID, username, blob), (signature) => {
      const payload = certificateUserauthRequest(username, blob, signature);
      const writer = this._packetRW.write;
      const packet = writer.alloc(payload.length);
      packet.set(payload, writer.allocStart);
      this._authsQueue.push('publickey');
      this._debug?.('Outbound: Sending USERAUTH_REQUEST (publickey, certificate)');
      protocolUtils.sendPacket(this, writer.finalize(packet));
    });
  };
}

/**
 * The ssh2 connect fields for a login: the certificate through `authHandler` when the key has a
 * pass certificate, else the plain `privateKey`.
 */
export function sshAuthConfig(
  username: string,
  privateKey: string,
  certificate: string | undefined
): Pick<ConnectConfig, 'privateKey' | 'authHandler'> {
  if (!certificate) return { privateKey };
  installCertificateAuth();
  const method: PublicKeyAuthMethod = {
    type: 'publickey',
    username,
    key: certificateAuthKey(privateKey, certificate),
  };
  return { authHandler: [method] };
}
