import { describe, expect, it } from 'vitest';
import { CREDIT_USD } from '../../ai-credits/price-table.js';
import { EUR_PRICE_LISTS } from '../eur-prices.js';
import {
  aiCreditsEurCents,
  cleanEuros,
  EUR_SERVICE_TABLES,
  eurListOf,
  eurServiceAmount,
} from '../eur-services.js';

describe('the euro figures of services', () => {
  it('has a table for every euro price list', () => {
    expect(EUR_SERVICE_TABLES.map((table) => table.version)).toEqual(
      EUR_PRICE_LISTS.map((list) => list.version)
    );
  });

  it('follows the rule, and stays close to the rate', () => {
    for (const { version, figures } of EUR_SERVICE_TABLES) {
      const { usdPerEur } = eurListOf(version);
      for (const [usd, euros] of Object.entries(figures)) {
        expect(euros, `$${usd}`).toBe(cleanEuros(Number(usd), usdPerEur));
        const exact = Number(usd) / Number(usdPerEur);
        expect(Math.abs(euros - exact) / exact, `$${usd}`).toBeLessThan(0.02);
      }
    }
  });

  it('turns the example of the ruling into 4,700 euros', () => {
    expect(eurServiceAmount(5_000, 1)).toBe(4_700);
  });

  it('keeps an amount that was decided in euros, and rounds one it does not know', () => {
    expect(eurServiceAmount(9_900, 1)).toBe(9_900);
    expect(eurServiceAmount(12_345, 1)).toBe(12_000);
    expect(eurServiceAmount(0, 1)).toBe(0);
  });

  it('sells AI credits at one price for 1,000', () => {
    expect(aiCreditsEurCents(1_000, 1)).toBe(94);
    expect(aiCreditsEurCents(50_000, 1)).toBe(4_700);
    // Exactly 117.5 cents.
    expect(aiCreditsEurCents(1_250, 1)).toBe(118);
    expect(eurServiceAmount(1_000 * CREDIT_USD, 1)).toBe(0.94);
  });
});
