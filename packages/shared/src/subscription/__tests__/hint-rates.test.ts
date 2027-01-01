import { describe, expect, it } from 'vitest';
import { normalizePlace } from '../../locale/visitor-place.js';
import { EU_COUNTRIES } from '../eu-vat.js';
import {
  centsAtRates,
  type HintInput,
  hintOf,
  isOfficialRate,
  localMoneyOf,
  type RateFile,
} from '../hint-rates.js';
import {
  ALL_LISTS_OFF,
  convertCents,
  LIST_CURRENCIES,
  type ListSwitches,
  openLists,
} from '../price-lists.js';

/** Rates of the European Central Bank of Tuesday, 2026-12-22. */
const FILE: RateFile = {
  day: '2026-12-22',
  perEur: {
    usd: '1.069',
    gbp: '0.83609',
    huf: '366.55',
    pln: '4.4338',
    chf: '0.9247',
    jpy: '172.84',
    idr: '19702.15',
  },
};
const ALL_ON = Object.fromEntries(LIST_CURRENCIES.map((c) => [c, true])) as ListSwitches;

const hint = (country: string | null, input: Partial<HintInput> = {}) =>
  hintOf({
    cents: 55_000,
    currency: 'usd',
    country,
    open: openLists(country, ALL_LISTS_OFF),
    file: FILE,
    today: '2026-12-23',
    ...input,
  });

describe('the amount in local money', () => {
  it('is the price at the official rate with its day, three figures long and never below it', () => {
    // 550 x 4.4338 / 1.069 = 2281.18 zloty
    expect(hint('PL')).toEqual({ currency: 'pln', cents: 229_000, digits: 0, day: '2026-12-22' });
    // 47 euros = 208.39 zloty
    expect(hint('PL', { currency: 'eur', cents: 4_700 })?.cents).toBe(20_900);
    for (const cents of [1, 99, 5_300, 123_456, 50_000_000]) {
      const exact = (cents * 4.4338) / 1.069;
      const about = hint('PL', { cents })?.cents ?? 0;
      expect(about).toBeGreaterThanOrEqual(Math.floor(exact));
      expect(about).toBeLessThanOrEqual(Math.max(exact * 1.011, exact + 1));
    }
  });

  it('shows the small unit only for a small amount, and never where the money has none', () => {
    expect(hint('CH', { cents: 2_000 })).toMatchObject({ cents: 1_730, digits: 2 });
    expect(hint('CH', { cents: 5_300 })).toMatchObject({ cents: 4_590, digits: 2 });
    expect(hint('JP', { cents: 25 })).toMatchObject({ currency: 'jpy', cents: 4_100, digits: 0 });
    expect(hint('ID')).toMatchObject({ currency: 'idr', digits: 0 });
    expect((hint('ID')?.cents ?? 1) % 100).toBe(0);
  });

  it.each([['TW'], ['IQ'], ['AE'], ['XX'], [null]])(
    'is missing for %s, which has no official rate',
    (c) => {
      expect(hint(c)).toBeNull();
    }
  );

  it('is missing where a price list in the money of the country is open', () => {
    const hungary = (switches: ListSwitches) =>
      hint('HU', { currency: 'eur', open: openLists('HU', switches) });
    expect(hungary(ALL_LISTS_OFF)?.currency).toBe('huf');
    expect(hungary(ALL_ON)).toBeNull();
    expect(hint('DE', { currency: 'eur' })).toBeNull();
    // Dollars are the list of today in Montenegro, which pays in euros.
    expect(hint('ME')).toMatchObject({ currency: 'eur' });
  });

  it('is missing for a price of nothing or below, and for one that is no number of cents', () => {
    for (const cents of [0, -5_300, 0.5, Number.NaN]) expect(hint('PL', { cents })).toBeNull();
  });
});

describe('the day of the rate', () => {
  const on = (today: string, day = '2026-12-22') => hint('PL', { today, file: { ...FILE, day } });

  it('may be the last one before a weekend or the longest holiday', () => {
    expect(on('2026-12-20', '2026-12-18')?.day).toBe('2026-12-18');
    // Thursday before Easter to the morning after the first rate is out again.
    expect(on('2026-04-08', '2026-04-02')?.day).toBe('2026-04-02');
  });

  it('is never more than a week old, never in the future and never unreadable', () => {
    expect(on('2026-12-29')).not.toBeNull();
    expect(on('2026-12-30')).toBeNull();
    expect(on('2026-12-21')).toBeNull();
    expect(on('2026-12-23', '')).toBeNull();
    expect(on('')).toBeNull();
  });

  it('gives no hint without a file, or when the file has no usable rate of one of the two', () => {
    const without = (perEur: RateFile['perEur']) => hint('PL', { file: { ...FILE, perEur } });
    expect(hint('PL', { file: null })).toBeNull();
    expect(without({ usd: '1.069' })).toBeNull();
    expect(without({ pln: '4.4338' })).toBeNull();
    for (const pln of ['0', '-4', '4,43', 'N/A', '']) {
      expect(without({ usd: '1.069', pln })).toBeNull();
    }
  });
});

describe('the money of a country', () => {
  it('is read from a place and from the code of a tax number', () => {
    expect(localMoneyOf('pl')).toBe('pln');
    expect(localMoneyOf('CA/quebec')).toBe('cad');
    expect(localMoneyOf('EL')).toBe('eur');
    expect(localMoneyOf('UK')).toBe('gbp');
  });

  it('is known for every country of the Union', () => {
    expect(EU_COUNTRIES.filter((country) => localMoneyOf(country) === null)).toEqual([]);
    expect(EU_COUNTRIES.filter((country) => localMoneyOf(country) !== 'eur').sort()).toEqual(
      ['CZ', 'DK', 'HU', 'PL', 'RO', 'SE'].filter((country) => EU_COUNTRIES.includes(country))
    );
    expect(normalizePlace('TW')).toBe('TW');
  });
});

describe('cents at official rates', () => {
  it('rounds half away from zero, the same way back and forth of the sign', () => {
    expect(centsAtRates(30_000, '1.0842', '1')).toBe(27_670);
    expect(centsAtRates(1, '2', '1')).toBe(1);
    expect(centsAtRates(-1, '2', '1')).toBe(-1);
    expect(Object.is(centsAtRates(0, '2', '1'), 0)).toBe(true);
    expect(centsAtRates(18_860_000, '366.55', '1')).toBe(51_453);
  });

  it('agrees with the lists where both know the money', () => {
    const [gbp, usd] = [
      { currency: 'gbp' as const, perEur: '0.83609', usdPerEur: '1.069' },
      { currency: 'usd' as const, perEur: '1.069', usdPerEur: '1.069' },
    ];
    for (const cents of [1, 99, 4_100, 43_000, 1_234_567]) {
      expect(centsAtRates(cents, gbp.perEur, usd.perEur)).toBe(convertCents(cents, gbp, usd));
    }
  });

  it('refuses what is no rate', () => {
    for (const rate of ['', '0', '0.000', '-1', '1,2', '1.0842001', 'x', '1e3']) {
      expect(isOfficialRate(rate)).toBe(false);
      expect(() => centsAtRates(100, rate, '1')).toThrow(RangeError);
    }
    for (const rate of ['1', '0.83609', '19702.15']) expect(isOfficialRate(rate)).toBe(true);
  });
});
