import { describe, expect, it } from 'vitest';
import {
  WK_ACCOUNT_EGRESS_HOST,
  WK_ANTHROPIC_API_BASE,
  WK_CF_AI_GATEWAY_BASE,
  WK_OPENAI_API_BASE,
} from '../../config/well-known.generated.js';
import {
  type LocalEndpointPolicy,
  localAddressRefusal,
  parseLocalOrigins,
  validateBaseUrl,
  validateLocalBaseUrl,
} from '../base-url.js';

const refused = (url: string): string | null => {
  const r = validateBaseUrl(url);
  return r.ok ? null : r.reason;
};

describe('validateBaseUrl', () => {
  it.each([
    WK_ANTHROPIC_API_BASE,
    `${WK_CF_AI_GATEWAY_BASE}/acc/gw/compat`,
    'https://litellm.example.org:8443/v1',
    'https://8.8.8.8/v1',
    'https://172.15.0.1/v1',
    'https://172.32.0.1/v1',
    'https://192.169.1.1/v1',
    'https://[2606:4700::1111]/v1',
    'https://api.example.com./v1',
  ])('accepts the public endpoint %s', (url) => {
    expect(validateBaseUrl(url).ok).toBe(true);
  });

  it('returns the parsed URL on success', () => {
    const r = validateBaseUrl(WK_OPENAI_API_BASE);
    expect(r.ok && r.url.hostname).toBe('api.openai.com');
  });

  it.each([
    WK_OPENAI_API_BASE.replace('https://', 'http://'),
    'ftp://example.com',
    'wss://example.com/x',
  ])('refuses a scheme other than https: %s', (url) => {
    expect(refused(url)).toBe('not-https');
  });

  it.each(['', 'not a url', 'https://', '//example.com'])(
    'refuses an unparseable value %j',
    (url) => {
      expect(refused(url)).toBe('unparseable');
    }
  );

  it('refuses embedded credentials', () => {
    expect(refused(WK_OPENAI_API_BASE.replace('https://', 'https://user:pw@'))).toBe('credentials');
    expect(refused(WK_OPENAI_API_BASE.replace('https://', 'https://user@'))).toBe('credentials');
  });

  it.each([
    `https://${WK_ACCOUNT_EGRESS_HOST}/v1`,
    'https://ai.internal/v1',
    `https://${WK_ACCOUNT_EGRESS_HOST.toUpperCase()}/v1`,
    `https://${WK_ACCOUNT_EGRESS_HOST}./v1`,
    'https://anything.internal/v1',
    'https://localhost/v1',
    'https://LocalHost:8443/v1',
    'https://api.localhost/v1',
  ])('refuses the internal host %s', (url) => {
    expect(refused(url)).toBe('internal-host');
  });

  it.each([
    ['https://127.0.0.1/v1', 'loopback'],
    ['https://127.255.255.254/v1', 'loopback'],
    ['https://[::1]/v1', 'loopback'],
    ['https://2130706433/v1', 'loopback'],
    ['https://0x7f.1/v1', 'loopback'],
    ['https://[::ffff:127.0.0.1]/v1', 'loopback'],
    ['https://0.0.0.0/v1', 'unspecified'],
    ['https://[::]/v1', 'unspecified'],
    ['https://169.254.169.254/latest', 'link-local'],
    ['https://[fe80::1]/v1', 'link-local'],
    ['https://[febf::1]/v1', 'link-local'],
    ['https://10.0.0.5/v1', 'private-address'],
    ['https://172.16.0.1/v1', 'private-address'],
    ['https://172.31.255.255/v1', 'private-address'],
    ['https://192.168.1.1/v1', 'private-address'],
    ['https://[fc00::1]/v1', 'private-address'],
    ['https://[fd12:3456::1]/v1', 'private-address'],
    ['https://[::ffff:10.1.2.3]/v1', 'private-address'],
    ['https://[::ffff:a9fe:a9fe]/v1', 'link-local'],
    ['https://[64:ff9b::a9fe:a9fe]/v1', 'link-local'],
    ['https://[2002:c0a8:101::]/v1', 'private-address'],
  ])('refuses the address literal %s as %s', (url, reason) => {
    expect(refused(url)).toBe(reason);
  });

  it('control: NAT64 and 6to4 literals embedding a public IPv4 are accepted', () => {
    expect(validateBaseUrl('https://[64:ff9b::808:808]/v1').ok).toBe(true);
    expect(validateBaseUrl('https://[2002:808:808::]/v1').ok).toBe(true);
  });

  it('refuses a deprecated IPv4-compatible literal for the range it embeds, not as unspecified', () => {
    expect(refused('https://[::a00:1]/v1')).toBe('private-address');
    expect(refused('https://[::7f00:1]/v1')).toBe('loopback');
    // Control: one embedding a public IPv4 is as acceptable as that IPv4.
    expect(validateBaseUrl('https://[::808:808]/v1').ok).toBe(true);
  });

  it('carries a message for each refusal', () => {
    const r = validateBaseUrl('https://10.0.0.5/v1');
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toContain('private');
  });

  it('control: a name that merely contains a refused word is accepted', () => {
    expect(validateBaseUrl('https://internal-tools.example.com/v1').ok).toBe(true);
    expect(validateBaseUrl('https://localhost.example.com/v1').ok).toBe(true);
    expect(validateBaseUrl('https://my-account-internal.example.com/v1').ok).toBe(true);
  });
});

