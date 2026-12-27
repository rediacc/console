/** The settings file `.env`: a value reads the same in docker compose and in a shell, or it is refused. */

import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SETTINGS_SCRIPT, settingsText } from '../env-file.js';

const SAFE = [
  'plain',
  'with space',
  ' space at both ends ',
  'a$b',
  // A variable in braces, as a shell and compose would fill it in.
  ['a$', '{HOME}b'].join(''),
  '$(id)',
  'a`id`b',
  'a#b',
  'a #b',
  'a"b',
  'a\\b',
  'a\\nb',
  'a\\\\b',
  'end\\',
  'end\\\\',
  "it's",
  "it's $HOME",
  "it's $$",
  "it's $(id)",
  'it\'s a "q"',
  "it's a\\b",
  "it's a\\$b",
  "it's \\",
  "it's #1 !x %d",
  "'",
  'k=v',
  'ünï-密',
];
const REFUSED = [
  '',
  'two\nlines',
  'a\rb',
  'a\tb',
  'a\0b',
  'a\u2028b',
  "it's `id`",
  '`end\\',
] as const;

const entry = (value: string) => ({
  ask: 'mail_password',
  label: 'What is the password of the mailbox?',
  variable: 'SECRET_MAIL_PASSWORD',
  value,
});

const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function folder(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'env-file-'));
  made.push(dir);
  return dir;
}

/** Each value once, each followed by a plain line that a wrong quote would swallow. */
const fileOf = (values: string[]): string =>
  values
    .map((value, i) => {
      const line = settingsText([{ ...entry(value), variable: `SECRET_V${i}` }]);
      return `${line}AFTER_${i}=1\n`;
    })
    .join('');

describe('the encoding', () => {
  it('reads the same in bash, where the file is sourced', () => {
    const dir = folder();
    writeFileSync(path.join(dir, '.env'), fileOf(SAFE));
    const print = 'process.stdout.write(JSON.stringify(process.env))';
    const run = spawnSync(
      'bash',
      ['-c', `set -a; . ./.env; "$0" -e '${print}'`, process.execPath],
      {
        cwd: dir,
        encoding: 'utf8',
      }
    );
    const env = JSON.parse(run.stdout);
    expect(SAFE.map((_, i) => env[`SECRET_V${i}`])).toEqual(SAFE);
    expect(SAFE.map((_, i) => env[`AFTER_${i}`])).toEqual(SAFE.map(() => '1'));
  });

  it.skipIf(process.platform !== 'linux')(
    'reads the same in docker compose, through a setting of a program',
    () => {
      const dir = folder();
      writeFileSync(path.join(dir, '.env'), fileOf(SAFE));
      const settings = SAFE.flatMap((_, i) => [
        `      V${i}: "\${SECRET_V${i}}"`,
        `      A${i}: "\${AFTER_${i}}"`,
      ]);
      writeFileSync(
        path.join(dir, 'docker-compose.yml'),
        `services:\n  app:\n    image: x\n    environment:\n${settings.join('\n')}\n`
      );
      const run = spawnSync('docker', ['compose', '-p', 'env-file', 'config', '--format', 'json'], {
        cwd: dir,
        encoding: 'utf8',
      });
      expect(run.status).toBe(0);
      const env = JSON.parse(run.stdout).services.app.environment;
      // `config` prints a doubled dollar sign for each one.
      const read = (name: string) => String(env[name]).replaceAll('$$', '$');
      expect(SAFE.map((_, i) => read(`V${i}`))).toEqual(SAFE);
      expect(SAFE.map((_, i) => read(`A${i}`))).toEqual(SAFE.map(() => '1'));
    }
  );

  it.each(REFUSED)('refuses %j, names the question and not the value', (value) => {
    let message = '';
    try {
      settingsText([entry(value)]);
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain('What is the password of the mailbox?');
    if (value.length > 1) expect(message).not.toContain(value);
  });

  it('is a line the check of the Rediaccfile finds', () => {
    expect(settingsText([entry("it's")])).toMatch(/^SECRET_MAIL_PASSWORD=.+\n$/);
  });
});

describe('the script that writes the file on the machine', () => {
  const run = (dir: string, input: string) =>
    spawnSync('sh', ['-c', SETTINGS_SCRIPT, 'sh', dir], { input, encoding: 'utf8' });

  it('writes the text with mode 0600 and prints nothing', () => {
    const dir = folder();
    writeFileSync(path.join(dir, 'docker-compose.yml'), '');
    const result = run(dir, settingsText([entry('planted value')]));
    expect([result.status, result.stdout, result.stderr]).toEqual([0, '', '']);
    expect(readFileSync(path.join(dir, '.env'), 'utf8')).toBe(
      "SECRET_MAIL_PASSWORD='planted value'\n"
    );
    expect(statSync(path.join(dir, '.env')).mode & 0o777).toBe(0o600);
  });

  it('leaves a file that is already there as it is', () => {
    const dir = folder();
    writeFileSync(path.join(dir, 'docker-compose.yml'), '');
    writeFileSync(path.join(dir, '.env'), 'PASSWORD_DB=1\n');
    chmodSync(path.join(dir, '.env'), 0o600);
    expect(run(dir, 'SECRET_X=1\n').status).not.toBe(0);
    expect(readFileSync(path.join(dir, '.env'), 'utf8')).toBe('PASSWORD_DB=1\n');
  });

  it('does not follow a link', () => {
    const dir = folder();
    writeFileSync(path.join(dir, 'docker-compose.yml'), '');
    symlinkSync(path.join(dir, 'elsewhere'), path.join(dir, '.env'));
    expect(run(dir, 'SECRET_X=1\n').status).not.toBe(0);
  });
});
