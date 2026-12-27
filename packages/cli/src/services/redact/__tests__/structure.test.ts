/** Masking keeps an answer readable by a program, reaches values inside lists and objects, and stays fast. */
import { describe, expect, it } from 'vitest';
import { createSessionRedactor } from '../../serve/ai-redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import { createRedactor } from '../redactor.js';
import { pieceOf, wholeLines } from '../window.js';

const VALUE = 'kR7vQ2mZx9Lw4TbN';
const redact = (text: string) => createRedactor().redact(text);

describe('an object', () => {
  const cleaned = (value: unknown, secrets: string[] = []) => {
    const redactor = createSessionRedactor({
      secrets: secrets.map((one) => ({ value: one, label: 'repo/env' })),
    });
    const text = redactor.redactKnown(JSON.stringify(redactor.scrub(value))).text;
    return { text, read: JSON.parse(text) };
  };

  it.each([
    ['a list under a secret name', { tokens: [VALUE] }],
    ['an object under a secret name', { password: { value: VALUE } }],
    ['a map of secrets', { secrets: { mailbox: VALUE } }],
    ['a list of named secrets', { secrets: [{ name: 'DB', value: VALUE }] }],
    ['a list in a list', { credentials: [[VALUE]] }],
    ['a name and its value in two fields', { env: [{ name: 'DB_PASSWORD', value: VALUE }] }],
    ['a key and its value in two fields', { env: [{ key: 'DB_PASSWORD', value: VALUE }] }],
    ['a pair as a list of two', { env: [['DB_PASSWORD', VALUE]] }],
    ['a pair as a key', { [`PASSWORD=${VALUE}`]: 1 }],
    ['a value as a key below secrets', { secrets: { [VALUE]: 'mailbox' } }],
    ['JSON in a line of a log', { log: `start\n${JSON.stringify({ tokens: [VALUE] })}\nend` }],
    ['JSON wrapped twice', { log: JSON.stringify({ log: JSON.stringify({ tokens: [VALUE] }) }) }],
    ['a line of a log', { data: `DB_PASSWORD="${VALUE}"` }],
  ])('%s holds no value', (_, value) => {
    expect(cleaned(value).text).not.toContain(VALUE);
  });

  it.each([
    [{ secrets: [{ name: 'DB_PASSWORD', mode: 'env', updated: '2026-12-27' }] }],
    [{ secrets: ['DB_PASSWORD', 'SMTP_PASSWORD'] }],
    [{ credentials: {} }],
    [{ data: 'DB_PASSWORD=""' }],
    [{ tokens: { prompt: 1200, completion: 30 } }],
    [{ credentials: { state: 'ready' } }],
    [{ env: [{ name: 'DB_HOST', value: 'database' }] }],
    [{ log: '{"a": 1,  "b": [2]}' }],
  ])('%j stays as it is', (value) => {
    expect(cleaned(value).read).toEqual(value);
  });

  it('a number under a secret name is hidden, and the answer can still be read', () => {
    expect(cleaned({ password: 12345678 }).read.password).toMatch(/^⟦secret:/);
    expect(cleaned({ password: { value: 48151623 } }).text).not.toContain('48151623');
    expect(cleaned({ passwords: [48151623] }).text).not.toContain('48151623');
    expect(cleaned({ port: 12345678 }, ['12345678']).read.port).toMatch(/^⟦secret:/);
  });

  it('a secret whose value is an everyday word hides no part of an answer', () => {
    const value = { success: true, duration_ms: 1, state: 'on', data: 'on=1, ok=true' };
    expect(cleaned(value, ['true', '1', 'on']).read).toEqual(value);
  });
});

describe('a text that holds JSON', () => {
  it('keeps its brackets and hides the values inside', () => {
    const text = redact(`{"tokens":["${VALUE}"],"password":{"value":"${VALUE}"},"credentials":{}}`);
    expect(text).not.toContain(VALUE);
    expect(Object.keys(JSON.parse(text))).toEqual(['tokens', 'password', 'credentials']);
  });

  it('keeps a list of names', () => {
    const text = '{"secrets":[{"name":"DB_PASSWORD","mode":"env"}]}';
    expect(redact(text)).toBe(text);
  });
});

describe('a file in the record of a job', () => {
  const encoded = Buffer.from(`DB_PASSWORD=${VALUE}\n`.repeat(3)).toString('base64');
  it('is not handed on, neither whole nor a long piece of it', () => {
    expect(redact(`{"text":"RDC_CAT_B64:${encoded}"}`)).not.toContain(encoded.slice(0, 20));
    const long = Buffer.from(`DB_PASSWORD=${VALUE}\n`.repeat(60)).toString('base64');
    expect(redact(`text ${long} end`)).toMatch(/^text ⟦secret:[\w-]+⟧ end$/);
  });
});

