/**
 * The consent window in a real browser, on a real build.
 *
 *   npx tsx packages/www/scripts/test-consent.ts               build beside dist/, then test and remove it
 *   npx tsx packages/www/scripts/test-consent.ts --dist <dir>  test an existing build
 *
 * ONE EXCEPTION, BY NAME. Cloudflare adds its Web Analytics script to every page for everybody (operator's ruling of
 * 2026-12-23; the policies say so). This test adds the same tag and allows exactly that address.
 *
 * WHAT IT PROVES. Before an answer, no page asks another company's server for anything else, loads the tag manager or
 * stores an entry that needs consent. After "Reject" the same. After a yes only the tools of the chosen categories
 * run, under the site's own Content-Security-Policy. A withdrawal removes their cookies, HttpOnly ones too, and
 * nothing runs again.
 *
 * WHAT STANDS IN. Every request is answered here, so nothing leaves the machine: pages come from the build with the
 * headers of its `_headers`, /api/consent is the www Worker's own handler, and /cdn-cgi/zaraz/i.js is a stand-in that
 * knows the documented API and the tools of .ci/config/zaraz-config.json. It cannot prove what the real Zaraz does.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { subset } from '@rediacc/locales';
import { type BrowserContext, chromium, type Page } from 'playwright';
import { handleConsent } from '../../../workers/www/src/consent.ts';
import { WK_APEX_DOMAIN, WK_SITE_ORIGIN } from '../../shared/src/config/well-known.generated.ts';
import { activeTools, toolCodes, toolHosts } from '../src/config/consent-tools.ts';
import { isToolFreeAddress } from '../src/utils/consent.ts';

/** Long words, another script, and right to left. */
const LONG_AND_UNLIKE = subset('consent shapes', ['en', 'de', 'ru', 'ar', 'ja']);
const WWW = path.resolve(import.meta.dirname, '..');
const ZARAZ_CONFIG = path.resolve(WWW, '../../.ci/config/zaraz-config.json');
/** Entries that need no consent; each stands in the Cookie Policy (utils/__tests__/stored-entries.test.ts). */
const NEEDED =
  /^(?:rediacc_|theme$|tvp-prefs$|newsletterPopup|stickyBar|leadMagnetButton|rdc_signed_in$)/;
const BEACON = 'https://static.cloudflareinsights.com/beacon.min.js';
const OWN_HOST = /(?:^|\.)rediacc\.com$/;
/** What a file of no listed type is. */
const BINARY = 'application/octet-stream';
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
};

interface ToolStub {
  component: string;
  purpose: string;
  fromBrowser: boolean;
}

/** Runs in the page as /cdn-cgi/zaraz/i.js, so it sees its arguments and no import. */
function zarazStandIn(tools: ToolStub[], hosts: Record<string, string>, domain: string): void {
  let granted: Record<string, boolean> = {};
  const api = {
    consent: {
      APIReady: false,
      purposes: { stat: { name: { en: 'Statistics' } }, advt: { name: 'Advertising' } },
      set(choice: Record<string, boolean>) {
        granted = { ...granted, ...choice };
        document.cookie = `cf_consent=${encodeURIComponent(JSON.stringify(granted))}; Path=/`;
      },
      setAll(value: boolean) {
        api.consent.set({ stat: value, advt: value });
      },
    },
    google: {} as Record<string, unknown>,
    set(key: string, value: unknown, options?: { scope: string }) {
      if (options?.scope === 'page') api.google[key] = value;
    },
    track(event: string) {
      for (const tool of tools.filter((t) => granted[t.purpose])) {
        document.cookie = `cfz_${tool.component}=x; Path=/; Domain=${domain}; Max-Age=86400`;
        const url = tool.fromBrowser ? `${hosts[tool.component]}/pixel?` : '/cdn-cgi/zaraz/t?';
        void fetch(`${url}tool=${tool.component}&event=${event}`, { mode: 'no-cors' }).catch(
          () => undefined
        );
      }
    },
  };
  (window as unknown as { zaraz: typeof api }).zaraz = api;
  setTimeout(() => {
    api.consent.APIReady = true;
    document.dispatchEvent(new Event('zarazConsentAPIReady'));
  }, 20);
}

