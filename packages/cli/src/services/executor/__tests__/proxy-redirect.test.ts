/**
 * A service that sends a request of `rdc --proxy` on to another address: rdc goes there with nothing, neither with the run nor
 * with the login. Real servers and the real fetch, since what a redirect does is a matter of fetch alone.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type RequestListener, type Server } from 'node:http';
import { createServer as createTlsServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ProxyClient, resetProxySessions } from '../proxy-client.js';

const RESULT = { kind: 'result', result: { success: true, exitCode: 0, durationMs: 1 } };
const ELSEWHERE = '/elsewhere';

let dir: string;
let cert: { key: Buffer; cert: Buffer };
const open: Server[] = [];

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'proxy-redirect-'));
  const [key, crt] = [join(dir, 'key.pem'), join(dir, 'cert.pem')];
  const ec = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'];
  const subject = ['-subj', '/CN=localhost', '-days', '1', '-keyout', key, '-out', crt];
  execFileSync('openssl', ['req', '-x509', ...ec, ...subject], { stdio: 'ignore' });
  cert = { key: readFileSync(key), cert: readFileSync(crt) };
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
beforeEach(() => {
  resetProxySessions();
  // The certificate of the test is one that nobody signed.
  vi.stubEnv('NODE_TLS_REJECT_UNAUTHORIZED', '0');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  resetProxySessions();
  for (const server of open.splice(0)) {
    server.closeAllConnections();
    await new Promise((closed) => server.close(closed));
  }
});

async function listen(handler: RequestListener, tls = false): Promise<number> {
  const server = tls ? createTlsServer(cert, handler) : createServer(handler);
  open.push(server);
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  return (server.address() as AddressInfo).port;
}

/** A daemon that would run what it is sent, and what it was asked. */
function daemon(asked: string[], sendsOn: (path: string) => string | undefined): RequestListener {
  return (request, response) => {
    const path = request.url ?? '';
    asked.push(`${request.method} ${path}`);
    request.resume();
    const location = sendsOn(path);
    if (location) response.writeHead(307, { location }).end();
    else if (path === PROXY_ROUTES.serverInfo || path === ELSEWHERE) {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ cliVersion: 'x', contractVersion: 'y', mode: 'daemon' }));
    } else response.end(`${JSON.stringify(RESULT)}\n`);
  };
}

const TARGETS = {
  'another host': { tls: false, to: (second: number) => `http://localhost:${second}${ELSEWHERE}` },
  'an address without https': {
    tls: true,
    to: (second: number) => `http://127.0.0.1:${second}${ELSEWHERE}`,
  },
  'another path of the same host': { tls: false, to: () => ELSEWHERE },
};
const REQUESTS = { 'POST of a run': PROXY_ROUTES.command, 'first GET': PROXY_ROUTES.serverInfo };

describe.each(Object.entries(TARGETS))('a service that sends on to %s', (_what, { tls, to }) => {
  it.each(Object.entries(REQUESTS))('gets no further with the %s', async (_which, route) => {
    const [first, second]: string[][] = [[], []];
    const other = await listen(daemon(second, () => undefined));
    const port = await listen(
      daemon(first, (path) => (path === route ? to(other) : undefined)),
      tls
    );
    const client = new ProxyClient({
      baseUrl: `${tls ? 'https' : 'http'}://localhost:${port}`,
      getToken: () => Promise.resolve('rdt_owner'),
      getCek: () => Promise.reject(new Error('a daemon is given no key')),
      contractVersion: 'y',
      ticketStore: null,
      sleep: () => Promise.resolve(),
    });
    const ended = await client
      .run('repo status', {}, { ref: 'shop' }, () => undefined)
      .then(
        () => 'ran',
        (error: unknown) => error as Error
      );
    expect(second).toEqual([]);
    expect(first.filter((line) => line.endsWith(ELSEWHERE))).toEqual([]);
    expect(ended).toMatchObject({
      code: 'NETWORK_ERROR',
      retryable: false,
      message: expect.stringMatching(
        new RegExp(`^The service at localhost:${port} sent the request on to another address`)
      ),
    });
    // It is an answer, so the run is not sent a second time.
    expect(first.filter((line) => line.endsWith(route))).toHaveLength(1);
  });
});

it('control: the same service runs a command that it does not send on', async () => {
  const asked: string[] = [];
  const port = await listen(
    daemon(asked, () => undefined),
    true
  );
  const client = new ProxyClient({
    baseUrl: `https://localhost:${port}`,
    getToken: () => Promise.resolve('rdt_owner'),
    getCek: () => Promise.reject(new Error('a daemon is given no key')),
    contractVersion: 'y',
    ticketStore: null,
  });
  await client.run('repo status', {}, { ref: 'shop' }, () => undefined);
  expect(asked).toEqual([`GET ${PROXY_ROUTES.serverInfo}`, `POST ${PROXY_ROUTES.command}`]);
});
