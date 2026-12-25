/**
 * Remark plugin to embed the tutorial video player from markdown image syntax.
 *
 * Transforms image references with .cast extensions into the
 * `.tutorial-video-container` placeholder div that
 * `scripts/tutorial-video-hydrate.ts` mounts as `TutorialVideoPlayer`.
 *
 * Example:
 *   Input:  ![Tutorial: rdc ops](/assets/tutorials/ops-tutorial.cast)
 *   Output: <div class="tutorial-video-container" data-video-src=".../ops-tutorial.mp4" data-poster-src=".../ops-tutorial.en.poster.jpg" data-subtitles-src=".../ops-tutorial.en.vtt" data-chapters-src=".../ops-tutorial.en.chapters.vtt" data-words-src=".../ops-tutorial.en.words.json" data-sources='{"en":{...},"de":{...}}' data-title="..." data-lang="en" data-click-to-load="inline"><img class="tutorial-video-poster" ...><button class="tutorial-video-play" ...></button></div>
 */

import path from 'node:path';
import { LOCALE_FORM, localeFor, localesOn } from '@rediacc/locales';
import { DEFAULTS_EXTENDED } from '@rediacc/shared/config/defaults';
import type { Image, Paragraph, Root } from 'mdast';
import type { Node, Parent } from 'unist';
import { SKIP, visit } from 'unist-util-visit';
import type { VFile } from 'vfile';
import { asSparse, loadManifest } from '../../scripts/lib/update-video-manifest.ts';
import { cdnBaseUrl, resolveMediaUrl } from '../utils/media-url.ts';

type TutorialField = 'mp4' | 'poster' | 'vtt' | 'chaptersVtt' | 'wordsJson';

function isCastUrl(url: string): boolean {
  return path.extname(url).toLowerCase() === '.cast';
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

const ENGLISH = 'en';
const DOCS_PATH = new RegExp(`/content/docs/(${LOCALE_FORM})/`);

export function langFromFilePath(filePath: string | undefined): string {
  if (!filePath) return ENGLISH;
  // Astro content paths look like .../src/content/docs/<lang>/<slug>.md(x)
  return DOCS_PATH.exec(filePath)?.[1] ?? ENGLISH;
}

/**
 * `loadManifest()` re-reads and re-parses the 448 KB manifest on every call, and this
 * plugin now asks it for 5 fields x 13 locales per embed across 234 tutorial pages. One
 * read per build process is enough: the file is a committed build input that nothing
 * mutates while Astro is running.
 */
let manifestMemo: ReturnType<typeof asSparse> | null = null;
function manifest(): ReturnType<typeof asSparse> {
  manifestMemo ??= asSparse(loadManifest());
  return manifestMemo;
}

/**
 * The locales this cast is actually published in, in the order of the list.
 *
 * Derived from the manifest rather than assumed, so a cast that is mid-publish offers only
 * the languages that exist. An empty manifest (a fresh checkout before the first publish)
 * falls back to the full site set; each locale then resolves local-first, CDN otherwise.
 */
function localesFor(castKey: string): string[] {
  const published = manifest().tutorials?.[castKey];
  const narrated = localesOn('media');
  if (!published) return [...narrated];
  const found = narrated.filter((l) => published[l]?.mp4?.path);
  return found.length > 0 ? [...found] : [...narrated];
}

function resolveUrl(castKey: string, lang: string, field: TutorialField): string {
  // Bucket key by convention (`tutorials/video/<lang>/<file>`, the same layout generate-video-manifest.ts records); the local path is that key under `/assets/`. See src/utils/media-url.ts for the local-first rule.
  const fileName: Record<TutorialField, string> = {
    mp4: `${castKey}.mp4`,
    poster: `${castKey}.${lang}.poster.jpg`,
    vtt: `${castKey}.${lang}.vtt`,
    chaptersVtt: `${castKey}.${lang}.chapters.vtt`,
    wordsJson: `${castKey}.${lang}.words.json`,
  };
  const conventionalKey = `tutorials/video/${lang}/${fileName[field]}`;
  const localPath = `/assets/${conventionalKey}`;

  // asSparse + optional chaining, because every level here is SPARSE at read time: a cast key, a locale under it, or a single field can each be absent
  // while that locale is still being published. VideoManifest describes what a
  // WRITER produces, so its levels are total, and trusting that made all three index accesses look infallible to TypeScript while the runtime still returned undefined -- so `if (!assetPath)` could never run, because the expression above it threw first.
  //
  // src/utils/solution-video.ts already carries a comment saying this exact crash "failed the whole CDN build rather than degrading one player". The fix was applied there and never swept to here.
  const manifestKey = manifest().tutorials?.[castKey]?.[lang]?.[field]?.path;

  return resolveMediaUrl({
    localPath,
    cdnKey: manifestKey ?? conventionalKey,
    cdnBase: cdnBaseUrl(manifest().baseUrl),
  });
}

/**
 * The per-locale source sets handed to the player's language picker.
 *
 * Emitted as ONE `data-sources` attribute rather than shipping
 * `src/data/video-manifest.json` to the browser: the manifest is 448 KB and describes
 * every cast and every solution video, where a player needs 13 x 5 URLs for its own cast.
 */
function buildSources(castKey: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const l of localesFor(castKey)) {
    out[l] = {
      mp4: resolveUrl(castKey, l, 'mp4'),
      poster: resolveUrl(castKey, l, 'poster'),
      vtt: resolveUrl(castKey, l, 'vtt'),
      chapters: resolveUrl(castKey, l, 'chaptersVtt'),
      words: resolveUrl(castKey, l, 'wordsJson'),
    };
  }
  return out;
}

