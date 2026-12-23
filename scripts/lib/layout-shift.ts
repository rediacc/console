/**
 * How far a built page moves while it loads (cumulative layout shift), for `check-page-density.ts`.
 *
 * WHY. On 2026-12-22 the pricing page's "Size it" block was `hidden` until its module script ran, so the plan table
 * under it was painted at the top and then pushed down by 566 px at 390 (a shift of 0.515) and lost columns at 1440
 * (0.175). The page rendered, the console was clean and nothing overflowed, so no gate saw it. The block's opening
 * state is now written into the page and settled by inline scripts (packages/www/src/components/pricing/size-it-boot.ts).
 *
 * WHAT IT MEASURES. The browser's own `layout-shift` entries, summed, for each way the page opens. The module scripts
 * are held back, as a slow connection holds them, so the page is always painted before they run: on a fast machine they
 * would otherwise land in the first frame and hide the very shift this looks for.
 */
import type { Browser, Page } from 'playwright';

/** Under the 0.1 that Core Web Vitals call good, and ten times what the page measures. */
export const MAX_LAYOUT_SHIFT = 0.05;
const SCRIPT_DELAY_MS = 700;
const SETTLE_MS = 1500;

export interface ShiftVisit {
  route: string;
  name: string;
  /** localStorage before the visit: what an earlier one left. */
  stored?: Record<string, string>;
}

/** The ways the pricing page opens, each on another state of the block and other columns of the table. */
export const SHIFT_VISITS: readonly ShiftVisit[] = [
  { route: '/en/pricing', name: 'a first visit' },
  { route: '/en/pricing#teams', name: 'a link to #teams' },
  { route: '/en/pricing?machines=30&people=8', name: 'a link with a size' },
  {
    route: '/en/pricing',
    name: 'a visit with a remembered size',
    stored: {
      rediacc_pricing_size: '{"machines":50,"people":50,"size":100,"apps":100}',
    },
  },
];

export interface Shift {
  total: number;
  /** Whether anything was painted before the module scripts ran; without it the total means nothing. */
  paintedFirst: boolean;
  /** The elements behind the largest shift. */
  sources: string[];
  /** The names the pricing block has in localStorage once the page settled. */
  stored: string[];
}

/** Source text, not a function: tsx wraps functions in a helper the page does not have. */
const OBSERVE = String.raw`(() => {
  window.__shift = { total: 0, largest: 0, sources: [] };
  new PerformanceObserver(function (list) {
    list.getEntries().forEach(function (e) {
      if (e.hadRecentInput) return;
      window.__shift.total += e.value;
      if (e.value <= window.__shift.largest) return;
      window.__shift.largest = e.value;
      window.__shift.sources = e.sources.map(function (s) {
        var n = s.node && s.node.nodeType === 3 ? s.node.parentElement : s.node;
        if (!n) return 'a removed element';
        var cls = typeof n.className === 'string' ? n.className.split(' ')[0] : '';
        return n.tagName.toLowerCase() + (n.id ? '#' + n.id : cls ? '.' + cls : '');
      });
    });
  }).observe({ type: 'layout-shift', buffered: true });
})()`;
const READ = `(() => {
  const paint = performance.getEntriesByName('first-contentful-paint')[0];
  return { ...window.__shift, painted: paint ? paint.startTime : Infinity };
})()`;

/** One visit in a fresh profile. `edit` changes the page's HTML first: the control removes the inline scripts with it. */
export async function measureShift(
  browser: Browser,
  base: string,
  visit: ShiftVisit,
  size: { width: number; height: number },
  edit?: (html: string) => string
): Promise<Shift> {
  const context = await browser.newContext({ viewport: size });
  try {
    const page: Page = await context.newPage();
    if (visit.stored) {
      await page.goto(`${base}/404`);
      await page.evaluate(
        `Object.assign(localStorage, ${JSON.stringify(visit.stored)}) && undefined`
      );
    }
    let released = Number.POSITIVE_INFINITY;
    await page.route('**/assets/*.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, SCRIPT_DELAY_MS));
      released = Math.min(released, Date.now());
      await route.continue();
    });
    if (edit) {
      await page.route('**/pricing*', async (route) => {
        const response = await route.fetch();
        await route.fulfill({ response, body: edit(await response.text()) });
      });
    }
    await page.addInitScript(OBSERVE);
    await page.goto(`${base}${visit.route}`, { waitUntil: 'load' });
    await page.waitForTimeout(SETTLE_MS);
    const read = (await page.evaluate(READ)) as {
      total: number;
      sources: string[];
      painted: number;
    };
    const origin = (await page.evaluate('performance.timeOrigin')) as number;
    const stored = (await page.evaluate(
      `Object.keys(localStorage).filter((key) => key.startsWith('rediacc_pricing'))`
    )) as string[];
    return {
      total: read.total,
      sources: read.sources,
      paintedFirst: origin + read.painted < released,
      stored,
    };
  } finally {
    await context.close();
  }
}

/** What is wrong with a measured visit, or ''. */
export function judgeShift(visit: ShiftVisit, shift: Shift): string {
  if (!shift.paintedFirst) {
    return `${visit.name}: nothing was painted before the scripts ran, so its layout shift was not measured`;
  }
  if (shift.total <= MAX_LAYOUT_SHIFT) return '';
  return (
    `${visit.name} moves the page while it loads: a layout shift of ${shift.total.toFixed(3)}, over ` +
    `${MAX_LAYOUT_SHIFT}. Moved: ${shift.sources.join(', ')}. Write the opening state into the page, or reserve its ` +
    'space, before the module scripts run'
  );
}

/**
 * What a visit without a click left in the browser, or ''. Opening the page, or a link with a size, stores nothing: only
 * a slider the visitor moves does (operator decision 2026-12-23).
 */
export function judgeStorage(visit: ShiftVisit, shift: Shift): string {
  if (visit.stored || shift.stored.length === 0) return '';
  return `${visit.name} stores ${shift.stored.join(', ')} in the browser before any click`;
}

/** Removes the inline scripts that settle the pricing page's opening state: the control's planted defect. */
export const withoutBoot = (html: string): string =>
  html.replace(/<script>\(function (?:sizeItBoot|tableBoot|groupBoot)\([\s\S]*?<\/script>/g, '');
