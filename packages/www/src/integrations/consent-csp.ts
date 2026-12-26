/**
 * Adds the hosts of the consent tools that are on to `connect-src` in the BUILD OUTPUT's `_headers`.
 *
 * `public/_headers` stays without them: a build without a tool allows no advertising host, and a build with one
 * allows only the hosts that tool's code reaches from the browser (config/consent-tools.ts). The tag manager itself
 * is served and called on our own origin, which 'self' covers.
 */
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AstroIntegration } from 'astro';
import { activeTools, toolHosts } from '../config/consent-tools.ts';

export function withConnectHosts(headers: string, hosts: readonly string[]): string {
  if (hosts.length === 0) return headers;
  const next = headers.replace(/(Content-Security-Policy:[^\n]*?connect-src[^;\n]*)/, (rule) =>
    [rule, ...hosts.filter((host) => !rule.includes(` ${host}`))].join(' ')
  );
  if (next === headers) throw new Error('_headers has no connect-src to add the tool hosts to');
  return next;
}

export default function consentCspIntegration(): AstroIntegration {
  const hosts = toolHosts(activeTools());
  return {
    name: 'consent-csp',
    hooks: {
      'astro:build:done': ({ dir }) => {
        const file = fileURLToPath(new URL('_headers', dir));
        fs.writeFileSync(file, withConnectHosts(fs.readFileSync(file, 'utf8'), hosts));
      },
    },
  };
}
