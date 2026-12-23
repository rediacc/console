import { describe, expect, it } from 'vitest';
import { scrubSecrets, scrubText } from '../scrub.js';

const JWT = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcDEF123_-xyz';

describe('scrubText', () => {
  const cases: [string, string, string][] = [
    ['rdt token', 'auth rdt_AbCdEf123456 failed', 'rdt_AbCdEf123456'],
    ['sk token', 'key sk-abcdef1234567890 bad', 'sk-abcdef1234567890'],
    ['jwt', `got ${JWT} back`, JWT],
    ['bearer', 'Authorization: Bearer abc.def-123456', 'abc.def-123456'],
    ['long base64 run', `blob ${'A1b2'.repeat(10)} end`, 'A1b2'.repeat(10)],
    ['password pair', 'password=hunter2 next', 'hunter2'],
    ['token pair', 'api_token: s3cr3tvalue', 's3cr3tvalue'],
    ['quoted secret pair', 'secret="top secret"', 'top secret'],
    ['pem', '-----BEGIN PRIVATE KEY-----\nMIIabc\n-----END PRIVATE KEY-----', 'MIIabc'],
    ['url', 'GET https://internal.example.com/path?q=1 failed', 'internal.example.com'],
    ['email', 'sent to jane.doe@example.org today', 'jane.doe'],
    ['ipv4', 'connect 192.168.10.7 refused', '192.168.10.7'],
    ['ipv6 full', 'connect 2001:0db8:85a3:0000:0000:8a2e:0370:7334 refused', '2001:0db8'],
    ['ipv6 compressed', 'connect fe80::1ff:fe23:4567:890a refused', 'fe80'],
    ['hostname', 'ssh failed for box.rediacc.io now', 'box.rediacc.io'],
    ['local hostname', 'resolve nas.local failed', 'nas.local'],
    ['linux home', 'open /home/alice/.config/x', 'alice'],
    ['mac home', 'open /Users/bob/.config/x', 'bob'],
    ['windows home', 'open C:\\Users\\carol\\x', 'carol'],
  ];
  for (const [name, input, secret] of cases) {
    it(`redacts ${name}`, () => {
      const out = scrubText(input);
      expect(out).not.toContain(secret);
      expect(out).not.toBe(input);
    });
  }

  it('redacts the effective home directory', () => {
    const out = scrubText('cannot read /srv/dave-home/file', { homeDir: '/srv/dave-home' });
    expect(out).not.toContain('dave-home');
    expect(out).toContain('<home>');
  });

  const controls = [
    'repository not found',
    'exit code 1 after 3 retries',
    'version 1.2.3 is current',
    'name=value pair stays',
    'time 12:30 elapsed',
    'file index.ts failed',
    'use --force to continue',
    'a-short-word and ratio 3/4',
  ];
  for (const text of controls) {
    it(`leaves clean text unchanged: ${text}`, () => {
      expect(scrubText(text)).toBe(text);
    });
  }

  it('keeps non-sensitive key pairs while redacting sensitive ones', () => {
    expect(scrubText('mode=fast password=x1')).toBe('mode=fast password=<redacted>');
  });

  it('redacts a sensitive pair that sits in the value of a plain pair', () => {
    // "Got:" is a plain key whose value would swallow the password pair whole.
    expect(scrubText('Got: password=hunter2hunter2')).toBe('Got: password=<redacted>');
    expect(scrubText('note=token:abc12345')).toBe('note=token:<redacted>');
  });

  it('redacts quoted JSON and dict keys with the whole quoted value', () => {
    expect(scrubText('{"password": "hunter2"}')).toBe('{"password": <redacted>}');
    expect(scrubText("'api_key': 'sk_live_abc'")).toBe("'api_key': <redacted>");
    expect(scrubText('{"user": "bob", "password": "a b c"}')).toBe(
      '{"user": "bob", "password": <redacted>}'
    );
  });

  it('redacts a short credential after an auth scheme', () => {
    expect(scrubText('Authorization: Bearer abc')).not.toContain('abc');
    expect(scrubText('Authorization: Basic dXNl')).not.toContain('dXNl');
  });

  it('redacts a secret stored under a metric-looking key name', () => {
    expect(scrubText('api_key_size: sk_live_abcdef123')).not.toContain('sk_live_abcdef123');
    expect(scrubText('{"token_total": "hunter2xyz"}')).not.toContain('hunter2xyz');
    // control: a numeric value under the same names stays
    expect(scrubText('api_key_size: 32')).toBe('api_key_size: 32');
    expect(scrubText('{"token_total": 12}')).toBe('{"token_total": 12}');
  });

  it('keeps non-secret keys unchanged', () => {
    expect(scrubText('token_count: 5')).toBe('token_count: 5');
    expect(scrubText('{"user": "bob"}')).toBe('{"user": "bob"}');
  });
});

describe('scrubSecrets', () => {
  it('masks secrets and emails only', () => {
    const out = scrubSecrets(`api_token: s3cr3tvalue Bearer abc.def-123456 ${JWT} jo@example.com`);
    expect(out).toBe('api_token: <redacted> Bearer <token> <token> <email>');
  });

  it('keeps hosts, addresses, ids and hashes', () => {
    const line = `GET https://eu.example.com/a from 10.0.0.7 as ${'0a1b'.repeat(16)}`;
    expect(scrubSecrets(line)).toBe(line);
  });
});
