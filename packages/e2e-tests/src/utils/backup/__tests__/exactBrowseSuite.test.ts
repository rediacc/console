import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BRING_KEYCTL, writerCompose } from '../exactBrowseSuite';

/** YAML reads `: ` in an unquoted value as a nested mapping and ` #` as a comment, whatever shell quotes stand around it. */
const brokenPlainScalars = (yaml: string): string[] =>
  yaml.split('\n').filter((line) => {
    const value = /^\s*(?:- )?[\w-]+: (.+)$/.exec(line)?.[1] ?? '';
    return !/^["']/.test(value) && /: | #/.test(value);
  });

describe('writerCompose', () => {
  it('is a compose file YAML can read: no unquoted value holds a colon and a space', () => {
    expect(brokenPlainScalars(writerCompose('writer-1'))).toEqual([]);
  });

  it('control: the check names a shell null command inside an unquoted value', () => {
    const line = "    command: sh -c 'true && : > /data/n1'";
    expect(brokenPlainScalars(line)).toEqual([line]);
  });
});

describe('BRING_KEYCTL', () => {
  let bin = '';
  const program = (name: string, body: string): void => {
    writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`);
    chmodSync(path.join(bin, name), 0o755);
  };
  /** An installer that notes its call and, when it can, puts the program there. */
  const installer = (name: string, works = true): void =>
    program(
      name,
      `echo "${name} $*" >> ${bin}/calls${works ? `\ncase "$*" in *install*) : > ${bin}/keyctl; /bin/chmod +x ${bin}/keyctl;; esac` : ''}`
    );
  const run = () => spawnSync('/bin/sh', ['-c', BRING_KEYCTL], { env: { PATH: bin } });
  const calls = (): string =>
    existsSync(path.join(bin, 'calls')) ? readFileSync(path.join(bin, 'calls'), 'utf8') : '';

  beforeEach(() => {
    bin = mkdtempSync(path.join(os.tmpdir(), 'keyctl-'));
    // `sudo [NAME=value] cmd` and `timeout <seconds> cmd` run what they are given.
    program('sudo', 'case "$1" in *=*) shift;; esac\nexec "$@"');
    program('timeout', 'shift\nexec "$@"');
  });
  afterEach(() => {
    rmSync(bin, { recursive: true, force: true });
  });

  it('installs nothing where the program is there', () => {
    program('keyctl', 'exit 0');
    installer('apt-get');
    expect(run().status).toBe(0);
    expect(calls()).toBe('');
  });

  it.each(['apt-get', 'dnf', 'zypper'])('installs keyutils with %s', (manager) => {
    installer(manager);
    expect(run().status).toBe(0);
    expect(calls()).toMatch(new RegExp(`^${manager} .*install.* keyutils$`, 'm'));
  });

  it('fails when the program is still missing afterwards', () => {
    installer('apt-get', false);
    expect(run().status).not.toBe(0);
    expect(calls()).toContain('install');
  });
});
