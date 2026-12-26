/**
 * OpenSSH certificates signed in Web Crypto, checked against the reference implementation:
 * `ssh-keygen -L` must parse and verify what signCertificate writes, parseCertificate must read
 * and verify what `ssh-keygen -s` writes, and a real sshd must admit a pass through the
 * `cert-authority` line and refuse one whose class principal the line does not list.
 */

import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  AUTHORITY_LINE_PRINCIPALS,
  authorityLine,
  DEVICE_FORCE_COMMAND,
  ed25519PublicBlob,
  fingerprintSha256,
  formatPublicKeyLine,
  generateEd25519KeyPair,
  MEMBER_PASS_EXTENSIONS,
  parseCertificate,
  parsePublicKeyLine,
  SshCertificateError,
  signCertificate,
} from '../index.js';

const hasSshKeygen = spawnSync('ssh-keygen', ['-?']).error === undefined;
const hasSshd =
  hasSshKeygen &&
  spawnSync('/usr/sbin/sshd', ['-?']).error === undefined &&
  spawnSync('ssh', ['-V']).error === undefined;

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'ssh-ca-'));
});
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const VALID_AFTER = new Date('2026-12-01T08:00:00Z');
const VALID_BEFORE = new Date('2026-12-01T16:00:00Z');

async function memberCert(overrides: Partial<Parameters<typeof signCertificate>[0]> = {}) {
  const ca = await generateEd25519KeyPair();
  const subject = await generateEd25519KeyPair();
  const line = await signCertificate({
    authorityPrivateKey: ca.privateKey,
    authorityPublicKey: ca.publicKey,
    subjectPublicKey: subject.publicKey,
    serial: 4242n,
    keyId: 'member:u-1#4242',
    principals: ['member:u-1', 'rediacc-member'],
    validAfter: VALID_AFTER,
    validBefore: VALID_BEFORE,
    extensions: MEMBER_PASS_EXTENSIONS,
    ...overrides,
  });
  return { ca, subject, line };
}

describe('signCertificate and parseCertificate', () => {
  it('round-trips every field and verifies the signature', async () => {
    const { ca, subject, line } = await memberCert({
      sourceAddress: ['10.0.0.0/8', '192.168.1.5'],
      forceCommand: 'renet backup push',
    });
    const parsed = await parseCertificate(line, ca.publicKey);
    expect(parsed.serial).toBe(4242n);
    expect(parsed.keyId).toBe('member:u-1#4242');
    expect(parsed.principals).toEqual(['member:u-1', 'rediacc-member']);
    expect(parsed.validAfter.toISOString()).toBe(VALID_AFTER.toISOString());
    expect(parsed.validBefore.toISOString()).toBe(VALID_BEFORE.toISOString());
    expect(parsed.sourceAddress).toEqual(['10.0.0.0/8', '192.168.1.5']);
    expect(parsed.forceCommand).toBe('renet backup push');
    expect(parsed.extensions).toEqual(['permit-port-forwarding', 'permit-pty']);
    expect([...parsed.subjectPublicKey]).toEqual([...subject.publicKey]);
  });

  it('refuses a certificate whose signed bytes were altered', async () => {
    const { line } = await memberCert();
    const [type, b64, comment] = line.split(' ');
    const blob = Buffer.from(b64, 'base64');
    blob[blob.length - 80] ^= 0x01; // inside the signed body, before the signature
    await expect(
      parseCertificate(`${type} ${blob.toString('base64')} ${comment}`)
    ).rejects.toBeInstanceOf(SshCertificateError);
  });

  it('refuses a certificate signed by another authority when one is required', async () => {
    const { line } = await memberCert();
    const other = await generateEd25519KeyPair();
    await expect(parseCertificate(line, other.publicKey)).rejects.toThrow(/another authority/);
  });

  it('refuses an empty principal list and an inverted window', async () => {
    await expect(memberCert({ principals: [] })).rejects.toThrow(/principals/);
    await expect(
      memberCert({ validAfter: VALID_BEFORE, validBefore: VALID_AFTER })
    ).rejects.toThrow(/validBefore/);
  });
});

