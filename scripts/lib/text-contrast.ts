/**
 * The contrast of the text a visitor reads, measured in the browser, without axe (it is installed for the account
 * end-to-end tests only). Used by `scripts/gates/check-browser-smoke.ts`.
 *
 * TWO HALVES. `readTextSamples` runs in the page and only collects: for each element that holds words, its ink, its
 * size and weight, the opacity it is drawn with, and the layers behind the middle of its first line (what
 * `elementsFromPoint` returns there, so a ground laid by a positioned sibling counts too). `judge` runs in Node, is pure,
 * and does the arithmetic: it lays the layers over each other, lays the ink over the result and compares the WCAG ratio
 * with 4.5:1, or 3:1 for large text (24px, or 18.66px bold).
 *
 * WHAT IT DOES WITH THE HARD CASES.
 *   - opacity: every `opacity` from the element up to the root weakens the ink, so text faded to make it "muted" is
 *     measured as the eye sees it.
 *   - a see-through ground is laid over the next layer behind it, down to the first solid one or the canvas.
 *   - a gradient is judged at its worst colour stop: the text has to be readable wherever it sits on it.
 *   - a picture, video, canvas or drawing behind the text cannot be judged. Such text is counted as `unjudged` and never
 *     fails. The same holds for text painted with a clipped background (`background-clip: text`).
 *   - a disabled control, and a label of one, is exempt (WCAG 1.4.3) and counted as `exempt`.
 *   - text that is not shown (hidden, clipped away, fully faded, covered by a solid layer) is counted as `hidden`.
 *
 * WHAT IT CANNOT SEE. Words drawn by `::before` and `::after`, words inside an SVG or an image, a placeholder or a typed
 * value in a field, hover, focus and pressed states, a blend mode or a filter, a text shadow, and anything a page shows
 * only after a click. The reader's inner functions are all inline callbacks: tsx wraps a named inner function in a helper
 * the page does not have.
 */
import type { Browser, Page } from 'playwright';

/** Red, green, blue 0 to 255, alpha 0 to 1. */
export type Rgba = [number, number, number, number];

export interface Layer {
  /** What the layer is, for the report. */
  where: string;
  colour: Rgba;
  /** The colour stops of a gradient on this layer, over its colour. */
  stops: Rgba[];
  /** A picture, a video, a canvas or a drawing: nothing behind it can be judged. */
  picture: boolean;
  /** Its own opacity times that of everything around it. */
  opacity: number;
}

export interface TextSample {
  where: string;
  text: string;
  ink: Rgba;
  size: number;
  weight: number;
  opacity: number;
  /** No letter and no digit in it: a tick, a cross, an arrow. Judged as a drawing, at 3:1 (WCAG 1.4.11). */
  glyph: boolean;
  /** The element itself first, then what lies behind it, nearest first. */
  layers: Layer[];
  /** The colour of the bare canvas, where no layer is solid. */
  canvas: Rgba;
  state: 'shown' | 'hidden' | 'exempt' | 'clipped-ink';
}

export interface Verdict {
  kind: 'pass' | 'fail' | 'unjudged' | 'exempt' | 'hidden';
  ratio?: number;
  needed?: number;
  ink?: string;
  ground?: string;
  note?: string;
}

const TEXT_MIN = 4.5;
const LARGE_MIN = 3;
/** A layer this solid hides what is behind it; 8-bit alpha makes 1 an unsafe test. */
const SOLID = 0.995;
/** A gradient over a gradient multiplies the grounds; the worst of this many is enough. */
const MAX_GROUNDS = 64;

const hex = (c: Rgba): string =>
  `#${c
    .slice(0, 3)
    .map((v) => Math.round(v).toString(16).padStart(2, '0'))
    .join('')}`;

/** The WCAG relative luminance of a solid colour. */
export function luminance(c: Rgba): number {
  const [r, g, b] = c.slice(0, 3).map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** The WCAG contrast ratio of two solid colours, 1 to 21. */
export function ratioOf(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (hi + 0.05) / (lo + 0.05);
}

/** `top` with `alpha` laid over the solid colour `under`. */
export function over(top: Rgba, alpha: number, under: Rgba): Rgba {
  const a = Math.min(1, Math.max(0, alpha));
  return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1) as Rgba;
}

