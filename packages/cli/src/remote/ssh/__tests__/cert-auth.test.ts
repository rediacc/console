/**
 * Member pass login (PLAN-config-unlock-security F4): the ssh2 certificate key and the USERAUTH
 * request it produces, and the OpenSSH layout (`<key>-cert.pub` beside the key, `CertificateFile`).
 *
 * The request is read back byte by byte from what the wrapped `authPK` hands ssh2's sendPacket:
 * sshd admits a certificate login only when the request names the certificate algorithm and
 * carries the certificate blob while the signature blob inside is named `ssh-ed25519`.
 */
import { createPublicKey, verify } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import {
  generateEd25519KeyPair,
  MEMBER_PASS_EXTENSIONS,
  parsePublicKeyLine,
  SSH_ED25519_CERT,
  signCertificate,
} from '@rediacc/shared/ssh-ca';
import ssh2 from 'ssh2';
import Protocol from 'ssh2/lib/protocol/Protocol.js';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';
import {
  forgetPassCertificates,
  rememberPassCertificate,
} from '../../utils/sshPassCertificates.js';
import {
  certificateAuthKey,
  certificateSignedData,
  installCertificateAuth,
  sshAuthConfig,
} from '../certAuth.js';
import { buildSSHOptions, SSHConnection } from '../connection.js';
import { certificatePathFor, createTempSSHKeyFile, removeTempSSHKeyFile } from '../keyManager.js';

const HOST_KEY_LINE =
  '127.0.0.1 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIOc6d1X0xGOoKduhuDqMgbBDT+AvKI/mf7cfltmqwB06';

async function memberPass() {
  const pair = generateSSHKeyPair('pass-test');
  const ca = await generateEd25519KeyPair();
  const now = Date.now();
  const certificate = await signCertificate({
    authorityPrivateKey: ca.privateKey,
    authorityPublicKey: ca.publicKey,
    subjectPublicKey: parsePublicKeyLine(pair.publicKey),
    serial: 1n,
    keyId: 'member:u-1',
    principals: ['member:u-1', 'rediacc-member'],
    validAfter: new Date(now - 60_000),
    validBefore: new Date(now + 8 * 3600_000),
    extensions: MEMBER_PASS_EXTENSIONS,
  });
  return { ...pair, certificate };
}

function readString(buf: Buffer, at: number): { value: Buffer; next: number } {
  const len = buf.readUInt32BE(at);
  return { value: buf.subarray(at + 4, at + 4 + len), next: at + 4 + len };
}

/** A Protocol stand-in carrying exactly the fields authPK and sendPacket read. */
function fakeProtocol(sessionID: Buffer) {
  const sent: Buffer[] = [];
  const proto = {
    _kex: { sessionID },
    _packetRW: {
      write: {
        allocStart: 5,
        alloc: (n: number) => Buffer.alloc(n + 5),
        finalize: (b: Buffer) => b,
      },
    },
    _authsQueue: [] as string[],
    _kexinit: undefined,
    _cipher: { encrypt: (packet: Buffer) => sent.push(Buffer.from(packet)) },
  };
  return { proto, sent };
}

let pass: Awaited<ReturnType<typeof memberPass>>;
beforeAll(async () => {
  pass = await memberPass();
  installCertificateAuth();
});
afterEach(() => forgetPassCertificates());

describe('the ssh2 certificate key', () => {
  it('presents the certificate blob under the certificate type and signs with the pass key', () => {
    const key = certificateAuthKey(pass.privateKey, pass.certificate);
    expect(key.type).toBe(SSH_ED25519_CERT);
    expect(key.isPrivateKey()).toBe(true);
    expect(key.getPublicSSH().toString('base64')).toBe(pass.certificate.split(' ')[1]);
    // ssh2 accepts it as an already-parsed key, the check its publickey auth runs first.
    expect(ssh2.utils.parseKey(key)).toBe(key);
  });

  it('refuses a certificate issued for another key', async () => {
    const other = await memberPass();
    expect(() => certificateAuthKey(pass.privateKey, other.certificate)).toThrow(
      /does not certify/
    );
    expect(() => certificateAuthKey(pass.privateKey, pass.publicKey)).toThrow(/cert-v01/);
  });

  it('sends a USERAUTH request with the certificate outside and ssh-ed25519 inside the signature blob', () => {
    const key = certificateAuthKey(pass.privateKey, pass.certificate);
    const sessionID = Buffer.alloc(32, 7);
    const { proto, sent } = fakeProtocol(sessionID);
    Protocol.prototype.authPK.call(
      proto,
      'rediacc',
      key,
      (data: Buffer, done: (sig: Buffer) => void) => done(key.sign(data) as Buffer)
    );
    expect(sent).toHaveLength(1);
    expect(proto._authsQueue).toEqual(['publickey']);
    const packet = sent[0]!.subarray(5);
    expect(packet[0]).toBe(50);
    const user = readString(packet, 1);
    const service = readString(packet, user.next);
    const method = readString(packet, service.next);
    expect([user.value, service.value, method.value].map(String)).toEqual([
      'rediacc',
      'ssh-connection',
      'publickey',
    ]);
    expect(packet[method.next]).toBe(1);
    const algo = readString(packet, method.next + 1);
    const blob = readString(packet, algo.next);
    const sigBlob = readString(packet, blob.next);
    expect(sigBlob.next).toBe(packet.length);
    expect(algo.value.toString()).toBe(SSH_ED25519_CERT);
    expect(blob.value.toString('base64')).toBe(pass.certificate.split(' ')[1]);
    const innerAlgo = readString(sigBlob.value, 0);
    const signature = readString(sigBlob.value, innerAlgo.next);
    expect(innerAlgo.value.toString()).toBe('ssh-ed25519');

    const raw = parsePublicKeyLine(pass.publicKey);
    const subject = createPublicKey({
      key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(raw).toString('base64url') },
      format: 'jwk',
    });
    const signed = certificateSignedData(sessionID, 'rediacc', blob.value);
    expect(verify(null, signed, subject, signature.value)).toBe(true);
  });

  it("leaves every other key on ssh2's own path", () => {
    const plain = ssh2.utils.parseKey(pass.privateKey) as ssh2.ParsedKey;
    const { proto, sent } = fakeProtocol(Buffer.alloc(32, 1));
    Protocol.prototype.authPK.call(proto, 'rediacc', plain, undefined, undefined);
    const packet = sent[0]!.subarray(5);
    const user = readString(packet, 1);
    const service = readString(packet, user.next);
    const method = readString(packet, service.next);
    expect(packet[method.next]).toBe(0);
    expect(readString(packet, method.next + 1).value.toString()).toBe('ssh-ed25519');
  });

  it('sshAuthConfig hands a plain key to ssh2 and a pass to the auth handler', () => {
    expect(sshAuthConfig('u', pass.privateKey, undefined)).toEqual({ privateKey: pass.privateKey });
    const withPass = sshAuthConfig('u', pass.privateKey, pass.certificate);
    expect(withPass.privateKey).toBeUndefined();
    const [method] = withPass.authHandler as ssh2.PublicKeyAuthMethod[];
    expect(method?.type).toBe('publickey');
    expect((method?.key as ssh2.ParsedKey).type).toBe(SSH_ED25519_CERT);
  });
});

