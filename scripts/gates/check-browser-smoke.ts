#!/usr/bin/env tsx
import { existsSync, readdirSync, readFileSync } from 'node:fs';
/**
 * Drive the BUILT site in a real browser and fail on anything a visitor would see break.
 *
 * WHY THIS EXISTS. The operator opened /ar/docs/quick-start and found a console full of
 * `jsxDEV is not a function`, no top menu, and a language switcher that did nothing.
 * Every static gate in this repo was green at the time, because not one of them loads a
 * page and looks at it. A site can satisfy 250 static checks and still ship a blank nav.
 *
 * The first three things it asserts are the three the operator actually reported, in the order
 * they were reported; the fourth is what axe found on every page family (2026-12-22):
 *   1. ZERO console errors and zero uncaught page errors.
 *   2. The primary navigation renders visible links.
 *   3. The language switcher opens AND switching actually changes locale.
 *   4. No heading without words, no skipped heading level (the footer's included), a button's
 *      name holds the words it shows, and links in running text are underlined. See
 *      `structureFindings`; it alone also reads one page of each family in `STRUCTURE_ROUTES`.
 *   5. Text is readable: 4.5:1 against its ground, 3:1 for large text, in the light and in the dark theme, on one page
 *      of each family in `CONTRAST_ROUTES`. The arithmetic and what it cannot see are in `scripts/lib/text-contrast.ts`.
 *
 * It runs against `packages/www/dist`, never a dev server. A long-lived dev server in a
 * busy tree goes stale and reports failures that do not exist in the shipped site, which
 * is exactly how this session lost twenty minutes; the build is the only honest subject.
 *
 * Usage:
 *   npx tsx scripts/gates/check-browser-smoke.ts [--selftest] [--routes a,b] [--keep]
 */
import path from 'node:path';
import process from 'node:process';
import { VIDEO_POSTERS } from '../../packages/www/src/utils/video-poster.ts';
import { posterFindings, readPosters } from '../lib/poster-check.ts';
import { serveDist } from '../lib/serve-dist.ts';
import {
  brandInkFindings,
  contrastFindings,
  contrastOf,
  type PageContrast,
  readContrast,
  readTextSamples,
} from '../lib/text-contrast.ts';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const DIST = path.join(ROOT, 'packages/www/dist');

/**
 * Routes chosen to cover the surfaces that broke: RTL docs, the nav, and a solution page.
 *
 * `/en/solutions` was one of them until that index route was deleted and its constellation
 * moved onto the homepage. `/en/solutions/instant-recovery` replaces it rather than the
 * entry simply being dropped: the six routes are meant to cover a solution DETAIL page, and
 * `/en/` already covers the constellation itself.
 */
const ROUTES = [
  '/en/',
  '/ar/docs/quick-start',
  '/en/docs/quick-start',
  '/en/solutions/instant-recovery',
  '/en/pricing',
  '/ja/',
];

/**
 * One page of each further family, for `structureFindings` only: these had a skipped level of their own (contact,
 * changelog, newsletter, roi-calculator, why-now, blog, resources) or links without an underline (blog, legal). Server-
 * rendered markup and CSS answer it, so they are read at `domcontentloaded`, without waiting for islands.
 */
const STRUCTURE_ROUTES = [
  '/en/contact',
  '/en/changelog',
  '/en/newsletter',
  '/en/roi-calculator',
  '/en/why-now',
  '/en/blog/welcome',
  '/en/resources/encryption-control-brief',
  '/en/privacy-policy',
  '/en/for-ai-agents',
];

/** Pages with tables and code blocks wider than a phone, read at that width by `scrollFocusFindings`. */
const CHEAT_SHEET = '/en/docs/rdc-cheat-sheet';
const SCROLL_ROUTES = ['/en/install', CHEAT_SHEET, '/en/docs/quick-start'];

/**
 * Every page that has a film, in English, German (long words) and Arabic (right to left): its poster's headline is
 * whole, its play button is in the middle and meets neither the headline nor the drawing (`posterFindings`,
 * `playButtonFindings`), at phone and desktop width, in both themes. A page of the list that was not built is a finding.
 */
const POSTER_LANGS = ['en', 'de', 'ar'];
const POSTER_WIDTHS = [1280, 390];
function posterRoutes(): { routes: string[]; missing: string[] } {
  const routes: string[] = [];
  const missing: string[] = [];
  for (const lang of POSTER_LANGS)
    for (const slug of Object.keys(VIDEO_POSTERS)) {
      const route = (
        slug === 'home' ? [''] : [`/solutions/${slug}`, `/industries/${slug}`, `/${slug}`]
      ).find((tail) => existsSync(path.join(DIST, lang, tail, 'index.html')));
      if (route === undefined) missing.push(`/${lang}/…/${slug}`);
      else routes.push(`/${lang}${route || '/'}`);
    }
  return { routes, missing };
}

/**
 * One page of each family, read for the contrast of its text in both themes at desktop width. axe found weak text on
 * four of them on 2026-12-22 (the cheat sheet, comments in code blocks, the resource pages, the partners button) and
 * could not judge more: text on a gradient, a single character, text behind an island. English only: a colour does
 * not change with the language, and the two other scripts are read on the pages this gate opens anyway.
 */
const CONTRAST_ROUTES = [
  '/en/',
  '/en/pricing',
  '/en/solutions/instant-recovery',
  '/en/industries',
  '/en/industries/healthcare',
  '/en/blog',
  '/en/blog/nis2-supply-chain-self-hosted',
  '/en/docs',
  '/en/docs/quick-start',
  '/en/docs/legal-iso27001',
  '/en/docs/server-reference-commands',
  CHEAT_SHEET,
  '/en/resources/encryption-control-brief',
  '/en/resources/nis2-directive-summary',
  '/en/partners',
  '/en/partners/find',
  '/en/ai',
  '/en/for-ai-agents',
  '/en/for-ceos',
  '/en/for-devops',
  '/en/company',
  '/en/contact',
  '/en/changelog',
  '/en/newsletter',
  '/en/roi-calculator',
  '/en/why-now',
  '/en/downloads',
  '/en/install',
  '/en/get-started',
  '/en/disaster-recovery',
  '/en/professional-services',
  '/en/privacy-policy',
  '/en/terms-of-service',
  '/en/legal-information',
  '/en/enterprise-license',
  '/en/service-level-agreement',
  '/ar/docs/quick-start',
  '/ja/',
];
/** The pages whose phone layout differs most, read at 390px as well. */
const CONTRAST_PHONE_ROUTES = [
  '/en/',
  '/en/pricing',
  '/en/solutions/instant-recovery',
  CHEAT_SHEET,
];