/** Large text and a glyph need 3:1, any other text 4.5:1 (WCAG 1.4.3 and 1.4.11). */
export function neededFor(size: number, weight: number, glyph = false): number {
  return glyph || size >= 24 || (size >= 18.66 && weight >= 700) ? LARGE_MIN : TEXT_MIN;
}

/** The solid grounds the text can sit on: one, or one per colour stop of a gradient behind it. `null` behind a picture. */
export function groundsOf(layers: Layer[], canvas: Rgba): Rgba[] | null {
  // From the element back to the first layer that hides everything behind it.
  let depth = layers.length;
  for (let i = 0; i < layers.length; i++) {
    const l = layers[i];
    const paints = l.stops.length > 0 ? l.stops : [l.colour];
    // A see-through picture still shows: only a solid colour in front of it would have ended the walk before.
    if (l.picture) return null;
    if (paints.every((p) => p[3] * l.opacity >= SOLID)) {
      depth = i + 1;
      break;
    }
  }
  let grounds: Rgba[] = [canvas];
  for (let i = depth - 1; i >= 0; i--) {
    const l = layers[i];
    const next: Rgba[] = [];
    for (const g of grounds) {
      const base = over(l.colour, l.colour[3] * l.opacity, g);
      if (l.stops.length === 0) next.push(base);
      for (const s of l.stops) next.push(over(s, s[3] * l.opacity, base));
    }
    const seen = new Set<string>();
    grounds = next.filter((g) => !seen.has(hex(g)) && seen.add(hex(g))).slice(0, MAX_GROUNDS);
  }
  return grounds;
}

/** One sample's verdict. A ratio is that of the worst ground. */
export function judge(s: TextSample): Verdict {
  if (s.state === 'hidden' || s.ink[3] * s.opacity < 0.02) return { kind: 'hidden' };
  if (s.state === 'exempt') return { kind: 'exempt' };
  if (s.state === 'clipped-ink')
    return { kind: 'unjudged', note: 'the ink is a clipped background' };
  const grounds = groundsOf(s.layers, s.canvas);
  if (grounds === null) return { kind: 'unjudged', note: 'a picture is behind the text' };
  const needed = neededFor(s.size, s.weight, s.glyph);
  let worst: Verdict = { kind: 'pass', ratio: 21, needed };
  for (const g of grounds) {
    const ink = over(s.ink, s.ink[3] * s.opacity, g);
    const ratio = ratioOf(ink, g);
    if (ratio < (worst.ratio ?? 21)) {
      const note = [
        grounds.length > 1 ? 'the worst stop of a gradient' : '',
        s.opacity < 1 ? `faded by opacity ${Math.round(s.opacity * 100) / 100}` : '',
      ]
        .filter(Boolean)
        .join(', ');
      worst = { kind: 'pass', ratio, needed, ink: hex(ink), ground: hex(g), note };
    }
  }
  // Two decimals, as the ratios are written everywhere: 4.496 is 4.50 and passes.
  const shown = Math.round((worst.ratio ?? 21) * 100) / 100;
  return { ...worst, ratio: shown, kind: shown < needed ? 'fail' : 'pass' };
}

export interface ContrastReading {
  /** One entry per kind of failing text, most frequent first. `where` names the element, `line` is the report. */
  found: { where: string; line: string }[];
  judged: number;
  unjudged: number;
  exempt: number;
  hidden: number;
}

/** Judge every sample and fold equal failures (same place, ink and ground) into one line with a count. */
export function contrastOf(samples: TextSample[]): ContrastReading {
  const reading: ContrastReading = { found: [], judged: 0, unjudged: 0, exempt: 0, hidden: 0 };
  const lines = new Map<string, { n: number; text: string; where: string }>();
  for (const s of samples) {
    const v = judge(s);
    if (v.kind === 'hidden') reading.hidden++;
    else if (v.kind === 'exempt') reading.exempt++;
    else if (v.kind === 'unjudged') reading.unjudged++;
    else reading.judged++;
    if (v.kind !== 'fail') continue;
    const line = `${v.ratio?.toFixed(2)}:1 where ${v.needed}:1 is needed, ${v.ink} on ${v.ground}, ${s.where}${v.note ? ` (${v.note})` : ''}`;
    const entry = lines.get(line) ?? { n: 0, text: s.text, where: s.where };
    entry.n++;
    lines.set(line, entry);
  }
  reading.found = [...lines.entries()]
    .sort((a, b) => b[1].n - a[1].n)
    .map(([line, { n, text, where }]) => ({
      where,
      line: `${n} text(s) at ${line}, the first "${text}"`,
    }));
  return reading;
}

