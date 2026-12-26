import { describe, expect, it } from 'vitest';
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_ACCOUNT_DEV_PORT,
  WK_MCP_EU_HOST,
  WK_PRODUCT_DOMAIN,
} from '../../config/well-known.generated.js';
import { admitsStaticSvg, CONSOLE_CSP, CONSOLE_CSP_HTTP, consoleCspFor } from '../csp.js';

describe('admitsStaticSvg href rule', () => {
  const svg = (attrs: string) => `<svg viewBox="0 0 1 1"><path ${attrs}/></svg>`;

  it('admits fragment references, quoted with either quote or bare (control)', () => {
    expect(admitsStaticSvg(svg('fill="url(#a)"'))).toBe(true);
    expect(admitsStaticSvg(svg('href="#a"'))).toBe(true);
    expect(admitsStaticSvg(svg("href='#a'"))).toBe(true);
    expect(admitsStaticSvg(svg('href=#a'))).toBe(true);
    expect(admitsStaticSvg(svg('xlink:href="#a"'))).toBe(true);
  });

  it('refuses every non-fragment reference, quoted or bare', () => {
    expect(admitsStaticSvg(svg('href="https://example.test/x"'))).toBe(false);
    expect(admitsStaticSvg(svg("href='/x.svg#a'"))).toBe(false);
    expect(admitsStaticSvg(svg('href=https://example.test/x'))).toBe(false);
    expect(admitsStaticSvg(svg('xlink:href = "data:image/png;base64,AA"'))).toBe(false);
    expect(admitsStaticSvg(svg('href=""'))).toBe(false);
  });
});

const EU_HOST = new URL(WK_ACCOUNT_DEFAULT_ORIGIN).host;

describe('consoleCspFor', () => {
  it("adds the region's MCP host to connect-src and changes nothing else", () => {
    const own = CONSOLE_CSP.split('; ');
    const hosted = consoleCspFor(EU_HOST).split('; ');
    expect(hosted).toHaveLength(own.length);
    const changed = hosted.filter((part, at) => part !== own[at]);
    expect(changed).toEqual([
      `${own.find((part) => part.startsWith('connect-src '))} https://${WK_MCP_EU_HOST}`,
    ]);
  });

  it.each([
    `localhost:${WK_ACCOUNT_DEV_PORT}`,
    WK_PRODUCT_DOMAIN,
    `${EU_HOST}.evil.test`,
    `x; script-src *.${WK_PRODUCT_DOMAIN}`,
  ])('is the plain policy for %s', (host) => {
    expect(consoleCspFor(host)).toBe(CONSOLE_CSP);
  });
});

describe('CONSOLE_CSP_HTTP (review 0fd5fbce.3)', () => {
  it('is CONSOLE_CSP without upgrade-insecure-requests, and CONSOLE_CSP carries it', () => {
    expect(CONSOLE_CSP).toContain('upgrade-insecure-requests');
    expect(CONSOLE_CSP_HTTP).not.toContain('upgrade-insecure-requests');
    const rest = CONSOLE_CSP.split('; ').filter((d) => d !== 'upgrade-insecure-requests');
    expect(CONSOLE_CSP_HTTP.split('; ')).toEqual(rest);
  });
});
