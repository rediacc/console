import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ManifestAsset,
  type SparseVideoManifest,
  setManifestEntryOn,
  type VideoManifest,
} from '../../../scripts/lib/update-video-manifest.ts';
import { resolveFilm } from '../film-video.ts';

type Films = NonNullable<SparseVideoManifest['films']>;

const CDN = 'https://cdn.example';
const asset = (path: string): ManifestAsset => ({ path, size: 1, sha256: 'x' });
const file = (lang: string, ext: string) => asset(`videos/films/${lang}/demo${ext}`);

/** As after the first upload: the film in English only, subtitles in English, German and Arabic. */
const films: Films = {
  demo: {
    en: { mp4: file('en', '.mp4'), poster: file('en', '.poster.jpg'), vtt: file('en', '.vtt') },
    de: { vtt: file('de', '.vtt') },
    ar: { vtt: file('ar', '.vtt') },
  },
};
const film = (lang: string, map: Films = films) =>
  resolveFilm('demo', lang, { films: map, cdnBase: CDN });

describe('resolveFilm', () => {
  beforeEach(() => vi.stubEnv('PUBLIC_VIDEO_CDN_BASE_URL', ''));
  afterEach(() => vi.unstubAllEnvs());

  it('has no film without an entry, so the page shows no button', () => {
    expect(film('en', {})).toBeNull();
    expect(film('de', { other: films.demo })).toBeNull();
    expect(resolveFilm('no-such-film', 'en')).toBeNull();
  });

  it('has no film while the English one lacks its mp4 or its poster', () => {
    expect(film('en', { demo: { en: { vtt: file('en', '.vtt') } } })).toBeNull();
    expect(film('en', { demo: { en: { mp4: file('en', '.mp4') } } })).toBeNull();
  });

  it('gives the English page the film with its subtitles switched off', () => {
    expect(film('en')).toEqual({
      mp4: `${CDN}/videos/films/en/demo.mp4`,
      poster: `${CDN}/videos/films/en/demo.poster.jpg`,
      vertical: undefined,
      vtt: `${CDN}/videos/films/en/demo.vtt`,
      captions: 'off',
      english: false,
    });
  });

  it('gives another page the English film with its own subtitles below the picture, and says that it is English', () => {
    expect(film('de')).toMatchObject({
      mp4: `${CDN}/videos/films/en/demo.mp4`,
      vtt: `${CDN}/videos/films/de/demo.vtt`,
      captions: 'below',
      english: true,
    });
  });

  it('never labels English subtitles as another language: none until its own are there', () => {
    expect(film('fr')?.vtt).toBeUndefined();
    expect(film('fr')?.mp4).toBe(`${CDN}/videos/films/en/demo.mp4`);
  });

  it('takes the film of the language once it exists, and never the portrait cut of another voice', () => {
    const own: Films = {
      demo: {
        ...films.demo,
        en: { ...films.demo?.en, vertical: file('en', '.vertical.mp4') },
        de: { mp4: file('de', '.mp4'), vtt: file('de', '.vtt') },
      },
    };
    expect(film('de', own)).toMatchObject({
      mp4: `${CDN}/videos/films/de/demo.mp4`,
      poster: `${CDN}/videos/films/en/demo.poster.jpg`,
      captions: 'off',
      english: false,
    });
    expect(film('ar', own)).toMatchObject({ captions: 'below', english: true });
    expect(film('de', own)?.vertical).toBeUndefined();
    expect(film('ar', own)?.vertical).toBe(`${CDN}/videos/films/en/demo.vertical.mp4`);
  });
});

describe('the manifest helper: films', () => {
  it('records a film in a manifest that has none yet, and leaves the other kinds alone', () => {
    const manifest: VideoManifest = {
      generatedAt: '',
      baseUrl: CDN,
      tutorials: {},
      solutions: {},
    };
    setManifestEntryOn(manifest, 'films', 'demo', 'en', 'mp4', file('en', '.mp4'));
    setManifestEntryOn(manifest, 'films', 'demo', 'en', 'poster', file('en', '.poster.jpg'));
    expect(film('en', manifest.films ?? {})?.mp4).toBe(`${CDN}/videos/films/en/demo.mp4`);
    expect(manifest.solutions).toEqual({});
  });
});

describe('the button in the hero of the home page', () => {
  const read = (name: string) =>
    readFileSync(new URL(`../../components/solution-pages/${name}`, import.meta.url), 'utf8');

  it('is a link to the film, shown only when there is one, with the tracking of the button beside it', () => {
    const button = read('SPFilmButton.astro');
    expect(button).toMatch(/\{\s*source && \(\s*<a/);
    expect(button).toContain('href={source.mp4}');
    expect(button).toContain('data-track="cta_click"');
    expect(button).toContain('data-captions={source.captions}');
    expect(button).not.toMatch(/<(video|img)\b/);
    expect(read('SPHomeHero.astro')).toContain('film="lesson-one"');
  });

  it('says that the film is in English only while it is', () => {
    expect(read('SPFilmButton.astro')).toMatch(
      /\{\s*source\.english && <span[^>]*>\{englishNote\}<\/span>\s*\}/
    );
    expect(read('SPHomeHero.astro')).toContain("englishNote={t('home.hero.filmEnglish')}");
  });

  it('opens the theater the site has, and no second player', () => {
    const button = read('SPFilmButton.astro');
    expect(button).toContain('openTheater');
    expect(button).not.toMatch(/createRoot|TutorialVideoPlayer/);
  });
});