/**
 * Collect the samples of the page as it stands. The page is scrolled while it reads: a layer is only found at a point
 * inside the window.
 */
export async function readTextSamples(page: Page): Promise<TextSample[]> {
  const read = await page.evaluate(() => {
    const pen = document
      .createElement('canvas')
      .getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
    const raw: {
      sample: Omit<TextSample, 'ink' | 'layers' | 'canvas'>;
      colours: string[];
      layers: { where: string; stops: number; picture: boolean; opacity: number }[];
    }[] = [];
    const taken = new Set<Element>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      const words = (node.textContent ?? '').trim();
      if (!el || !words || taken.has(el)) continue;
      if (el.closest('script, style, noscript, template, svg, select, textarea, title')) continue;
      taken.add(el);
      const style = getComputedStyle(el);
      // The element's own classes name it; without any, the nearest element above that has one does.
      let where = el.localName;
      if (el.classList.length > 0) where += `.${[...el.classList].slice(0, 2).join('.')}`;
      else {
        let named: Element | null = el.parentElement;
        while (named && named.classList.length === 0 && named !== document.body)
          named = named.parentElement;
        const parent = el.parentElement;
        if (parent && parent !== named) where = `${parent.localName} > ${where}`;
        if (named)
          where = `${named.localName}${named.classList.length > 0 ? `.${named.classList[0]}` : ''} ${where}`;
      }
      const sample = {
        where,
        text: words.slice(0, 40),
        glyph: !/[\p{L}\p{N}]/u.test(words),
        size: Number.parseFloat(style.fontSize),
        weight: Number(style.fontWeight),
        opacity: 1,
        state: 'shown' as TextSample['state'],
      };
      const label = el.closest('label');
      const disabled =
        el.closest(':disabled, [aria-disabled="true"]') !== null ||
        (label?.control as HTMLInputElement | null | undefined)?.disabled === true;
      if (disabled) sample.state = 'exempt';
      else if (!el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true }))
        sample.state = 'hidden';
      else if (style.backgroundClip.includes('text')) sample.state = 'clipped-ink';
      const range = document.createRange();
      range.selectNodeContents(node);
      let box = sample.state === 'shown' ? range.getClientRects()[0] : undefined;
      if (box && (box.width < 1 || box.height < 1)) box = undefined;
      if (box) {
        el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        box = range.getClientRects()[0];
      }
      let stack: Element[] = [];
      if (box) {
        const x = box.left + Math.min(box.width / 2, 40);
        const y = box.top + box.height / 2;
        stack = document.elementsFromPoint(x, y);
        // A point outside the window (a clipped carousel slide, a closed drawer) has no layers.
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) stack = [];
        else if (!stack.includes(el)) {
          // Text that takes no clicks is not in the list; its own ancestors stand in for it.
          stack = [];
          if (style.pointerEvents === 'none')
            for (let up: Element | null = el; up; up = up.parentElement) stack.push(up);
        } else {
          // A solid layer in front of the text covers it.
          const front = stack.slice(0, stack.indexOf(el)).filter((f) => !el.contains(f));
          if (
            front.some((f) => {
              const s = getComputedStyle(f);
              return (
                !/^(?:transparent|rgba\(.*, 0\))$/.test(s.backgroundColor) &&
                Number(s.opacity) > 0.9
              );
            })
          )
            stack = [];
          else stack = stack.slice(stack.indexOf(el));
        }
      }
      if (sample.state === 'shown' && stack.length === 0) sample.state = 'hidden';
      for (let up: Element | null = el; up; up = up.parentElement)
        sample.opacity *= Number(getComputedStyle(up).opacity);
      const colours = [style.webkitTextFillColor || style.color];
      const layers: (typeof raw)[number]['layers'] = [];
      for (const layer of sample.state === 'shown' ? stack : []) {
        const s = getComputedStyle(layer);
        let opacity = 1;
        for (let up: Element | null = layer; up; up = up.parentElement)
          opacity *= Number(getComputedStyle(up).opacity);
        const stops = s.backgroundImage.includes('gradient(')
          ? (s.backgroundImage.match(/(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/g) ??
            [])
          : [];
        colours.push(s.backgroundColor, ...stops);
        layers.push({
          where: layer.localName,
          stops: stops.length,
          picture:
            /url\(/.test(s.backgroundImage) ||
            (layer !== el &&
              (/^(?:img|picture|video|canvas|iframe|object)$/.test(layer.localName) ||
                layer instanceof SVGElement)),
          opacity,
        });
      }
      raw.push({ sample, colours, layers });
    }
    scrollTo({ top: 0, behavior: 'instant' });
    // Any colour notation becomes four numbers by painting one pixel with it.
    const numbers = new Map<string, Rgba>();
    for (const colour of new Set([...raw.flatMap((r) => r.colours), 'canvas'])) {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = '#000';
      pen.fillStyle =
        colour === 'canvas'
          ? getComputedStyle(document.documentElement).colorScheme.includes('dark') &&
            !getComputedStyle(document.documentElement).colorScheme.includes('light')
            ? '#121212'
            : '#fff'
          : colour;
      pen.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
      numbers.set(colour, [r, g, b, a / 255]);
    }
    return {
      canvas: numbers.get('canvas') as Rgba,
      raw: raw.map((r) => ({ ...r, colours: r.colours.map((c) => numbers.get(c) as Rgba) })),
    };
  });
  // The colours of a sample come in one row: its ink, then for each layer its colour and its gradient stops.
  return read.raw.map(({ sample, colours, layers }) => {
    let at = 1;
    const built: Layer[] = [];
    for (const l of layers) {
      built.push({ ...l, colour: colours[at], stops: colours.slice(at + 1, at + 1 + l.stops) });
      at += 1 + l.stops;
    }
    return { ...sample, ink: colours[0], canvas: read.canvas, layers: built };
  });
}

