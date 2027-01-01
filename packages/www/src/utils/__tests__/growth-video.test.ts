import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  growthFileName,
  growthRoot,
  parseSolutionVideoPath,
  processingDir,
  resolveGrowthFile,
  videoSourceMode,
} from '../growth-video.ts';

let tmp: string;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'growth-video-'));
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  vi.restoreAllMocks();
});

/** A growth checkout at `<tmp>/<rel>` with one original planted. */
function growthWith(rel: string, slug: string, file: string, bytes = 'x'): string {
  const root = path.join(tmp, rel);
  const dir = path.join(processingDir(root), slug, 'video');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, file), bytes);
  return root;
}

describe('parseSolutionVideoPath', () => {
  it('maps the three published shapes to lang, slug and field', () => {
    expect(parseSolutionVideoPath('/assets/videos/solutions/en/home.mp4')).toEqual({
      lang: 'en',
      slug: 'home',
      field: 'mp4',
    });
    expect(
      parseSolutionVideoPath('/assets/videos/solutions/de/ai-pentesting.vertical.mp4')
    ).toEqual({ lang: 'de', slug: 'ai-pentesting', field: 'vertical' });
    expect(parseSolutionVideoPath('/assets/videos/solutions/ja/for-ctos.poster.jpg')).toEqual({
      lang: 'ja',
      slug: 'for-ctos',
      field: 'poster',
    });
  });

  it('refuses a language the site does not ship, and every other shape', () => {
    for (const bad of [
      '/assets/videos/solutions/xx/home.mp4', // not a site locale
      '/assets/videos/solutions/EN/home.mp4',
      '/assets/videos/solutions/en/Home.mp4',
      '/assets/videos/solutions/en/../en/home.mp4',
      '/assets/videos/solutions/en/..%2Fhome.mp4',
      '/assets/videos/solutions/en/home.teaser.mp4',
      '/assets/videos/solutions/en/home.en.mp4',
      '/assets/videos/solutions/en/home.poster.png',
      '/assets/videos/solutions/en/sub/home.mp4',
      '/assets/videos/solutions/en/home.mp4/',
      '/assets/videos/solutions/en/.mp4',
      '/assets/tutorials/video/en/home.mp4',
    ]) {
      expect(parseSolutionVideoPath(bad), bad).toBeNull();
    }
  });
});

describe('growthFileName', () => {
  it('names the originals the way the pipeline renders them, language last', () => {
    expect(growthFileName('home', 'en', 'mp4')).toBe('home.en.mp4');
    expect(growthFileName('home', 'en', 'vertical')).toBe('home.vertical.en.mp4');
    expect(growthFileName('home', 'tr', 'poster')).toBe('home.poster.tr.jpg');
  });
});

describe('growthRoot', () => {
  it('takes REDIACC_GROWTH_DIR when it holds a processing tree', () => {
    const root = growthWith('explicit', 'home', 'home.en.mp4');
    expect(growthRoot({ REDIACC_GROWTH_DIR: root }, path.join(tmp, 'repo'))).toBe(root);
  });

  it('answers null for a set-but-wrong REDIACC_GROWTH_DIR rather than falling back', () => {
    growthWith('repo/private/growth', 'home', 'home.en.mp4');
    expect(
      growthRoot({ REDIACC_GROWTH_DIR: path.join(tmp, 'nope') }, path.join(tmp, 'repo'))
    ).toBeNull();
  });

  it("falls back to the checkout's own private/growth", () => {
    const root = growthWith('repo/private/growth', 'home', 'home.en.mp4');
    expect(growthRoot({}, path.join(tmp, 'repo'))).toBe(root);
  });
});

describe('resolveGrowthFile', () => {
  it('finds a planted original and misses an absent one', () => {
    const root = growthWith('g', 'home', 'home.vertical.de.mp4');
    expect(resolveGrowthFile(root, { slug: 'home', lang: 'de', field: 'vertical' })).toBe(
      fs.realpathSync(path.join(processingDir(root), 'home', 'video', 'home.vertical.de.mp4'))
    );
    expect(resolveGrowthFile(root, { slug: 'home', lang: 'de', field: 'mp4' })).toBeNull();
  });

  it('refuses a file that resolves outside processing/ through a symlink', () => {
    const root = growthWith('g', 'home', 'home.en.mp4');
    const outside = path.join(tmp, 'outside');
    fs.mkdirSync(path.join(outside, 'video'), { recursive: true });
    fs.writeFileSync(path.join(outside, 'video', 'evil.en.mp4'), 'secret');
    fs.symlinkSync(outside, path.join(processingDir(root), 'evil'));
    expect(resolveGrowthFile(root, { slug: 'evil', lang: 'en', field: 'mp4' })).toBeNull();
    // Control: the same lookup through a real directory succeeds.
    expect(resolveGrowthFile(root, { slug: 'home', lang: 'en', field: 'mp4' })).not.toBeNull();
  });
});

describe('videoSourceMode', () => {
  it('defaults to auto and accepts the three modes', () => {
    expect(videoSourceMode({})).toBe('auto');
    expect(videoSourceMode({ REDIACC_WWW_VIDEO_SOURCE: '' })).toBe('auto');
    expect(videoSourceMode({ REDIACC_WWW_VIDEO_SOURCE: 'preview' })).toBe('preview');
    expect(videoSourceMode({ REDIACC_WWW_VIDEO_SOURCE: 'r2' })).toBe('r2');
  });

  it('fails an unknown value closed to r2, with a warning', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(videoSourceMode({ REDIACC_WWW_VIDEO_SOURCE: 'local' })).toBe('r2');
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
