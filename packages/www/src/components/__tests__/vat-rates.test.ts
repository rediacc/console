import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { countryFromTrace, VAT_RATES_PERCENT, vatRateFor } from '../pricing/vat-rates';

const read = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

const TRACE = 'fl=1\nh=www.example.com\nip=203.0.113.9\nloc=DE\ntls=TLSv1.3\n';

describe('countryFromTrace', () => {
  it('reads the loc line of a Cloudflare trace body', () => {
    expect(countryFromTrace(TRACE)).toBe('DE');
  });

  it('returns null for an empty body, a missing loc line and a malformed code', () => {
    expect(countryFromTrace('')).toBeNull();
    expect(countryFromTrace('fl=1\nh=x\n')).toBeNull();
    expect(countryFromTrace('loc=de\n')).toBeNull();
    expect(countryFromTrace('xloc=DE\n')).toBeNull();
  });
});

describe('VAT rates', () => {
  it('lists exactly the 27 EU member states', () => {
    expect(Object.keys(VAT_RATES_PERCENT).sort((a, b) => a.localeCompare(b))).toEqual(
      'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE'
        .split(' ')
        .sort((a, b) => a.localeCompare(b))
    );
  });

  it('gives a non-EU customer no rate, as an export of services', () => {
    for (const code of ['GB', 'NO', 'CH', 'TR', 'US', 'JP']) {
      expect(vatRateFor(code), code).toBeUndefined();
    }
    expect(vatRateFor(null)).toBeUndefined();
    expect(vatRateFor('DE')).toBe(19);
  });

  it('wires the toggle through vatRateFor', () => {
    expect(read('../pricing/PricingVatToggle.astro')).toMatch(/vatRateFor\(code\)/);
  });
});

describe('PricingCalculator failed estimate', () => {
  it('clears the loading label on both error paths', () => {
    const src = read('../pricing/PricingCalculator.astro');
    expect(src).toMatch(
      /function showError\(message: string\): void \{\s*priceEl\.textContent = '';/
    );
    expect(src).toMatch(/showError\(body\?\.error \?\? labels\.error\)/);
    expect(src).toMatch(/catch \{[^}]*showError\(labels\.error\)/);
  });
});
