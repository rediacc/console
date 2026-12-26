import { describe, expect, it } from 'vitest';
import {
  EU_COUNTRIES,
  EU_STANDARD_VAT,
  EU_VAT_CHECKS,
  euVatPct,
  staleVatChecks,
  vatCents,
} from '../eu-vat.js';

describe('the VAT table', () => {
  it('has 27 countries, each with rising days and rates the EU allows', () => {
    expect(EU_COUNTRIES).toHaveLength(27);
    for (const country of EU_COUNTRIES) {
      const days = EU_STANDARD_VAT[country].map((rate) => rate.from);
      expect(
        days.every((day, i) => i === 0 || days[i - 1] < day),
        country
      ).toBe(true);
      for (const { pct } of EU_STANDARD_VAT[country]) {
        expect(pct, country).toBeGreaterThanOrEqual(15);
        expect(pct, country).toBeLessThanOrEqual(27);
      }
    }
  });

  // The rates the Taxes in Europe database gave for 2026-12-23 and for 2027-01-01.
  it('holds the rates read from the official source', () => {
    const read: Record<string, number> = {
      AT: 20,
      BE: 21,
      BG: 20,
      CY: 19,
      CZ: 21,
      DE: 19,
      DK: 25,
      EE: 24,
      GR: 24,
      ES: 21,
      FI: 25.5,
      FR: 20,
      HR: 25,
      HU: 27,
      IE: 23,
      IT: 22,
      LT: 21,
      LU: 17,
      LV: 21,
      MT: 18,
      NL: 21,
      PL: 23,
      PT: 23,
      RO: 21,
      SE: 25,
      SI: 22,
      SK: 23,
    };
    for (const day of ['2026-12-23', '2027-01-01']) {
      expect(Object.fromEntries(EU_COUNTRIES.map((c) => [c, euVatPct(c, day)]))).toEqual(read);
    }
  });

  it('every rate names its source and was checked in the same round', () => {
    const newest = Object.values(EU_VAT_CHECKS)
      .map((check) => check.checkedOn)
      .sort()
      .at(-1) as string;
    expect(staleVatChecks(newest)).toEqual([]);
    expect(new Set(Object.keys(EU_VAT_CHECKS))).toEqual(new Set(EU_COUNTRIES));
  });

  it('finds a missing, an old, a future and an unreadable check date', () => {
    const rates = { AT: 1, BE: 1, BG: 1, CY: 1, CZ: 1, DE: 1 };
    const at = (checkedOn: string, source = 'x') => ({ checkedOn, source });
    const checks = {
      AT: at('2026-07-01'),
      BE: at('2026-06-30'),
      CY: at('2027-02-01'),
      CZ: at('soon'),
      DE: at('2026-12-01', ''),
    };
    expect(staleVatChecks('2027-01-01', checks, rates)).toEqual(['BE', 'BG', 'CY', 'CZ', 'DE']);
    expect(staleVatChecks('2026-08-31', { AT: at('2026-02-28') }, { AT: 1 })).toEqual([]);
  });
});

it('rounds VAT to the nearest cent, also for a half percent and for money off', () => {
  expect(vatCents(100, 25.5)).toBe(26);
  expect(vatCents(10_000, 25.5)).toBe(2550);
  expect(vatCents(-10_000, 19)).toBe(-1900);
  expect(vatCents(9_999_999_999, 27)).toBe(2_700_000_000);
  expect(vatCents(50, 19)).toBe(10);
});
