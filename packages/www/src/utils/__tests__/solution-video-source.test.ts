import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Where a page points a solution video: the CDN, or (DEV only) the growth original that the
 * dev plugin serves. The manifest is mocked so each case states the published size it
 * compares against; the growth checkout is a temp dir named by REDIACC_GROWTH_DIR.
 */

const CDN = 'https://cdn.example';
const PUBLISHED = 'published-bytes'; // 15 B, the size the manifest records below

vi.mock('../../../scripts/lib/update-video-manifest.ts', () => ({
  loadManifest: () => ({
    generatedAt: '2026-12-21T00:00:00.000Z',
    baseUrl: CDN,
    tutorials: {},
    solutions: {
      demo: {
        en: {
          mp4: { path: 'videos/solutions/en/demo.mp4', size: 15, sha256: 'a' },
          vertical: { path: 'videos/solutions/en/demo.vertical.mp4', size: 15, sha256: 'b' },
          poster: { path: 'videos/solutions/en/demo.poster.jpg', size: 15, sha256: 'c' },
        },
      },
    },
  }),
}));

let growth: string;
const saved = {
  dir: process.env.REDIACC_GROWTH_DIR,
  mode: process.env.REDIACC_WWW_VIDEO_SOURCE,
  cdn: process.env.PUBLIC_VIDEO_CDN_BASE_URL,
};

function restore(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

function plant(file: string, bytes: string): void {
  const dir = path.join(growth, 'video_pipeline', 'processing', 'demo', 'video');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), bytes);
}

async function sources(dev: boolean, mode?: string) {
  vi.resetModules();
  vi.stubEnv('DEV', dev);
  if (mode === undefined) delete process.env.REDIACC_WWW_VIDEO_SOURCE;
  else process.env.REDIACC_WWW_VIDEO_SOURCE = mode;
  const { resolveSolutionVideoSources } = await import('../solution-video.ts');
  const en = resolveSolutionVideoSources('demo').en;
  if (!en) throw new Error('no en sources');
  return en;
}

const LOCAL = '/assets/videos/solutions/en/demo';

beforeEach(() => {
  growth = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-src-'));
  fs.mkdirSync(path.join(growth, 'video_pipeline', 'processing'), { recursive: true });
  process.env.REDIACC_GROWTH_DIR = growth;
  delete process.env.PUBLIC_VIDEO_CDN_BASE_URL;
});

afterEach(() => {
  fs.rmSync(growth, { recursive: true, force: true });
  restore('REDIACC_GROWTH_DIR', saved.dir);
  restore('REDIACC_WWW_VIDEO_SOURCE', saved.mode);
  restore('PUBLIC_VIDEO_CDN_BASE_URL', saved.cdn);
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('resolveSolutionVideoSources: auto (the default)', () => {
  it('serves the original whose size equals the published one, per field', async () => {
    plant('demo.en.mp4', PUBLISHED);
    plant('demo.vertical.en.mp4', 'a newer render, longer'); // differs: CDN
    // no poster original: CDN
    const en = await sources(true);
    expect(en.landscape).toBe(`${LOCAL}.mp4`);
    expect(en.vertical).toBe(`${CDN}/videos/solutions/en/demo.vertical.mp4`);
    expect(en.poster).toBe(`${CDN}/videos/solutions/en/demo.poster.jpg`);
  });
});

describe('resolveSolutionVideoSources: preview', () => {
  it('serves the latest render even when it differs, logging once per file', async () => {
    plant('demo.en.mp4', PUBLISHED);
    plant('demo.vertical.en.mp4', 'a newer render, longer');
    const info = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const en = await sources(true, 'preview');
    expect(en.landscape).toBe(`${LOCAL}.mp4`);
    expect(en.vertical).toBe(`${LOCAL}.vertical.mp4`);
    // A missing original still goes to the CDN.
    expect(en.poster).toBe(`${CDN}/videos/solutions/en/demo.poster.jpg`);
    expect(info).toHaveBeenCalledTimes(1);
    expect(String(info.mock.calls[0]?.[0])).toContain('demo/en/vertical');
  });
});

describe('resolveSolutionVideoSources: r2', () => {
  it('never serves an original', async () => {
    plant('demo.en.mp4', PUBLISHED);
    const en = await sources(true, 'r2');
    expect(en.landscape).toBe(`${CDN}/videos/solutions/en/demo.mp4`);
  });
});

describe('resolveSolutionVideoSources: fails closed', () => {
  it('points at the CDN without DEV, even with a matching original', async () => {
    plant('demo.en.mp4', PUBLISHED);
    const en = await sources(false);
    expect(en.landscape).toBe(`${CDN}/videos/solutions/en/demo.mp4`);
    expect(en.vertical).toBe(`${CDN}/videos/solutions/en/demo.vertical.mp4`);
    expect(en.poster).toBe(`${CDN}/videos/solutions/en/demo.poster.jpg`);
  });

  it('control: the same original IS served with DEV', async () => {
    plant('demo.en.mp4', PUBLISHED);
    const en = await sources(true);
    expect(en.landscape).toBe(`${LOCAL}.mp4`);
  });

  it('points at the CDN when there is no growth checkout', async () => {
    process.env.REDIACC_GROWTH_DIR = path.join(growth, 'missing');
    const en = await sources(true, 'preview');
    expect(en.landscape).toBe(`${CDN}/videos/solutions/en/demo.mp4`);
  });

  it('ignores a stale copy under public/: solutions never resolve to public/ outside DEV', async () => {
    // No growth file, no DEV: whatever public/ holds, the URL is the CDN's.
    const en = await sources(false, 'preview');
    expect(en.landscape.startsWith(CDN)).toBe(true);
  });
});
