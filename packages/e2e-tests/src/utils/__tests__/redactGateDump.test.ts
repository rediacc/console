import { describe, expect, it } from 'vitest';
import { redactGateDump } from '../redactGateDump';

const COOKIE = 'rdc_vscode_session';

describe('redactGateDump', () => {
  it('cuts the session cookie value and the redirect token, and keeps the rest of the dump', () => {
    const dump = [
      'HTTP 302',
      'Location: https://host/?rdc_vscode=SECRETTOKEN&x=1',
      `Set-Cookie: ${COOKIE}=SECRETCOOKIE; Path=/; HttpOnly`,
    ].join('\n');
    const out = redactGateDump(dump, COOKIE);
    expect(out).not.toContain('SECRETTOKEN');
    expect(out).not.toContain('SECRETCOOKIE');
    expect(out).toContain('rdc_vscode=<redacted>&x=1');
    expect(out).toContain(`${COOKIE}=<redacted>; Path=/; HttpOnly`);
    expect(out).toContain('HTTP 302');
  });

  it('control: a dump with no session values passes through unchanged', () => {
    const dump = 'HTTP 200\nContent-Type: text/plain';
    expect(redactGateDump(dump, COOKIE)).toBe(dump);
  });

  it('matches the cookie name literally: a metacharacter in it neither widens the match nor throws', () => {
    expect(redactGateDump('aXb=KEEP; a.b=SECRET', 'a.b')).toBe('aXb=KEEP; a.b=<redacted>');
    expect(() => redactGateDump('x=1', 'a(b')).not.toThrow();
    expect(redactGateDump('a(b=SECRET', 'a(b')).toBe('a(b=<redacted>');
  });
});
