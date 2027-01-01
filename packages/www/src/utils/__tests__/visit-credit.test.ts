import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import {
  WK_ACCOUNT_DEFAULT_ORIGIN,
  WK_SITE_ORIGIN,
} from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { carryVisitOnLinks, portalHandoffUrl, withVisitCredit } from '../partner-ref';

const trackerPath = fileURLToPath(new URL('../../../public/scripts/tracker.js', import.meta.url));

interface PageWindow {
  __pa_get_utm?: () => Record<string, string>;
  __pa_get_last_solution?: () => string;
}

/** One page load: the real tracker in a fresh window, as every link on the static site gives it. */
function openPage(address: string, referrer = '') {
  const location = new URL(address);
  const window: PageWindow & { plausible: () => void } = { plausible: () => {} };
  const refuse = () => {
    throw new Error('the tracker touched the browser storage');
  };
  const storage = { getItem: refuse, setItem: refuse, removeItem: refuse };
  const document = {
    referrer,
    addEventListener: () => {},
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  vm.runInNewContext(readFileSync(trackerPath, 'utf8'), {
    window,
    document,
    location,
    URL,
    URLSearchParams,
    sessionStorage: storage,
    localStorage: storage,
    setInterval: () => 0,
    clearInterval: () => {},
  });

  const follow = (start: string) => {
    let href = start;
    let onUse: ((event: unknown) => void) | undefined;
    const doc = {
      addEventListener: (_type: string, listener: (event: unknown) => void) => {
        onUse = listener;
      },
      removeEventListener: () => {},
    };
    carryVisitOnLinks(doc as unknown as Document, () => location.search);
    const link = {
      getAttribute: () => href,
      setAttribute: (_name: string, value: string) => {
        href = value;
      },
    };
    onUse?.({ target: { closest: () => link } });
    return new URL(href, location).toString();
  };
  return { window, location, follow };
}

describe('credit for a visit, without storage', () => {
  it('a partner and campaign link keeps its credit over three pages up to the sign-up', () => {
    const landing = openPage(
      `${WK_SITE_ORIGIN}/en?ref=anna42&utm_source=hn&utm_campaign=launch`,
      'https://news.example/'
    );
    const solution = openPage(landing.follow('/en/solutions/backup'), landing.location.href);
    const pricing = openPage(solution.follow('/en/pricing#plans'), solution.location.href);

    expect(pricing.location.hash).toBe('#plans');
    expect(pricing.window.__pa_get_utm?.()).toEqual({ utm_source: 'hn', utm_campaign: 'launch' });
    expect(pricing.window.__pa_get_last_solution?.()).toBe('backup');

    const signUp = new URL(
      portalHandoffUrl(
        new URL(WK_ACCOUNT_DEFAULT_ORIGIN).host,
        '/account/',
        pricing.location.search,
        pricing.window.__pa_get_utm?.()
      )
    );
    expect(signUp.pathname).toBe('/account/login');
    expect(Object.fromEntries(signUp.searchParams)).toEqual({
      ref: 'ANNA42',
      utm_source: 'hn',
      utm_campaign: 'launch',
    });
  });

  it('names the solution page itself, and nothing when there was none or it was on another site', () => {
    const solution = openPage(`${WK_SITE_ORIGIN}/de/solutions/fork`);
    expect(solution.window.__pa_get_last_solution?.()).toBe('fork');
    const other = openPage(`${WK_SITE_ORIGIN}/en`, 'https://other.example/en/solutions/x');
    expect(other.window.__pa_get_last_solution?.()).toBe('');
    expect(other.window.__pa_get_utm?.()).toEqual({});
  });
});

describe('withVisitCredit', () => {
  const search = '?ref=ANNA42&utm_source=hn&q=private';

  it('adds only the partner code and utm_*, and keeps query and fragment of the link', () => {
    expect(withVisitCredit('/en/docs?category=a#b', search)).toBe(
      '/en/docs?category=a&ref=ANNA42&utm_source=hn#b'
    );
  });

  it('gives a portal link the code as before', () => {
    expect(withVisitCredit('/account/', search)).toBe('/account/login?ref=ANNA42');
  });

  it.each([
    '#top',
    'https://other.example/en',
    '//other.example/en',
    'mailto:a@example.com',
    '/assets/report.pdf',
    '/en/rss.xml',
    '/api/geo',
  ])('leaves %s alone', (href) => {
    expect(withVisitCredit(href, search)).toBe(href);
  });

  it('leaves a link alone when the page brought nothing, and a campaign the link names itself', () => {
    expect(withVisitCredit('/en/pricing', '?q=x')).toBe('/en/pricing');
    expect(withVisitCredit('/en/blog/a?utm_source=rss', '?utm_source=hn&utm_term=t')).toBe(
      '/en/blog/a?utm_source=rss'
    );
  });
});

describe('nothing about the visit is stored', () => {
  it.each([
    'public/scripts/tracker.js',
    'src/utils/partner-ref.ts',
    'src/utils/contact-submit.ts',
    'src/components/solution-pages/SPRoiCalculator.tsx',
  ])('%s', (path) => {
    const source = readFileSync(
      fileURLToPath(new URL(`../../../${path}`, import.meta.url)),
      'utf8'
    );
    expect(source).not.toMatch(/sessionStorage|localStorage|document\.cookie|cookieStore/);
  });

  it('the two jumps made by script carry the credit too', () => {
    const read = (path: string) =>
      readFileSync(fileURLToPath(new URL(`../../components/${path}`, import.meta.url)), 'utf8');
    expect(read('SearchModal.tsx')).toMatch(/window\.location\.href = withVisitCredit\(/);
    // Another language keeps the whole query (`languageHref`), and with it the credit.
    expect(read('place-menu/PlacePanel.tsx')).toContain(
      'window.location.href = languageHref(next, window.location)'
    );
  });
});