describe('validateLocalBaseUrl (Design E of agent/plans/PLAN-sma-onprem-ai.md)', () => {
  const LAN = 'http://10.0.0.5:8080/v1';
  const daemon = (...allowedOrigins: string[]): LocalEndpointPolicy => ({
    placement: 'daemon',
    allowedOrigins,
  });
  const container = (...allowedOrigins: string[]): LocalEndpointPolicy => ({
    placement: 'container',
    allowedOrigins,
  });
  const reasonOf = (url: string, policy?: LocalEndpointPolicy): string | null => {
    const r = validateLocalBaseUrl(url, policy);
    return r.ok ? null : r.reason;
  };

  it('refuses a listed LAN endpoint under the container executor and admits it on the daemon', () => {
    expect(reasonOf(LAN, container('http://10.0.0.5:8080'))).toBe('local-off-prem');
    expect(reasonOf(LAN, daemon('http://10.0.0.5:8080'))).toBeNull();
    const admitted = validateLocalBaseUrl(LAN, daemon('http://10.0.0.5:8080'));
    expect(admitted.ok && admitted.url.origin).toBe('http://10.0.0.5:8080');
  });

  it.each([
    ['an unlisted private address', 'http://10.0.0.6:8080/v1'],
    ['another port of the listed host', 'http://10.0.0.5:8081/v1'],
    ['the listed host and port over https', 'https://10.0.0.5:8080/v1'],
    ['a public host', 'http://llm.example.com:8080/v1'],
  ])('refuses %s on the daemon', (_label, url) => {
    expect(reasonOf(url, daemon('http://10.0.0.5:8080'))).toBe('local-unlisted');
  });

  it('control: the daemon with an empty list admits no endpoint at all', () => {
    expect(reasonOf(LAN, daemon())).toBe('local-unlisted');
  });

  it('matches an origin written with its default port or an upper-case host', () => {
    expect(reasonOf('http://AI-Chat/v1', daemon('http://ai-chat:80'))).toBeNull();
    expect(reasonOf('https://ai.lan:443/v1', daemon('https://ai.lan'))).toBeNull();
  });

  it.each([
    ['http://169.254.169.254/latest', 'link-local'],
    ['http://[fe80::1]:8080/v1', 'link-local'],
    ['http://0.0.0.0:8080/v1', 'unspecified'],
    ['http://[::]:8080/v1', 'unspecified'],
  ])('refuses the address literal %s as %s even when it is listed', (url, reason) => {
    expect(reasonOf(url, daemon(new URL(url).origin))).toBe(reason);
  });

  it('refuses another scheme and embedded credentials before the list is read', () => {
    expect(reasonOf('ftp://10.0.0.5:8080/v1', daemon('ftp://10.0.0.5:8080'))).toBe('not-http');
    expect(reasonOf('http://u:p@10.0.0.5:8080/v1', daemon('http://10.0.0.5:8080'))).toBe(
      'credentials'
    );
    expect(reasonOf('not a url', daemon())).toBe('unparseable');
  });

  it('checks the shape alone without a policy, as the account form and profile resolution do', () => {
    expect(reasonOf(LAN)).toBeNull();
    expect(reasonOf('http://ai-chat:8080/v1')).toBeNull();
    expect(reasonOf('http://169.254.169.254/v1')).toBe('link-local');
    expect(reasonOf('ftp://10.0.0.5/v1')).toBe('not-http');
  });

  it('control: the guard of every other profile still refuses the same LAN URL', () => {
    expect(validateBaseUrl(LAN)).toMatchObject({ ok: false, reason: 'not-https' });
    expect(validateBaseUrl('https://10.0.0.5:8080/v1')).toMatchObject({
      ok: false,
      reason: 'private-address',
    });
  });
});

describe('parseLocalOrigins', () => {
  it('reads exact origins separated by commas or white space, normalised as URL.origin writes them', () => {
    expect(
      parseLocalOrigins(' http://ai-chat:8080, https://AI.lan:443\nhttp://[fd00::5]:8080 ')
    ).toEqual({
      origins: ['http://ai-chat:8080', 'https://ai.lan', 'http://[fd00::5]:8080'],
      invalid: [],
    });
    expect(parseLocalOrigins(undefined)).toEqual({ origins: [], invalid: [] });
    expect(parseLocalOrigins('  ')).toEqual({ origins: [], invalid: [] });
  });

  it('names every entry that is not a bare http or https origin', () => {
    expect(
      parseLocalOrigins(
        'http://ai-chat:8080/v1,ftp://x,http://u@ai:1,http://ai:1?q,ai-chat:8080,http://169.254.169.254'
      )
    ).toEqual({
      origins: [],
      invalid: [
        'http://ai-chat:8080/v1',
        'ftp://x',
        'http://u@ai:1',
        'http://ai:1?q',
        'ai-chat:8080',
        'http://169.254.169.254',
      ],
    });
  });
});

describe('localAddressRefusal', () => {
  it.each([
    ['169.254.169.254', 'link-local'],
    ['fe80::1', 'link-local'],
    ['::ffff:169.254.169.254', 'link-local'],
    ['0.0.0.0', 'unspecified'],
    ['::', 'unspecified'],
    ['not-an-address', 'unparseable'],
  ])('refuses to connect a local endpoint to %s (%s)', (address, reason) => {
    expect(localAddressRefusal(address)).toBe(reason);
  });

  it.each(['10.0.0.5', '127.0.0.1', '::1', 'fd00::5', '192.168.1.20', '8.8.8.8'])(
    'admits the address %s',
    (address) => {
      expect(localAddressRefusal(address)).toBeNull();
    }
  );
});
