import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { growthVideoMiddleware, growthVideoPlugin, parseRange } from '../vite-growth-video.ts';

/** A real HTTP server around the middleware, with a fallthrough that answers 404 FALLTHROUGH, so "the plugin declined" is observable. */
let growth: string;
let server: http.Server;
let base: string;
const BYTES = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 256));

beforeAll(async () => {
  growth = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-plugin-'));
  const dir = path.join(growth, 'video_pipeline', 'processing', 'demo', 'video');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'demo.en.mp4'), BYTES);
  fs.writeFileSync(path.join(dir, 'demo.vertical.en.mp4'), BYTES.subarray(0, 10));
  fs.writeFileSync(path.join(dir, 'demo.poster.en.jpg'), 'jpg');
  // A slug directory that escapes processing/ through a symlink.
  const outside = path.join(growth, 'outside', 'video');
  fs.mkdirSync(outside, { recursive: true });
  fs.writeFileSync(path.join(outside, 'evil.en.mp4'), 'secret');
  fs.symlinkSync(path.dirname(outside), path.join(growth, 'video_pipeline', 'processing', 'evil'));

  const mw = growthVideoMiddleware(() => growth);
  server = http.createServer((req, res) =>
    mw(req, res, () => {
      res.statusCode = 404;
      res.end('FALLTHROUGH');
    })
  );
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  fs.rmSync(growth, { recursive: true, force: true });
});

const URL_MP4 = '/assets/videos/solutions/en/demo.mp4';

describe('the dev middleware', () => {
  it('serves the whole original with Accept-Ranges and the right type', async () => {
    const res = await fetch(base + URL_MP4);
    expect(res.status).toBe(200);
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    expect(res.headers.get('content-type')).toBe('video/mp4');
    expect(res.headers.get('content-length')).toBe('1000');
    expect(Buffer.from(await res.arrayBuffer()).equals(BYTES)).toBe(true);
  });

  it('maps vertical and poster to their originals', async () => {
    const v = await fetch(`${base}/assets/videos/solutions/en/demo.vertical.mp4`);
    expect(v.status).toBe(200);
    expect((await v.arrayBuffer()).byteLength).toBe(10);
    const p = await fetch(`${base}/assets/videos/solutions/en/demo.poster.jpg`);
    expect(p.headers.get('content-type')).toBe('image/jpeg');
    expect(await p.text()).toBe('jpg');
  });

  it('answers a range with 206 and Content-Range', async () => {
    const res = await fetch(base + URL_MP4, { headers: { Range: 'bytes=0-99' } });
    expect(res.status).toBe(206);
    expect(res.headers.get('content-range')).toBe('bytes 0-99/1000');
    expect(res.headers.get('content-length')).toBe('100');
    expect(Buffer.from(await res.arrayBuffer()).equals(BYTES.subarray(0, 100))).toBe(true);
  });

  it('answers open-ended and suffix ranges', async () => {
    const open = await fetch(base + URL_MP4, { headers: { Range: 'bytes=990-' } });
    expect(open.status).toBe(206);
    expect(open.headers.get('content-range')).toBe('bytes 990-999/1000');
    const suffix = await fetch(base + URL_MP4, { headers: { Range: 'bytes=-5' } });
    expect(suffix.headers.get('content-range')).toBe('bytes 995-999/1000');
    expect(Buffer.from(await suffix.arrayBuffer()).equals(BYTES.subarray(995))).toBe(true);
  });

  it('answers 416 for a range past the end', async () => {
    const res = await fetch(base + URL_MP4, { headers: { Range: 'bytes=1000-' } });
    expect(res.status).toBe(416);
    expect(res.headers.get('content-range')).toBe('bytes */1000');
  });

  it('answers HEAD with the headers and no body', async () => {
    const res = await fetch(base + URL_MP4, { method: 'HEAD', headers: { Range: 'bytes=0-99' } });
    expect(res.status).toBe(206);
    expect(res.headers.get('content-length')).toBe('100');
    expect(await res.text()).toBe('');
  });

  it('declines (falls through) for traversal, symlink escape, foreign locale and missing files', async () => {
    for (const p of [
      '/assets/videos/solutions/en/..%2F..%2Fdemo.mp4',
      '/assets/videos/solutions/en/%2e%2e/demo.mp4',
      '/assets/videos/solutions/en/evil.mp4',
      '/assets/videos/solutions/xx/demo.mp4',
      '/assets/videos/solutions/de/demo.mp4',
      '/assets/videos/solutions/en/demo.teaser.mp4',
    ]) {
      const res = await fetch(base + p);
      expect(res.status, p).toBe(404);
      expect(await res.text(), p).toBe('FALLTHROUGH');
    }
  });

  it('declines when there is no growth checkout', () => {
    const mw = growthVideoMiddleware(() => null);
    let fell = false;
    mw({ url: URL_MP4, method: 'GET', headers: {} } as never, {} as never, () => {
      fell = true;
    });
    expect(fell).toBe(true);
  });

  it('survives a client that aborts mid-stream', async () => {
    const ctrl = new AbortController();
    const res = await fetch(base + URL_MP4, { signal: ctrl.signal });
    ctrl.abort();
    await expect(res.arrayBuffer()).rejects.toThrow();
    // The server still answers the next request.
    expect((await fetch(base + URL_MP4, { method: 'HEAD' })).status).toBe(200);
  });
});

describe('parseRange', () => {
  it('reads the single-range forms and refuses the unsatisfiable', () => {
    expect(parseRange(undefined, 10)).toBeNull();
    expect(parseRange('bytes=2-4', 10)).toEqual({ start: 2, end: 4 });
    expect(parseRange('bytes=2-400', 10)).toEqual({ start: 2, end: 9 });
    expect(parseRange('bytes=-3', 10)).toEqual({ start: 7, end: 9 });
    expect(parseRange('bytes=5-2', 10)).toBe('unsatisfiable');
    expect(parseRange('bytes=-0', 10)).toBe('unsatisfiable');
    expect(parseRange('bytes=0-1,4-5', 10)).toBeNull(); // multi-range: whole file
    expect(parseRange('items=0-1', 10)).toBeNull();
  });
});

describe('the plugin', () => {
  it('is dev-server only: apply serve, configureServer, and no build hook', () => {
    const plugin = growthVideoPlugin();
    expect(plugin.apply).toBe('serve');
    expect(typeof plugin.configureServer).toBe('function');
    const hooks = Object.keys(plugin).filter(
      (k) => !['name', 'apply', 'configureServer'].includes(k)
    );
    expect(hooks).toEqual([]);
  });
});