describe('ssh-keygen vectors', () => {
  beforeAll(() => {
    if (!hasSshKeygen)
      throw new Error('needs ssh-keygen: install openssh-client or run on the VM fleet');
  });

  it('ssh-keygen -L parses and verifies a certificate signCertificate wrote', async () => {
    const { ca, line } = await memberCert({
      sourceAddress: ['10.1.0.0/16'],
      forceCommand: 'renet sshca status',
      extensions: [],
    });
    const certPath = join(dir, 'signed-cert.pub');
    writeFileSync(certPath, `${line}\n`);
    const out = execFileSync('ssh-keygen', ['-L', '-f', certPath], { encoding: 'utf8' });
    expect(out).toContain('Type: ssh-ed25519-cert-v01@openssh.com user certificate');
    expect(out).toContain(
      `Signing CA: ED25519 ${await fingerprintSha256(ed25519PublicBlob(ca.publicKey))}`
    );
    expect(out).toContain('Key ID: "member:u-1#4242"');
    expect(out).toContain('Serial: 4242');
    expect(out).toMatch(/Valid: from 2026-12-01T\d\d:00:00 to 2026-12-01T\d\d:00:00/);
    expect(out).toMatch(/Principals:\s+member:u-1\s+rediacc-member/);
    expect(out).toMatch(/force-command renet sshca status/);
    expect(out).toMatch(/source-address 10\.1\.0\.0\/16/);
    expect(out).toMatch(/Extensions: \(none\)/);
  });

  it('parseCertificate reads and verifies a certificate ssh-keygen -s wrote', async () => {
    const caPath = join(dir, 'kg-ca');
    const userPath = join(dir, 'kg-user');
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', caPath]);
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', userPath]);
    execFileSync('ssh-keygen', [
      '-q',
      '-s',
      caPath,
      '-I',
      'job:nightly',
      '-n',
      'job:nightly,rediacc-job',
      '-z',
      '77',
      '-V',
      '20261201080000Z:20261201160000Z',
      '-O',
      'clear',
      '-O',
      'force-command=renet backup push',
      '-O',
      'source-address=10.2.0.0/16',
      `${userPath}.pub`,
    ]);
    const certLine = readFileSync(`${userPath}-cert.pub`, 'utf8');
    const caPublic = parsePublicKeyLine(readFileSync(`${caPath}.pub`, 'utf8'));
    const parsed = await parseCertificate(certLine, caPublic);
    expect(parsed.serial).toBe(77n);
    expect(parsed.keyId).toBe('job:nightly');
    expect(parsed.principals).toEqual(['job:nightly', 'rediacc-job']);
    expect(parsed.forceCommand).toBe('renet backup push');
    expect(parsed.sourceAddress).toEqual(['10.2.0.0/16']);
    expect(parsed.extensions).toEqual([]);
    expect(parsed.validAfter.toISOString()).toBe('2026-12-01T08:00:00.000Z');
    expect([...parsed.subjectPublicKey]).toEqual([
      ...parsePublicKeyLine(readFileSync(`${userPath}.pub`, 'utf8')),
    ]);
  });

  it('fingerprintSha256 matches ssh-keygen -l', async () => {
    const keyPath = join(dir, 'fp-key');
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', keyPath]);
    const pubLine = readFileSync(`${keyPath}.pub`, 'utf8');
    const expected = execFileSync('ssh-keygen', ['-l', '-E', 'sha256', '-f', `${keyPath}.pub`], {
      encoding: 'utf8',
    }).split(' ')[1];
    expect(await fingerprintSha256(ed25519PublicBlob(parsePublicKeyLine(pubLine)))).toBe(expected);
    expect(formatPublicKeyLine(parsePublicKeyLine(pubLine))).toBe(
      pubLine.split(' ').slice(0, 2).join(' ')
    );
  });
});

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() =>
        typeof addr === 'object' && addr ? resolve(addr.port) : reject(new Error('no port'))
      );
    });
  });
}

