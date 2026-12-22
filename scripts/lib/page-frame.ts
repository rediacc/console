/**
 * The frame every page shares, for `check-page-density.ts`: the skip links and the header at its
 * top and the footer at its bottom.
 *
 * WHY. On 2026-12-22 a blind review found the English skip links taking focus at y = -100 to -12, off the screen, while
 * the Japanese ones wrapped into a column taller than the offset that hid them and covered the logo on every page; and
 * /de/pricing was 1065 px wide at 1024 because one footer column is as wide as its longest word. The same day the
 * Russian header pushed its menu button off a 390px screen; the bar is fixed, so the page got no wider. Every page renders
 * these parts, no route showed an error, and the density probes look inside the page, not at its frame.
 *
 * WHAT IT MEASURES. At each width, that no skip link shows without focus, that each is wholly on the screen with it, that
 * the header's buttons keep off the screen's edges and off the logo, and that the page is no wider than its window. The languages are the ones with the longest words, the vertical wrap and the
 * other direction.
 */
import type { Browser } from 'playwright';

export const FRAME_ROUTES = [
  '/en/pricing',
  '/de/pricing',
  '/ru/pricing',
  '/ja/pricing',
  '/ar/pricing',
];
export const FRAME_WIDTHS = [320, 360, 375, 390, 768, 1024, 1200, 1440];

/** The least room between the header's buttons and the screen's edge; the bar's own padding is 16px. */
const EDGE = 12;

interface Frame {
  skipLinks: { shownAtRest: boolean; onScreen: boolean; box: string }[];
  /** The header's logo and its buttons, as [left, right]. */
  logo: [number, number];
  buttons: [number, number];
  pageWidth: number;
  windowWidth: number;
}

/** Source text, not a function: tsx wraps functions in a helper the page does not have. */
const PROBE = String.raw`(() => {
  var links = Array.prototype.slice.call(document.querySelectorAll('.skip-nav-link'));
  var atRest = links.map(function (a) {
    var r = a.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && r.bottom > 0 && r.right > 0;
  });
  var view = document.documentElement;
  var skipLinks = links.map(function (a, i) {
    a.focus();
    var r = a.getBoundingClientRect();
    var top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return {
      shownAtRest: atRest[i],
      onScreen: r.width > 40 && r.height > 20 && r.left >= 0 && r.top >= 0 &&
        r.right <= view.clientWidth && r.bottom <= window.innerHeight && top === a,
      box: [r.left, r.top, r.right, r.bottom].map(Math.round).join(',')
    };
  });
  var sides = function (selector) {
    var r = document.querySelector(selector).getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.right)];
  };
  return { logo: sides('.nav-logo'), buttons: sides('.nav-right'), skipLinks: skipLinks, pageWidth: view.scrollWidth, windowWidth: view.clientWidth };
})()`;

/** What is wrong with a page's frame, one line each. */
export function judgeFrame(frame: Frame): string[] {
  const wrong: string[] = [];
  if (frame.skipLinks.length !== 3) wrong.push(`${frame.skipLinks.length} skip links, not 3`);
  frame.skipLinks.forEach((link, i) => {
    if (link.shownAtRest) wrong.push(`skip link ${i + 1} shows without focus`);
    if (!link.onScreen)
      wrong.push(`skip link ${i + 1} is not wholly on the screen with focus (${link.box})`);
  });
  const [left, right] = frame.buttons;
  if (left < EDGE || right > frame.windowWidth - EDGE) {
    wrong.push(
      `the header's buttons reach the screen's edge (${left} to ${right} of ${frame.windowWidth})`
    );
  }
  if (frame.logo[0] < right && left < frame.logo[1]) {
    wrong.push("the header's buttons cover the logo");
  }
  if (frame.pageWidth > frame.windowWidth) {
    wrong.push(`the page is ${frame.pageWidth}px wide in a ${frame.windowWidth}px window`);
  }
  return wrong;
}

/** One visit. `css` is added to the page first: the controls plant the old faults with it. */
export async function measureFrame(
  browser: Browser,
  url: string,
  width: number,
  css?: string
): Promise<Frame> {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  try {
    await page.goto(url, { waitUntil: 'load' });
    if (css) await page.addStyleTag({ content: css });
    return (await page.evaluate(PROBE)) as Frame;
  } finally {
    await page.close();
  }
}

/** The two faults as they shipped, each with the page and width it showed on. */
export const FRAME_CONTROLS = [
  {
    name: 'skip links parked inside a box that is itself off the page',
    route: '/en/pricing',
    width: 1440,
    css: '.skip-nav{position:absolute;top:-100px}.skip-nav .skip-nav-link{position:absolute;top:0}',
    expect: 'not wholly on the screen',
  },
  {
    name: 'a footer of six columns at 1024',
    route: '/de/pricing',
    width: 1024,
    css: '.footer .footer-columns{grid-template-columns:auto repeat(5,1fr)}',
    expect: 'px wide in a',
  },
  {
    name: 'a header whose wordmark never gives way',
    route: '/ru/pricing',
    width: 390,
    css: '.nav .nav-logo{flex:none;flex-wrap:nowrap}',
    expect: "reach the screen's edge",
  },
] as const;