/** One page read in one theme. */
export interface PageContrast extends ContrastReading {
  route: string;
  theme: 'light' | 'dark';
  width: number;
  /** The page's own ground as the browser computed it, `rgb(...)`: it tells whether the theme was set. */
  sheet: string;
  /** Set when the page could not be read at all. */
  error?: string;
}

/** Stops every transition and animation at its end, so no text is caught half faded in. */
const SETTLED =
  '*,*::before,*::after{transition-duration:0s!important;transition-delay:0s!important;animation-duration:0s!important;animation-delay:0s!important}';

/**
 * Read each route in the light and then the dark theme, at each width, with `workers` pages at a time. The site picks
 * its theme from the visitor's setting or the clock, so the theme is set here: in the store its head script reads, before
 * the page loads, and on the root element for the second theme. Requests to other hosts are cut, so a video on the CDN
 * cannot hold the page and the reading does not depend on the network.
 */
export async function readContrast(
  browser: Browser,
  base: string,
  routes: { route: string; width: number }[],
  workers = 3
): Promise<PageContrast[]> {
  const queue = [...routes];
  const out: PageContrast[] = [];
  const work = async (): Promise<void> => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { route, width } = job;
      const context = await browser.newContext({
        viewport: { width, height: 900 },
        colorScheme: 'light',
        reducedMotion: 'reduce',
      });
      try {
        await context.addInitScript(() => {
          try {
            localStorage.setItem('theme', 'light');
          } catch {
            // A blocked store leaves the theme to the colour scheme, which is light here.
          }
        });
        await context.route(
          (url) => !url.href.startsWith(base),
          (request) => request.abort()
        );
        const page = await context.newPage();
        const response = await page.goto(base + route, { waitUntil: 'load', timeout: 30_000 });
        if (response?.status() !== 200) throw new Error(`HTTP ${response?.status()}`);
        await page.addStyleTag({ content: SETTLED });
        // Islands start as they come into view, so the page is walked through first.
        await page.evaluate(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += 700) {
            window.scrollTo({ top: y, behavior: 'instant' });
            await new Promise((done) => setTimeout(done, 40));
          }
        });
        await page
          .waitForFunction(() => !document.querySelector('main astro-island[ssr]'), undefined, {
            timeout: 5_000,
          })
          .catch(() => undefined);
        for (const theme of ['light', 'dark'] as const) {
          await page.evaluate((t) => {
            document.documentElement.dataset.theme = t;
          }, theme);
          await page.waitForTimeout(150);
          const sheet = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
          out.push({ route, theme, width, sheet, ...contrastOf(await readTextSamples(page)) });
        }
      } catch (e) {
        const error = (e as Error).message.split('\n')[0];
        const nothing = { found: [], judged: 0, unjudged: 0, exempt: 0, hidden: 0 };
        out.push({ route, theme: 'light', width, sheet: '', ...nothing, error });
      } finally {
        await context.close();
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, workers) }, work));
  return out;
}

