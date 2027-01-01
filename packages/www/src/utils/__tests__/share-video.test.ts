/**
 * The sector film slot and the share tags (Phase C): the resolver decides from the manifest whether a page has a
 * published video, and the head writes the poster and the landscape mp4 when it does.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SECTOR_SECTIONS } from '../../config/sector-pages/types';
import { SECTORS } from '../../config/sectors';
import { DEFAULT_OG_IMAGE_SIZE, SHARE_VIDEO_SIZE, shareMediaTags } from '../share-meta';
import { hasPublishedVideo, resolveShareVideo, withPublishedVideo } from '../solution-video';

const CDN = 'https://media.example.test';

const files = (slug: string, lang: string) => ({
  mp4: { path: `videos/solutions/${lang}/${slug}.mp4` },
  vertical: { path: `videos/solutions/${lang}/${slug}.vertical.mp4` },
  poster: { path: `videos/solutions/${lang}/${slug}.poster.jpg` },
});

/** A manifest with one sector published in English and German, and one solution half published in French. */
const solutions = {
  healthcare: { en: files('healthcare', 'en'), de: files('healthcare', 'de') },
  encryption: {
    en: files('encryption', 'en'),
    fr: { mp4: { path: 'videos/solutions/fr/encryption.mp4' } },
  },
  'half-done': { en: { mp4: { path: 'videos/solutions/en/half-done.mp4' } } },
};

describe('hasPublishedVideo / withPublishedVideo (the sector film slot)', () => {
  it('a sector with a published video gets the film section', () => {
    expect(hasPublishedVideo('healthcare', solutions)).toBe(true);
    expect(withPublishedVideo(SECTOR_SECTIONS, 'healthcare', solutions)).toContain('video');
  });

  it('a sector with no published video gets no film section (control)', () => {
    expect(hasPublishedVideo('public-sector', solutions)).toBe(false);
    const sections = withPublishedVideo(SECTOR_SECTIONS, 'public-sector', solutions);
    expect(sections).not.toContain('video');
    expect(sections).toBe(SECTOR_SECTIONS);
  });

  it('a manifest entry missing a file is not a published video', () => {
    expect(hasPublishedVideo('half-done', solutions)).toBe(false);
  });

  it('never adds the film twice', () => {
    const withVideo = ['hero', 'video'] as const;
    expect(withPublishedVideo(withVideo, 'healthcare', solutions)).toBe(withVideo);
  });

  it('no sector config switches the film on by itself (the manifest does)', () => {
    expect(SECTOR_SECTIONS).not.toContain('video');
    expect(SECTORS.length).toBeGreaterThan(0);
  });

  // The three sector films were published with the thirteen-language manifest (2026-12-19), so every sector page
  // renders its film slot; a sector added later without a film must not (the control above covers that path).
  it('the committed manifest publishes every sector film, so each sector page renders its slot', () => {
    for (const s of SECTORS) expect(hasPublishedVideo(s.slug), s.slug).toBe(true);
    expect(SECTORS.map((s) => s.slug)).toEqual([
      'public-sector',
      'healthcare',
      'financial-services',
    ]);
  });
});

describe('resolveShareVideo', () => {
  it('returns the page locale poster and landscape mp4 as absolute CDN URLs', () => {
    expect(resolveShareVideo('healthcare', 'de', { solutions, cdnBase: CDN })).toEqual({
      poster: `${CDN}/videos/solutions/de/healthcare.poster.jpg`,
      mp4: `${CDN}/videos/solutions/de/healthcare.mp4`,
      ...SHARE_VIDEO_SIZE,
    });
  });

  it('falls back to English when the locale is missing or incomplete', () => {
    expect(resolveShareVideo('healthcare', 'ja', { solutions, cdnBase: CDN })?.mp4).toBe(
      `${CDN}/videos/solutions/en/healthcare.mp4`
    );
    expect(resolveShareVideo('encryption', 'fr', { solutions, cdnBase: CDN })?.poster).toBe(
      `${CDN}/videos/solutions/en/encryption.poster.jpg`
    );
  });

  it('returns nothing for an unpublished slug or a relative base (controls)', () => {
    expect(resolveShareVideo('public-sector', 'en', { solutions, cdnBase: CDN })).toBeUndefined();
    expect(
      resolveShareVideo('healthcare', 'en', { solutions, cdnBase: '/assets' })
    ).toBeUndefined();
    expect(resolveShareVideo('healthcare', 'en', { solutions, cdnBase: '' })).toBeUndefined();
  });
});

describe('shareMediaTags (the head tags)', () => {
  const video = {
    poster: `${CDN}/videos/solutions/en/encryption.poster.jpg`,
    mp4: `${CDN}/videos/solutions/en/encryption.mp4`,
    ...SHARE_VIDEO_SIZE,
  };
  const asMap = (tags: ReturnType<typeof shareMediaTags>) =>
    Object.fromEntries(tags.map((t) => [`${t.attr}:${t.key}`, t.content]));

  it('with a video: poster as og:image and twitter:image, mp4 as og:video with type, size and secure URL', () => {
    expect(asMap(shareMediaTags('https://site.test/favicon.svg', video))).toEqual({
      'property:og:image': video.poster,
      'property:og:image:width': '1920',
      'property:og:image:height': '1080',
      'property:og:video': video.mp4,
      'property:og:video:secure_url': video.mp4,
      'property:og:video:type': 'video/mp4',
      'property:og:video:width': '1920',
      'property:og:video:height': '1080',
      'name:twitter:image': video.poster,
    });
  });

  it('without a video: the page image at the default size and no og:video (control)', () => {
    const map = asMap(shareMediaTags('https://site.test/favicon.svg'));
    expect(map).toEqual({
      'property:og:image': 'https://site.test/favicon.svg',
      'property:og:image:width': String(DEFAULT_OG_IMAGE_SIZE.width),
      'property:og:image:height': String(DEFAULT_OG_IMAGE_SIZE.height),
      'name:twitter:image': 'https://site.test/favicon.svg',
    });
  });

  it('an http video gets og:video but no secure_url', () => {
    const map = asMap(shareMediaTags('x', { ...video, mp4: 'http://cdn.test/a.mp4' }));
    expect(map['property:og:video']).toBe('http://cdn.test/a.mp4');
    expect(map['property:og:video:secure_url']).toBeUndefined();
  });

  it('BaseLayout writes these tags and keeps the summary_large_image card, no twitter:player', () => {
    const layout = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../../layouts/BaseLayout.astro'),
      'utf8'
    );
    expect(layout).toContain('shareMediaTags(ogImage, shareVideo)');
    expect(layout).toContain('<meta name="twitter:card" content="summary_large_image">');
    expect(layout).not.toContain('twitter:player');
    expect(layout).not.toMatch(/<meta property="og:image" content=/);
  });

  it('solution, persona and sector pages pass their share video to the layout and load the film hydrator', () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), '../../components/solution-pages');
    for (const page of ['SolutionPage.astro', 'PersonaPage.astro', 'SectorPage.astro']) {
      const src = readFileSync(join(dir, page), 'utf8');
      expect(src, page).toContain('resolveShareVideo(slug, lang)');
      expect(src, page).toContain('shareVideo={shareVideo}');
      expect(src, page).toContain('scripts/tutorial-video-hydrate.ts');
    }
  });
});
