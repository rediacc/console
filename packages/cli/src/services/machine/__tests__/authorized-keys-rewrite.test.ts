/** The rewrite of authorized_keys, run by a real shell against a home of its own. */
import { execFile, execFileSync } from 'node:child_process';
import {
  chmodSync,
  lutimesSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';
import { buildKeyDeploymentScript, buildKeyRemovalScript } from '../../repo/repo-key-deployment.js';
import { accessUploadName } from '../authorized-keys-rewrite.js';

const DS = WK_DATASTORE_PATH;
const GUID = '11111111-1111-4111-8111-111111111111';
const LOST = '22222222-2222-4222-8222-222222222222';
const FOREIGN = `from="10.0.0.0/8",no-pty ${generateSSHKeyPair('someone  else').publicKey}`;
/** The type and the blob, which is all of a key that its line has. */
const newKey = () => generateSSHKeyPair().publicKey.split(' ').slice(0, 2).join(' ');
const KEY = newKey();

let home: string;
let keys: string;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'keyrewrite-'));
  mkdirSync(join(home, '.ssh'), { mode: 0o700 });
  mkdirSync(join(home, 'bin'));
  keys = join(home, '.ssh', 'authorized_keys');
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

// No BASH_ENV: a start file that calls `mv` would run the stand-in below for every shell the stand-in starts, without end.
const env = () => ({
  ...process.env,
  BASH_ENV: undefined,
  HOME: home,
  PATH: `${join(home, 'bin')}:${process.env.PATH}`,
});
const run = (script: string, shell = 'sh') =>
  execFileSync(shell, ['-c', script], { env: env(), stdio: 'pipe', timeout: 20_000 });
const deploy = (key = KEY, name = 'app') => buildKeyDeploymentScript(name, key, GUID, DS);
const read = () => readFileSync(keys, 'utf8');
/** The real program, by its absolute path, so a stand-in can never find itself again. */
const realPath = (program: string) =>
  execFileSync('/bin/sh', ['-c', `command -v ${program}`])
    .toString()
    .trim();
/** A stand-in for a program the script calls; `real` runs the real one. */
const standIn = (program: string, body: string) =>
  writeFileSync(
    join(home, 'bin', program),
    `#!/bin/sh\nreal() { ${realPath(program)} "$@"; }\n${body}\n`,
    { mode: 0o755 }
  );
/** The keys sshd would read, by their blob. */
const accepted = () =>
  execFileSync('ssh-keygen', ['-l', '-f', keys], { stdio: 'pipe' }).toString().trim().split('\n');
const onlyTheFile = () =>
  expect(readdirSync(join(home, '.ssh')).filter((name) => name.startsWith('.'))).toEqual([]);

describe('a key file a power cut has damaged', () => {
  it('ends in zero bytes: the next key is a line of its own and sshd reads it', () => {
    writeFileSync(keys, `${FOREIGN}\n${'\0'.repeat(248)}`);
    run(deploy());
    expect(read()).not.toContain('\0');
    expect(read().startsWith(`${FOREIGN}\n`)).toBe(true);
    expect(accepted()).toHaveLength(2);
  });

  it('holds a key behind zero bytes, as the old deployment left it: that key works again', () => {
    const glued = `command="renet sandbox-gateway other --guid ${LOST} --datastore /d" ${generateSSHKeyPair().publicKey}`;
    writeFileSync(keys, `${FOREIGN}\n${'\0'.repeat(248)}${glued}\n`);
    expect(accepted()).toHaveLength(1);
    run(deploy());
    expect(read().split('\n')).toContain(glued);
    expect(accepted()).toHaveLength(3);
  });

  it('ends in the middle of a line: the half line harms nobody', () => {
    writeFileSync(keys, `${FOREIGN}\n${FOREIGN.slice(0, 60)}`);
    run(deploy());
    expect(accepted()).toHaveLength(2);
  });

  it('is repaired by a removal too, and no other key goes', () => {
    writeFileSync(keys, `${FOREIGN}\n${'\0'.repeat(9)}`);
    run(deploy());
    run(buildKeyRemovalScript('app', GUID));
    expect(accepted()).toHaveLength(1);
    expect(read()).toContain(FOREIGN);
  });
});

