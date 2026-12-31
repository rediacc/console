/**
 * A session with the key of an app offers this key and nothing else. What ssh would do is asked of ssh itself (`ssh -G`), with an ssh config of a person that adds a key, an agent, a shared connection and a jump host.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildSshOptions } from '../../../commands/repo-sync-ssh-files.js';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';
import { SSHConnection } from '../connection.js';

const HOST = '10.0.0.1';
const KNOWN = `${HOST} ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI${'A'.repeat(43)}`;

describe.skipIf(process.platform === 'win32')('the key given is the only one', () => {
  let home = '';
  let config = '';
  beforeAll(() => {
    if (spawnSync('ssh', ['-V']).error) throw new Error('needs ssh');
    home = mkdtempSync(join(tmpdir(), 'rdc-only-key-'));
    mkdirSync(join(home, '.ssh'));
    config = join(home, '.ssh', 'config');
    writeFileSync(
      config,
      [
        'Host *',
        `  IdentityFile ${home}/.ssh/machine`,
        `  CertificateFile ${home}/.ssh/machine-cert.pub`,
        '  IdentityAgent /run/other-agent',
        '  ControlMaster auto',
        `  ControlPath ${home}/shared-%h`,
        '  ProxyJump jump.example',
        '  Port 2222',
        '',
      ].join('\n')
    );
  });
  afterAll(() => rmSync(home, { recursive: true, force: true }));

  /** The settings ssh ends up with. ssh finds the home in the password file and not in HOME, so the config is named, before the options: the last -F counts, as an own one does over the default. */
  function settings(options: readonly string[]): Record<string, string[]> {
    const text = execFileSync('ssh', ['-F', config, ...options, '-G', `op@${HOST}`], {
      encoding: 'utf8',
      env: { ...process.env, HOME: home },
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const all: Record<string, string[]> = {};
    for (const line of text.trim().split('\n')) {
      const at = line.indexOf(' ');
      const name = line.slice(0, at);
      all[name] = [...(all[name] ?? []), line.slice(at + 1)];
    }
    return all;
  }

  async function optionsOf(onlyThisKey: boolean) {
    const connection = new SSHConnection(generateSSHKeyPair().privateKey, KNOWN, {
      host: HOST,
      port: 2200,
      onlyThisKey,
    });
    const { sshOptions, keyFilePath, agentPid } = await connection.setup();
    return { connection, sshOptions, keyFilePath, agentPid };
  }

  function expectOnly(found: Record<string, string[]>, key?: string): void {
    expect(found.identityfile).toEqual(key ? ['none', key] : ['none']);
    expect(found.identitiesonly).toEqual(['yes']);
    expect(found.identityagent).toEqual(['none']);
    // A shared connection was opened with whatever key opened it.
    expect(found.controlpath).toBeUndefined();
    expect(found.certificatefile).toBeUndefined();
    expect(found.proxyjump).toBeUndefined();
  }

  it('a terminal, VS Code and a tunnel: no other key, no agent, no shared connection', async () => {
    const { connection, sshOptions, keyFilePath, agentPid } = await optionsOf(true);
    expect(agentPid).toBeUndefined();
    const found = settings(sshOptions);
    expectOnly(found, String(keyFilePath));
    // The port is the one of the machine in the config of rdc, and the language still goes along.
    expect(found.port).toEqual(['2200']);
    expect(found.sendenv).toEqual(expect.arrayContaining(['LANG', 'LC_*']));

    // With its file gone, ssh has no key at all and takes none of its own (~/.ssh/id_*).
    await connection.cleanup();
    expectOnly(settings(sshOptions));
  });

  it('a transfer', () => {
    const key = join(home, 'app-key');
    writeFileSync(key, 'KEY', { mode: 0o600 });
    const options = buildSshOptions('/tmp/known', 2200, key, true);
    expectOnly(settings(options.replaceAll('"', '').split(' ')), key);
  });

  it('control: with the key of the machine the ssh config of the person counts as before', async () => {
    const { connection, sshOptions } = await optionsOf(false);
    expect(settings(sshOptions).proxyjump).toEqual(['jump.example']);
    await connection.cleanup();
    const transfer = buildSshOptions('/tmp/known', 2200, '/tmp/k', false);
    expect(settings(transfer.replaceAll('"', '').split(' ')).identityfile).toContain(
      `${home}/.ssh/machine`
    );
  });
});
