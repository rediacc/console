import fs from 'node:fs';
import { localesOn } from '@rediacc/locales';
import { loadManifest } from '../../scripts/lib/update-video-manifest.ts';
import {
  growthRoot,
  resolveGrowthFile,
  type SolutionVideoField,
  videoSourceMode,
} from './growth-video.ts';
import { cdnBaseUrl } from './media-url.ts';
import { SHARE_VIDEO_SIZE, type ShareVideo } from './share-meta.ts';

/**
 * Resolve a solution-page video to the right per-language files.
 *
 * Localized videos are published to Cloudflare R2 (`videos/solutions/<lang>/<slug>.mp4`
 * + `.vertical.mp4`, `.poster.jpg`) by the pipeline's `--publish-www` command, for the
 * languages with narration (`media` in packages/locales/site-locales.json), each with its own native narrator. Bucket keys and hashes are
 * tracked in `src/data/video-manifest.json`. Nothing falls back to English any more:
 * VoxCPM2 voices every locale including Estonian, which no other model in the stack
 * supports. Estonian's CAPTIONS remain estimated rather than force-aligned — that is a
 * caption-precision caveat, not an audio one.
 *
 * WHY a constant lang-set (not derived from the manifest):
 *   Completeness (every slug × every VIDEO_LANG present in the manifest) is GUARANTEED
 *   by the hard-fail CI gate `packages/www/scripts/check-solution-videos.ts`, so the
 *   resolver can assume presence and doesn't need to derive the set dynamically.
 *
 * URL choice is CDN, except in DEV (`growthServes` below): solution videos are not kept
 * under `public/` any more (the growth pipeline publishes from its originals), so a
 * production build ALWAYS points at the CDN named by the manifest's `baseUrl`
 * (`PUBLIC_VIDEO_CDN_BASE_URL` overrides it), and `check:ci-dist-solution-videos`
 * fails a build whose HTML names `/assets/videos/solutions/`. Under `astro dev` a file the
 * growth checkout holds may be served instead, from the dev-only Vite plugin
 * (`plugins/vite-growth-video.ts`), as REDIACC_WWW_VIDEO_SOURCE decides (`growth-video.ts`).
 * Tutorials keep their own public/-first rule (`media-url.ts`).
 */
export const VIDEO_LANGS = localesOn('media');

type VideoLang = (typeof VIDEO_LANGS)[number];

/** The three files one locale's solution video is made of. */
export interface SolutionVideoUrls {
  landscape: string;
  vertical: string;
  poster: string;
}

/**
 * `loadManifest()` re-reads and re-parses the 448 KB manifest on EVERY call, with no cache
 * of its own. Resolving one page used to cost 3 of those; offering all thirteen languages
 * to the picker costs 39, on each of 21 solutions x 13 locales. One parse per build process
 * is enough: the manifest is a committed build input and nothing rewrites it mid-build.
 */
let manifestMemo: ReturnType<typeof loadManifest> | null = null;
function manifest(): ReturnType<typeof loadManifest> {
  manifestMemo ??= loadManifest();
  return manifestMemo;
}

// Widened on purpose, as in media-url.ts: Vite types env as always present, which is false under tsx and a native Node import. The literal `import.meta.env` stays, since that is the expression Vite rewrites.
const viteEnv = import.meta.env as { DEV?: boolean } | undefined;

/** One log line per file that `preview` serves although it differs from the published one. */
/** Printed for a file the manifest does not hold. */
const NOT_PUBLISHED = 'unpublished';
const previewLogged = new Set<string>();

/**
 * Does this DEV page serve the growth original for one file? FAIL CLOSED: anything but
 * `import.meta.env.DEV === true` (a build, `astro preview`, a tsx gate script) answers no
 * without touching the disk, as do mode `r2`, no growth checkout, and a missing file.
 * `auto` answers yes only for the published bytes (size equal to the manifest's entry);
 * `preview` for any render, logging once per file that differs from the manifest.
 */
function growthServes(
  slug: string,
  lang: string,
  field: SolutionVideoField,
  publishedSize: number | undefined
): boolean {
  if (viteEnv?.DEV !== true) return false;
  const mode = videoSourceMode();
  if (mode === 'r2') return false;
  const root = growthRoot();
  if (!root) return false;
  const file = resolveGrowthFile(root, { slug, lang, field });
  if (!file) return false;
  const size = fs.statSync(file).size;
  if (size === publishedSize) return true;
  if (mode === 'auto') return false;
  const key = `${slug}/${lang}/${field}`;
  if (!previewLogged.has(key)) {
    previewLogged.add(key);
    console.warn(
      `[solution-video] preview: ${key} serves the latest render (${size} B), not the published file (${publishedSize ?? NOT_PUBLISHED})`
    );
  }
  return true;
}

