import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONSENT_TOOLS, toolHosts } from '../../config/consent-tools';
import { withConnectHosts } from '../consent-csp';

const headers = readFileSync(
  fileURLToPath(new URL('../../../public/_headers', import.meta.url)),
  'utf8'
);
const directive = (text: string, name: string) =>
  new RegExp(`${name} ([^;\\n]*)`).exec(text)?.[1].split(' ') ?? [];
const without = (text: string) => text.replace(/connect-src[^;\n]*/, '');

describe('the Content-Security-Policy of a build', () => {
  it('stays as it is without a tool, and names no advertising host', () => {
    expect(withConnectHosts(headers, [])).toBe(headers);
    expect(headers).not.toMatch(/google|linkedin|facebook|doubleclick/);
  });

  it('adds only the hosts of the tool that is on, to connect-src only', () => {
    const hosts = toolHosts(CONSENT_TOOLS.filter((tool) => tool.id === 'linkedin'));
    const next = withConnectHosts(headers, hosts);
    expect(directive(next, 'connect-src')).toEqual([
      ...directive(headers, 'connect-src'),
      ...hosts,
    ]);
    expect(without(next)).toBe(without(headers));
  });

  it('lets Cloudflare Web Analytics through, which Cloudflare adds to every page', () => {
    expect(directive(headers, 'script-src')).toContain('https://static.cloudflareinsights.com');
    // Its measurements go to /cdn-cgi/rum on this host.
    expect(directive(headers, 'connect-src')).toContain("'self'");
  });

  it('refuses a file without connect-src', () => {
    expect(() => withConnectHosts('/*\n', ['https://a.example'])).toThrow('connect-src');
  });
});