function stubSource(): string {
  const config = JSON.parse(readFileSync(ZARAZ_CONFIG, 'utf8')) as {
    tools: Record<string, { component: string; defaultPurpose: string; permissions: string[] }>;
  };
  const tools = Object.values(config.tools).map((tool) => ({
    component: tool.component,
    purpose: tool.defaultPurpose,
    fromBrowser: tool.permissions.includes('client_network_requests'),
  }));
  const hosts = {
    'google-ads': 'https://www.googleadservices.com',
    linkedin: 'https://px.ads.linkedin.com',
  };
  return `(${zarazStandIn.toString()})(${JSON.stringify(tools)},${JSON.stringify(hosts)},${JSON.stringify(WK_APEX_DOMAIN)})`;
}

interface Seen {
  foreign: string[];
  zaraz: string[];
  blocked: string[];
  /** Requests for Cloudflare's own script. */
  beacon: number;
}

class Site {
  readonly csp: string;
  readonly stub = stubSource();
  constructor(readonly dist: string) {
    const headers = readFileSync(path.join(dist, '_headers'), 'utf8');
    this.csp = /Content-Security-Policy: (.*)/.exec(headers)?.[1] ?? '';
    if (!this.csp) throw new Error('the build has no Content-Security-Policy');
  }

  file(pathname: string): string | undefined {
    const base = path.join(this.dist, decodeURIComponent(pathname));
    return [base, path.join(base, 'index.html'), `${base}.html`].find(
      (file) => existsSync(file) && statSync(file).isFile()
    );
  }

  /** A fresh visitor whose every request is answered here and written down. */
  async watch(context: BrowserContext): Promise<Seen> {
    // tsx wraps named functions in a helper the page does not have.
    await context.addInitScript('globalThis.__name = (f) => f;');
    const seen: Seen = { foreign: [], zaraz: [], blocked: [], beacon: 0 };
    context.on('console', (message) => {
      if (/Content Security Policy/i.test(message.text())) seen.blocked.push(message.text());
    });
    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== WK_SITE_ORIGIN) {
        if (url.href === BEACON) seen.beacon += 1;
        else if (!OWN_HOST.test(url.hostname)) seen.foreign.push(url.href);
        return route.fulfill({ status: 204, body: '' });
      }
      if (url.pathname.startsWith('/cdn-cgi/zaraz/')) {
        seen.zaraz.push(url.pathname + url.search);
        const script = url.pathname.endsWith('/i.js');
        return route.fulfill(
          script
            ? { contentType: 'text/javascript', body: this.stub }
            : { status: 200, headers: { 'set-cookie': 'cfz_hidden=x; Path=/; HttpOnly; Secure' } }
        );
      }
      if (url.pathname === '/api/consent') {
        const reply = await handleConsent(
          new Request(url, {
            method: request.method(),
            headers: await request.allHeaders().then(withoutPseudo),
            body: request.postData() ?? undefined,
          })
        );
        const cookies = reply.headers.getSetCookie();
        return route.fulfill({
          status: reply.status,
          headers: cookies.length > 0 ? { 'set-cookie': cookies.join('\n') } : {},
        });
      }
      const file = this.file(url.pathname);
      if (!file) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({
        contentType: TYPES[path.extname(file)] ?? BINARY,
        headers: { 'content-security-policy': this.csp },
        body: file.endsWith('.html') ? withBeacon(file) : readFileSync(file),
      });
    });
    return seen;
  }
}

/** The page as Cloudflare delivers it in the mode "Enable". */
function withBeacon(file: string): string {
  const tag = `<script defer src="${BEACON}" data-cf-beacon='{"token":"test"}'></script></body>`;
  return readFileSync(file, 'utf8').replace('</body>', tag);
}

function withoutPseudo(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(Object.entries(headers).filter(([name]) => !name.startsWith(':')));
}

let failures = 0;
function check(name: string, ok: boolean, detail: unknown = ''): void {
  if (!ok) failures += 1;
  if (!ok) console.error(`  ✗ ${name} ${JSON.stringify(detail)}`);
  else if (!name.startsWith('/')) console.log(`  ✓ ${name}`);
}

