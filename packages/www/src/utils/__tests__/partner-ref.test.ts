import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WK_ACCOUNT_DEFAULT_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { modeFromPath } from '../../components/RegionPickerModal';
import {
  carryVisitOnLinks,
  partnerCodeFromSearch,
  portalHandoffUrl,
  withPartnerRef,
} from '../partner-ref';

describe('partnerCodeFromSearch', () => {
  it.each([
    ['?ref=ANNA42', 'ANNA42'],
    ['?utm_source=hn&ref=anna-42', 'ANNA-42'],
    ['?ref=%20ANNA42%20', 'ANNA42'],
    [`?ref=${'A'.repeat(32)}`, 'A'.repeat(32)],
  ])('%s -> %s', (search, code) => {
    expect(partnerCodeFromSearch(search)).toBe(code);
  });

  it.each([
    '',
    '?ref=',
    '?ref=AB',
    '?ref=-ABC',
    '?ref=A_BC',
    '?ref=A%20BC',
    '?ref=ABC%0AX',
    '?ref=%3Cscript%3E',
    `?ref=${'A'.repeat(33)}`,
    '?code=ANNA42',
  ])('ignores %s', (search) => {
    expect(partnerCodeFromSearch(search)).toBeNull();
  });
});

describe('withPartnerRef', () => {
  it('sends the plain portal link to its login, which is where the portal reads the code', () => {
    expect(withPartnerRef('/account/', 'ANNA42')).toBe('/account/login?ref=ANNA42');
    expect(withPartnerRef('/account', 'ANNA42')).toBe('/account/login?ref=ANNA42');
  });

  it('keeps the path, the query and the fragment of a deep link', () => {
    expect(withPartnerRef('/account/subscription?apply=startup#x', 'ANNA42')).toBe(
      '/account/subscription?apply=startup&ref=ANNA42#x'
    );
    const checkout = withPartnerRef('/account/?checkout=PROFESSIONAL&period=monthly', 'ANNA42');
    expect(checkout).toBe('/account/?checkout=PROFESSIONAL&period=monthly&ref=ANNA42');
    expect(modeFromPath(checkout)).toBe('signup');
  });

  it('leaves everything alone without a code, with a code already there, or outside the portal', () => {
    expect(withPartnerRef('/account/', null)).toBe('/account/');
    expect(withPartnerRef('/account/login?ref=OTHER1', 'ANNA42')).toBe('/account/login?ref=OTHER1');
    expect(withPartnerRef('/en/pricing', 'ANNA42')).toBe('/en/pricing');
    expect(withPartnerRef('/account-help', 'ANNA42')).toBe('/account-help');
    expect(withPartnerRef('https://evil.example/account/', 'ANNA42')).toBe(
      'https://evil.example/account/'
    );
  });
});

describe('portalHandoffUrl, the region picker hand-off', () => {
  it('carries the code beside utm and the email fragment', () => {
    const url = new URL(
      portalHandoffUrl(
        new URL(WK_ACCOUNT_DEFAULT_ORIGIN).host,
        '/account/',
        '?ref=anna42',
        { utm_source: 'hn' },
        'a@x.com'
      )
    );
    expect(url.pathname).toBe('/account/login');
    expect(url.searchParams.get('ref')).toBe('ANNA42');
    expect(url.searchParams.get('utm_source')).toBe('hn');
    expect(url.hash).toBe('#email=a%40x.com');
  });

  it('is the plain hand-off without a code', () => {
    expect(portalHandoffUrl(new URL(WK_ACCOUNT_DEFAULT_ORIGIN).host, '/account/', '?ref=x')).toBe(
      `${WK_ACCOUNT_DEFAULT_ORIGIN}/account/`
    );
  });
});

describe('carryVisitOnLinks', () => {
  function page(search: string) {
    const listeners = new Map<string, (event: { target: unknown }) => void>();
    const doc = {
      addEventListener: (type: string, l: (event: { target: unknown }) => void) => {
        listeners.set(type, l);
      },
      removeEventListener: (type: string) => {
        listeners.delete(type);
      },
    };
    const stop = carryVisitOnLinks(doc as unknown as Document, () => search);
    const use = (type: string, start: string) => {
      let href = start;
      const link = {
        getAttribute: () => href,
        setAttribute: (_name: string, value: string) => {
          href = value;
        },
      };
      listeners.get(type)?.({ target: { closest: () => link } });
      return href;
    };
    return { listeners, stop, use };
  }

  it.each(['pointerdown', 'click'])('adds the code to a portal link on %s', (type) => {
    expect(page('?ref=ANNA42').use(type, '/account/')).toBe('/account/login?ref=ANNA42');
  });

  it('changes nothing without a code, and stops when told', () => {
    expect(page('').use('click', '/account/')).toBe('/account/');
    const { listeners, stop } = page('?ref=ANNA42');
    expect(listeners.size).toBe(2);
    stop();
    expect(listeners.size).toBe(0);
  });
});

describe('where the code goes', () => {
  const read = (path: string) =>
    readFileSync(fileURLToPath(new URL(`../../${path}`, import.meta.url)), 'utf8');

  it('the region picker, mounted on every page, hands it over and carries it on links', () => {
    const picker = read('components/RegionPickerModal.tsx');
    expect(picker).toContain('portalHandoffUrl(');
    expect(picker).toContain('carryVisitOnLinks(');
    expect(read('layouts/BaseLayout.astro')).toContain('<RegionPickerModal');
  });

  it('nothing keeps the code in a cookie or in storage', () => {
    for (const path of ['utils/partner-ref.ts', 'components/pricing/PricingCalculator.astro']) {
      expect(read(path)).not.toMatch(/document\.cookie|localStorage|sessionStorage/);
    }
  });
});
