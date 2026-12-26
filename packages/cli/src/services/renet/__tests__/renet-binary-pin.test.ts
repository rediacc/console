import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as net from 'node:net';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const rsyncMock = vi.hoisted(() => vi.fn());
vi.mock('../../../remote/sync/index.js', async () => ({
  executeRsync: rsyncMock,
  getRsyncCommand: vi.fn(),
  rsyncUserHost: (
    await vi.importActual<typeof import('../../../remote/sync/rsync.js')>(
      '../../../remote/sync/rsync.js'
    )
  ).rsyncUserHost,
}));

import { buildDeltaSshOptions, deltaSyncBinary } from '../renet-binary-transfer.js';

const KEY = '-----BEGIN OPENSSH PRIVATE KEY-----\nAAAA\n-----END OPENSSH PRIVATE KEY-----\n';
const KNOWN =
  '[203.0.113.9]:22 ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIPLACEHOLDERPLACEHOLDERPLACEHOLDER12';

afterEach(() => rsyncMock.mockReset());

describe('deltaSyncBinary host-key pinning', () => {
  it('a recorded key pins ssh to a 0600 file that is removed afterwards, and never disables checking', async () => {
    let seen: { opts: string; file: string; mode: number; content: string } | undefined;
    rsyncMock.mockImplementation((o: { sshOptions: string }) => {
      const file = /UserKnownHostsFile="([^"]+)"/.exec(o.sshOptions)?.[1] ?? '';
      seen = {
        opts: o.sshOptions,
        file,
        mode: fs.statSync(file).mode & 0o777,
        content: fs.readFileSync(file, 'utf8'),
      };
      return { success: true, errors: [] };
    });
    await deltaSyncBinary(
      { host: '203.0.113.9', username: 'u', privateKey: KEY, knownHosts: KNOWN },
      Buffer.from('x'),
      '/tmp/stage',
      '/usr/bin/rsync'
    );
    expect(seen).toBeDefined();
    expect(seen?.opts).toContain('StrictHostKeyChecking=yes');
    expect(seen?.opts).toContain('GlobalKnownHostsFile=/dev/null');
    expect(seen?.opts).not.toContain('StrictHostKeyChecking=no');
    expect(seen?.opts).not.toContain('UserKnownHostsFile=/dev/null');
    expect(seen?.mode).toBe(0o600);
    // Re-keyed under the dialed host: OpenSSH looks a port-22 pin up under the bare address.
    expect(seen?.content).toBe(`${KNOWN.replace('[203.0.113.9]:22', '203.0.113.9')}\n`);
    expect(fs.existsSync(seen?.file ?? '')).toBe(false);
  });

  it('an IPv6 host is bracketed in the rsync destination and pins its keys under the bare address', async () => {
    const v6 = '2a02:4780:c:e9b5::1';
    let seen: { destination: string; content: string } | undefined;
    rsyncMock.mockImplementation((o: { sshOptions: string; destination: string }) => {
      const file = /UserKnownHostsFile="([^"]+)"/.exec(o.sshOptions)?.[1] ?? '';
      seen = { destination: o.destination, content: fs.readFileSync(file, 'utf8') };
      return { success: true, errors: [] };
    });
    await deltaSyncBinary(
      { host: v6, username: 'u', privateKey: KEY, knownHosts: KNOWN },
      Buffer.from('x'),
      '/tmp/stage',
      '/usr/bin/rsync'
    );
    // Unbracketed, rsync splits the address at its first colon and reads the rest as the path.
    expect(seen?.destination).toBe(`u@[${v6}]:/tmp/stage`);
    expect(seen?.content.startsWith(`${v6} ssh-ed25519 `)).toBe(true);
  });

  it('removes the known_hosts file when the transfer fails', async () => {
    let file = '';
    rsyncMock.mockImplementation((o: { sshOptions: string }) => {
      file = /UserKnownHostsFile="([^"]+)"/.exec(o.sshOptions)?.[1] ?? '';
      return { success: false, errors: ['refused'] };
    });
    await expect(
      deltaSyncBinary(
        { host: 'h', username: 'u', privateKey: KEY, knownHosts: KNOWN },
        Buffer.from('x'),
        '/tmp/stage',
        '/usr/bin/rsync'
      )
    ).rejects.toThrow('refused');
    expect(file).not.toBe('');
    expect(fs.existsSync(file)).toBe(false);
  });

  it('no recorded key keeps the unchecked transport, as the SFTP path does', () => {
    const opts = buildDeltaSshOptions({ port: 22, host: '10.0.0.5' }, '/k', null, {});
    expect(opts).toContain('StrictHostKeyChecking=no');
    expect(opts).toContain('UserKnownHostsFile=/dev/null');
  });
});

