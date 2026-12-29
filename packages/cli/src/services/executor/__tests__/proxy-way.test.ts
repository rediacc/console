/**
 * How `rdc --proxy` speaks to a service is decided by its host, before anything is sent: a host of the product takes a run over
 * a sealed session or not at all, any other one as it answers. Every address is https, except one of this computer itself.
 */

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { WK_PRODUCT_DOMAIN, WK_PROXY_EU_HOST } from '@rediacc/shared/config/well-known.generated';
import { generateCek } from '@rediacc/shared/config-crypto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { followProxyTicket } from '../../jobs/remote-deps.js';
import { ProxyClient, resetProxySessions } from '../proxy-client.js';
import { ProxySessionCache } from '../proxy-session-cache.js';

const OF_THE_PRODUCT = [
  `https://${WK_PROXY_EU_HOST}`,
  'https://acme-proxy.rediacc.cloud',
  `https://${WK_PROXY_EU_HOST.replace('proxy.eu', 'Proxy.EU')}:8443`,
  `https://${WK_PROXY_EU_HOST}.`,
  `https://${WK_PRODUCT_DOMAIN}`,
] as const;
const OF_OTHERS = [
  'https://executor.example.com',
  'https://evilrediacc.cloud',
  'https://rediacc.cloud.example.com',
  'https://192.168.111.11:8480',
  'http://localhost:8480',
  'http://127.0.0.1:8480',
  'http://[::1]:8480',
  'http://console-account.localhost',
] as const;

let dir: string;
let cache: ProxySessionCache;
const getToken = vi.fn(() => Promise.resolve('rdt_owner'));

beforeEach(() => {
  resetProxySessions();
  getToken.mockClear();
  dir = mkdtempSync(join(tmpdir(), 'proxy-way-'));
  cache = new ProxySessionCache({ dir });
});
afterEach(() => {
  resetProxySessions();
  rmSync(dir, { recursive: true, force: true });
});

/** A service that says it is a daemon, and runs whatever it is sent in clear. */
function standIn(): { fetchImpl: typeof fetch; sent: string[] } {
  const sent: string[] = [];
  const fetchImpl = ((url: string | URL, init?: RequestInit) => {
    const { pathname } = new URL(String(url));
    sent.push(`${init?.method ?? 'GET'} ${pathname} ${String(init?.body ?? '')}`);
    if (pathname === PROXY_ROUTES.serverInfo) {
      return Promise.resolve(
        Response.json({ cliVersion: 'x', contractVersion: 'y', mode: 'daemon' })
      );
    }
    if (pathname === PROXY_ROUTES.command) {
      const result = { success: true, exitCode: 0, durationMs: 1 };
      return Promise.resolve(new Response(`${JSON.stringify({ kind: 'result', result })}\n`));
    }
    return Promise.resolve(Response.json({ sessionId: 's1', offer: {} }));
  }) as typeof fetch;
  return { fetchImpl, sent };
}

function clientOf(baseUrl: string, fetchImpl: typeof fetch, hasKey = true): ProxyClient {
  return new ProxyClient({
    baseUrl,
    getToken,
    fetchImpl,
    contractVersion: 'y',
    getOrgId: () => Promise.resolve('org-1'),
    sessionCache: cache,
    ticketStore: null,
    ...(hasKey ? { getCek: generateCek } : {}),
  });
}

const run = async (baseUrl: string, service = standIn(), hasKey = true) => {
  const outcome = await Promise.resolve()
    .then(() => clientOf(baseUrl, service.fetchImpl, hasKey))
    .then((client) => client.run('repo status', {}, { ref: 'shop' }, () => undefined))
    .then(
      () => 'ran',
      (error: unknown) => error as Error & { code?: string }
    );
  return { outcome, inClear: service.sent.filter((line) => line.includes('shop')) };
};

describe.each(OF_THE_PRODUCT)('a host of the product: %s', (baseUrl) => {
  it('gets no run in clear, whatever it says it is', async () => {
    const { outcome, inClear } = await run(baseUrl);
    expect(inClear).toEqual([]);
    // The session it offers is no signed one.
    expect(outcome).toMatchObject({ code: expect.stringMatching(/^EXECUTOR_IDENTITY_/) });
    expect(await cache.get(baseUrl, 'rdt_owner')).toBeUndefined();
  });

  it('gets none after an entry that an earlier process kept', async () => {
    await cache.set(baseUrl, 'rdt_owner', { mode: 'daemon' });
    expect(await run(baseUrl)).toMatchObject({ outcome: expect.any(Error), inClear: [] });
  });

  it('gets nothing at all from a client that holds no key', async () => {
    const service = standIn();
    const { outcome } = await run(baseUrl, service, false);
    expect(outcome).toMatchObject({ code: 'SEALED_SESSION_REQUIRED' });
    expect(service.sent).toEqual([]);
  });
});

describe.each(OF_OTHERS)('any other service: %s', (baseUrl) => {
  it('runs a command as it answers, and is remembered', async () => {
    const service = standIn();
    expect((await run(baseUrl, service)).outcome).toBe('ran');
    expect(await cache.get(baseUrl, 'rdt_owner')).toMatchObject({ mode: 'daemon' });
    resetProxySessions();
    expect((await run(baseUrl, service)).outcome).toBe('ran');
    expect(service.sent.filter((line) => line.includes(PROXY_ROUTES.serverInfo))).toHaveLength(1);
  });
});

describe('the address', () => {
  it.each([
    'http://executor.example.com',
    'http://192.168.111.11:8480',
    `http://${WK_PROXY_EU_HOST}`,
    'http://localhost.example.com',
  ])('%s is refused, and the token stays here', async (baseUrl) => {
    const service = standIn();
    const { outcome } = await run(baseUrl, service);
    expect(outcome).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect((outcome as Error).message).toMatch(/not encrypted.*https:\/\//);
    expect(service.sent).toEqual([]);
    expect(getToken).not.toHaveBeenCalled();
  });

  it.each([WK_PROXY_EU_HOST, 'localhost:8480', 'ftp://executor.example.com', 'shop'])(
    '%s is refused as none',
    async (baseUrl) => {
      const service = standIn();
      const { outcome } = await run(baseUrl, service);
      expect(outcome).toMatchObject({ code: 'VALIDATION_ERROR' });
      expect((outcome as Error).message).toMatch(/is no address of a service/);
      expect(service.sent).toEqual([]);
    }
  );
});

it('a job started through the product is not followed in clear', async () => {
  const service = standIn();
  const ticket = {
    ...{ requestId: 'r', jobId: 'j1', machine: 'm1', lastSeenLine: 0, state: 'running' as const },
    ...{ via: { kind: 'proxy' as const, url: `https://${WK_PROXY_EU_HOST}` } },
    ...{ thenStarted: false, steps: [], stepsDone: [], acknowledged: false, announced: false },
  };
  const followed = followProxyTicket(
    ticket,
    new AbortController().signal,
    () => undefined,
    (url) => clientOf(url, service.fetchImpl, false)
  );
  await expect(followed).rejects.toMatchObject({ code: 'SEALED_SESSION_REQUIRED' });
  expect(service.sent).toEqual([]);
});