function buildVideoContainerHtml(castUrl: string, pageLang: string, title: string): string {
  // A page of a language without narration plays the English film.
  const lang = localeFor(pageLang, 'media');
  const castKey = path.basename(castUrl, '.cast');
  return [
    '<div class="tutorial-video-container"',
    ` data-video-src="${escapeHtml(resolveUrl(castKey, lang, 'mp4'))}"`,
    ` data-poster-src="${escapeHtml(resolveUrl(castKey, lang, 'poster'))}"`,
    ` data-subtitles-src="${escapeHtml(resolveUrl(castKey, lang, 'vtt'))}"`,
    ` data-chapters-src="${escapeHtml(resolveUrl(castKey, lang, 'chaptersVtt'))}"`,
    ` data-words-src="${escapeHtml(resolveUrl(castKey, lang, 'wordsJson'))}"`,
    ` data-sources="${escapeHtml(JSON.stringify(buildSources(castKey)))}"`,
    ` data-title="${escapeHtml(title)}"`,
    ` data-lang="${escapeHtml(pageLang)}"`,
    ' data-click-to-load="inline">',
    // The server-rendered poster and play control: the player (Video.js chunk plus skin, ~350 KB) is built on the first press, not on load. See scripts/tutorial-video-hydrate.ts.
    `<img class="tutorial-video-poster" src="${escapeHtml(resolveUrl(castKey, lang, 'poster'))}" alt="" loading="lazy" decoding="async">`,
    `<button class="tutorial-video-play" type="button" aria-label="${escapeHtml(title)}">`,
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 5v14l11-7z"/></svg>',
    '</button>',
    '</div>',
  ].join('');
}

export function remarkTutorialEmbed() {
  return function transformer(tree: Root, file: VFile) {
    const lang = langFromFilePath(file.path);

    visit(tree, 'paragraph', (node: Paragraph, index, parent) => {
      if (index === undefined || !parent) return;

      const imageIndex = node.children.findIndex(
        (child): child is Image => child.type === 'image' && isCastUrl(child.url)
      );

      if (imageIndex === -1) return;

      const imageNode = node.children[imageIndex] as Image;
      const title = imageNode.alt ?? DEFAULTS_EXTENDED.WWW.TUTORIAL_TITLE;
      const html = buildVideoContainerHtml(imageNode.url, lang, title);

      (parent as Parent).children.splice(index, 1, {
        type: 'html',
        value: html,
      } as Node);

      return [SKIP, index] as const;
    });
  };
}
