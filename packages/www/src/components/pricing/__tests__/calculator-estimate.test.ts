import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createCalculatorEstimator } from '../calculator-estimator';
import { createEstimator } from '../estimate-flow';

const read = (rel: string): string =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');

describe('PricingCalculator wiring (review cd5cf5e7.1)', () => {
  it('routes the estimate through createCalculatorEstimator with its labels and elements', () => {
    const source = read('../PricingCalculator.astro');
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
    const stale: boolean[] = [];
    const estimate = createCalculatorEstimator<string>({
      url: '/x',
      labels: { loading: 'Loading', error: 'Could not estimate' },
      readInput: () => ({}),
      priceEl,
      errorEl,
      render: () => {},
      setStale: (on) => stale.push(on),
      fetchImpl: (() => {
        seen.push(priceEl.textContent);
        return Promise.resolve({ ok: false, json: () => Promise.resolve({}) });
      }) as unknown as typeof fetch,
    });
    await estimate();
    expect(seen).toEqual(['Loading']);
    expect(priceEl.textContent).toBe('');
    expect(errorEl).toEqual({ textContent: 'Could not estimate', hidden: false });
    // The amounts below are those of an older question, and stay away beside the error.
    expect(stale).toEqual([true]);
  });

  it('hands a good reply to the render callback and leaves the error hidden', async () => {
    const priceEl = { textContent: '' as string | null };
    const errorEl = { textContent: '' as string | null, hidden: true };
    const rendered: string[] = [];
    const stale: boolean[] = [];
    const estimate = createCalculatorEstimator<string>({
      url: '/x',
      labels: { loading: 'Loading', error: 'Could not estimate' },
      readInput: () => ({}),
      priceEl,
      errorEl,
      render: (resolution) => rendered.push(resolution),
      setStale: (on) => stale.push(on),
      fetchImpl: reply(true, { resolution: '$99' }),
    });
    await estimate();
    expect(rendered).toEqual(['$99']);
    expect(stale).toEqual([true, false]);
    expect(errorEl.hidden).toBe(true);
  });
});
