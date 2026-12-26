/**
 * What the pricing page keeps in view on small screens, for `check-page-density.ts`.
 *
 * WHY. On 2026-12-22 a blind review found the plan table's sticky header (names, prices and buttons) filling a phone on
 * its side from 57 to 352 px of 390, in German nothing was left for the rows, and the table was wider than the page in
 * eight languages between 769 and 960 px. On a phone the price left the screen 150 px of scrolling before the bar that
 * repeats it came up, and the pickers that head the columns cut the longer plan names off. Nothing overflowed at the
 * widths the other probes use, and every line was on the page, only never where the visitor was.
 *
 * WHAT IT MEASURES. With the table scrolled under its header: the share of the screen that is pinned, that the plan names
 * are among it, and the page's width. On a phone: that at every step of the way through the block the price line or the
 * bar shows, and that each picker shows every plan's whole name.
 */
import { subset } from '@rediacc/locales';
import type { Browser, Page } from 'playwright';

/** The most of a screen the site header and the plan header may fill: just over what plan-table-head.ts allows. */
export const MAX_PINNED = 0.47;

/** One per shape of text: short, long, Cyrillic, unspaced and right to left. */
const LANGS = subset('pricing-room', ['en', 'de', 'ru', 'ja', 'ar']);
const visits = (langs: readonly string[], width: number, height: number) =>
  langs.map((lang) => ({ route: `/${lang}/pricing#all`, width, height }));
export const ROOM_VISITS = [
  ...visits(LANGS, 844, 390),
  ...visits(LANGS, 1024, 768),
  // The longest words in the narrowest five columns.
  ...visits(['es', 'it'], 769, 900),
  ...visits(LANGS, 360, 640),
];

export interface Room {
  pageWidth: number;
  windowWidth: number;
  /** The pinned part of the screen over the table's rows, 0 to 1, and whether the plan names are in it. */
  pinned: number;
  named: boolean;
  /** Phones: the scroll positions where neither the price line nor the bar shows, and the plan names a picker cuts. */
  priceless: number[];
  cut: string[];
}

/** Source text, not a function: tsx wraps functions in a helper the page does not have. */
const PROBE = String.raw`(async () => {
  var frame = function () { return new Promise(function (r) { requestAnimationFrame(function () { setTimeout(r, 30); }); }); };
  var box = function (e) { return e.getBoundingClientRect(); };
  var all = function (s) { return Array.prototype.slice.call(document.querySelectorAll(s)); };
  var view = document.documentElement;
  var go = function (y) { window.scrollTo({ top: y, behavior: 'instant' }); return frame(); };
  var nav = box(document.querySelector('#navigation')).bottom;
  var table = document.querySelector('.pt-table');
  var last = table.querySelector('tbody tr:last-child');
  var isPhone = matchMedia('(max-width: 48rem)').matches;
  await document.fonts.ready;
  await go(box(last).top + scrollY - innerHeight * 0.8);
  var heads = all(isPhone ? '.pt-picker-fields' : '.pt-names > *, .pt-prices > *').filter(function (e) {
    return getComputedStyle(e).position === 'sticky' && box(e).height > 0;
  });
  var names = all(isPhone ? '[data-pt-shown]' : '.pt-table .pt-name').filter(function (e) { return box(e).height > 0; });
  var bottom = heads.reduce(function (low, e) { return Math.max(low, box(e).bottom); }, nav);
  var out = {
    pageWidth: view.scrollWidth, windowWidth: view.clientWidth,
    pinned: bottom / innerHeight,
    named: names.length > 1 && names.every(function (e) { return box(e).top >= nav - 1 && box(e).bottom <= bottom + 1; }),
    priceless: [], cut: []
  };
  if (!isPhone) return out;
  all('[data-pt-select]').forEach(function (select) {
    var shown = select.parentElement.querySelector('[data-pt-shown]');
    var kept = shown.textContent;
    Array.prototype.forEach.call(select.options, function (option) {
      shown.textContent = option.text;
      var range = document.createRange();
      range.selectNodeContents(shown);
      var words = range.getBoundingClientRect(), room = box(shown), style = getComputedStyle(shown);
      if (words.height > room.height || words.width > room.width - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) + 1) out.cut.push(option.text);
    });
    shown.textContent = kept;
  });
  var price = document.querySelector('.si-price'), bar = document.querySelector('[data-si-dock]');
  var end = box(document.querySelector('.si')).bottom + scrollY;
  for (var y = 0; y < end; y += 20) {
    await go(y);
    var p = box(price);
    var seen = p.top + p.height / 2 >= nav && p.top + p.height / 2 <= innerHeight;
    if (!seen && bar.hidden) out.priceless.push(y);
  }
  return out;
})()`;

/** What is wrong, one line each. */
export function judgeRoom(room: Room): string[] {
  const wrong: string[] = [];
  if (room.pageWidth > room.windowWidth) {
    wrong.push(`the page is ${room.pageWidth}px wide in a ${room.windowWidth}px window`);
  }
  if (room.pinned > MAX_PINNED) {
    wrong.push(
      `the headers fill ${Math.round(room.pinned * 100)}% of the screen over the plan table's rows, over ${MAX_PINNED * 100}%`
    );
  }
  if (!room.named) wrong.push('the plan names are not in view over the rows');
  if (room.priceless.length > 0) {
    const [from] = room.priceless;
    wrong.push(
      `neither the price nor the bar shows at ${room.priceless.length} steps, from ${from}px of scrolling`
    );
  }
  if (room.cut.length > 0) wrong.push(`a picker cuts off ${[...new Set(room.cut)].join(', ')}`);
  return wrong;
}

/** One visit. `css` is added to the page first: the controls plant the old faults with it. */
export async function measureRoom(
  browser: Browser,
  url: string,
  size: { width: number; height: number },
  css?: string
): Promise<Room> {
  const page: Page = await browser.newPage({ viewport: size });
  try {
    await page.goto(url, { waitUntil: 'load' });
    if (css) await page.addStyleTag({ content: css });
    return (await page.evaluate(PROBE)) as Room;
  } finally {
    await page.close();
  }
}

/** The bar as it was, up only once the whole result had left: a planted reading, for no style brings that back. */
export const LATE_BAR: Room = {
  pageWidth: 360,
  windowWidth: 360,
  pinned: 0.19,
  named: true,
  priceless: [220, 240, 260],
  cut: [],
};

/** The faults as they shipped. */
export const ROOM_CONTROLS = [
  {
    name: 'a plan header with its prices pinned on a low screen',
    visit: { route: '/en/pricing#all', width: 844, height: 390 },
    css: '.pt .pt-prices > *{position:sticky!important;top:120px!important}',
    expect: '% of the screen',
  },
  {
    name: 'five columns that keep their longest words whole',
    visit: { route: '/es/pricing#all', width: 769, height: 900 },
    css: '.pt.pt :is(th,td){overflow-wrap:normal!important;hyphens:manual!important;padding-inline:12px!important}',
    expect: 'px wide in a',
  },
  {
    name: 'a picker that keeps its name on one line',
    visit: { route: '/ru/pricing', width: 360, height: 640 },
    css: '.pt-picker-shown{white-space:nowrap}',
    expect: 'a picker cuts off',
  },
] as const;
