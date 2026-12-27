/** Masking keeps an answer readable by a program, reaches values inside lists and objects, and stays fast. */
import { describe, expect, it } from 'vitest';
import { createSessionRedactor } from '../../serve/ai-redactor.js';
import { createRedactor } from '../redactor.js';
import { wholeLines } from '../window.js';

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
  ])('%j stays as it is', (value) => {
    expect(cleaned(value).read).toEqual(value);
  });

  it('a number under a secret name is hidden, and the answer can still be read', () => {
    expect(cleaned({ password: 12345678 }).read.password).toMatch(/^⟦secret:/);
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
    expect(wholeLines(file.slice(at), { offset: at })).toBe('B=2\n');
    expect(wholeLines(file.slice(0, at), { 'max-bytes': at })).toBe('A=1\n');
    expect(wholeLines(file, {})).toBe(file);
    expect(wholeLines(file, { 'max-bytes': 5000 })).toBe(file);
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
  ])('stays as it is: %s', (text) => {
    expect(redact(text)).toBe(text);
  });
});

describe('texts made to slow it down', () => {
  it.each(['a-', 'a:', 'a=', 'eyJ-', 'a://', 'password: [', '"a":{', 'a.b-c=', 'x:y@'])(
    '%s two hundred thousand characters long',
    (piece) => {
      const text = piece.repeat(Math.ceil(200_000 / piece.length));
      const started = performance.now();
      redact(text);
      expect(performance.now() - started).toBeLessThan(4000);
    }
  );
});