describe('what is not ours', () => {
  it('a last key without a line end stays a key', () => {
    writeFileSync(keys, FOREIGN);
    run(deploy());
    expect(accepted()).toHaveLength(2);
    expect(read().split('\n')[0]).toBe(FOREIGN);
  });

  it('comments, blank lines, tabs, CRLF and backslashes stay byte for byte, in order', () => {
    const before = `# my  keys\n\n\n${FOREIGN}\r\n\tenvironment="A=\\n&" ${generateSSHKeyPair('ü').publicKey} \n\n`;
    writeFileSync(keys, before);
    run(deploy());
    expect(read().startsWith(before)).toBe(true);
    run(buildKeyRemovalScript('app', GUID));
    expect(read()).toBe(before);
  });

  it('the mode stays, less what sshd refuses', () => {
    writeFileSync(keys, `${FOREIGN}\n`);
    chmodSync(keys, 0o644);
    run(deploy());
    expect(statSync(keys).mode & 0o777).toBe(0o644);
    chmodSync(keys, 0o664);
    run(deploy(generateSSHKeyPair().publicKey, 'second'));
    expect(statSync(keys).mode & 0o777).toBe(0o644);
  });

  it('a symlink stays one, and the file behind it is written', () => {
    mkdirSync(join(home, 'dotfiles'));
    const real = join(home, 'dotfiles', 'keys');
    writeFileSync(real, `${FOREIGN}\n`);
    symlinkSync(real, keys);
    run(deploy());
    expect(readlinkSync(keys)).toBe(real);
    expect(readFileSync(real, 'utf8')).toContain(KEY);
  });
});

