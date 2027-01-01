/**
 * The video posters of the built site, measured in the browser. Used by `scripts/gates/check-browser-smoke.ts`.
 *
 * A poster is the page's own sentence over a strip from the visual kit, with the play pill (the disc and the words
 * "Watch the video") in the middle
 * (packages/www/src/utils/video-poster.ts, SPSolutionVideo.astro). Three things can go wrong without any error: a
 * headline too long for its three lines is cut, a longer headline or a taller drawing slides under the button, and a
 * page loses its headline or its drawing. `posterFindings` reads one page as it stands and names each.
 *
 * `readPosters` opens each page once, with requests to other hosts cut, and reads it at each width and in both themes.
 * The theme changes no measure; it is read so that a rule that only one theme has (a missing token, a filter) cannot
 * hide the poster in the other.
 */
import type { Browser, Page } from 'playwright';

/** The room the play pill's two rings take around it (solution-video.css `.video-poster-play`). */
const RINGS = 5;
/** The smallest headline that reads on a phone. */
const MIN_HEADLINE_PX = 18;
/** A drawing lower than this is a line, not a picture. */
const MIN_DRAWING_PX = 40;

/** What is wrong with the page's poster, one line each; `['no video poster']` when the page has none. */
export async function posterFindings(page: Page): Promise<string[]> {
  const state = await page.evaluate((rings) => {
    const mount = document.querySelector('.video-player-mount[data-click-to-load]');
    const poster = mount?.querySelector('.video-poster-preview');
    if (!mount || !poster) return null;
    const head = poster.querySelector<HTMLElement>('.video-poster-head');
    // The play control is a pill: the disc and its words. Its whole box is what must stay clear.
    const play = mount.querySelector<HTMLElement>('.video-poster-play');
    const label = play?.querySelector<HTMLElement>('.video-poster-play-label') ?? null;
    const disc = play?.getBoundingClientRect();
    const frame = mount.getBoundingClientRect();
    // The drawn part of the strip is the union of its shapes: the SVG's own box is the whole row.
    const shapes = [
      ...poster.querySelectorAll('.video-poster-art svg :is(rect, path, circle, line)'),
    ]
      .map((shape) => shape.getBoundingClientRect())
      .filter((box) => box.width > 0 || box.height > 0);
    const size = head ? Number.parseFloat(getComputedStyle(head).fontSize) : 0;
    const shown = getComputedStyle(poster);
    return {
      text: (head?.textContent ?? '').trim(),
      size,
      cut: head ? head.scrollHeight - head.clientHeight > size * 0.6 : false,
      headBottom: head?.getBoundingClientRect().bottom ?? 0,
      discTop: disc?.top ?? 0,
      discBottom: disc?.bottom ?? 0,
      outside: disc ? Math.max(frame.left - disc.left, disc.right - frame.right) + rings : 0,
      label: (label?.textContent ?? '').trim(),
      labelShown:
        label !== null &&
        label.getBoundingClientRect().width > 8 &&
        label.scrollWidth <= label.clientWidth + 1 &&
        getComputedStyle(label).visibility === 'visible',
      shapes: shapes.length,
      artTop: Math.min(...shapes.map((box) => box.top)),
      artBottom: Math.max(...shapes.map((box) => box.bottom)),
      hidden:
        shown.visibility !== 'visible' || Number(shown.opacity) < 1 || shown.filter !== 'none',
    };
  }, RINGS);
  if (!state) return ['no video poster'];
  const out: string[] = [];
  if (state.hidden) out.push('the poster is hidden, faded or filtered');
  if (!state.text) out.push('the poster has no headline');
  else {
    if (state.size < MIN_HEADLINE_PX)
      out.push(`the headline is ${state.size.toFixed(1)} px, under ${MIN_HEADLINE_PX}`);
    if (state.cut) out.push(`the headline is cut: "${state.text}"`);
  }
  if (state.shapes === 0) out.push('the poster has no drawing');
  else if (state.artBottom - state.artTop < MIN_DRAWING_PX)
    out.push(`the drawing is ${(state.artBottom - state.artTop).toFixed(0)} px high`);
  if (state.discBottom === 0) out.push('the poster has no play button');
  else {
    if (!state.label || !state.labelShown)
      out.push(`the play button does not show its words: "${state.label}"`);
    if (state.outside > 0) out.push('the play button reaches past the poster');
    if (state.text && state.headBottom > state.discTop - RINGS)
      out.push(`the play button covers the headline: "${state.text}"`);
    if (state.shapes > 0 && state.artTop < state.discBottom + RINGS)
      out.push('the play button covers the drawing');
  }
  return out;
}

export interface PosterReading {
  route: string;
  width: number;
  theme: 'light' | 'dark';
  found: string[];
}

/**
 * Read each route's poster at each width, light and then dark, with `workers` pages at a time. `also` adds a second
 * reading of the same page (the play button's own check). A page that does not load is a finding.
 */
export async function readPosters(
  browser: Browser,
  base: string,
  routes: string[],
  widths: number[],
  also: (page: Page) => Promise<string[]> = async () => [],
  workers = 4
): Promise<PosterReading[]> {
  const queue = [...routes];
  const out: PosterReading[] = [];
  const work = async (): Promise<void> => {
    // One window per worker, kept for all its pages: a new one for each page cost more than the page.
    const context = await browser.newContext({
      viewport: { width: widths[0] ?? 1280, height: 900 },
    });
    try {
      await context.addInitScript(() => {
        try {
          localStorage.setItem('theme', 'light');
        } catch {
          // A blocked store leaves the theme to the colour scheme, which is light here.
        }
      });
      // The poster is server-rendered text and an inline drawing: scripts and pictures add nothing to its measures
      // and are most of a page's load time, so they are cut along with every request to another host.
      await context.route(
        (url) =>
          !url.href.startsWith(base) ||
          /\.(?:m?js|png|jpe?g|webp|avif|svg|mp4)$/.test(url.pathname),
        (request) => request.abort()
      );
      const page = await context.newPage();
      for (let route = queue.shift(); route !== undefined; route = queue.shift()) {
        try {
          await page.setViewportSize({ width: widths[0] ?? 1280, height: 900 });
          const response = await page.goto(base + route, { waitUntil: 'load', timeout: 30_000 });
          if (response?.status() !== 200) throw new Error(`HTTP ${response?.status()}`);
          for (const width of widths) {
            await page.setViewportSize({ width, height: 900 });
            for (const theme of ['light', 'dark'] as const) {
              await page.evaluate((t) => {
                document.documentElement.dataset.theme = t;
              }, theme);
              const found = [...(await posterFindings(page)), ...(await also(page))];
              out.push({ route, width, theme, found });
            }
          }
        } catch (e) {
          const found = [`the page could not be read: ${(e as Error).message.split('\n')[0]}`];
          out.push({ route, width: widths[0] ?? 0, theme: 'light', found });
        }
      }
    } finally {
      await context.close();
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, workers) }, work));
  return out;
}