describe.skipIf(process.platform === 'win32')('a real sshd and the cert-authority line', () => {
  beforeAll(() => {
    if (!hasSshd)
      throw new Error('needs sshd and ssh: install openssh-server or run on the VM fleet');
  });

  let sshd: ReturnType<typeof spawn> | undefined;
  let port = 0;
  let userKey = '';
  let userPublic: Uint8Array;
  let ca: Awaited<ReturnType<typeof generateEd25519KeyPair>>;
  const user = process.env.USER ?? execFileSync('id', ['-un'], { encoding: 'utf8' }).trim();

  beforeAll(async () => {
    const root = mkdtempSync(join(tmpdir(), 'ssh-ca-sshd-'));
    const hostKey = join(root, 'host_ed25519');
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', hostKey]);
    userKey = join(root, 'id_ed25519');
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', userKey]);
    userPublic = parsePublicKeyLine(readFileSync(`${userKey}.pub`, 'utf8'));
    ca = await generateEd25519KeyPair();
    const authorized = join(root, 'authorized_keys');
    writeFileSync(
      authorized,
      `${authorityLine(formatPublicKeyLine(ca.publicKey), { from: ['127.0.0.1'], comment: 'rediacc-sshca:test:1' })}\n`,
      { mode: 0o600 }
    );
    port = await freePort();
    const config = join(root, 'sshd_config');
    writeFileSync(
      config,
      [
        `Port ${port}`,
        'ListenAddress 127.0.0.1',
        `HostKey ${hostKey}`,
        `AuthorizedKeysFile ${authorized}`,
        `PidFile ${join(root, 'sshd.pid')}`,
        'UsePAM no',
        'StrictModes no',
        'PasswordAuthentication no',
        'KbdInteractiveAuthentication no',
        'PubkeyAuthentication yes',
        'LogLevel ERROR',
      ].join('\n')
    );
    sshd = spawn('/usr/sbin/sshd', ['-D', '-e', '-f', config], { stdio: 'ignore' });
    for (let i = 0; i < 50; i++) {
      const probe = await new Promise<boolean>((resolve) => {
        const s = connect(port, '127.0.0.1');
        s.on('connect', () => {
          s.destroy();
          resolve(true);
        });
        s.on('error', () => resolve(false));
      });
      if (probe) break;
      await new Promise((r) => setTimeout(r, 100));
    }
  });

  afterAll(() => {
    sshd?.kill();
  });

  async function login(principals: string[], forceCommand?: string, sshArgs: string[] = []) {
    const now = Date.now();
    const line = await signCertificate({
      authorityPrivateKey: ca.privateKey,
      authorityPublicKey: ca.publicKey,
      subjectPublicKey: userPublic,
      serial: BigInt(now),
      keyId: principals[0],
      principals,
      validAfter: new Date(now - 60_000),
      validBefore: new Date(now + 600_000),
      sourceAddress: ['127.0.0.1'],
      forceCommand,
      extensions: forceCommand ? [] : MEMBER_PASS_EXTENSIONS,
    });
    const certPath = `${userKey}-cert.pub`;
    writeFileSync(certPath, `${line}\n`);
    return spawnSync(
      'ssh',
      [
        '-F',
        '/dev/null',
        '-p',
        String(port),
        '-i',
        userKey,
        '-o',
        `CertificateFile=${certPath}`,
        '-o',
        'IdentitiesOnly=yes',
        '-o',
        'BatchMode=yes',
        '-o',
        'StrictHostKeyChecking=no',
        '-o',
        'UserKnownHostsFile=/dev/null',
        '-o',
        'LogLevel=ERROR',
        ...sshArgs,
        `${user}@127.0.0.1`,
        'echo ran-requested',
      ],
      { encoding: 'utf8', timeout: 20_000 }
    );
  }

  it('admits a member pass through the class principal', async () => {
    const r = await login(['member:u-1', 'rediacc-member']);
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('ran-requested');
  });

  it('refuses a pass that names only its own principal (the line matches names exactly)', async () => {
    const r = await login(['member:u-1']);
    expect(r.status).not.toBe(0);
  });

  it('runs only the forced command of a job pass', async () => {
    const r = await login(['job:nightly', 'rediacc-job'], 'echo ran-forced');
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('ran-forced');
  });

  it('a console pass runs only its forced command and gets no terminal', async () => {
    const principals = ['console:u-1', 'rediacc-console'];
    const r = await login(principals, 'echo ran-console-entry');
    expect(r.status, r.stderr).toBe(0);
    expect(r.stdout.trim()).toBe('ran-console-entry');
    // A forced terminal is refused: the pass carries no permit-pty.
    const tty = await login(principals, 'echo ran-console-entry', ['-tt']);
    expect(tty.stderr).toMatch(/PTY allocation request failed/);
    expect(tty.stdout).not.toContain('ran-requested');
    // Control: a member pass gets the same forced terminal.
    const member = await login(['member:u-1', 'rediacc-member'], undefined, ['-tt']);
    expect(member.status, member.stderr).toBe(0);
    expect(member.stderr).not.toMatch(/PTY allocation request failed/);
  });

  it('a device certificate opens no session: its class is not on the line', async () => {
    // Control: the same key and certificate shape with an admitted class principal logs in.
    const control = await login(['device:u-1', 'rediacc-member']);
    expect(control.status, control.stderr).toBe(0);
    const r = await login(['device:u-1', 'rediacc-device'], DEVICE_FORCE_COMMAND);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toMatch(/Permission denied/);
    expect(r.stdout).toBe('');
  });

  it('lists every pass class in the line', () => {
    expect(AUTHORITY_LINE_PRINCIPALS).toEqual([
      'rediacc-member',
      'rediacc-job',
      'rediacc-agent',
      'rediacc-console',
    ]);
  });
});