describe('a piece of a file', () => {
  const file = `A=1\nDB_PASSWORD=${VALUE}\nB=2\n`;
  it('starts and ends at whole lines', () => {
    const at = file.indexOf(VALUE) + 3;
    expect(wholeLines(file.slice(at), { offset: at }).text).toBe('B=2\n');
    expect(wholeLines(file.slice(0, at), { 'max-bytes': at }).text).toBe('A=1\n');
    expect(wholeLines(file, {})).toEqual({ text: file });
    expect(wholeLines(file, { 'max-bytes': 5000 })).toEqual({ text: file });
  });

  it('says where to go on, and going on there shows every line once', () => {
    const lines = Array.from({ length: 9 }, (_, n) => `line${n}`);
    const whole = `${lines.join('\n')}\n`;
    const read = (offset: number) => whole.slice(offset, offset + 16);
    let seen = '';
    let offset = 0;
    for (let step = 0; step < 20; step++) {
      const piece = wholeLines(read(offset), { offset, 'max-bytes': 16 });
      seen += piece.text;
      const next = /offset (\d+)/.exec(piece.note ?? '')?.[1];
      if (next === undefined) break;
      offset = Number(next);
    }
    expect(seen).toBe(whole);
  });

  it('says so where no whole line fits, and leaves an error alone', () => {
    expect(wholeLines('x'.repeat(50), { 'max-bytes': 50 }).note).toContain('larger max-bytes');
    expect(wholeLines('tail of one line', { offset: 5 }).note).toContain('start of the line');
    const failed = {
      stdout: '',
      stderr: '',
      result: { success: false, exitCode: 1, durationMs: 1, stdout: 'Repository x not found' },
    } as unknown as DispatchOutcome;
    expect(pieceOf('repo cat', { offset: 5 }, failed)).toBe(failed);
  });

  it('holds no body of a private key without its first line', () => {
    const line = 'MIIEowIBAAKCAQEAu1SU1LfVLPHCozMxH2Mo4lgOEePzNm0tRgeLezV6ffAt0gun';
    const label = 'PRIVATE KEY';
    expect(redact(`${line}\n${line}\n-----END ${label}-----`)).not.toContain('MIIE');
    expect(redact(`${line}\n${line}\n${line}\n`)).not.toContain('MIIE');
  });
});

describe('further forms', () => {
  it.each([
    [`password: |\n  ${VALUE}\nport: 1`],
    [`DB_USER_PASSWORD=${VALUE}`],
    [`authorization: bearer ${VALUE}`],
    [`docker login -u a -p ${VALUE}`],
    [`mongosh -p ${VALUE}`],
    [`PASSWORD=abc,${VALUE}`],
    [`PASSWORD=ab&${VALUE}`],
    [`PASSWORD=/${VALUE}`],
    [`["DB_PASSWORD","${VALUE}"]`],
    [`DB_PASSWORD\u00a0=\u00a0${VALUE}`],
    [JSON.stringify(JSON.stringify(JSON.stringify({ password: VALUE })))],
    [`id_token=${VALUE}`],
    [`tokens:\n  - ${VALUE}\nport: 1`],
    [`DB_PASSWORD: \${DB_PASSWORD:-${VALUE}}`],
    [`secrets:\n  mail: ${VALUE}`],
    [`password: |\n\n  ${VALUE}\nport: 1`],
    [`{'tokens': ['${VALUE}']}`],
    [`DB_PASSWORD | ${VALUE}`],
    [`password: correct horse ${VALUE}`],
    [`PASSWORD=/run/${VALUE}`],
    [JSON.stringify({ log: JSON.stringify({ tokens: [VALUE] }) })],
    [`{"password":{"value":"${VALUE}"},"passwords":["${VALUE}"]}`],
  ])('%s', (text) => {
    expect(redact(text)).not.toContain(VALUE);
  });

  it.each([
    'secret nextcloud-db-1',
    'token v1.2.3.4beta',
    "'key' => 'name'",
    "'cacheKey' => 'users'",
    '<primaryKey>id</primaryKey>',
    '"pathKey":"repo cat"',
    'DB_PASSWORD_FILE=/run/secrets/db',
    'PASSWORD=/run/secrets/db',
    'POSTGRES_PASSWORD: ${DB_PASSWORD}',
    'POSTGRES_PASSWORD=$DB_PASSWORD',
    'token: ${{ secrets.DEPLOY_TOKEN }}',
    'secrets:\n  - db_password\n  - smtp_password',
    'secrets:\n  db:\n    file: ./db.txt',
    'key := "users"',
    'Password | Email',
    `${'0123456789abcdef'.repeat(4)}\n`.repeat(4),
    `-----BEGIN CERTIFICATE-----\n${`${'MIIDdzCCAl+gAwIB'.repeat(4)}\n`.repeat(4)}-----END CERTIFICATE-----`,
  ])('stays as it is: %s', (text) => {
    expect(redact(text)).toBe(text);
  });
});

describe('texts made to slow it down', () => {
  it.each([
    'a-',
    'a:',
    'a=',
    'eyJ-',
    'a://',
    'password: [',
    '"password":[',
    '"password":{"a":',
    'secrets:\n',
    '"a":{',
    'a.b-c=',
    'x:y@',
  ])('%s two hundred thousand characters long', (piece) => {
    const text = piece.repeat(Math.ceil(200_000 / piece.length));
    const started = performance.now();
    redact(text);
    expect(performance.now() - started).toBeLessThan(4000);
  });
});