describe('the write', () => {
  it('a missing file is made with mode 600 by a deployment, and by a removal not at all', () => {
    run(buildKeyRemovalScript('app', GUID));
    expect(readdirSync(join(home, '.ssh'))).toEqual([]);
    run(deploy());
    expect(statSync(keys).mode & 0o777).toBe(0o600);
    expect(accepted()).toHaveLength(1);
  });

  it('a key that is already there is not written again', () => {
    run(deploy());
    const { ino } = statSync(keys);
    run(deploy());
    expect(statSync(keys).ino).toBe(ino);
    onlyTheFile();
  });

  it('an interruption between the write and the move leaves the old file whole, and the next run succeeds', () => {
    writeFileSync(keys, `${FOREIGN}\n`);
    standIn('mv', 'kill -9 $PPID');
    expect(() => run(deploy())).toThrow();
    expect(read()).toBe(`${FOREIGN}\n`);
    rmSync(join(home, 'bin', 'mv'));
    run(deploy());
    expect(accepted()).toHaveLength(2);
  });

  it('what a kill left is gone with the next run an hour later, and not before', () => {
    writeFileSync(keys, `${FOREIGN}\n`);
    standIn('mv', 'kill -9 $PPID');
    expect(() => run(deploy())).toThrow();
    rmSync(join(home, 'bin', 'mv'));
    const ssh = join(home, '.ssh');
    const [left] = readdirSync(ssh).filter((name) => name.startsWith('.'));
    expect(left).toMatch(/^\.authorized_keys\.rdc-[0-9A-Za-z]{6}$/);

    // Control: a minute short of an hour it may still belong to a rewrite that is under way.
    const age = (name: string, minutes: number) => {
      const at = Date.now() / 1000 - minutes * 60;
      utimesSync(join(ssh, name), at, at);
    };
    age(left, 59);
    run(deploy());
    expect(readdirSync(ssh)).toContain(left);
    age(left, 62);
    run(deploy());
    onlyTheFile();
    expect(accepted()).toHaveLength(2);
  });

  it('the sweep takes only its own names, and follows no link', () => {
    writeFileSync(keys, `${FOREIGN}\n`);
    const ssh = join(home, '.ssh');
    const old = Date.now() / 1000 - 7200;
    const kept = [
      '.authorized_keys.rdc-ab-123',
      '.authorized_keys.rdc-abc12',
      '.authorized_keys.rdc-abc1234',
      '.authorized_keys.rdc-ab.123',
      'authorized_keys.rdc-abc123',
      '.authorized_keys.bak',
    ];
    for (const name of kept) mkdirSync(join(ssh, name));
    // A file with the name of the directory, and a directory with the name of the pushed file.
    writeFileSync(join(ssh, '.authorized_keys.rdc-zzz999'), 'mine');
    mkdirSync(join(ssh, `.authorized_keys.rdc-${'a'.repeat(16)}`));
    kept.push('.authorized_keys.rdc-zzz999', `.authorized_keys.rdc-${'a'.repeat(16)}`);
    const behind = join(home, 'behind');
    mkdirSync(behind);
    writeFileSync(join(behind, 'file'), 'mine');
    symlinkSync(behind, join(ssh, '.authorized_keys.rdc-lnk123'));
    kept.push('.authorized_keys.rdc-lnk123');
    // What `machine access push` uploads and a lost connection leaves.
    writeFileSync(join(ssh, accessUploadName()), FOREIGN);
    mkdirSync(join(ssh, '.authorized_keys.rdc-gone12'));
    for (const name of readdirSync(ssh)) lutimesSync(join(ssh, name), old, old);
    utimesSync(behind, old, old);

    run(deploy());
    expect(new Set(readdirSync(ssh))).toEqual(new Set([...kept, 'authorized_keys']));
    expect(readFileSync(join(behind, 'file'), 'utf8')).toBe('mine');
  });

  it('the new file is on the disk before the move, and the directory after it', () => {
    writeFileSync(keys, `${FOREIGN}\n`);
    const calls = join(home, 'calls');
    standIn('sync', `echo "sync \${1##*/}" >> ${calls}`);
    standIn('mv', `echo mv >> ${calls}; real "$@"`);
    run(deploy());
    expect(readFileSync(calls, 'utf8').trim().split('\n')).toEqual(['sync new', 'mv', 'sync .ssh']);
  });

  it('works in bash as in sh', () => {
    run(deploy(), 'bash');
    expect(accepted()).toHaveLength(1);
  });
});

describe('two writers', () => {
  it('a key another program adds while the new file is written is not lost', () => {
    writeFileSync(keys, `${FOREIGN}\n`);
    const theirs = generateSSHKeyPair('editor').publicKey;
    const once = join(home, 'once');
    // The first flush is the last step before the comparison.
    standIn('sync', `[ -e ${once} ] || { touch ${once}; echo '${theirs}' >> ${keys}; }`);
    run(deploy());
    expect(read()).toContain(theirs);
    expect(accepted()).toHaveLength(3);
  });

  it('a file that never stops changing is left alone, with a reason', () => {
    writeFileSync(keys, `${FOREIGN}\n`);
    standIn('sync', `echo '# again' >> ${keys}`);
    expect(() => run(deploy())).toThrow(/keeps changing; the file is unchanged/);
    expect(read()).not.toContain(KEY);
    onlyTheFile();
  });

  it('twelve deployments at once all land', async () => {
    writeFileSync(keys, `${FOREIGN}\n`);
    const mine = Array.from({ length: 12 }, newKey);
    await Promise.all(
      mine.map((key, n) =>
        promisify(execFile)('sh', ['-c', deploy(key, `app-${n}`)], { env: env() })
      )
    );
    for (const key of [FOREIGN, ...mine]) expect(read()).toContain(key);
    expect(accepted()).toHaveLength(13);
  });
});