/** A page with fewer judged texts than this was not read: the emptiest real page has over 70. */
const MIN_JUDGED = 20;

/**
 * What the readings fail on, one line each. `known` lists weak text that is on record, as `<theme>: <element>` or, for
 * an element without a telling name, `<route> <theme>: <element>`, each with a reason: a finding it names passes, any
 * other fails, and an entry that no reading shows any more fails as stale, so the list can only shrink. A reading that
 * did not see the page, or saw it in the wrong theme, fails too.
 */
export function contrastFindings(
  pages: PageContrast[],
  known: Readonly<Record<string, string>>
): { route: string; detail: string }[] {
  const out: { route: string; detail: string }[] = [];
  const met = new Set<string>();
  for (const p of pages) {
    const route = `${p.route} (${p.theme}, ${p.width}px)`;
    if (p.error !== undefined) {
      out.push({ route, detail: `the page could not be read: ${p.error}` });
      continue;
    }
    const [r, g, b] = (p.sheet.match(/[\d.]+/g) ?? []).map(Number);
    const light = luminance([r, g, b, 1]) > 0.5;
    if (light !== (p.theme === 'light'))
      out.push({
        route,
        detail: `the ${p.theme} theme was not set: the page's ground is ${p.sheet}`,
      });
    if (p.judged < MIN_JUDGED)
      out.push({ route, detail: `only ${p.judged} text(s) judged: was the page read?` });
    for (const f of p.found) {
      const key = [`${p.theme}: ${f.where}`, `${p.route} ${p.theme}: ${f.where}`].find(
        (k) => k in known
      );
      if (key) met.add(key);
      else out.push({ route, detail: f.line });
    }
  }
  for (const key of Object.keys(known))
    if (!met.has(key))
      out.push({
        route: '(known weak text)',
        detail: `"${key}" is listed as known and no page shows it any more: take it off the list`,
      });
  return out;
}

/** The tokens of `public/styles/main.css` that hold the brand green as ink or as a fill. */
const BRAND_GREENS =
  /--color-brand-(?:primary|secondary|dark|fill|on-dark)\s*:\s*(#[0-9a-f]{6})\b/gi;

/**
 * A stylesheet that writes a brand green as a value where a token exists. The resource pages did: `--rb-accent: #526822`
 * was right the day it was written and 2.83:1 once the bands under it went dark, because a copied value does not follow
 * the token. `tokens` is the built token sheet, the one place that may hold the values; `sheets` are the other built
 * stylesheets. Only a text colour and a custom property count: a see-through wash such as `#5268221f` is a ground of
 * its own, not the green.
 */
export function brandInkFindings(
  tokens: string,
  sheets: { name: string; css: string }[]
): string[] {
  const greens = new Set([...tokens.matchAll(BRAND_GREENS)].map((m) => m[1].toLowerCase()));
  if (greens.size === 0) return ['no brand green was found in the token sheet: was it read?'];
  const out: string[] = [];
  for (const { name, css } of sheets)
    for (const m of css.matchAll(/(?<![\w-])(color|--[\w-]+)\s*:([^;{}]*)/g))
      for (const value of m[2].match(/#[0-9a-f]{6}(?![0-9a-f])/gi) ?? [])
        if (greens.has(value.toLowerCase()))
          out.push(
            `${name} writes the brand green ${value} in \`${m[1]}\`: use the token that holds it`
          );
  return out;
}