const settle = (page: Page) => page.waitForTimeout(500);
const open = async (page: Page, pathname: string) => {
  await page.goto(WK_SITE_ORIGIN + pathname, { waitUntil: 'load' });
  await settle(page);
};
const press = async (page: Page, action: string) => {
  await page.locator(`#consent [data-consent="${action}"]`).click();
  await settle(page);
  await page.waitForLoadState('load');
  await settle(page);
};
const settings = async (page: Page) => {
  await page.locator('#footer').scrollIntoViewIfNeeded();
  await page.locator('[data-consent-open]').click();
  // The script of the window comes with the first press.
  await page.locator('#consent').waitFor();
};
const toolsOf = (seen: Seen) => {
  const calls = [...seen.zaraz, ...seen.foreign].filter((url) => url.includes('tool='));
  return [...new Set(calls.map((url) => /tool=([^&]+)/.exec(url)?.[1] ?? ''))].sort((a, b) =>
    a.localeCompare(b)
  );
};
const cookieNames = async (context: BrowserContext) =>
  (await context.cookies()).map((cookie) => cookie.name);

/** Every page of the English site, the first of the docs and the blog, and three other languages. */
function pagesOf(dist: string): string[] {
  const found: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(path.join(dist, dir), { withFileTypes: true })) {
      if (entry.isDirectory()) walk(`${dir}/${entry.name}`);
      else if (entry.name === 'index.html') found.push(dir);
    }
  };
  walk('/en');
  const many = (area: string) => found.filter((p) => p.startsWith(`/en/${area}/`)).slice(0, 3);
  const single = found.filter((p) => !/^\/en\/(?:docs|blog)\//.test(p));
  return [...single, ...many('docs'), ...many('blog'), '/de', '/ar/pricing', '/ja/partners'];
}

async function beforeAnswer(context: BrowserContext, site: Site): Promise<void> {
  const seen = await site.watch(context);
  const page = await context.newPage();
  const pages = pagesOf(site.dist);
  for (const pathname of pages) {
    await open(page, pathname);
    // A redirect page of the build goes somewhere else.
    const here = new URL(page.url());
    const asks = await page.locator('#consent').isVisible();
    check(
      `${pathname}: the window ${asks ? 'opens' : 'stays shut'}`,
      asks !== isToolFreeAddress(here)
    );
    const stored = await page.evaluate(() => [
      ...Object.keys(localStorage),
      ...Object.keys(sessionStorage),
    ]);
    const entries = [...stored, ...(await cookieNames(context))].filter((n) => !NEEDED.test(n));
    check(`${pathname}: stores nothing that needs consent`, entries.length === 0, entries);
  }
  check(
    `before an answer no foreign request on ${pages.length} pages`,
    seen.foreign.length === 0,
    seen.foreign
  );
  check('before an answer no tag manager', seen.zaraz.length === 0, seen.zaraz);
  check(
    'Cloudflare Web Analytics, the one exception, is on every page',
    seen.beacon >= pages.length,
    seen.beacon
  );
  check(
    'the policy blocks nothing of the pages',
    seen.blocked.length === 0,
    seen.blocked.slice(0, 3)
  );
}

async function refusal(context: BrowserContext, site: Site): Promise<void> {
  const seen = await site.watch(context);
  const page = await context.newPage();
  await open(page, '/en');
  await press(page, 'reject');
  for (const pathname of ['/en', '/de/pricing?ref=ANNA42', '/en/solutions'])
    await open(page, pathname);
  check('after Reject nothing is asked again', !(await page.locator('#consent').isVisible()));
  check(
    'after Reject no foreign request and no tag manager',
    seen.foreign.length + seen.zaraz.length === 0,
    seen
  );
  const answer = (await context.cookies()).find((c) => c.name === 'rediacc_consent');
  check(
    'the answer is kept for this host alone',
    answer?.domain === new URL(WK_SITE_ORIGIN).hostname,
    answer
  );
  check(
    'the answer is a no without an identifier',
    new RegExp(`^\\d+-${toolCodes(activeTools())}\\.\\d{8}\\.en\\.s0a0\\.g0$`).test(
      answer?.value ?? ''
    ),
    answer?.value
  );
}

