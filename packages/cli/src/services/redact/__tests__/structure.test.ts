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
  const bytes = (text: string) => Buffer.from(text, 'utf8');
  it('starts and ends at whole lines', () => {
    const at = file.indexOf(VALUE) + 3;
    expect(wholeLines(bytes(file.slice(at)), { offset: at }).text).toBe('B=2\n');
    expect(wholeLines(bytes(file.slice(0, at)), { 'max-bytes': at }).text).toBe('A=1\n');
    expect(wholeLines(bytes(file), {})).toEqual({ text: file });
    expect(wholeLines(bytes(file), { 'max-bytes': 5000 })).toEqual({ text: file });
  });

  // Every size, also those where a piece ends exactly on a line break, and letters of more than one byte.
  it.each([
    ['lines of six bytes', Array.from({ length: 9 }, (_, n) => `line${n}`), 7],
    ['accents', ['é=1', 'naïve=2', '日本=3', 'x=4', 'ü'], 14],
    ['Windows line ends', ['a=1\r', 'bc=2\r', 'd=3\r'], 7],
  ])('read on from note to note, %s come once each', (_, lines, smallest) => {
    const whole = bytes(`${lines.join('\n')}\n`);
    for (let max = smallest; max < 40; max++) {
      let seen = '';
      let offset = 0;
      for (let step = 0; step < 40; step++) {
        const piece = wholeLines(whole.subarray(offset, offset + max), {
          offset,
          'max-bytes': max,
        });
        seen += piece.text;
        const next = /offset (\d+)/.exec(piece.note ?? '')?.[1];
        if (next === undefined) break;
        expect(Number(next)).toBeGreaterThan(offset);
        offset = Number(next);
      }
      expect(seen).toBe(whole.toString('utf8'));
    }
  });

  it('says so where no whole line fits, where the offset would not move, and behind the end', () => {
    expect(wholeLines(bytes('x'.repeat(50)), { 'max-bytes': 50 }).note).toContain(
      'larger max-bytes'
    );
    expect(wholeLines(bytes(`\n${'x'.repeat(49)}`), { offset: 9, 'max-bytes': 50 }).note).toContain(
      'larger max-bytes'
    );
    expect(wholeLines(bytes(''), { offset: 900 }).note).toContain('ends before');
  });

  it('is text for an assistant, though the command prints bytes, and a note stands on its own line', () => {
    const ran = (stdoutBytes: Uint8Array, success = true) =>
      ({
        ...{ stdout: '', stderr: '', stdoutBytes },
        result: { success, exitCode: 0, durationMs: 1 },
      }) as unknown as DispatchOutcome;
    const read = pieceOf('repo cat', {}, ran(bytes('A=1\nB=2')));
    expect(read).not.toHaveProperty('stdoutBytes');
    expect([read.stdout, read.result.stdout]).toEqual(['A=1\nB=2', 'A=1\nB=2']);
    expect(pieceOf('repo cat', {}, ran(Buffer.from([0x89, 0, 1]))).stdout).toBe(
      '[3 bytes of binary output]'
    );
    expect(pieceOf('repo cat', { offset: 2, 'max-bytes': 4 }, ran(bytes('1\nB\n'))).stdout).toMatch(
      /^B\n\[.*offset 5\.\]$/
    );
    const other = ran(bytes('A=1'));
    expect(pieceOf('repo logs', {}, other)).toBe(other);
  });

  it('a failure stays as it is, whatever was asked', () => {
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
    ],
  ])('%s', (piece) => {
    expect(slowest(piece)).toBeLessThan(4000);
  });
});