/**
 * Weak text that is on record, as `<theme>: <element>`, with the route in front where the element has no telling name. It
 * is empty since 2026-12-23, when the seven kinds the first run found were fixed, and it stays empty: weak text is fixed
 * in its colour, not listed. A finding named here would pass, and an entry no page shows any more fails as stale.
 */
const KNOWN_WEAK_TEXT: Record<string, string> = {};

/** The menu "Location and language" in the header bar (packages/www/src/components/PlaceMenu.tsx). */
const PLACE_TRIGGER = '.place-menu--bar button.place-trigger';
const LANGUAGE_FIELD = '.place-menu--bar [data-field="language"] [role="combobox"]';
const LANGUAGE_OPTION = '.place-menu--bar [data-field="language"] [role="option"]';
const OTHER_LANGUAGE = `${LANGUAGE_OPTION}[aria-selected="false"]`;

/**
 * Open the language menu and wait for its options, instead of counting once.
 *
 * RACE FIXED: the island's click handler attaches at hydration and the options render a frame after the click. Under a loaded machine (the full `ci:quick`) a single immediate `count()` read 0 while the same gate alone read 2+. Poll up to `waitMs` for at least two options; if fewer than two appear (none, or one), click once more (a click that landed before hydration is inert) and poll again, so the worst case is two polls, about `2 * waitMs`. The retry click toggles a menu that did open but rendered slowly back closed, so the larger of the two counts is returned: a menu that really has fewer than two options still returns that count, after the bounded wait, so the finding is kept.
 */
async function openLangMenu(
  page: import('playwright').Page,
  waitMs = 5_000,
  triggerSel = '.language-trigger-icon',
  optionSel = '.language-option',
  /** The field in the opened panel that holds the options; none when the trigger opens them itself. */
  fieldSel?: string
): Promise<number> {
  const count = () => page.locator(optionSel).count();
  const poll = async (): Promise<number> => {
    const deadline = Date.now() + waitMs;
    let n = await count();
    while (n < 2 && Date.now() < deadline) {
      await page.waitForTimeout(100);
      n = await count();
    }
    return n;
  };
  const open = async () => {
    await page.locator(triggerSel).first().click();
    // A panel that did not open has no field: the options are then missing below, and reported.
    if (fieldSel)
      await page
        .locator(fieldSel)
        .first()
        .click({ timeout: waitMs })
        .catch(() => {});
  };
  await open();
  let n = await poll();
  if (n < 2) {
    await open();
    n = Math.max(n, await poll());
  }
  return n;
}

/**
 * Six axe rules, checked without axe (it is installed for the account e2e tests only): `empty-heading`,
 * `heading-order` over the headings a screen reader meets, `label-content-name-mismatch` for the language button
 * and the two docs buttons (upper and lower case are one word to axe, so they are here), `link-in-text-block` as "a link
 * that looks like the words around it is underlined in an article or legal text", with or without a class, `label` for sliders, and
 * `landmark-unique` for sections. One line per problem.
 */
async function structureFindings(page: import('playwright').Page): Promise<string[]> {
  const { headings, buttons, links, sliders, sections } = await page.evaluate(() => ({
    headings: [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')]
      .filter(
        (h) => h.checkVisibility({ visibilityProperty: true }) && !h.closest('[aria-hidden="true"]')
      )
      .map((h) => ({
        level: Number(h.localName[1]),
        text: (h.getAttribute('aria-label') ?? h.textContent ?? '').trim(),
        hasImage: h.querySelector('img[alt]:not([alt=""]), svg[aria-label]') !== null,
        where: h.id ? `#${h.id}` : `${h.localName}.${h.className}`,
      })),
    // A language button also shows a flag, which is no word: its text is the name beside it.
    buttons: [
      ...document.querySelectorAll('.language-trigger, .docs-search-trigger, .docs-copy-page-md'),
    ].map((b) => ({
      name: b.getAttribute('aria-label'),
      shown: ((b.querySelector('.language-name') ?? b).textContent ?? '').trim(),
    })),
    links: [
      ...document.querySelectorAll(
        ':is(.article-content, .legal-body) :is(p, li, td) a[href]:not(.legal-related-links a)'
      ),
    ]
      .filter((a) => {
        // A button or a pill has a box of its own, which sets it apart without a line.
        const s = getComputedStyle(a);
        const plain =
          s.display === 'inline' &&
          s.backgroundColor === 'rgba(0, 0, 0, 0)' &&
          s.borderStyle === 'none';
        return plain && (a.textContent ?? '').trim() !== '';
      })
      .map((a) => ({
        text: (a.textContent ?? '').trim(),
        underlined: getComputedStyle(a).textDecorationLine.includes('underline'),
      })),
    sliders: [...document.querySelectorAll<HTMLInputElement>('input[type="range"]')]
      .filter(
        (i) => !i.labels?.length && !i.ariaLabel && !i.getAttribute('aria-labelledby') && !i.title
      )
      .map((i) => i.id || i.name || `${i.min} to ${i.max}`),
    sections: [...document.querySelectorAll('section[aria-label], section[aria-labelledby]')]
      .filter((e) => e.checkVisibility({ visibilityProperty: true }))
      .map((e) => {
        const by = document.getElementById(e.getAttribute('aria-labelledby') ?? '');
        return (by?.textContent ?? e.getAttribute('aria-label') ?? '').trim();
      }),
  }));
  const out: string[] = [];
  headings.forEach((h, i) => {
    if (!h.text && !h.hasImage) out.push(`heading without words: ${h.where}`);
    const before = headings[i - 1];
    if (before && h.level > before.level + 1)
      out.push(`heading level skipped: h${before.level} then h${h.level} (${h.where})`);
  });
  for (const b of buttons)
    if (b.name !== null && !b.name.toLowerCase().includes(b.shown.toLowerCase()))
      out.push(`a button shows "${b.shown}" but is named "${b.name}"`);
  for (const s of sliders) out.push(`a slider without a name: ${s}`);
  for (const name of new Set(sections.filter((n, i) => n && sections.indexOf(n) !== i)))
    out.push(`more than one section is named "${name}"`);
  const bare = links.filter((l) => !l.underlined);
  if (bare.length > 0)
    out.push(`${bare.length} link(s) in running text not underlined, the first "${bare[0].text}"`);
  return out;
}

/**
 * The tables and code blocks a keyboard cannot scroll, or stops at for nothing (public/scripts/scroll-focus.js). The
 * script answers fonts and layout, so the page is asked until it is sound or `waitMs` is over. `seen` counts the
 * blocks that do scroll: none at all on a phone means the page was not read.
 */
async function scrollFocusFindings(
  page: import('playwright').Page,
  waitMs = 5_000
): Promise<{ found: string[]; seen: number }> {
  const read = async () => {
    const blocks = await page.evaluate(() =>
      // The script's own choice of blocks: a box with a role of its author's looks after itself.
      [
        ...document.querySelectorAll<HTMLElement>(
          'main :is(pre, table, div:is(:not([role]), [data-scroll-focus]):has(> table))'
        ),
      ].map((b) => ({
        what: `${b.localName} "${(b.textContent ?? '').trim().slice(0, 30)}"`,
        scrolls:
          b.scrollWidth > b.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(b).overflowX),
        stop: b.tabIndex >= 0,
        // A tab stop the script or the highlighter made, not one an author set.
        made: b.matches('pre.astro-code, [data-scroll-focus]'),
        named:
          Boolean(b.getAttribute('aria-label') ?? b.getAttribute('aria-labelledby')) ||
          b.querySelector(':scope > caption') !== null,
      }))
    );
    const found = blocks.flatMap((b) => {
      if (b.scrolls && !b.stop) return [`scrolls but is no tab stop: ${b.what}`];
      if (b.scrolls && !b.named) return [`a tab stop without a name: ${b.what}`];
      return !b.scrolls && b.stop && b.made ? [`fits but is a tab stop: ${b.what}`] : [];
    });
    return { found, seen: blocks.filter((b) => b.scrolls).length };
  };
  const deadline = Date.now() + waitMs;
  let result = await read();
  while ((result.found.length > 0 || result.seen === 0) && Date.now() < deadline) {
    await page.waitForTimeout(200);
    result = await read();
  }
  return result;
}