/** Resolve once 127.0.0.1:port accepts a TCP connection, polling every 50 ms; reject after `timeoutMs`. */
async function waitForListen(port: number, timeoutMs: number): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const open = await new Promise<boolean>((resolve) => {
      const sock = net.connect({ host: '127.0.0.1', port }, () => {
        sock.destroy();
        resolve(true);
      });
      sock.on('error', () => resolve(false));
    });
    if (open) return;
    if (Date.now() > deadline)
      throw new Error(`sshd did not listen on ${port} within ${timeoutMs} ms`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

const haveOpenSsh = fs.existsSync('/usr/sbin/sshd') && fs.existsSync('/usr/bin/ssh-keygen');

describe.skipIf(!haveOpenSsh)('real OpenSSH with the built options', () => {
  let sshd: ChildProcess | undefined;
  afterEach(() => sshd?.kill());

  it('accepts the recorded host key and refuses an impostor', async () => {
    // The ssh argv below is rebuilt by splitting the option string on spaces, so the paths in it must hold none.
    const base = /\s/.test(os.tmpdir()) ? '/tmp' : os.tmpdir();
    const dir = fs.mkdtempSync(path.join(base, 'pin-ssh-'));
    try {
      const gen = (n: string) =>
        execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path.join(dir, n)]);
      for (const n of ['host', 'impostor', 'client']) gen(n);
      fs.copyFileSync(path.join(dir, 'client.pub'), path.join(dir, 'authorized'));
      const port = 20000 + Math.floor(Math.random() * 20000);
      fs.writeFileSync(
        path.join(dir, 'sshd_config'),
        [
          `Port ${port}`,
          'ListenAddress 127.0.0.1',
          `HostKey ${dir}/host`,
          `AuthorizedKeysFile ${dir}/authorized`,
          `PidFile ${dir}/pid`,
          'UsePAM no',
          'StrictModes no',
          'PasswordAuthentication no',
        ].join('\n')
      );
      sshd = spawn('/usr/sbin/sshd', ['-D', '-e', '-f', path.join(dir, 'sshd_config')], {
        stdio: 'ignore',
      });
      // sshd listens when it is ready, not after a fixed sleep: a loaded machine (ci:quick beside other gates) took over 800 ms.
      await waitForListen(port, 10_000);
      const line = (n: string) => {
        const [algo, key] = fs.readFileSync(path.join(dir, `${n}.pub`), 'utf8').split(' ');
        return `[127.0.0.1]:${port} ${algo} ${key}\n`;
      };
      const attempt = (n: string) => {
        const kh = path.join(dir, `kh-${n}`);
        fs.writeFileSync(kh, line(n), { mode: 0o600 });
        const opts = buildDeltaSshOptions(
          { port, host: '127.0.0.1' },
          path.join(dir, 'client'),
          kh
        );
        const argv = opts.replaceAll('"', '').split(' ').filter(Boolean);
        return () =>
          execFileSync('ssh', [...argv, `${os.userInfo().username}@127.0.0.1`, 'true'], {
            stdio: 'pipe',
          });
      };
      expect(attempt('host')).not.toThrow();
      expect(attempt('impostor')).toThrow(/Host key verification failed/);
    } finally {
      sshd?.kill();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