function resolveUrl(slug: string, lang: VideoLang, field: SolutionVideoField): string {
  // The bucket key is the local path minus `/assets/`: the publisher uploads to `videos/solutions/<lang>/<file>` and the dev plugin answers the same layout under `/assets/`. Deriving the key by convention keeps a slug the manifest has not recorded yet on the URL it WILL have once published, instead of a local path that 404s.
  const fileName: Record<typeof field, string> = {
    mp4: `${slug}.mp4`,
    vertical: `${slug}.vertical.mp4`,
    poster: `${slug}.poster.jpg`,
  };
  const conventionalKey = `videos/solutions/${lang}/${fileName[field]}`;
  const localPath = `/assets/${conventionalKey}`;

  // VideoManifest types every level as Record<string, …>, so without noUncheckedIndexedAccess TypeScript believes each index access always resolves. It does not: a slug absent from the manifest yields undefined and used to throw here ("Cannot read properties of undefined"), failing the whole CDN build rather than degrading one player. Widening to admit undefined (a plain
  // assignment — Record<string, T> is assignable to Record<string, T | undefined>, no cast needed) makes the lookup honest and the optional chaining below genuinely load-bearing.
  //
  // A page can legitimately render the video section before its videos are published; check-solution-videos.ts is the gate that catches that, and this path must not become a second, louder one.
  const solutions: Record<
    string,
    | Record<string, Record<string, { path?: string; size?: number } | undefined> | undefined>
    | undefined
  > = manifest().solutions;
  const entry = solutions[slug]?.[lang]?.[field];
  const cdnKey = entry?.path ?? conventionalKey;

  if (growthServes(slug, lang, field, entry?.size)) return localPath;
  return `${cdnBaseUrl(manifest().baseUrl)}/${cdnKey.replace(/^\/+/, '')}`;
}

/**
 * Every language this solution's video is published in, as a picker-ready map.
 *
 * Built at BUILD time and handed to the island as one prop, because
 * `src/data/video-manifest.json` is 448 KB and covers every slug and every tutorial: a page
 * needs 13 x 3 URLs for its own video and nothing else.
 *
 * The set is read off the manifest rather than assumed, so a slug published in nine locales
 * offers nine. An empty manifest (fresh checkout, no publish yet) falls back to VIDEO_LANGS;
 * each of those then resolves like every other language (CDN, or the growth original in DEV).
 */
export function resolveSolutionVideoSources(slug: string): Record<string, SolutionVideoUrls> {
  const solutions: Record<string, Record<string, unknown> | undefined> = manifest().solutions;
  const published = solutions[slug];
  const langs = published
    ? VIDEO_LANGS.filter((l) => Boolean(published[l]))
    : ([...VIDEO_LANGS] as VideoLang[]);
  const use = langs.length > 0 ? langs : ([...VIDEO_LANGS] as VideoLang[]);

  const out: Record<string, SolutionVideoUrls> = {};
  for (const l of use) {
    out[l] = {
      landscape: resolveUrl(slug, l, 'mp4'),
      vertical: resolveUrl(slug, l, 'vertical'),
      poster: resolveUrl(slug, l, 'poster'),
    };
  }
  return out;
}

/** The manifest's `solutions` map, every level widened to admit undefined (see resolveUrl). */
type SolutionsManifest = Record<
  string,
  Record<string, Record<string, { path?: string } | undefined> | undefined> | undefined
>;

/** The three files a locale needs before a page may show (or share) its video. */
function completeFor(solutions: SolutionsManifest, slug: string, lang: string): boolean {
  const entry = solutions[slug]?.[lang];
  return Boolean(entry?.mp4?.path && entry?.vertical?.path && entry?.poster?.path);
}

/**
 * Has this slug a published video: a manifest entry with all three files in at least one
 * locale? A solution or persona page switches its film on in config (`sections` holds
 * 'video', and check-solution-videos.ts makes sure the files exist); a sector page has
 * no film in config and gets one by this answer alone, so publishing its video is what
 * turns the slot on and a sector with nothing published renders no slot at all.
 * `solutions` is the test seam; it defaults to the committed manifest.
 */
export function hasPublishedVideo(
  slug: string,
  solutions: SolutionsManifest = manifest().solutions
): boolean {
  return VIDEO_LANGS.some((l) => completeFor(solutions, slug, l));
}

/**
 * `sections` with 'video' added when the slug has a published video (SectorPage.astro).
 * The template's order is fixed, so the film lands where it does on every other page:
 * right after the hero stage.
 */
export function withPublishedVideo<T extends string>(
  sections: readonly T[],
  slug: string,
  solutions: SolutionsManifest = manifest().solutions
): readonly (T | 'video')[] {
  if (sections.includes('video' as T) || !hasPublishedVideo(slug, solutions)) return sections;
  return [...sections, 'video'];
}

/**
 * The page's video for its share tags (BaseLayout `shareVideo`, utils/share-meta.ts): the
 * poster and the landscape mp4 of the page's locale, else English, else none.
 *
 * ALWAYS THE CDN URL, never the dev-only local path the player may use: a crawler fetching
 * the share card cannot reach a developer's growth checkout, and an og:video must be
 * an absolute URL. A base that is not an absolute http(s) URL yields no share video
 * rather than a relative one. `opts` is the test seam (manifest and CDN base).
 */
export function resolveShareVideo(
  slug: string,
  lang: string,
  opts: { solutions?: SolutionsManifest; cdnBase?: string } = {}
): ShareVideo | undefined {
  const solutions = opts.solutions ?? manifest().solutions;
  const base = opts.cdnBase ?? cdnBaseUrl(manifest().baseUrl);
  if (!/^https?:\/\/[^/]/.test(base)) return undefined;
  const use = [lang, 'en'].find((l) => completeFor(solutions, slug, l));
  if (!use) return undefined;
  const entry = solutions[slug]![use]!;
  const url = (key: string) => `${base}/${key.replace(/^\/+/, '')}`;
  return {
    poster: url(entry.poster!.path!),
    mp4: url(entry.mp4!.path!),
    ...SHARE_VIDEO_SIZE,
  };
}
