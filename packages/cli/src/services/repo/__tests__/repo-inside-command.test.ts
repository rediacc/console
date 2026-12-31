/**
 * What rdc does as root in the folder of a repository goes through `renet repository inside`. The command line is run here by a real shell, with stand-ins for sudo and the engine; that the engine confines the program is tested in renet.
 */
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ commands: [] as string[], exit: 0, warned: [] as string[] }));
vi.mock('../../../remote/ssh/index.js', async (orig) => {
  const { EventEmitter } = await import('node:events');
  return {
    ...(await orig<Record<string, unknown>>()),
    SSHConnection: class {
      sshOptions = '';
      setup = () => Promise.resolve();
      cleanup = () => Promise.resolve();
    },
    spawnSSH: (_to: string, _options: string, command: string) => {
      h.commands.push(command);
      const child = Object.assign(new EventEmitter(), { stderr: new EventEmitter() });
      setImmediate(() => {
        child.stderr.emit('data', Buffer.from('first\nlast words\n'));
        child.emit('close', h.exit);
      });
      return child;
    },
  };
});
vi.mock('../../core/output.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  outputService: { warn: (text: string) => h.warned.push(text) },
}));

import { COPY_SERVER, preparePerRepoVSCodeServer } from '../../../commands/vscode-server-copy.js';
import { runOnBox, shInRepo } from '../../server/box.js';
import type { ServerDeps } from '../../server/types.js';
import { ENGINE_TOO_OLD, insideCommand } from '../repo-inside-command.js';

const GUID = '11111111-2222-4333-8444-555555555555';
const DIR = `${WK_DATASTORE_PATH}/mounts/${GUID}`;

let dir = '';
let said = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'repo-inside-'));
  said = join(dir, 'said');
  Object.assign(h, { commands: [], exit: 0, warned: [] });
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function standIn(name: string, script: string): string {
  const at = join(dir, name);
  writeFileSync(at, `#!/bin/sh\n${script}\n`);
  chmodSync(at, 0o755);
  return at;
}

function run(command: string, stdin = '') {
  return spawnSync('sh', ['-c', command], {
    input: stdin,
    encoding: 'utf8',
    env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
  });
}

describe('insideCommand', () => {
  beforeEach(() => {
    standIn('sudo', `echo "sudo $1" >> '${said}'; shift; exec "$@"`);
  });

  it('hands over the target, the paths to read and every argument as it is, and the input to the program alone', () => {
    const renet = standIn(
      'renet',
      `if [ "$3" = --help ]; then cat; echo '      --read stringArray'; exit 0; fi
for a in "$@"; do printf '[%s]' "$a" >> '${said}'; done
cat`
    );
    const got = run(insideCommand(renet, DIR, ['sh', '-c', `echo "a 'b' $1"`], ['/srv/a b']), 'in');
    expect(got.status).toBe(0);
    expect(got.stdout).toBe('in');
    expect(readFileSync(said, 'utf8')).toBe(
      `sudo -n\n[repository][inside][--guid][${GUID}][--datastore][${WK_DATASTORE_PATH}][--read][/srv/a b][--][sh][-c][echo "a 'b' $1"]`
    );
  });

  it('starts nothing with an engine that answers with its help', () => {
    const renet = standIn('renet', `echo "Manage repositories"; echo ran >> '${said}'; exit 0`);
    const got = run(insideCommand(renet, DIR, ['true']));
    expect(got.status).toBe(ENGINE_TOO_OLD);
    expect(readFileSync(said, 'utf8')).toBe('ran\n');
  });
});

describe('who uses it', () => {
  const box = (code: number) => {
    const commands: string[] = [];
    const deps = {
      ssh: (_machine: string, command: string) => {
        commands.push(command);
        return Promise.resolve({ code, stdout: '', stderr: '' });
      },
    } as unknown as ServerDeps;
    return { commands, deps };
  };
  const where = { machine: 'm1', repo: 'elite', guid: 'g1', dir: DIR };

  it('the scripts of rdc server', async () => {
    const { commands, deps } = box(0);
    await runOnBox(deps, where, 'cat "$1/VERSION"');
    expect(commands).toHaveLength(1);
    expect(commands[0]).toContain('repository inside --guid');
    expect(commands[0]).toContain(GUID);
    expect(commands[0]).not.toMatch(/sudo -n sh /);
  });

  it('rdc server refuses an older engine', async () => {
    const { deps } = box(ENGINE_TOO_OLD);
    await expect(shInRepo(deps, where, 'true')).rejects.toThrow(
      /older than this rdc.*machine setup m1/
    );
  });

  const details = {
    host: 'h',
    port: 22,
    user: 'admin',
    privateKey: 'K',
    known_hosts: '',
    datastore: WK_DATASTORE_PATH,
    universalUser: 'rediacc',
    repositoryGuid: GUID,
  };

  it('the copy of the VS Code server', async () => {
    await preparePerRepoVSCodeServer(details, 'K', '/usr/bin/renet');
    expect(h.commands).toHaveLength(1);
    expect(h.commands[0]).toContain('repository inside --guid');
    expect(h.commands[0]).toContain(`${WK_DATASTORE_PATH}/.vscode-server`);
    expect(h.commands[0]).not.toMatch(/sudo (-n )?(mkdir|cp|chown)/);
    expect(h.warned).toEqual([]);
  });

  it('a copy that fails is a warning with the last words', async () => {
    h.exit = 1;
    await preparePerRepoVSCodeServer(details, 'K', '/usr/bin/renet');
    expect(h.warned).toEqual([expect.stringContaining('last words')]);
  });
});

describe('COPY_SERVER', () => {
  const copy = (shared: string) => {
    const { uid, gid } = userInfo();
    return spawnSync(
      'sh',
      ['-c', COPY_SERVER, 'vscode', shared, join(dir, 'app'), `${uid}:${gid}`],
      {
        encoding: 'utf8',
      }
    );
  };

  it('copies the shared server, and makes an empty folder where there is none', () => {
    mkdirSync(join(dir, 'app'));
    expect(copy(join(dir, 'none')).status).toBe(0);
    mkdirSync(join(dir, 'shared', 'bin'), { recursive: true });
    writeFileSync(join(dir, 'shared', 'bin', 'tool'), 'x');
    expect(copy(join(dir, 'shared')).status).toBe(0);
    expect(readFileSync(join(dir, 'app', '.vscode-server', 'bin', 'tool'), 'utf8')).toBe('x');
  });
});
