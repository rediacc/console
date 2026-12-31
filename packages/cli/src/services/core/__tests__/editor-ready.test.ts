/**
 * An exposed editor is reported only once a browser can open it. The answers are those of a real HTTPS server here: the
 * proxy's own certificate for a name that has none yet, "404 page not found" without a route, 401 from the gate.
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { askEditor, type EditorAnswer, waitForEditor } from '../editor-ready.js';

let dir: string;
const pems: Record<string, { key: Buffer; cert: Buffer }> = {};
let server: Server | undefined;

function makeCert(name: string, host: string) {
  const [key, cert] = [join(dir, `${name}.key`), join(dir, `${name}.crt`)];
  const subject = ['-subj', `/CN=${host}`, '-addext', `subjectAltName=DNS:${host}`];
  const kind = ['-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'];
  execFileSync(
    'openssl',
    ['req', ...kind, '-days', '2', '-keyout', key, '-out', cert, ...subject],
    { stdio: 'ignore' }
  );
  pems[name] = { key: readFileSync(key), cert: readFileSync(cert) };
}

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), 'editor-ready-'));
  makeCert('own', 'localhost');
  makeCert('proxy', 'proxy.default');
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
afterEach(() => {
  server?.closeAllConnections();
  server?.close();
  server = undefined;
});

async function serve(cert: 'own' | 'proxy', status: number): Promise<number> {
  const made = createServer(pems[cert] ?? {}, (_req, res) => res.writeHead(status).end('x'));
  server = made;
  await new Promise<void>((done) => made.listen(0, 'localhost', done));
  return (made.address() as AddressInfo).port;
}

describe('askEditor', () => {
  it.each([
    ['own', 401, 'ready'],
    ['own', 404, 'route'],
    ['own', 502, 'editor'],
    ['proxy', 401, 'certificate'],
    ['proxy', 404, 'certificate'],
  ] as const)('certificate %s and status %i: %s', async (cert, status, want) => {
    expect(await askEditor('localhost', { port: await serve(cert, status) })).toBe(want);
  });

  it('a certificate that is over is none', async () => {
    const port = await serve('own', 401);
    expect(await askEditor('localhost', { port, now: () => Date.now() + 10 * 86_400_000 })).toBe(
      'certificate'
    );
  });

  it('nothing answers there', async () => {
    const port = await serve('own', 401);
    server?.close();
    server = undefined;
    expect(await askEditor('localhost', { port })).toBe('unreachable');
  });
});

describe('waitForEditor', () => {
  function clock(answers: EditorAnswer[]) {
    let at = 0;
    let asked = 0;
    return {
      ask: () => Promise.resolve(answers[Math.min(asked++, answers.length - 1)] ?? 'unreachable'),
      sleep: (ms: number) => {
        at += ms;
        return Promise.resolve();
      },
      now: () => at,
      asked: () => asked,
    };
  }

  it('waits for the certificate and then for the route', async () => {
    const wait = clock(['certificate', 'certificate', 'route', 'ready']);
    const told: EditorAnswer[] = [];
    const onWait = (missing: EditorAnswer) => told.push(missing);
    expect(await waitForEditor('https://x/?folder=/a', 'x', { ...wait, onWait })).toBe('ready');
    expect(told).toEqual(['certificate', 'route']);
    expect(wait.asked()).toBe(4);
  });

  it('says what is missing once the time is over', async () => {
    const wait = clock(['certificate']);
    expect(await waitForEditor('https://x/?folder=/a', 'x', wait)).toBe('certificate');
    expect(wait.now()).toBeGreaterThan(170_000);
    expect(wait.now()).toBeLessThanOrEqual(180_000);
  });

  it('gives up early where nothing answers', async () => {
    const wait = clock(['unreachable']);
    expect(await waitForEditor('https://x/?folder=/a', 'x', wait)).toBe('unreachable');
    expect(wait.now()).toBeLessThanOrEqual(30_000);
  });

  it.each(['http://x/', 'https://x:8443/', 'https://y/', 'https://x@y/', 'x'])(
    'asks nothing at %s, which is not the address of the app',
    async (url) => {
      const wait = clock(['ready']);
      expect(await waitForEditor(url, 'x', wait)).toBe('foreign');
      expect(wait.asked()).toBe(0);
    }
  );
});
