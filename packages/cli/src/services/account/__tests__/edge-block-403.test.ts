/**
 * A Cloudflare edge block on the tunnel route names the bench allowlist; an account API 403 keeps
 * its own message and a bodyless 403 stays the bare status.
 */

import { describe, expect, it } from 'vitest';

import { EDGE_BLOCK_MESSAGE, tunnelErrorMessage } from '../account-client.js';

describe('tunnelErrorMessage', () => {
  it('names the allowlist for a Cloudflare block page', async () => {
    const resp = new Response('<title>Attention Required! | Cloudflare</title>', { status: 403 });
    expect(await tunnelErrorMessage(resp)).toBe(EDGE_BLOCK_MESSAGE);
    expect(EDGE_BLOCK_MESSAGE).toContain('bench_access preflight');
  });

  it('names the allowlist for a cf-mitigated header', async () => {
    const resp = new Response('', { status: 403, headers: { 'cf-mitigated': 'block' } });
    expect(await tunnelErrorMessage(resp)).toBe(EDGE_BLOCK_MESSAGE);
  });

  it('keeps an API-shaped 403 message', async () => {
    const resp = new Response(JSON.stringify({ error: 'Not your organization' }), { status: 403 });
    expect(await tunnelErrorMessage(resp)).toBe('Not your organization');
  });

  it('keeps a bare 403 with no edge marker as the status', async () => {
    expect(await tunnelErrorMessage(new Response('', { status: 403 }))).toBe('HTTP 403');
  });
});
