import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createCalculatorEstimator } from '../pricing/calculator-estimator';
import { createEstimator } from '../pricing/estimate-flow';
import { countryFromTrace, EU_COUNTRIES, vatRateFor } from '../pricing/vat-rates';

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
    expect([...EU_COUNTRIES].sort((a, b) => a.localeCompare(b))).toEqual(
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
  });

  // The page showed each country's own rate (Germany 19) while the invoice charged the Estonian one.
  it("shows every EU country the rate the invoice charges, the account server's own constant", () => {
    const billing = read('../../../../../private/account/src/services/billing-profile.service.ts');
    const rate = Number(/export const ESTONIAN_VAT_RATE_PERCENT = ([\d.]+);/.exec(billing)?.[1]);
    expect(rate).toBeGreaterThan(0);
    // The invoice has no other rate: the reverse charge and an export carry none, everyone else this one.
    expect(billing).toMatch(/taxRatePercent: [^\n]*\? 0 : ESTONIAN_VAT_RATE_PERCENT,/);
    for (const code of EU_COUNTRIES) expect(vatRateFor(code), code).toBe(rate);
  });

  it('wires the toggle through vatRateFor', () => {
    expect(read('../pricing/PricingVatToggle.astro')).toMatch(/vatRateFor\(code\)/);
  });
});

describe('PricingCalculator wiring (review cd5cf5e7.1)', () => {
  it('routes the estimate through createCalculatorEstimator with its labels and elements', () => {
    const source = read('../pricing/PricingCalculator.astro');
    const call = /createCalculatorEstimator<[^>]*>\(\{([\s\S]*?)\}\);/.exec(source);
    expect(call).not.toBeNull();
    for (const binding of ['labels', 'priceEl', 'errorEl']) {
      expect(call?.[1]).toMatch(new RegExp(`\\b${binding}\\b`));
    }
  });
});

describe('PricingCalculator failed estimate', () => {
  const run = async (fetchImpl: typeof fetch) => {
    const price = { text: '' };
    const error = { text: '' };
    const estimate = createEstimator<string>({
      url: '/x',
      errorLabel: 'Could not estimate',
      readInput: () => ({}),
      fetchImpl,
      view: {
        showLoading: () => {
          price.text = 'Loading';
        },
        showError: (message) => {
          price.text = '';
          error.text = message;
        },
        render: (resolution) => {
          price.text = resolution;
        },
      },
    });
    await estimate();
    return { price, error };
  };
  const reply = (ok: boolean, body: unknown) =>
    (async () => ({ ok, json: async () => body })) as unknown as typeof fetch;

  it('clears the loading label when the request throws', async () => {
    const { price, error } = await run((() =>
      Promise.reject(new Error('offline'))) as typeof fetch);
    expect(price.text).toBe('');
    expect(error.text).toBe('Could not estimate');
  });

  it('clears the loading label and shows the translated label, never the server message, on a non-ok reply', async () => {
    const { price, error } = await run(
      reply(false, { error: 'eligibility.kind: Invalid option: expected one of "individual"' })
    );
    expect(price.text).toBe('');
    expect(error.text).toBe('Could not estimate');
  });

  it('falls back to the label when an ok reply carries no resolution', async () => {
    const { price, error } = await run(reply(true, {}));
    expect(price.text).toBe('');
    expect(error.text).toBe('Could not estimate');
  });

  it('renders a good reply', async () => {
    const { price } = await run(reply(true, { resolution: '$99' }));
    expect(price.text).toBe('$99');
  });

  it('shows the loading label, then the error, on the calculator elements', async () => {
    const priceEl = { textContent: '' as string | null };
    const errorEl = { textContent: '' as string | null, hidden: true };
    const seen: Array<string | null> = [];
    const estimate = createCalculatorEstimator<string>({
      url: '/x',
      labels: { loading: 'Loading', error: 'Could not estimate' },
      readInput: () => ({}),
      priceEl,
      errorEl,
      render: () => {},
      fetchImpl: (() => {
        seen.push(priceEl.textContent);
        return Promise.resolve({ ok: false, json: () => Promise.resolve({}) });
      }) as unknown as typeof fetch,
    });
    await estimate();
    expect(seen).toEqual(['Loading']);
    expect(priceEl.textContent).toBe('');
    expect(errorEl).toEqual({ textContent: 'Could not estimate', hidden: false });
  });

  it('hands a good reply to the render callback and leaves the error hidden', async () => {
    const priceEl = { textContent: '' as string | null };
    const errorEl = { textContent: '' as string | null, hidden: true };
    const rendered: string[] = [];
    const estimate = createCalculatorEstimator<string>({
      url: '/x',
      labels: { loading: 'Loading', error: 'Could not estimate' },
      readInput: () => ({}),
      priceEl,
      errorEl,
      render: (resolution) => rendered.push(resolution),
      fetchImpl: reply(true, { resolution: '$99' }),
    });
    await estimate();
    expect(rendered).toEqual(['$99']);
    expect(errorEl.hidden).toBe(true);
  });
});
