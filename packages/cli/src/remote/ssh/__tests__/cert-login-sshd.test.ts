/**
 * A member pass logs in to a real sshd that trusts only the authority line (PLAN-config-unlock-security
 * F4), over each transport the CLI has: ssh2 (the SFTP client's exec), the system ssh with the key
 * file and `<key>-cert.pub`, and the system ssh through an ssh-agent loaded by ssh-add.
 *
 * The sshd runs as the current user on a free loopback port (the recipe of
 * packages/shared/src/ssh-ca/__tests__/certificate.test.ts). Its authorized_keys holds only the
 * `cert-authority` line, so the plain pass key alone is refused: the control that proves the
 * certificate is what admits each login. Skipped where sshd, ssh or ssh-keygen is absent.
 */
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { connect, createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  authorityLine,
  formatPublicKeyLine,
  generateEd25519KeyPair,
  MEMBER_PASS_EXTENSIONS,
  parsePublicKeyLine,
  signCertificate,
} from '@rediacc/shared/ssh-ca';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seamedSftpClient } from '../../../__tests__/sftp-client-seam.js';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';
import type { SFTPClient } from '../../sftp/client.js';
import {
  forgetPassCertificates,
  rememberPassCertificate,
} from '../../utils/sshPassCertificates.js';
import { SSHConnection } from '../connection.js';

const hasOpenSsh =
  spawnSync('/usr/sbin/sshd', ['-?']).error === undefined &&
  spawnSync('ssh', ['-V']).error === undefined &&
  spawnSync('ssh-keygen', ['-?']).error === undefined;
const hasAgent =
  hasOpenSsh &&
  spawnSync('ssh-agent', ['-h']).error === undefined &&
  spawnSync('ssh-add', ['-h']).error === undefined;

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

async function waitForPort(port: number): Promise<void> {
  for (let i = 0; i < 50; i++) {
    const up = await new Promise<boolean>((resolve) => {
      const s = connect(port, '127.0.0.1');
      s.on('connect', () => {
        s.destroy();
        resolve(true);
      });
      s.on('error', () => resolve(false));
    });
    if (up) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`sshd did not listen on ${port}`);
}

describe.skipIf(process.platform === 'win32')('member pass login against a real sshd', () => {
  beforeAll(() => {
    if (!hasOpenSsh)
      throw new Error('needs sshd, ssh and ssh-keygen: install openssh or run on the VM fleet');
  });

  const user = process.env.USER ?? execFileSync('id', ['-un'], { encoding: 'utf8' }).trim();
  let root = '';
  let port = 0;
  let sshd: ReturnType<typeof spawn> | undefined;
  let knownHosts = '';
  const pass = generateSSHKeyPair('pass-sshd-test');
  let certificate = '';

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), 'rdc-pass-sshd-'));
    const hostKey = join(root, 'host_ed25519');
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', hostKey]);
    const ca = await generateEd25519KeyPair();
    const authorized = join(root, 'authorized_keys');
    writeFileSync(
      authorized,
      `${authorityLine(formatPublicKeyLine(ca.publicKey), { from: ['127.0.0.1'] })}\n`,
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
        'Subsystem sftp internal-sftp',
        'LogLevel ERROR',
      ].join('\n')
    );
    sshd = spawn('/usr/sbin/sshd', ['-D', '-e', '-f', config], { stdio: 'ignore' });
    await waitForPort(port);
    const hostPub = readFileSync(`${hostKey}.pub`, 'utf8').split(' ').slice(0, 2).join(' ');
    knownHosts = `[127.0.0.1]:${port} ${hostPub}`;
    const now = Date.now();
    certificate = await signCertificate({
      authorityPrivateKey: ca.privateKey,
      authorityPublicKey: ca.publicKey,
      subjectPublicKey: parsePublicKeyLine(pass.publicKey),
      serial: BigInt(now),
      keyId: 'member:u-1',
      principals: ['member:u-1', 'rediacc-member'],
      validAfter: new Date(now - 60_000),
      validBefore: new Date(now + 600_000),
      sourceAddress: ['127.0.0.1'],
      extensions: MEMBER_PASS_EXTENSIONS,
    });
  });

  afterAll(() => {
    sshd?.kill();
    forgetPassCertificates();
    if (root) rmSync(root, { recursive: true, force: true });
  });

  function sftpClient(withCertificate: boolean): SFTPClient {
    return seamedSftpClient({
      host: '127.0.0.1',
      port,
      username: user,
      privateKey: pass.privateKey,
      ...(withCertificate ? { certificate } : {}),
      knownHosts,
      timeout: 15_000,
    });
  }

  it('ssh2 runs a command with the pass certificate', async () => {
    const client = sftpClient(true);
    try {
      await client.connect();
      expect((await client.exec('echo ran-over-ssh2')).trim()).toBe('ran-over-ssh2');
    } finally {
      client.close();
    }
  });

  it('ssh2 with the bare pass key is refused (control)', async () => {
    const client = sftpClient(false);
    try {
      // An authentication refusal specifically: a wrong port, a host key mismatch or a timeout is another kind and fails this control.
      await expect(client.connect()).rejects.toMatchObject({
        name: 'SshConnectError',
        kind: 'auth',
      });
    } finally {
      client.close();
    }
  });

  function runSystemSsh(conn: SSHConnection) {
    const env = conn.agentSocketPath
      ? { ...process.env, SSH_AUTH_SOCK: conn.agentSocketPath }
      : process.env;
    return spawnSync(
      'ssh',
      [
        '-F',
        '/dev/null',
        ...conn.sshOptions,
        '-o',
        'BatchMode=yes',
        '-o',
        'LogLevel=ERROR',
        `${user}@127.0.0.1`,
        'echo ran-over-openssh',
      ],
      { encoding: 'utf8', timeout: 20_000, env }
    );
  }

  it('the system ssh logs in with the key file and its -cert.pub', async () => {
    rememberPassCertificate(pass.privateKey, certificate);
    const conn = new SSHConnection(pass.privateKey, knownHosts, {
      host: '127.0.0.1',
      port,
      preferAgent: false,
    });
    try {
      await conn.setup();
      expect(conn.connectionMethod).toBe('file-based');
      const r = runSystemSsh(conn);
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout.trim()).toBe('ran-over-openssh');
    } finally {
      await conn.cleanup();
    }
  });

  it('the system ssh with the bare key file is refused (control)', async () => {
    forgetPassCertificates();
    const conn = new SSHConnection(pass.privateKey, knownHosts, {
      host: '127.0.0.1',
      port,
      preferAgent: false,
    });
    try {
      await conn.setup();
      expect(conn.sshOptions.join(' ')).not.toContain('CertificateFile');
      expect(runSystemSsh(conn).status).not.toBe(0);
    } finally {
      await conn.cleanup();
    }
  });

  it('the system ssh logs in through an agent loaded with key and certificate', async () => {
    if (!hasAgent)
      throw new Error('needs ssh-agent and ssh-add: install openssh-client or run on the VM fleet');
    const conn = new SSHConnection(pass.privateKey, knownHosts, {
      host: '127.0.0.1',
      port,
      preferAgent: true,
      certificate,
    });
    try {
      await conn.setup();
      expect(conn.connectionMethod).toBe('ssh-agent');
      const r = runSystemSsh(conn);
      expect(r.status, r.stderr).toBe(0);
      expect(r.stdout.trim()).toBe('ran-over-openssh');
    } finally {
      await conn.cleanup();
    }
  });
});