async function partial(context: BrowserContext, site: Site): Promise<void> {
  const seen = await site.watch(context);
  const page = await context.newPage();
  await open(page, '/en');
  await page.locator('#consent [data-consent="choose"]').click();
  const ticked = await page.locator('#consent input:checked').count();
  check('nothing is chosen in advance', ticked === 0, ticked);
  await page.locator('#consent input[name="statistics"]').check();
  await press(page, 'save');
  await open(page, '/en/pricing');
  const google = await page.evaluate(
    () => (window as unknown as { zaraz: { google: Record<string, object> } }).zaraz.google
  );
  check(
    'Google consent mode v2: all denied, then statistics alone granted',
    Object.values(google.google_consent_default).join() === 'denied,denied,denied,denied' &&
      JSON.stringify(google.google_consent_update) ===
        '{"analytics_storage":"granted","ad_storage":"denied","ad_user_data":"denied","ad_personalization":"denied"}',
    google
  );
  check(
    'statistics alone runs Google Analytics alone',
    toolsOf(seen).join() === 'google-analytics_v4',
    toolsOf(seen)
  );
  check('and reaches no host outside', seen.foreign.length === 0, seen.foreign);
}

async function consentAndWithdrawal(context: BrowserContext, site: Site): Promise<void> {
  const seen = await site.watch(context);
  const page = await context.newPage();
  await open(page, '/en/pricing?ref=ANNA42');
  await press(page, 'accept');
  check(
    'a yes to all runs every tool',
    toolsOf(seen).join() === 'facebook-pixel,google-ads,google-analytics_v4,linkedin',
    toolsOf(seen)
  );
  const hosts = new Set(toolHosts(activeTools()));
  const strange = seen.foreign.filter((url) => !hosts.has(new URL(url).origin));
  check(
    'and only their hosts are reached',
    seen.foreign.length > 0 && strange.length === 0,
    strange
  );
  check('and the policy lets them through', seen.blocked.length === 0, seen.blocked);
  await page.evaluate(() => {
    document.addEventListener('click', (e) => e.preventDefault(), true);
    document.dispatchEvent(new CustomEvent('rediacc:quote-request'));
    document
      .querySelector<HTMLElement>(
        'a[href^="/account/"]:not([data-track-label$="login"], [data-track-label$="dashboard"])'
      )
      ?.click();
  });
  await settle(page);
  const events = new Set(seen.zaraz.map((url) => /event=(\w+)/.exec(url)?.[1]).filter(Boolean));
  check(
    'page view, partner link, quote and sign-up are reported by name',
    ['Pageview', 'partner_link', 'quote_request', 'signup_click'].every((e) => events.has(e)),
    [...events]
  );

  seen.zaraz.length = 0;
  await open(page, '/en/privacy-policy');
  check('no tool on a legal page', seen.zaraz.length === 0, seen.zaraz);
  check(
    'the tools had stored cookies, one HttpOnly',
    (await cookieNames(context)).includes('cfz_hidden')
  );
  await settings(page);
  check(
    'the settings show the present choice',
    (await page.locator('#consent input:checked').count()) === 2
  );
  await press(page, 'reject');
  const left = (await cookieNames(context)).filter((name) => name.startsWith('cf'));
  check('a withdrawal removes every cookie of the tools', left.length === 0, left);
  seen.zaraz.length = 0;
  seen.foreign.length = 0;
  await open(page, '/en/pricing');
  check('and nothing runs afterwards', seen.zaraz.length + seen.foreign.length === 0, seen);
}

async function browserSignal(context: BrowserContext, site: Site): Promise<void> {
  await context.addInitScript(() =>
    Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { value: true })
  );
  const seen = await site.watch(context);
  const page = await context.newPage();
  await open(page, '/en');
  check('Global Privacy Control is a no: not asked', !(await page.locator('#consent').isVisible()));
  check('and nothing runs', seen.zaraz.length + seen.foreign.length === 0, seen);
  await settings(page);
  check('and the settings say so', await page.locator('[data-consent-signal]').isVisible());
}

