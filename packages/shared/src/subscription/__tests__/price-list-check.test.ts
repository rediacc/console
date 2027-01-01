import { describe, expect, it } from 'vitest';
import {
  checkList,
  isNearAgain,
  isWorthReporting,
  LIST_MOVE_PCT,
  niceMonthCents,
  nicePlans,
  rateDayOf,
  readyOf,
} from '../price-list-check.js';
import {
  type CurrencyPriceList,
  LIST_CURRENCIES,
  type ListCurrency,
  PRICE_LISTS,
  priceListOn,
} from '../price-lists.js';

const TODAY = '2027-03-29';
const list = (currency: ListCurrency) => priceListOn(currency, TODAY);
/** The rate of a list, moved by a factor. */
const rate = (currency: ListCurrency, by = 1) => ({
  day: '2027-03-26',
  perEur: String(Number((Number(list(currency).perEur) * by).toFixed(6))),
  usdPerEur: list(currency).usdPerEur,
});

describe('the rule for nice prices', () => {
  it('gives the prices decided on 2026-12-24 out of the dollar prices', () => {
    for (const currency of LIST_CURRENCIES) {
      const { plans, madeFrom } = PRICE_LISTS[currency][1] as CurrencyPriceList;
      expect(nicePlans(list(currency), madeFrom), currency).toEqual(plans);
    }
  });

  it('ends a month in 5 or 9 below 100, in 9 above, and takes the nearest', () => {
    const nice = (units: number) => niceMonthCents(units * 100, 'gbp') / 100;
    expect([51.45, 64.55, 43, 53.97, 52, 52.1].map(nice)).toEqual([49, 65, 45, 55, 49, 55]);
    expect([84.68, 99.05, 102.2, 106.2, 128.3, 430.9].map(nice)).toEqual([
      85, 99, 99, 109, 129, 429,
    ]);
    // A forint is worth so little that hundreds take the place of units.
    expect(niceMonthCents(1_885_900, 'huf')).toBe(1_890_000);
  });
});

describe('the look at a list each week', () => {
  it('is silent about every list at the rate it was made with', () => {
    for (const currency of LIST_CURRENCIES) {
      const look = checkList(currency, rate(currency), TODAY);
      expect(look.away, currency).toBe(false);
      expect(Math.abs(look.movePct)).toBeLessThan(LIST_MOVE_PCT);
    }
  });

  it('names the plan that is farthest away, and ready prices', () => {
    // 55 dollars are 47.3 pounds then, 69 are 59.4.
    const look = checkList('gbp', rate('gbp', 1.1), TODAY);
    expect(look).toMatchObject({ away: true, plan: 'BUSINESS', changes: true });
    expect(look.movePct).toBeCloseTo(-7.35, 1);
    expect(look.prices).toEqual({
      PROFESSIONAL: { monthlyCents: 4_900, annualCents: 49_000 },
      BUSINESS: { monthlyCents: 5_900, annualCents: 59_000 },
    });
  });

  it('sees a list that became too dear, and one that no nicer number helps', () => {
    expect(checkList('gbp', rate('gbp', 0.9), TODAY).movePct).toBeGreaterThan(LIST_MOVE_PCT);
    // 51.9 euros: 49 is still nearer than 55.
    const euros = checkList('eur', { day: TODAY, perEur: '1', usdPerEur: '1.06' }, TODAY);
    expect(euros).toMatchObject({ away: true, changes: false });
  });

  it('never finds the dollar list away from itself', () => {
    expect(checkList('usd', rate('usd', 2), TODAY)).toMatchObject({ away: false, movePct: 0 });
  });

  it('counts the new lists of the last twelve months, the first one not', () => {
    expect(checkList('gbp', rate('gbp'), TODAY).changesInAYear).toBe(1);
    expect(checkList('gbp', rate('gbp'), '2028-03-29').changesInAYear).toBe(0);
  });
});

describe('the rates of a list', () => {
  it('are its own and those of the dollar, and none when the bank has none', () => {
    const file = { day: TODAY, perEur: { usd: '1.07', gbp: '0.84' } };
    expect(rateDayOf('gbp', file)).toEqual({ day: TODAY, perEur: '0.84', usdPerEur: '1.07' });
    expect(rateDayOf('eur', file)?.perEur).toBe('1');
    expect(rateDayOf('usd', file)?.perEur).toBe('1.07');
    expect(rateDayOf('huf', file)).toBeNull();
    expect(rateDayOf('gbp', { day: TODAY, perEur: { gbp: '0.84' } })).toBeNull();
  });
});

describe('a report', () => {
  const [now, next] = ['4900/6500', '5500/6900'];
  const reported = { version: 2, movePct: -6.4, ready: now };
  const look = (movePct: number, ready = now, version = 2) => ({ version, movePct, ready });
  it('comes once for a distance, and again for a larger one, the other side or a new list', () => {
    expect(isWorthReporting(look(-6.4), null)).toBe(true);
    expect(isWorthReporting(look(-6.9), reported)).toBe(false);
    expect(isWorthReporting(look(-5.2), reported)).toBe(false);
    expect(isWorthReporting(look(-7.5), reported)).toBe(true);
    expect(isWorthReporting(look(6.4), reported)).toBe(true);
    expect(isWorthReporting(look(-6.4, now, 3), reported)).toBe(true);
  });

  it('comes again when the ready prices are others than the ones it named', () => {
    expect(isWorthReporting(look(-6.5, next), reported)).toBe(true);
    // Euros on 2026-12-24: the nearest nice prices are those of today at 1.0650 dollars, and others at 1.0575.
    const at = (usdPerEur: string) =>
      checkList('eur', { day: TODAY, perEur: '1', usdPerEur }, TODAY);
    const [first, second] = [at('1.0650'), at('1.0575')];
    expect([first.changes, second.changes]).toEqual([false, true]);
    const told = { version: 2, movePct: first.movePct, ready: readyOf(first) };
    expect(
      isWorthReporting({ version: 2, movePct: second.movePct, ready: readyOf(second) }, told)
    ).toBe(true);
  });

  it('never comes for a list that is near enough', () => {
    expect(isWorthReporting(look(5), null)).toBe(false);
  });

  it('is forgotten only when the list is clearly near, so one that swings around the limit is named once', () => {
    const over = (movePct: number) => isNearAgain(movePct, -5.4);
    expect([-5, -4.2, 5.1].map(over)).toEqual([false, false, false]);
    // Inside the limit on the other side it is over too.
    expect([-3.9, 0, 3.9, 4.6].map(over)).toEqual([true, true, true, true]);
  });
});
