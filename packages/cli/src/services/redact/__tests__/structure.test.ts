/** Masking keeps an answer readable by a program, reaches values inside lists and objects, and stays fast. */
import { describe, expect, it } from 'vitest';
import { createSessionRedactor } from '../../serve/ai-redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import { createRedactor } from '../redactor.js';
import { pieceOf, withLookBehind } from '../window.js';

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
    ['name and value with capitals', { env: [{ Name: 'DB_PASSWORD', Value: VALUE }] }],
    ['a name under another key', { env: [{ name: 'web', key: 'DB_PASSWORD', value: VALUE }] }],
    ['a value one level down', { env: [{ name: 'DB_PASSWORD', value: { raw: VALUE } }] }],
    ['two equal keys in a text', { log: `{"password":"${VALUE}","password":"true"}` }],
    ['capitals in a text', { log: `{"Name": "DB_PASSWORD", "Value": "${VALUE}"}` }],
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
    [{ columns: ['password', 'email'] }],
    [{ log: '{"password":"none","id":12345678901234567890}' }],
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

  it.each([
    ['without a space', `{"env":[{"name":"DB_PASSWORD","value":"${VALUE}"}]}`],
    ['the value first', `{"env":[{"value":"${VALUE}","name":"DB_PASSWORD"}]}`],
    ['with fields between', `{"name":"DB_PASSWORD","mode":"env","age":3,"value":"${VALUE}"}`],
    [
      'beside a long number',
      `{"at":1766847600123456789,"env":[{"name":"PASSWORD","value":"${VALUE}"}]}`,
    ],
    ['under two equal keys', `{"env":[{"name":"PASSWORD","value":"${VALUE}"}],"env":[]}`],
    [
      'as a text in JSON',
      JSON.stringify({ log: JSON.stringify({ name: 'PASSWORD', value: VALUE }) }),
    ],
    [
      'as a text in JSON twice over, value first',
      JSON.stringify({
        a: JSON.stringify({ b: JSON.stringify({ value: VALUE, key: 'PASSWORD' }) }),
      }),
    ],
    ['behind a single quote mark', `size 3" then {"value":"${VALUE}","name":"DB_PASSWORD"}`],
    ['in the middle of a line', `12:01 started with {"key":"DB_PASSWORD","value":"${VALUE}"} ok`],
  ])('hides a value beside its name, %s, as a text and in an object', (_, text) => {
    expect(redact(text)).not.toContain(VALUE);
    expect(createSessionRedactor().scrub({ log: text }).log).not.toContain(VALUE);
    expect(redact(text)).toContain('PASSWORD');
  });

  it.each([
    '{"secrets":{"mail":"abc def"},"scripts":{"build":"tsc -p .","test":"vitest run"},"port":1}',
    '{"password":{"value":"abc9"},"name":"shop","files":["a b","c"]}',
    '{"tokens":["one two","three"],"at":1766847600123456789,"note":"it\'s fine"}',
    '{"a":{"credentials":[{"name":"x","value":"y z"}]},"b":"c d"}',
  ])('is still JSON with everything else as it was: %s', (text) => {
    for (const clean of [redact(text), createSessionRedactor().scrub({ log: text }).log]) {
      expect(clean).toContain('⟦secret:');
      const before = JSON.parse(text);
      const after = JSON.parse(clean);
      expect(Object.keys(after)).toEqual(Object.keys(before));
      for (const key of ['scripts', 'port', 'files', 'note', 'b'])
        expect(after[key]).toEqual(before[key]);
    }
    if (text.includes('1766847600123456789')) {
      expect(createSessionRedactor().scrub({ log: text }).log).toContain('1766847600123456789');
    }
  });

  it.each([
    '{"password":12345678,"port":5432}',
    '{"port":5432, "password": 12345678 }',
    '{"passwords":[12345678,87654321],"port":5432}',
  ])('is still JSON where a number is hidden: %s', (text) => {
    const clean = redact(text);
    expect(clean).not.toMatch(/12345678|87654321/);
    expect(JSON.parse(clean).port).toBe(5432);
    expect(redact(clean)).toBe(clean);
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

/** A machine that holds one file and answers `repo cat` as renet does: these bytes and no word more. */
function readFile(file: string | Buffer, asked: Record<string, unknown> = {}): string {
  const whole = Buffer.from(file as string);
  const { offset = 0, 'max-bytes': max = 1 << 20 } = withLookBehind('repo cat', asked) ?? asked;
  const stdoutBytes = whole.subarray(Number(offset), Number(offset) + Number(max));
  const ran = {
    ...{ stdout: '', stderr: '', stdoutBytes },
    result: { success: true, exitCode: 0, durationMs: 1 },
  } as unknown as DispatchOutcome;
  const read = pieceOf('repo cat', asked, ran, createRedactor());
  expect(read).not.toHaveProperty('stdoutBytes');
  expect(read.result.stdout).toBe(read.stdout);
  return read.stdout;
}

/** A file as somebody reads it who follows every note, in pieces of `max` bytes. */
function readOn(whole: string, max: number): string {
  let seen = '';
  let offset = 0;
  for (let step = 0; step < 60; step++) {
    const text = readFile(whole, { offset, 'max-bytes': max });
    const note = /\[The file may go on: read on at offset (\d+)\.\]$/.exec(text);
    if (!note) return seen + text;
    seen += text.slice(0, note.index);
    expect(Number(note[1])).toBeGreaterThan(offset);
    offset = Number(note[1]);
  }
  return seen;
}

describe('a piece of a file', () => {
  const file = `A=1\nDB_PASSWORD=${VALUE}\nB=2\n`;
  it('is the whole file as text where nobody asked for less', () => {
    expect(readFile(file)).toBe(file);
    expect(readFile('A=1\nB=2')).toBe('A=1\nB=2');
    expect(readFile(file, { 'max-bytes': 5000 })).toBe(file);
    expect(readFile(Buffer.from([0x89, 0, 1]))).toBe('[3 bytes of binary output]');
  });

  it('starts and ends at whole lines', () => {
    const at = file.indexOf(VALUE) + 3;
    expect(readFile(file, { offset: at })).toMatch(/^B=2\n\[What stood before/);
    expect(readFile(file, { 'max-bytes': at })).toMatch(/^A=1\n\[The file may go on/);
  });

  // Every size, also those where a piece ends exactly on a line break, and letters of more than one byte.
  it.each([
    ['lines of six bytes', Array.from({ length: 9 }, (_, n) => `line${n}`), 7],
    ['accents', ['é=1', 'naïve=2', '日本=3', 'x=4', 'ü'], 14],
    ['Windows line ends', ['a=1\r', 'bc=2\r', 'd=3\r'], 7],
    ['a file longer than what is read before a piece', Array(900).fill('0123456789'), 700],
  ])('read on from note to note, %s come once each', (_, lines, smallest) => {
    const whole = `${lines.join('\n')}\n`;
    for (let max = smallest; max < smallest + 26; max++) expect(readOn(whole, max)).toBe(whole);
  });

  it.each([
    ['a list', `port: 1\ntokens:\n  - ${VALUE}\n  - x\n`, 'tokens:'],
    ['a text over lines', `password: |\n  ${VALUE}\nport: 1\n`, 'password: |'],
    ['an object', `{\n"password": {\n"note": "${VALUE}"\n},\n"port": 1}\n`, '"password": {'],
  ])('hides a value whose name stands before it, in %s', (_, whole, name) => {
    const text = readFile(whole, { offset: whole.indexOf(name) + name.length });
    expect(text).toContain('⟦secret:');
    expect(text).not.toContain(VALUE);
    expect(text).not.toContain(name);
  });

  it('says so where no whole line fits, where the offset would not move, and behind the end', () => {
    expect(readFile('x'.repeat(50), { 'max-bytes': 50 })).toContain('larger max-bytes');
    const long = `a\n${'x'.repeat(90)}\n`;
    expect(readFile(long, { offset: 1, 'max-bytes': 50 })).toContain('larger max-bytes');
    expect(readFile(file, { offset: 900 })).toContain('ends before');
  });

  it.each(['0', '-1', 'x', '', 0])(
    'is read with what stands before it also beside a number of lines that counts none: %j',
    (count) => {
      const whole = `port: 1\ntokens:\n  - ${VALUE}\nend: 2\n`;
      const offset = whole.indexOf('tokens:') + 7;
      for (const field of ['head', 'tail']) {
        const text = readFile(whole, { offset, [field]: count });
        expect(text).toContain('end: 2');
        expect(text).not.toContain(VALUE);
      }
    }
  );

  it('counted by lines it is asked for as it is, and other commands and failures are left alone', () => {
    expect(withLookBehind('repo cat', { offset: 9000, tail: 3 })).toBeUndefined();
    expect(withLookBehind('repo logs', { offset: 9000 })).toBeUndefined();
    expect(withLookBehind('repo cat', { offset: 9000, max_bytes: 10 })).toEqual({
      ...{ offset: '4904', 'max-bytes': '4106' },
    });
    const failed = {
      ...{ stdout: '', stderr: '' },
      result: { success: false, exitCode: 1, durationMs: 1, stdout: 'Repository x not found' },
    } as unknown as DispatchOutcome;
    expect(pieceOf('repo cat', { offset: 5 }, failed, createRedactor())).toBe(failed);
    expect(pieceOf('repo logs', {}, failed, createRedactor())).toBe(failed);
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
    [`password: \${{ secrets.X || '${VALUE}' }}`],
    [`password: \${{ ${VALUE} }}`],
    [`password: "\${{ ${VALUE} }}"`],
    [`password: \${${VALUE}}`],
    [`password: \${X},${VALUE}`],
    [`password: \${X}${VALUE}`],
    [`password: \${X:-}${VALUE}`],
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
    'password: ${dbPassword}',
    '{"password": "${DB_PASSWORD}"}',
    'tokens:\n  prompt: 1200\n  completion: 30',
    'secrets:\n  - source: db_password\n    target: /run/secrets/db\n    uid: "103"',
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

describe('a password that begins like a variable', () => {
  it.each(['PASSWORD=$ABC123XYZ', '{"password":"$KQ7R2MZ9LW"}'])('%s is hidden', (text) => {
    expect(redact(text)).not.toMatch(/ABC123XYZ|KQ7R2MZ9LW/);
  });
});

/** The time of a text that is one piece again and again: alone, in an object, and as a value there. */
function slowest(piece: string): number {
  const text = piece.repeat(Math.ceil(200_000 / piece.length));
  const times = [
    () => redact(text),
    () => createSessionRedactor().scrub({ log: text }),
    () => createSessionRedactor().scrub({ log: `{"a":"b"}\n${text}` }),
  ].map((run) => {
    const started = performance.now();
    run();
    return performance.now() - started;
  });
  return Math.max(...times);
}

describe('texts made to slow it down, two hundred thousand characters long', () => {
  // One of every kind of character, so that a new pattern cannot bring an old slowness back unseen.
  const KINDS = [
    ...[' ', '\t', '\n', '\r\n', '\u00a0', ' \n', '  \t', '"  \n"', 'a', 'A', '0', 'é', '日'],
    ...['-', '_', '.', '/', '\\', '"', "'", '`', '{', '}', '[', ']', '(', '<', '>', '|', '\u2502'],
    ...[':', ';', ',', '=', '@', '$', '%', '+', '#', '&', '*', '?', '!', '~', '^'],
  ];
  it.each(KINDS.map((kind) => [JSON.stringify(kind), kind]))('%s', (_, kind) => {
    expect(slowest(kind)).toBeLessThan(4000);
  });

  it.each([
    ...['a-', 'a:', 'a=', 'eyJ-', 'a://', 'password: [', '"password":[', '"password":{"a":'],
    ...[
      'secrets:\n',
      '"a":{',
      'a.b-c=',
      'x:y@',
      'password ',
      'a | ',
      '${',
      '${{ ',
      'secrets:\n  a  ',
      '{"name":"',
      '{"value":"x",',
      '"tokens":["',
    ],
  ])('%s', (piece) => {
    expect(slowest(piece)).toBeLessThan(4000);
  });
});
