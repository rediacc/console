/**
 * DEV ONLY: answer `/assets/videos/solutions/<lang>/<slug>[.vertical].mp4` and
 * `<slug>.poster.jpg` from the growth pipeline's originals (`utils/growth-video.ts` has the
 * mapping and the growth-root rule).
 *
 * The plugin has `configureServer` and nothing else, so `astro build` and `astro preview` never
 * run it; it is also `apply: 'serve'`, so Vite does not even register it for a build. Whether a
 * page POINTS at these URLs is `solution-video.ts`'s decision (REDIACC_WWW_VIDEO_SOURCE); this
 * only answers them. A request the strict parser refuses, or a file that is missing or resolves
 * outside `processing/`, falls through to Vite's own handling (a 404 for a path public/ lacks).
 *
 * Videos need byte ranges: browsers seek, and Safari will not play an mp4 served without
 * `Accept-Ranges`. So: GET and HEAD, one `bytes=` range (`start-end`, `start-`, `-suffix`), 206
 * with Content-Range, 416 for a range past the end, and a stream that is destroyed when the
 * client goes away (a scrub aborts many requests).
 */

import fs from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import {
  growthRoot,
  parseSolutionVideoPath,
  resolveGrowthFile,
  SOLUTION_VIDEO_URL_PREFIX,
  type SolutionVideoField,
} from '../utils/growth-video.ts';

const CONTENT_TYPE = { mp4: 'video/mp4', vertical: 'video/mp4', poster: 'image/jpeg' } as const;

type Range = { start: number; end: number } | 'unsatisfiable' | null;

/** `bytes=-N`: the last N bytes. */
function suffixRange(suffix: number, size: number): Range {
  if (suffix === 0) return 'unsatisfiable';
  return { start: Math.max(0, size - suffix), end: size - 1 };
}

/** A parsed single range, inclusive, or 'unsatisfiable', or null for "serve the whole file". */
export function parseRange(header: string | undefined, size: number): Range {
  // A missing, multi-range or malformed header is ignored (RFC 9110 allows serving the whole representation).
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header.trim()) : null;
  const a = m?.[1] ?? '';
  const b = m?.[2] ?? '';
  if (a === '' && b === '') return null;
  if (a === '') return suffixRange(Number(b), size);
  const start = Number(a);
  const end = b === '' ? size - 1 : Math.min(Number(b), size - 1);
  return start >= size || start > end ? 'unsatisfiable' : { start, end };
}

/** The original a request names, or null when the plugin should decline (fall through). */
function requestedFile(
  req: IncomingMessage,
  root: () => string | null
): { file: string; field: SolutionVideoField } | null {
  const url = req.url ?? '';
  if (!url.startsWith(SOLUTION_VIDEO_URL_PREFIX)) return null;
  if (req.method !== 'GET' && req.method !== 'HEAD') return null;
  let pathname: string;
  try {
    pathname = decodeURIComponent(new URL(url, 'http://dev.invalid').pathname);
  } catch {
    return null;
  }
  const parsed = parseSolutionVideoPath(pathname);
  const growth = parsed ? root() : null;
  const file = parsed && growth ? resolveGrowthFile(growth, parsed) : null;
  return parsed && file ? { file, field: parsed.field } : null;
}

/** Stream `[start, end]` of `file`, destroying the stream when the client goes away. */
function streamFile(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  start: number,
  end: number
): void {
  const stream = fs.createReadStream(file, { start, end });
  const stop = () => stream.destroy();
  res.on('close', stop);
  req.on('aborted', stop);
  stream.on('error', () => {
    if (!res.headersSent) res.statusCode = 500;
    res.destroy();
  });
  stream.pipe(res);
}

/** Answer one resolved request: headers, the range verdict, then the body (none for HEAD). */
function serve(
  req: IncomingMessage,
  res: ServerResponse,
  file: string,
  field: SolutionVideoField
): void {
  const { size } = fs.statSync(file);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Content-Type', CONTENT_TYPE[field]);
  // Never cached: the whole point is that a fresh render shows on the next request.
  res.setHeader('Cache-Control', 'no-store');
  const range = parseRange(req.headers.range, size);
  if (range === 'unsatisfiable') {
    res.statusCode = 416;
    res.setHeader('Content-Range', `bytes */${size}`);
    res.end();
    return;
  }
  const start = range ? range.start : 0;
  const end = range ? range.end : size - 1;
  res.statusCode = range ? 206 : 200;
  if (range) res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
  res.setHeader('Content-Length', String(size === 0 ? 0 : end - start + 1));
  if (req.method === 'HEAD' || size === 0) {
    res.end();
    return;
  }
  streamFile(req, res, file, start, end);
}

/**
 * The middleware, exported for the tests. `root` resolves the growth checkout per request, so a
 * checkout that appears (or REDIACC_GROWTH_DIR that changes) is seen without a restart.
 */
export function growthVideoMiddleware(root: () => string | null = () => growthRoot()) {
  return (req: IncomingMessage, res: ServerResponse, next: () => void): void => {
    const hit = requestedFile(req, root);
    if (!hit) {
      next();
      return;
    }
    serve(req, res, hit.file, hit.field);
  };
}

/** The Vite plugin: dev server only. */
export function growthVideoPlugin(): Plugin {
  return {
    name: 'rediacc:growth-video',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(growthVideoMiddleware());
    },
  };
}