describe('the OpenSSH layout of a pass', () => {
  it('writes the certificate beside the temp key (0600) and removes both', async () => {
    const keyPath = await createTempSSHKeyFile(pass.privateKey, pass.certificate);
    const certPath = certificatePathFor(keyPath);
    expect(certPath).toBe(`${keyPath}-cert.pub`);
    expect(readFileSync(certPath, 'utf8')).toBe(`${pass.certificate}\n`);
    if (process.platform !== 'win32') expect(statSync(certPath).mode & 0o777).toBe(0o600);
    await removeTempSSHKeyFile(keyPath);
    expect(existsSync(keyPath)).toBe(false);
    expect(existsSync(certPath)).toBe(false);
  });

  it('finds the certificate of a recorded pass key, and writes none for a plain key', async () => {
    const plain = await createTempSSHKeyFile(pass.privateKey);
    expect(existsSync(certificatePathFor(plain))).toBe(false);
    await removeTempSSHKeyFile(plain);
    rememberPassCertificate(pass.privateKey, pass.certificate);
    const recorded = await createTempSSHKeyFile(pass.privateKey);
    expect(readFileSync(certificatePathFor(recorded), 'utf8').trim()).toBe(pass.certificate);
    await removeTempSSHKeyFile(recorded);
  });

  it('names the certificate next to -i and keeps IdentitiesOnly', () => {
    const opts = buildSSHOptions({
      knownHostsPath: '/tmp/kh',
      keyFilePath: '/tmp/k.pem',
      certificateFilePath: '/tmp/k.pem-cert.pub',
    });
    const at = opts.indexOf('-i');
    expect(opts.slice(at, at + 6)).toEqual([
      '-i',
      '/tmp/k.pem',
      '-o',
      'IdentitiesOnly=yes',
      '-o',
      'CertificateFile=/tmp/k.pem-cert.pub',
    ]);
    expect(
      buildSSHOptions({ knownHostsPath: '/tmp/kh', keyFilePath: '/tmp/k' }).join(' ')
    ).not.toContain('CertificateFile');
  });

  it('a file-based SSHConnection for a pass carries the certificate and hands it off', async () => {
    rememberPassCertificate(pass.privateKey, pass.certificate);
    const conn = new SSHConnection(pass.privateKey, HOST_KEY_LINE, {
      host: '127.0.0.1',
      port: 2222,
      preferAgent: false,
    });
    const setup = await conn.setup();
    expect(setup.certificatePath).toBe(`${setup.keyFilePath}-cert.pub`);
    expect(conn.sshOptions).toContain(`CertificateFile=${setup.certificatePath}`);
    expect(conn.handoffResources.certificatePath).toBe(setup.certificatePath);
    const certPath = setup.certificatePath!;
    expect(readFileSync(certPath, 'utf8').trim()).toBe(pass.certificate);
    await conn.cleanup();
    expect(existsSync(certPath)).toBe(false);
  });

  it('records the certificate path for a pass recorded after the connection was constructed', async () => {
    const conn = new SSHConnection(pass.privateKey, HOST_KEY_LINE, {
      host: '127.0.0.1',
      port: 2222,
      preferAgent: false,
    });
    rememberPassCertificate(pass.privateKey, pass.certificate);
    const setup = await conn.setup();
    const written = `${setup.keyFilePath}-cert.pub`;
    expect(readFileSync(written, 'utf8').trim()).toBe(pass.certificate);
    expect(conn.handoffResources.certificatePath).toBe(written);
    await conn.cleanup();
    expect(existsSync(written)).toBe(false);
  });
});
