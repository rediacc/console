/**
 * The solution videos' ORIGINALS, as the growth pipeline renders them, for the dev server.
 *
 * Solution videos are published to R2 straight from
 * `private/growth/video_pipeline/processing/<slug>/video/` (growth `video_pipeline/publish.py`)
 * and are never copied into `packages/www/public` any more. In DEV the site serves those same
 * files under the URL a published video would have, so a developer sees the render itself:
 *
 *   /assets/videos/solutions/<lang>/<slug>.mp4           <- <slug>.<lang>.mp4
 *   /assets/videos/solutions/<lang>/<slug>.vertical.mp4  <- <slug>.vertical.<lang>.mp4
 *   /assets/videos/solutions/<lang>/<slug>.poster.jpg    <- <slug>.poster.<lang>.jpg
 *
 * Two readers: `solution-video.ts` decides per file whether a page points at that local URL or
 * at the CDN, and `plugins/vite-growth-video.ts` (dev server only) answers the URL. Nothing here
 * runs in a production build: the resolver asks only when `import.meta.env.DEV === true`, and
 * the plugin has no build hook (`check:ci-dist-solution-videos` proves the result).
 *
 * Node-only, like `media-url.ts`: `process.env`, `node:fs`, `node:child_process`.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';

/** The repository root of THIS checkout, from this file (packages/www/src/utils). */
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

export type SolutionVideoField = 'mp4' | 'vertical' | 'poster';

/** A solution-video URL taken apart. */
export interface SolutionVideoRequest {
  lang: string;
  slug: string;
  field: SolutionVideoField;
}

/** Where the published URL tree lives on the site. */
export const SOLUTION_VIDEO_URL_PREFIX = '/assets/videos/solutions/';

// The slug admits no dot, so `<slug>.vertical.mp4` and `<slug>.poster.jpg` can never be read as a slug with a suffix: the three alternatives are unambiguous. The language is checked against SITE_LOCALES separately, so the pattern stays one line.
const URL_RE =
  /^\/assets\/videos\/solutions\/([a-z]{2}(?:-[A-Z][a-z]{3})?)\/([a-z0-9-]+)(\.vertical\.mp4|\.poster\.jpg|\.mp4)$/;
const SUFFIX_FIELD: Record<string, SolutionVideoField> = {
  '.mp4': 'mp4',
  '.vertical.mp4': 'vertical',
  '.poster.jpg': 'poster',
};

/**
 * Parse a request path (no query string) into lang, slug and field, or null. Strict on purpose:
 * this is the only thing between a URL and a file read, so anything that is not exactly one of
 * the three shapes, for one of the site's locales, is refused.
 */
export function parseSolutionVideoPath(urlPath: string): SolutionVideoRequest | null {
  const m = URL_RE.exec(urlPath);
  if (!m) return null;
  const [, lang, slug, suffix] = m;
  if (!lang || !slug || !suffix) return null;
  if (!(SITE_LOCALES as readonly string[]).includes(lang)) return null;
  const field = SUFFIX_FIELD[suffix];
  return field ? { lang, slug, field } : null;
}

/** The original's file name for one field (the pipeline's naming, language last). */
export function growthFileName(slug: string, lang: string, field: SolutionVideoField): string {
  if (field === 'mp4') return `${slug}.${lang}.mp4`;
  if (field === 'vertical') return `${slug}.vertical.${lang}.mp4`;
  return `${slug}.poster.${lang}.jpg`;
}

/** `<growth>/video_pipeline/processing`. */
export function processingDir(growthRoot: string): string {
  return path.join(growthRoot, 'video_pipeline', 'processing');
}

function isDir(p: string): boolean {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

let mainCheckoutMemo: string | null | undefined;

/** The main checkout's root, from `git rev-parse --git-common-dir` (a lease is a worktree and has no private/growth of its own). Memoized: it cannot change under a running process. */
function mainCheckoutRoot(repoRoot: string): string | null {
  if (mainCheckoutMemo !== undefined) return mainCheckoutMemo;
  try {
    const common = execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      {
        cwd: repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }
    ).trim();
    mainCheckoutMemo = common ? path.dirname(common) : null;
  } catch {
    mainCheckoutMemo = null;
  }
  return mainCheckoutMemo;
}

/**
 * The growth repository's root, or null when there is none to serve from:
 *   1. REDIACC_GROWTH_DIR, when set (and only it: a set-but-wrong value is null, not a fallback,
 *      so a typo is visible instead of silently serving another tree);
 *   2. `<this checkout>/private/growth`;
 *   3. `<main checkout>/private/growth`, found through git, for a lease.
 * A candidate counts only if it has `video_pipeline/processing`.
 */
export function growthRoot(
  env: NodeJS.ProcessEnv = process.env,
  repoRoot: string = REPO_ROOT
): string | null {
  const explicit = env.REDIACC_GROWTH_DIR;
  if (explicit !== undefined && explicit !== '') {
    const abs = path.resolve(explicit);
    return isDir(processingDir(abs)) ? abs : null;
  }
  const local = path.join(repoRoot, 'private', 'growth');
  if (isDir(processingDir(local))) return local;
  const main = mainCheckoutRoot(repoRoot);
  if (main) {
    const shared = path.join(main, 'private', 'growth');
    if (isDir(processingDir(shared))) return shared;
  }
  return null;
}

/**
 * The original's absolute, symlink-resolved path for a parsed request, or null when it does not
 * exist or resolves outside `processing/` (a symlinked slug directory pointing elsewhere is
 * refused, not followed).
 */
export function resolveGrowthFile(root: string, req: SolutionVideoRequest): string | null {
  const base = processingDir(root);
  const candidate = path.join(
    base,
    req.slug,
    'video',
    growthFileName(req.slug, req.lang, req.field)
  );
  let realBase: string;
  let real: string;
  try {
    realBase = fs.realpathSync(base);
    real = fs.realpathSync(candidate);
  } catch {
    return null;
  }
  if (!real.startsWith(realBase + path.sep)) return null;
  try {
    return fs.statSync(real).isFile() ? real : null;
  } catch {
    return null;
  }
}

/** Which source a DEV page uses for a solution video. */
export type VideoSourceMode = 'auto' | 'preview' | 'r2';

const MODES = ['auto', 'preview', 'r2'] as const satisfies readonly VideoSourceMode[];
let warnedMode: string | null = null;

/**
 * REDIACC_WWW_VIDEO_SOURCE, default `auto`:
 *   auto     serve the original only when its size equals the manifest's (it IS the published file);
 *   preview  serve the latest render, published or not (one log line per file that differs);
 *   r2       never serve an original; every page points at the CDN, as production does.
 * An unknown value fails CLOSED to `r2`, with one warning.
 */
export function videoSourceMode(env: NodeJS.ProcessEnv = process.env): VideoSourceMode {
  const raw = env.REDIACC_WWW_VIDEO_SOURCE;
  if (raw === undefined || raw === '') return 'auto';
  if ((MODES as readonly string[]).includes(raw)) return raw as VideoSourceMode;
  if (warnedMode !== raw) {
    warnedMode = raw;
    console.warn(
      `[growth-video] REDIACC_WWW_VIDEO_SOURCE=${raw} is not one of ${MODES.join('|')}; using r2`
    );
  }
  return 'r2';
}