/** The relative luminance (WCAG) of a computed `rgb(...)` colour. */
function luminance(color: string): number {
  const [r, g, b] = (color.match(/[\d.]+/g) ?? []).map((n) => {
    const c = Number(n) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/**
 * The cheat sheet's cards stay light in the dark theme, where the article's own rules once left their table heads dark on
 * black and the header's link unreadable. `seen` counts what was read: nothing means the page was not the cheat sheet.
 */
async function cheatSheetFindings(
  page: import('playwright').Page
): Promise<{ found: string[]; seen: number }> {
  await page.evaluate(() => {
    document.documentElement.dataset.theme = 'dark';
  });
  await page.waitForTimeout(400);
  const read = await page.evaluate(() => ({
    heads: [...document.querySelectorAll('.cs-cards th')].map((th) => ({
      text: (th.textContent ?? '').trim(),
      ink: getComputedStyle(th).color,
      // A head without a background of its own shows the first one behind it, white where there is none at all.
      grounds: [...document.querySelectorAll('*')]
        .filter((e) => e.contains(th))
        .reverse()
        .map((e) => getComputedStyle(e).backgroundColor),
    })),
    links: [...document.querySelectorAll('.cs-cards section:first-child p a')].map((a) => ({
      text: (a.textContent ?? '').trim(),
      same: getComputedStyle(a).color === getComputedStyle(a.closest('p') ?? a).color,
    })),
  }));
  const { links } = read;
  const heads = read.heads.map(({ text, ink, grounds }) => {
    const ground =
      grounds.find((c) => !/^(?:transparent|rgba\(.*, 0\))$/.test(c)) ?? 'rgb(255, 255, 255)';
    const [a, b] = [luminance(ink), luminance(ground)];
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    return { text, ratio: Math.round(ratio * 100) / 100 };
  });
  const dark = heads.filter((h) => !(h.ratio >= 4.5));
  const found = links
    .filter((l) => !l.same)
    .map((l) => `the header's link "${l.text}" is not in the text's colour`);
  if (dark.length > 0)
    found.push(`${dark.length} table head(s) under 4.5:1, "${dark[0].text}" has ${dark[0].ratio}`);
  return { found, seen: Math.min(heads.length, links.length) };
}

/**
 * The test markers the built site selects by and never writes. The build drops the markers nothing reads
 * (packages/www/src/plugins/vite-strip-test-ids.ts); once it dropped one a script did read, and the passkey demo's pointer
 * lost its button without an error. `texts` are the built scripts, stylesheets and pages. A marker put together at run
 * time cannot be judged, so it is reported too.
 */
function markerFindings(texts: string[]): { found: string[]; seen: number } {
  const read = new Set<string>();
  const written = new Set<string>();
  for (const text of texts) {
    for (const m of text.matchAll(/\[data-testid(\^?)=\\?["'`]?([^\]"'`\\]+)/g))
      read.add(m[2] + m[1]);
    // In markup, as a property of an element, or handed to a component that writes it.
    for (const m of text.matchAll(
      /(?<!\[)(?:data-testid["'`]?|\btestId)\s*[:=]\s*\\?["'`]([\w-]+)/g
    ))
      written.add(m[1]);
  }
  const isWritten = (id: string) =>
    id.endsWith('^') ? [...written].some((w) => w.startsWith(id.slice(0, -1))) : written.has(id);
  const found = [...read]
    .filter((id) => !isWritten(id))
    .map((id) => `the site looks for the marker "${id}", which nothing on it carries`);
  return { found, seen: read.size };
}

/** The built scripts and stylesheets, and the English pages. */
function builtTexts(): string[] {
  const under = (folder: string, name: RegExp) =>
    readdirSync(path.join(DIST, folder), { recursive: true, encoding: 'utf8' })
      .filter((file) => name.test(file))
      .map((file) => readFileSync(path.join(DIST, folder, file), 'utf8'));
  const code = ['assets', 'scripts', 'styles'].flatMap((folder) =>
    under(folder, /\.(?:m?js|css)$/)
  );
  const pages = under('en', /\.html$/);
  if (code.length === 0 || pages.length === 0) {
    throw new Error(
      `VACUOUS: ${DIST} holds ${code.length} script(s) and stylesheet(s) and ${pages.length} English page(s), so nothing would be read. Build the site first: npm run build -w @rediacc/www`
    );
  }
  return [...code, ...pages];
}

/**
 * The poster's play button: in the middle of the picture (operator decision 2026-12-23), on top there, big enough for a
 * finger (44 px), and named. Geometry and the name only, so no video or poster file has to load.
 */
async function playButtonFindings(page: import('playwright').Page): Promise<string[]> {
  const state = await page.evaluate(() => {
    const mount = document.querySelector('.video-player-mount');
    const button = mount?.querySelector('.video-poster-play');
    if (!mount || !button) return null;
    mount.scrollIntoView({ block: 'center', behavior: 'instant' });
    const m = mount.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    const x = m.x + m.width / 2;
    const y = m.y + m.height / 2;
    return {
      dx: b.x + b.width / 2 - x,
      dy: b.y + b.height / 2 - y,
      size: Math.min(b.width, b.height),
      onTop: button.contains(document.elementFromPoint(x, y)),
      name: (button.getAttribute('aria-label') ?? button.textContent ?? '').trim(),
    };
  });
  if (!state) return ['no poster with a play button'];
  const out: string[] = [];
  if (Math.abs(state.dx) > 1 || Math.abs(state.dy) > 1)
    out.push(
      `the play button is off the middle by ${state.dx.toFixed(0)} x ${state.dy.toFixed(0)} px`
    );
  else if (!state.onTop) out.push('something covers the play button');
  if (state.size < 44) out.push(`the play button is ${state.size.toFixed(0)} px, under 44`);
  if (!state.name) out.push('the play button has no name');
  return out;
}

interface Finding {
  route: string;
  kind: string;
  detail: string;
}

/**
 * A 404 for media this repo DELIBERATELY does not check out.
 *
 * `packages/www/public/assets/{videos,tutorials}` is gitignored and lives in Cloudflare R2
 * (see the media section of CLAUDE.md). The URL builders resolve LOCAL FIRST
 * (`packages/www/src/utils/media-url.ts`): a build with no local media emits CDN URLs, so
 * a same-origin 404 under these roots can only come from a developer checkout holding a
 * partial local render (a poster without its mp4, say) -- never from production, which
 * has no local files at all and therefore never emits these paths.
 *
 * So this is a scope correction, not a suppression: the gate asserts "things a visitor
 * sees", and asserting on a path that only exists in a media-less build asserts something
 * that never happens in production. NARROW ON PURPOSE: only a 404, and only under those two
 * roots. Any other console error, and any other 404, still fails. The selftest below plants
 * a non-media 404 to prove that is true.
 *
 * The same holds for the two endpoints a static `dist/` server cannot answer: the www Worker's
 * `/api/geo` (the menu "Location and language" reads the visitor's country from it) and
 * the account server's `/account/api/` (the pricing calculator estimates on load). Both exist
 * only at the edge, in front of the same pages, so a 404 for them here says nothing about
 * what a visitor sees.
 */
const ABSENT_BY_DESIGN = /\/assets\/(videos|tutorials)\/|\/api\/geo$|\/account\/api\//;

/** The console text Chromium emits for a failed subresource. It carries no URL. */
const GENERIC_RESOURCE_ERROR = /Failed to load resource/i;

/** Is this 404 URL one of the media roots the repo deliberately does not check out? */
export function isAbsentByDesign(url: string): boolean {
  return ABSENT_BY_DESIGN.test(url);
}

async function main(): Promise<void> {
  const selftest = process.argv.includes('--selftest');
  const argRoutes = process.argv.indexOf('--routes');
  const routes = argRoutes > -1 ? process.argv[argRoutes + 1].split(',') : ROUTES;

  if (!existsSync(DIST)) {
    console.error(
      `✗ ${path.relative(ROOT, DIST)} does not exist. Build first: npm run build -w @rediacc/www`
    );
    process.exit(1);
  }

  const { chromium } = await import('playwright');
  // A missing browser binary must be a LOUD failure, never a crash that reads as flake.
  try {
    const probe = await chromium.launch();
    await probe.close();
  } catch (e) {
    console.error('✗ Chromium is not installed, so this gate cannot run and its silence');
    console.error('  would be indistinguishable from a pass. Install it:');
    console.error('    npx playwright install --with-deps chromium');
    console.error(`  underlying: ${(e as Error).message.split('\n')[0]}`);
    process.exit(1);
  }
  const { port, close } = await serveDist(DIST);
  const base = `http://127.0.0.1:${port}`;
  const browser = await chromium.launch();
  const findings: Finding[] = [];
  // Routes that could not reach network quiet and were checked after `domcontentloaded` instead. NAME THE REAL FALLBACK: this comment and the message below both said `load` until a review caught it -- `load` was the FIRST fallback tried and it hangs the same way networkidle does (see the comment on the goto call), so the chain moved to `domcontentloaded` without this line being
  // updated. A message that names the wrong wait is worse than a vague one: it sends the next reader to the wrong place in the fallback chain when this ever needs touching again.
  const degraded: string[] = [];
  let checked = 0;
  let structureChecked = 0;
  let contrast: PageContrast[] = [];
  let posters = 0;

  try {
    for (const route of routes) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      const errs: string[] = [];
      // Playwright's console text for a failed subresource is the bare "Failed to load resource: the server responded with a status of 404 (Not Found)"
      // with NO URL in it, so the URL has to come from the response stream instead. A
      // first attempt filtered on the console text and could never have matched anything;
      // it was caught by probing the real string rather than assuming its shape.
      const notFound: string[] = [];
      page.on('response', (r: { status: () => number; url: () => string }) => {
        if (r.status() === 404) notFound.push(r.url());
      });
      page.on('console', (m: { type: () => string; text: () => string }) => {
        if (m.type() === 'error') errs.push(m.text());
      });
      page.on('pageerror', (e: Error) => errs.push(`${e.name}: ${e.message}`));

      // `networkidle` IS THE RIGHT WAIT AND THE WRONG FAILURE. Islands have to hydrate before the assertions below mean anything, so waiting for quiet is correct. But a
      // page carrying `<video preload="metadata">` pointed at media.rediacc.com issues a
      // request that never completes in a sandboxed container, and then the gate reports `page.goto: Timeout 45000ms exceeded` -- a crash, on the FIRST route, with none of its three real assertions ever run. That happened on 2026-08-24 while the same job had passed on the previous commit with identical page code.
      //
      // So: try for quiet, and on timeout fall back to `load` and keep going. A hanging third-party request can no longer mask the checks; a broken island still fails them. The fallback is COUNTED and printed, because a gate that silently lowers its own bar is worse than one that fails.
      let resp = null;
      try {
        resp = await page.goto(base + route, { waitUntil: 'networkidle', timeout: 30_000 });
      } catch {
        // `load` WAS THE FIRST FALLBACK AND IT HANGS THE SAME WAY, which the run on 4dcd676b proved: `page.goto: Timeout 30000ms exceeded ... waiting until "load"`. `load` waits for subresources too, and the request that never finishes is a subresource. `domcontentloaded` fires when the HTML is parsed and is the only one of the three that a hanging media request cannot hold up.
        degraded.push(route);
        try {
          resp = await page.goto(base + route, {
            waitUntil: 'domcontentloaded',
            timeout: 30_000,
          });
          // The beat islands would have had under networkidle. They hydrate from module scripts, so this is what stands in for the quiet that never came.
          await page.waitForTimeout(3_000);
        } catch (e) {
          // THIRD FAILURE IS A FINDING, NOT A CRASH. A gate that dies reports nothing about the other five routes; a gate that records "this route would not load" still checks them and still fails. That distinction cost two CI rounds.
          findings.push({
            route,
            kind: 'nav-timeout',
            detail: `could not load under networkidle, then domcontentloaded: ${(e as Error).message.split('\n')[0]}`,
          });
          await page.close();
          continue;
        }
      }
      if (!resp || resp.status() !== 200) {
        findings.push({
          route,
          kind: 'status',
          detail: `HTTP ${resp ? resp.status() : 'no response'}`,
        });
        await page.close();
        continue;
      }
      checked++;

      // Drop the generic resource-load error ONLY when every 404 this page produced was media the repo deliberately does not check out. If even one 404 is something else, the error stands, so a genuinely broken asset still fails.
      const mediaOnly404s = notFound.length > 0 && notFound.every(isAbsentByDesign);
      for (const e of errs) {
        if (mediaOnly404s && GENERIC_RESOURCE_ERROR.test(e)) continue;
        findings.push({ route, kind: 'console', detail: e.slice(0, 160) });
      }

      const navLinks = await page.evaluate(
        () => document.querySelectorAll('header a, nav a').length
      );
      if (navLinks < 5)
        findings.push({ route, kind: 'nav', detail: `only ${navLinks} nav link(s) rendered` });

      for (const detail of await structureFindings(page))
        findings.push({ route, kind: 'a11y', detail });

      // The language switcher is an island: if it fails to hydrate, the trigger is inert and the visitor is stranded in one locale. Assert the whole path, not its markup.
      const hasTrigger = await page.locator(PLACE_TRIGGER).count();
      if (hasTrigger > 0) {
        const opts = await openLangMenu(
          page,
          5_000,
          PLACE_TRIGGER,
          LANGUAGE_OPTION,
          LANGUAGE_FIELD
        );
        if (opts < 2) {
          findings.push({
            route,
            kind: 'lang-menu',
            detail: `trigger opened but ${opts} option(s)`,
          });
        } else {
          const before = page.url();
          await page.locator(OTHER_LANGUAGE).first().click();
          await page.waitForTimeout(1200);
          if (page.url() === before) {
            findings.push({
              route,
              kind: 'lang-switch',
              detail: 'clicking a locale did not navigate',
            });
          }
        }
      } else {
        findings.push({ route, kind: 'lang-trigger', detail: 'no language trigger on the page' });
      }
      await page.close();
    }

    for (const route of argRoutes > -1 ? [] : STRUCTURE_ROUTES) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
      try {
        const resp = await page.goto(base + route, {
          waitUntil: 'domcontentloaded',
          timeout: 30_000,
        });
        if (resp?.status() === 200) {
          for (const detail of await structureFindings(page))
            findings.push({ route, kind: 'a11y', detail });
          structureChecked++;
        } else findings.push({ route, kind: 'status', detail: `HTTP ${resp?.status()}` });
      } catch (e) {
        findings.push({
          route,
          kind: 'nav-timeout',
          detail: (e as Error).message.split('\n')[0],
        });
      }
      await page.close();
    }

    for (const route of argRoutes > -1 ? [] : SCROLL_ROUTES) {
      const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
      try {
        await page.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 30_000 });
        // Islands start as they come into view and may swap their blocks then, so the page is walked through first.
        await page.evaluate(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += 700) {
            window.scrollTo({ top: y, behavior: 'instant' });
            await new Promise((done) => setTimeout(done, 60));
          }
        });
        await page
          .waitForFunction(() => !document.querySelector('main astro-island[ssr]'), undefined, {
            timeout: 10_000,
          })
          .catch(() => undefined);
        const { found, seen } = await scrollFocusFindings(page);
        if (seen === 0) found.push('no table or code block scrolls here at 390px: was it read?');
        if (route === CHEAT_SHEET) {
          const sheet = await cheatSheetFindings(page);
          if (sheet.seen === 0) found.push('no table head or header link of the cheat sheet read');
          found.push(...sheet.found);
        }
        for (const detail of found) findings.push({ route, kind: 'a11y', detail });
        structureChecked++;
      } catch (e) {
        findings.push({
          route,
          kind: 'nav-timeout',
          detail: (e as Error).message.split('\n')[0],
        });
      }
      await page.close();
    }

    if (argRoutes === -1) {
      contrast = await readContrast(browser, base, [
        ...CONTRAST_ROUTES.map((route) => ({ route, width: 1280 })),
        ...CONTRAST_PHONE_ROUTES.map((route) => ({ route, width: 390 })),
      ]);
      for (const { route, detail } of contrastFindings(contrast, KNOWN_WEAK_TEXT))
        findings.push({ route, kind: 'contrast', detail });
    }

    if (argRoutes === -1) {
      const sheets = readdirSync(path.join(DIST, 'assets'), { recursive: true, encoding: 'utf8' })
        .filter((file) => file.endsWith('.css'))
        .map((name) => ({ name, css: readFileSync(path.join(DIST, 'assets', name), 'utf8') }));
      const tokens = readFileSync(path.join(DIST, 'styles/main.css'), 'utf8');
      if (sheets.length === 0)
        findings.push({
          route: '(all stylesheets)',
          kind: 'contrast',
          detail: 'no built stylesheet was found: was it read?',
        });
      for (const detail of brandInkFindings(tokens, sheets))
        findings.push({ route: '(all stylesheets)', kind: 'contrast', detail });
    }

    if (argRoutes === -1) {
      const markers = markerFindings(builtTexts());
      if (markers.seen === 0) markers.found.push('no marker is selected anywhere: was it read?');
      for (const detail of markers.found)
        findings.push({ route: '(all scripts and styles)', kind: 'marker', detail });
    }

    if (argRoutes === -1) {
      const { routes: posterPages, missing } = posterRoutes();
      for (const route of missing)
        findings.push({ route, kind: 'poster', detail: 'the page with this film was not built' });
      for (const p of await readPosters(
        browser,
        base,
        posterPages,
        POSTER_WIDTHS,
        playButtonFindings
      ))
        for (const detail of p.found)
          findings.push({ route: p.route, kind: `poster-${p.width}px-${p.theme}`, detail });
      posters = posterPages.length;
    }

    if (selftest) {
      const scopeOk =
        isAbsentByDesign('http://x/api/geo') &&
        isAbsentByDesign('http://x/account/api/v1/pricing/estimate') &&
        !isAbsentByDesign('http://x/assets/app.js') &&
        !isAbsentByDesign('http://x/api/geo/other.js');
      console.log(
        `  ${scopeOk ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  CONTROL: only edge-only endpoints and absent media are excused, an ordinary asset 404 is not`
      );
      if (!scopeOk) {
        await browser.close();
        await close();
        process.exit(1);
      }
      // CONTROLS for the language-menu wait. (a) options that render 700ms after the click must be SEEN; (b) a menu that truly has no options must still be REPORTED as fewer than two.
      const late = await browser.newPage();
      await late.setContent(
        `<button class="language-trigger-icon" onclick="setTimeout(()=>{document.body.insertAdjacentHTML('beforeend','<a class=language-option>a</a><a class=language-option>b</a>')},700)">x</button>`
      );
      const lateN = await openLangMenu(late, 3_000);
      await late.close();
      const empty = await browser.newPage();
      await empty.setContent('<button class="language-trigger-icon">x</button>');
      const emptyN = await openLangMenu(empty, 600);
      await empty.close();
      const lateOk = lateN >= 2;
      const emptyOk = emptyN < 2;
      // (c) a first click that lands before hydration is inert: the handler only acts once `ready` flips at 300ms, so only the retry click can open the menu.
      const inert = await browser.newPage();
      await inert.setContent(
        `<button class="language-trigger-icon" id="t">x</button><script>let ready=false;setTimeout(()=>{ready=true},300);document.getElementById('t').onclick=()=>{if(ready)document.body.insertAdjacentHTML('beforeend','<a class=language-option>a</a><a class=language-option>b</a>')}</script>`
      );
      const retryN = await openLangMenu(inert, 600);
      await inert.close();
      const retryOk = retryN >= 2;
      console.log(
        `  ${lateOk ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  CONTROL: late-rendering lang options are waited for (${lateN})`
      );
      console.log(
        `  ${emptyOk ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  CONTROL: an empty lang menu is still reported (${emptyN})`
      );
      console.log(
        `  ${retryOk ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  CONTROL: a click lost before hydration is retried (${retryN})`
      );
      if (!lateOk || !emptyOk || !retryOk) {
        await browser.close();
        await close();
        process.exit(1);
      }

      // CONTROLS for the headings and the language button: each fault is reported once, and a page with none, or with the fault hidden, reports nothing.
      const faults = await browser.newPage();
      const lines = async (body: string) => {
        await faults.setContent(body);
        return structureFindings(faults);
      };
      const button = (name: string) =>
        `<button class="language-trigger" aria-label="${name}"><span class="language-name">Deutsch</span></button>`;
      const article = (html: string) =>
        `<style>a{text-decoration:none}</style><div class="article-content">${html}</div>`;
      const a11yCases: [string, string[], number][] = [
        ['an empty heading', await lines('<h1>a</h1><h2 class="x"></h2>'), 1],
        ['a skipped level', await lines('<h1>a</h1><h2>b</h2><h4 id="f">c</h4>'), 1],
        ['a button named without its language', await lines(button('Sprache auswählen')), 1],
        ['a slider without a name', await lines('<input type="range" id="s">'), 1],
        [
          'two sections of one name',
          await lines('<section aria-label="A">a</section><section aria-label="A">b</section>'),
          1,
        ],
        [
          'a docs button named without its words',
          await lines('<button class="docs-search-trigger" aria-label="Find">Search docs</button>'),
          1,
        ],
        [
          'a bare link in running text',
          await lines(article('<p>see <a href="/x">this</a></p>')),
          1,
        ],
        [
          'a bare link with a class in running text',
          await lines(article('<p>see <a class="note" href="/x">this</a></p>')),
          1,
        ],
        [
          'nothing for a name in other letters',
          await lines(
            '<button class="docs-search-trigger" aria-label="search DOCS">Search docs</button>'
          ),
          0,
        ],
        [
          'nothing on a sound page',
          await lines(
            `<h1>a</h1><h2>b</h2><h3>c</h3><h2>d</h2><h5 hidden></h5>${button('Sprache auswählen: Deutsch')}<button class="docs-copy-page-md" title="Copy the page">Copy</button>${article('<h2><a href="/x">x</a></h2><p><a href="/x" style="text-decoration:underline">this</a> <a class="btn" href="/x" style="display:inline-block">b</a></p>')}`
          ),
          0,
        ],
      ];
      const markers = (...texts: string[]) => markerFindings(texts).found;
      const poster = async (style: string) => {
        await faults.setContent(
          `<div class="video-player-mount" style="position:relative;width:300px;height:160px"><button class="video-poster-play" style="position:absolute;box-sizing:border-box;padding:0;overflow:hidden;${style}">Watch</button></div>`
        );
        return playButtonFindings(faults);
      };
      const middle = 'top:50%;left:50%;translate:-50% -50%;';
      a11yCases.push(
        ['a play button in a corner', await poster('top:12px;left:12px;width:48px;height:48px'), 1],
        ['a play button too small to touch', await poster(`${middle}width:30px;height:30px`), 1],
        ['nothing for one in the middle', await poster(`${middle}width:48px;height:48px`), 0]
      );
      // CONTROLS for the poster: a 300 x 200 box with the three rows of the real one, and one fault at a time.
      const posterBox = (parts: {
        head?: string;
        headStyle?: string;
        artStyle?: string;
        art?: string;
        box?: string;
        play?: string;
        labelStyle?: string;
      }) =>
        faults
          .setContent(
            `<div class="video-player-mount" data-click-to-load style="position:relative;width:300px;height:200px"><div class="video-poster-preview" style="position:absolute;inset:0;display:grid;grid-template-rows:1fr 76px 1fr;${parts.box ?? ''}"><p class="video-poster-head" style="margin:0;font:700 18px/1.2 sans-serif;overflow:hidden;align-self:start;${parts.headStyle ?? ''}">${parts.head ?? 'A short headline'}</p><div class="video-poster-art" style="grid-row:3;min-height:0;${parts.artStyle ?? ''}">${parts.art ?? '<svg viewBox="0 0 100 20" style="display:block;width:100%;height:100%"><rect width="100" height="20"/></svg>'}</div></div><button class="video-poster-play" style="position:absolute;${middle}display:flex;align-items:center;gap:8px;padding:0 12px 0 0;border:0;${parts.play ?? ''}"><span class="video-poster-play-disc" style="display:block;width:48px;height:48px"></span><span class="video-poster-play-label" style="${parts.labelStyle ?? ''}">Watch the video</span></button></div>`
          )
          .then(() => posterFindings(faults));
      const long =
        'A headline that goes on and on and on, far longer than its three lines can hold';
      a11yCases.push(
        ['nothing for a sound poster', await posterBox({}), 0],
        [
          'a headline cut by its box',
          await posterBox({ head: long.repeat(3), headStyle: 'max-height:40px;' }),
          1,
        ],
        [
          'a headline that runs under the play button',
          await posterBox({ headStyle: 'position:relative;top:60px;' }),
          1,
        ],
        [
          'a drawing that rises under the play button',
          await posterBox({ artStyle: 'margin-top:-40px;' }),
          1,
        ],
        ['a poster without a drawing', await posterBox({ art: '' }), 1],
        ['a poster without a headline', await posterBox({ head: ' ' }), 1],
        ['a headline too small for a phone', await posterBox({ headStyle: 'font-size:12px;' }), 1],
        ['a poster turned by a filter', await posterBox({ box: 'filter:invert(1);' }), 1],
        [
          'a play button that hides its words',
          await posterBox({
            labelStyle:
              'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);',
          }),
          1,
        ],
        ['a play button wider than the poster', await posterBox({ play: 'width:320px;' }), 1]
      );
      await faults.setContent('<p>no film here</p>');
      a11yCases.push(['a page without its poster', await posterFindings(faults), 1]);
      a11yCases.push(
        [
          'a marker a script looks for and nothing carries',
          markers('q(`[data-testid="submit"]`)', '{"data-testid":`other`}'),
          1,
        ],
        [
          'a marker put together at run time',
          markers('q(`[data-testid="${e}"]`)', '{"data-testid":`e`}'),
          1,
        ],
        [
          'nothing for markers written in a script, in markup or through a component',
          markers(
            '[data-testid=a] p{} [data-testid^="b-"]{} q("[data-testid=\\"c\\"]")',
            '{"data-testid":`a`}',
            '<g data-testid="b-1">',
            'f(X,{testId:`c`})'
          ),
          0,
        ]
      );
      const scrolling = async (html: string) => {
        await faults.setContent(`<main>${html}</main>`);
        return (await scrollFocusFindings(faults, 0)).found;
      };
      const blocks = (attributes: string) =>
        scrolling(
          `<pre ${attributes} style="overflow-x:auto;width:90px">${'wide '.repeat(30)}</pre><pre>fits</pre>`
        );
      a11yCases.push(
        ['a scrolling block the keyboard cannot reach', await blocks(''), 1],
        ['a scrolling block without a name', await blocks('tabindex="0"'), 1],
        [
          'a scrolling box around a table',
          await scrolling(
            '<div style="overflow-x:auto;width:50px"><table><tr><td><p style="width:200px">a</p></td></tr></table></div>'
          ),
          1,
        ],
        ['nothing for a named one', await blocks('tabindex="0" aria-label="Install"'), 0]
      );
      a11yCases.push([
        'a tab stop on a block that fits',
        await scrolling('<pre class="astro-code" tabindex="0">fits</pre>'),
        1,
      ]);
      a11yCases.push(
        [
          'nothing for a tab stop its author set',
          await scrolling('<pre tabindex="0">fits</pre>'),
          0,
        ],
        [
          'nothing for a box with a role of its own',
          await scrolling(
            '<div role="region" style="overflow-x:auto;width:50px"><table><tr><td><p style="width:200px">a</p></td></tr></table></div>'
          ),
          0,
        ]
      );
      // The real script, on a wide and then a narrow content: what the author wrote is there before, during and after.
      const kept = async (attributes: string) => {
        await faults.setContent(
          `<main><h2>Above</h2><pre ${attributes} style="overflow-x:auto;width:90px">${'wide '.repeat(30)}</pre></main>`
        );
        const state = () =>
          faults.evaluate(() => {
            const pre = document.querySelector('pre') as HTMLElement;
            return ['tabindex', 'role', 'aria-label'].map((n) => pre.getAttribute(n)).join('|');
          });
        await faults.addScriptTag({ path: path.join(DIST, 'scripts/scroll-focus.js') });
        await faults.evaluate(() => document.dispatchEvent(new Event('DOMContentLoaded')));
        const wide = await state();
        await faults.evaluate(() => {
          const pre = document.querySelector('pre') as HTMLElement;
          pre.textContent = 'fits';
          pre.style.width = '300px';
        });
        await faults.waitForTimeout(200);
        return `${wide} > ${await state()}`;
      };
      for (const [what, attributes, expected] of [
        ['a block without attributes gets three and loses them', '', '0|group|Above > ||'],
        [
          "the author's own name, role and tab stop stay",
          'tabindex="0" role="figure" aria-label="Prices"',
          '0|figure|Prices > 0|figure|Prices',
        ],
        [
          "the highlighter's tab stop goes where the block fits",
          'class="astro-code" tabindex="0"',
          '0|group|Above > ||',
        ],
      ]) {
        const got = await kept(attributes);
        a11yCases.push([what, got === expected ? [] : [got], 0]);
      }
      const sheet = async (head: string, link: string, card = 'transparent') => {
        await faults.setContent(
          `<div class="cs-cards" style="background:${card}"><section><p style="color:rgb(186, 230, 253)">see <a href="/x" style="color:${link}">b</a></p></section><table><tr><th style="color:rgb(26, 26, 46);background:${head}">Command</th></tr></table></div>`
        );
        return (await cheatSheetFindings(faults)).found;
      };
      a11yCases.push(
        ['a dark cheat sheet head and link', await sheet('rgb(20, 20, 20)', 'rgb(80, 100, 40)'), 2],
        ['nothing on a readable cheat sheet', await sheet('rgb(248, 250, 252)', 'inherit'), 0],
        ['nothing for a head on a light card', await sheet('transparent', 'inherit', '#fff'), 0],
        [
          'a head without a background on a dark card',
          await sheet('transparent', 'inherit', '#111'),
          1,
        ]
      );
      // CONTROLS for the contrast of text: each planted weakness is reported, and each thing that only looks like one is not.
      const weak = async (html: string, counted?: 'unjudged' | 'exempt' | 'hidden') => {
        await faults.setContent(
          `<body style="margin:0;background:#fff;font:16px sans-serif">${html}</body>`
        );
        const reading = contrastOf(await readTextSamples(faults));
        const lines = reading.found.map((f) => f.line);
        return counted && reading[counted] !== 1
          ? [...lines, `not counted as ${counted}`, 'and so reported']
          : lines;
      };
      const band = (ink: string) =>
        `<div style="background:#111"><p style="color:${ink};background:rgba(255,255,255,.05)">words</p></div>`;
      const sibling = (ink: string) =>
        `<div style="position:relative;height:60px"><div style="position:absolute;inset:0;background:#111"></div><p style="position:relative;margin:0;color:${ink}">words</p></div>`;
      const gradient = (end: string) =>
        `<p style="color:#fff;background:linear-gradient(90deg,#111,${end})">words</p>`;
      const reading = (found: string, extra: Partial<PageContrast> = {}): PageContrast[] => [
        {
          route: '/x',
          theme: 'dark',
          width: 1280,
          sheet: 'rgb(15, 15, 16)',
          found: found ? [{ where: found, line: `weak ${found}` }] : [],
          judged: 80,
          unjudged: 0,
          exempt: 0,
          hidden: 0,
          ...extra,
        },
      ];
      const details = (pages: PageContrast[], known: Record<string, string> = {}) =>
        contrastFindings(pages, known).map((f) => f.detail);
      a11yCases.push(
        ['grey text on white', await weak('<p style="color:#999">weak words</p>'), 1],
        [
          'text weakened through its own opacity',
          await weak('<p style="color:#111;opacity:.4">faded words</p>'),
          1,
        ],
        [
          'text weakened through the opacity of a box around it',
          await weak('<div style="opacity:.4"><p style="color:#111">faded words</p></div>'),
          1,
        ],
        [
          'small text at a ratio only large text may have, beside large text at the same',
          await weak(
            '<p style="color:#8a8a8a">small words</p><p style="color:#8a8a8a;font-size:24px">large words</p>'
          ),
          1,
        ],
        ['text on a gradient with one weak end', await weak(gradient('#ddd')), 1],
        ['nothing on a gradient readable at both ends', await weak(gradient('#333')), 0],
        ['dark text on a see-through ground over a dark band', await weak(band('#333')), 1],
        ['nothing for light text there', await weak(band('#eee')), 0],
        ['dark text over a ground laid by a positioned sibling', await weak(sibling('#333')), 1],
        ['nothing for white text there', await weak(sibling('#fff')), 0],
        [
          'nothing for text over a picture, which is counted as not judged',
          await weak(
            '<p style="color:#999;background-image:url(data:image/gif;base64,R0lGODlhAQABAAAAACw=)">words</p>',
            'unjudged'
          ),
          0,
        ],
        [
          'nothing for a disabled control, which is counted as exempt',
          await weak('<button disabled style="color:#999;background:#fff">Send</button>', 'exempt'),
          0,
        ],
        [
          'the same control when it works',
          await weak('<button style="color:#999;background:#fff">Send</button>'),
          1,
        ],
        [
          'nothing for hidden text, which is counted as hidden',
          await weak('<p style="color:#999;visibility:hidden">weak words</p>', 'hidden'),
          0,
        ],
        ['a tick under 3:1', await weak('<span style="color:#aaa">✓</span>'), 1],
        ['nothing for a tick over 3:1', await weak('<span style="color:#8a8a8a">✓</span>'), 0],
        ['weak text that is not on the list', details(reading('p.new')), 1],
        [
          'nothing for weak text on the list',
          details(reading('p.old'), { 'dark: p.old': 'on record' }),
          0,
        ],
        [
          'an entry of the list that no page shows any more',
          details(reading(''), { 'dark: p.gone': 'on record' }),
          1,
        ],
        [
          'a dark reading of a page whose ground is light',
          details(reading('', { sheet: 'rgb(247, 247, 248)' })),
          1,
        ],
        ['a page with almost no text judged', details(reading('', { judged: 3 })), 1],
        ['a page that could not be read', details(reading('', { error: 'HTTP 404' })), 1]
      );
      const tokenSheet = ':root{--color-brand-primary: #526822;--color-brand-on-dark: #839e4f}';
      const inks = (css: string) => brandInkFindings(tokenSheet, [{ name: 'page.css', css }]);
      a11yCases.push(
        ['a brand green copied into a custom property', inks('.x{--x-accent:#526822}'), 1],
        ['a brand green copied into a text colour', inks('.x{color:var(--y,#839E4F)}'), 1],
        [
          'nothing for the token, a see-through wash or another colour',
          inks('.x{color:var(--color-brand-primary);background:#5268221f;border-color:#526822}'),
          0,
        ],
        ['a token sheet without a brand green', brandInkFindings(':root{}', []), 1]
      );
      await faults.close();
      const a11yOk = a11yCases.every(([, found, expected]) => found.length === expected);
      for (const [name, found, expected] of a11yCases)
        console.log(
          `  ${found.length === expected ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  CONTROL: ${name} is reported ${expected} time(s) (${found.join('; ')})`
        );
      if (!a11yOk) {
        await browser.close();
        await close();
        process.exit(1);
      }

      // CONTROL: a page whose island is deliberately broken must be REPORTED, or a green run here means nothing. Inject a throwing script and require a console finding.
      const page = await browser.newPage();
      const seen: string[] = [];
      page.on('pageerror', (e: Error) => seen.push(e.message));
      await page.goto(`${base}/en/`, { waitUntil: 'domcontentloaded' });
      await page.evaluate(() => {
        const s = document.createElement('script');
        s.textContent = 'throw new Error("planted-smoke-control")';
        document.body.appendChild(s);
      });
      await page.waitForTimeout(400);
      await page.close();
      const fired = seen.some((m) => m.includes('planted-smoke-control'));
      console.log(
        `  ${fired ? '\x1b[32mPASS\x1b[0m' : '\x1b[31mFAIL\x1b[0m'}  CONTROL: a thrown page error is captured`
      );
      if (!fired) {
        await browser.close();
        await close();
        process.exit(1);
      }
    }
  } finally {
    await browser.close();
    await close();
  }

  if (checked === 0) {
    console.error(
      '✗ zero routes loaded. The gate did not see the site; its green would mean nothing.'
    );
    process.exit(1);
  }
  if (findings.length > 0) {
    console.error(
      `\n\x1b[31m✗\x1b[0m ${findings.length} browser finding(s) across ${checked + structureChecked} route(s):\n`
    );
    for (const f of findings) console.error(`    [${f.kind}] ${f.route}\n      ${f.detail}`);
    console.error(
      '\nThese are things a visitor sees. A console error usually means an island failed'
    );
    console.error('to hydrate, which takes the nav or the language switcher down with it.');
    process.exit(1);
  }
  console.log(
    `\x1b[32m✓\x1b[0m ${checked} route(s): no console errors, nav renders, language switching works; headings, names, text links and scrolling blocks are sound there and on ${structureChecked} more.` +
      (posters
        ? `\n  ${posters} video poster(s) hold: headline whole, play button in the middle and clear of headline and drawing, at ${POSTER_WIDTHS.join(' and ')} px, light and dark.`
        : '') +
      (contrast.length
        ? `\n  Text contrast holds in both themes on ${new Set(contrast.map((p) => p.route)).size} page(s): ${contrast.reduce((n, p) => n + p.judged, 0)} text(s) judged, ${contrast.reduce((n, p) => n + p.unjudged, 0)} over a picture not judged, ${Object.keys(KNOWN_WEAK_TEXT).length} kind(s) of weak text on record.`
        : '') +
      (degraded.length
        ? `\n  ${degraded.length} route(s) never reached network quiet and were checked after \`domcontentloaded\` instead: ${degraded.join(', ')}. A request that never finishes (a CDN video in a sandboxed container) does that; the assertions still ran.`
        : '')
  );
}

main().catch((e) => {
  console.error('gate crashed:', e);
  process.exit(1);
});