/** Size of the three answers, room on the page, keyboard, direction and layout shift. */
async function shape(
  context: BrowserContext,
  site: Site,
  lang: string,
  shots?: string
): Promise<void> {
  await context.addInitScript(() => {
    const w = window as unknown as { shift: number };
    w.shift = 0;
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) w.shift += (e as unknown as { value: number }).value;
    }).observe({ type: 'layout-shift', buffered: true });
  });
  await site.watch(context);
  const page = await context.newPage();
  await open(page, `/${lang}`);
  const at = `${lang} ${page.viewportSize()?.width}px`;
  if (shots)
    await page.screenshot({
      path: path.join(shots, `consent-${lang}-${page.viewportSize()?.width}.png`),
    });
  const facts = await page.evaluate(() => {
    const box = document.getElementById('consent') as HTMLElement;
    const buttons = [...box.querySelectorAll<HTMLElement>('button')].filter((b) => !b.hidden);
    const look = (b: HTMLElement) => {
      const s = getComputedStyle(b);
      const r = b.getBoundingClientRect();
      return [
        Math.round(r.width),
        Math.round(r.height),
        s.color,
        s.backgroundColor,
        s.borderColor,
        s.fontSize,
        s.fontWeight,
      ].join();
    };
    return {
      looks: buttons.map(look),
      cut: buttons.some((b) => b.scrollWidth > b.clientWidth + 1),
      share: box.offsetHeight / innerHeight,
      wide: document.documentElement.scrollWidth > innerWidth,
      dir: getComputedStyle(box).direction,
      shift: (window as unknown as { shift: number }).shift,
    };
  });
  check(
    `${at}: three answers of the same look`,
    facts.looks.length === 3 && new Set(facts.looks).size === 1,
    facts.looks
  );
  check(`${at}: no word is cut and no sideways scroll`, !facts.cut && !facts.wide, facts);
  check(`${at}: at most half of the screen`, facts.share <= 0.5, facts.share);
  check(`${at}: no layout shift`, facts.shift < 0.01, facts.shift);
  check(`${at}: direction`, facts.dir === (lang === 'ar' ? 'rtl' : 'ltr'), facts.dir);
  await page.keyboard.press('Tab');
  const inside = await page.evaluate(() => document.activeElement?.closest('#consent') !== null);
  check(`${at}: first in the tab order`, inside);
}

async function main(): Promise<void> {
  const flag = (name: string) => {
    const i = process.argv.indexOf(name);
    return i > 0 ? process.argv[i + 1] : undefined;
  };
  const given = flag('--dist');
  const shots = flag('--shots');
  const dist = given ?? mkdtempSync(path.join(WWW, '.consent-dist-'));
  if (!given) {
    // The first half of `npm run build`: the pages read this file, and its integrations want the output inside www.
    if (!existsSync(path.join(WWW, '.astro/changelog.generated.json'))) {
      execFileSync('python3', ['-m', 'rediacc_ci.release.changelog_data'], {
        cwd: WWW,
        env: { ...process.env, PYTHONPATH: '../../.ci' },
        stdio: 'inherit',
      });
    }
    execFileSync('npx', ['astro', 'build', '--outDir', dist], {
      cwd: WWW,
      stdio: ['ignore', 'ignore', 'inherit'],
    });
  }
  const browser = await chromium.launch();
  try {
    const site = new Site(path.resolve(dist));
    const visitor = async (
      run: (context: BrowserContext) => Promise<void>,
      options: Parameters<typeof browser.newContext>[0] = {}
    ) => {
      const context = await browser.newContext(options);
      await run(context);
      await context.close();
    };
    await visitor((c) => beforeAnswer(c, site));
    await visitor((c) => refusal(c, site));
    await visitor((c) => partial(c, site));
    await visitor((c) => consentAndWithdrawal(c, site));
    await visitor((c) => browserSignal(c, site));
    const phone = { viewport: { width: 360, height: 740 } };
    for (const lang of LONG_AND_UNLIKE) await visitor((c) => shape(c, site, lang, shots), phone);
    for (const lang of ['de', 'ar']) await visitor((c) => shape(c, site, lang, shots));
  } finally {
    await browser.close();
    if (!given) rmSync(dist, { recursive: true, force: true });
  }
  console.log(
    failures === 0 ? '✓ consent: every check passed' : `✗ consent: ${failures} failure(s)`
  );
  process.exitCode = failures === 0 ? 0 : 1;
}

await main();
