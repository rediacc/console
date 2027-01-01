import { describe, expect, it } from 'vitest';
import { PLAN_PRICING, YEAR_COSTS_MONTHS } from '../constants.js';
import { EU_COUNTRIES } from '../eu-vat.js';
import {
  currencyOf,
  dollarPricesNow,
  EUR_PRICE_LISTS,
  EURO_BILLING_COUNTRIES,
  eurFinalCents,
  eurPriceOf,
  priceIn,
} from '../eur-prices.js';
import { aiCreditsEurCents, eurServiceAmount } from '../eur-services.js';
import { LIST_MOVE_PCT, nicePlans } from '../price-list-check.js';
import {
  ALL_LISTS_OFF,
  aiCreditsCents,
  type CurrencyPriceList,
  convertCents,
  currencyAtRenewal,
  EEA_COUNTRIES,
  finalCents,
  LIST_CURRENCIES,
  type ListCurrency,
  type ListSwitches,
  listForOrder,
  listPriceCents,
  minorDigits,
  openLists,
  PRICE_LISTS,
  priceInList,
  priceListOn,
  priceListVersion,
  roundMoney,
  SERVICE_DOLLARS,
  serviceAmount,
  vatInCurrency,
} from '../price-lists.js';

const DAY = '2026-12-24';
const ALL_ON = Object.fromEntries(LIST_CURRENCIES.map((c) => [c, true])) as ListSwitches;
const NEW_LISTS = LIST_CURRENCIES.filter((c) => c !== 'eur' && c !== 'usd');
const now = (currency: ListCurrency) => priceListOn(currency, DAY);
const figures = ({ plans, pass }: Pick<CurrencyPriceList, 'plans' | 'pass'>) =>
  [plans.PROFESSIONAL, plans.BUSINESS, pass].flatMap((p) => [p.monthlyCents, p.annualCents]);
const everyList = LIST_CURRENCIES.flatMap((currency) => PRICE_LISTS[currency]);
const distance = (cents: number, usdCents: number, list: CurrencyPriceList) => {
  const exact = (usdCents * Number(list.perEur)) / Number(list.usdPerEur);
  return Math.abs(cents - exact) / exact;
};

describe('the nine price lists', () => {
  it('are nine, each with versions that rise in number and day', () => {
    expect(new Set(LIST_CURRENCIES).size).toBe(9);
    for (const currency of LIST_CURRENCIES) {
      PRICE_LISTS[currency].forEach((list, i, lists) => {
        expect(list.currency).toBe(currency);
        expect(list.version).toBe(i + 1);
        expect(list.rateDay <= list.from).toBe(true);
        if (i > 0) expect(list.from > (lists[i - 1] as CurrencyPriceList).from).toBe(true);
      });
    }
  });

  it('follow the dollar list by the rule of their version', () => {
    for (const list of everyList) {
      const dollars = figures(list.madeFrom);
      const { plans, pass } = list;
      if (list.version === 1) {
        // The first version: the rate, to a round amount.
        expect(figures(list), list.currency).toEqual(dollars.map((usd) => priceInList(usd, list)));
        figures(list).forEach((cents, i) => {
          expect(distance(cents, dollars[i] as number, list), list.currency).toBeLessThan(0.015);
        });
        continue;
      }
      expect(plans, list.currency).toEqual(nicePlans(list, list.madeFrom));
      expect(distance(pass.annualCents, list.madeFrom.pass.annualCents, list)).toBeLessThan(0.015);
      for (const plan of ['PROFESSIONAL', 'BUSINESS'] as const) {
        const usd = list.madeFrom.plans[plan];
        expect(distance(plans[plan].monthlyCents, usd.monthlyCents, list)).toBeLessThan(
          LIST_MOVE_PCT / 100
        );
      }
    }
  });

  it('ask for ten months where somebody pays by the year', () => {
    for (const list of LIST_CURRENCIES.map(now)) {
      for (const { monthlyCents, annualCents } of Object.values(list.plans)) {
        expect(annualCents, list.currency).toBe(monthlyCents * YEAR_COSTS_MONTHS);
      }
    }
    for (const { monthlyPriceCents, annualPriceCents } of Object.values(PLAN_PRICING)) {
      expect(annualPriceCents).toBe(monthlyPriceCents * YEAR_COSTS_MONTHS);
    }
  });

  // A failure here means: the dollar prices changed. Add a version to every list, do not edit one.
  it('were made from the dollar prices of today', () => {
    for (const currency of LIST_CURRENCIES) {
      expect(PRICE_LISTS[currency].at(-1)?.madeFrom, currency).toEqual(dollarPricesNow());
    }
    expect(figures(now('usd'))).toEqual(figures(dollarPricesNow()));
  });

  it('keep the figures of a version for good', () => {
    const first = Object.fromEntries(
      LIST_CURRENCIES.map((c) => [c, figures(priceListVersion(c, 1)).map((cents) => cents / 100)])
    );
    expect(first).toEqual({
      eur: [50, 514, 63, 655, 47, 187],
      usd: [53, 550, 67, 700, 50, 200],
      gbp: [41, 430, 52, 547, 39, 156],
      aud: [82, 847, 103, 1_078, 77, 308],
      cad: [76, 789, 96, 1_005, 72, 287],
      nzd: [99, 1_022, 125, 1_301, 93, 372],
      sgd: [69, 716, 87, 911, 65, 260],
      hkd: [415, 4_310, 525, 5_485, 390, 1_565],
      huf: [18_200, 188_600, 23_000, 240_000, 17_100, 68_600],
    });
    // Decided on 2026-12-24.
    const second = Object.fromEntries(
      LIST_CURRENCIES.map((c) => [c, figures(priceListVersion(c, 2)).map((cents) => cents / 100)])
    );
    expect(second).toEqual({
      eur: [49, 490, 65, 650, 47, 187],
      usd: [55, 550, 69, 690, 50, 200],
      gbp: [45, 450, 55, 550, 39, 156],
      aud: [85, 850, 109, 1_090, 77, 308],
      cad: [79, 790, 99, 990, 72, 287],
      nzd: [99, 990, 129, 1_290, 93, 372],
      sgd: [69, 690, 89, 890, 65, 260],
      hkd: [429, 4_290, 539, 5_390, 390, 1_565],
      huf: [18_900, 189_000, 23_900, 239_000, 17_100, 68_600],
    });
  });

  it('are cheaper by the year than by the month', () => {
    for (const list of everyList) {
      for (const { monthlyCents, annualCents } of Object.values(list.plans)) {
        expect(monthlyCents * 12, list.currency).toBeGreaterThan(annualCents);
      }
    }
  });

  it('hold the euro list and the euro figures of today without a change', () => {
    expect(PRICE_LISTS.eur.map(({ currency: _c, perEur: _p, ...list }) => list)).toEqual(
      EUR_PRICE_LISTS
    );
    const eur = priceListVersion('eur', 1);
    for (let usd = 1; usd < 200_000; usd += 37) {
      expect(priceInList(usd, eur)).toBe(eurPriceOf(usd, eur.usdPerEur));
    }
    for (const usd of [90_000, ...figures(dollarPricesNow())]) {
      expect(priceInList(usd, now('eur'))).toBe(priceIn(usd, 'DE', DAY).cents);
    }
    for (const usd of [...SERVICE_DOLLARS, 12_345]) {
      expect(serviceAmount(usd, eur)).toBe(eurServiceAmount(usd, 1));
    }
    expect(aiCreditsCents(50_000, eur)).toBe(aiCreditsEurCents(50_000, 1));
    expect(finalCents(51_400, 'EE', DAY, 'eur')).toBe(eurFinalCents(51_400, 'EE', DAY));
  });

  it('refuses a version that does not exist', () => {
    expect(() => priceListVersion('gbp', 99)).toThrow(RangeError);
  });

  it('reads one unit price', () => {
    expect(listPriceCents(now('gbp'), 'PROFESSIONAL', 'annual')).toBe(45_000);
    expect(listPriceCents(now('gbp'), 'pass', 'monthly')).toBe(3_900);
  });
});

it('a dollar price of the list is the price of the same plan in another list, never a conversion', () => {
  for (const list of everyList) {
    expect(figures(list.madeFrom).map((usd) => priceInList(usd, list))).toEqual(figures(list));
  }
  // Enterprise has no figure of its own.
  expect(priceInList(90_000, now('eur'))).toBe(84_200);
});

describe('services, thresholds and AI credits', () => {
  it('stay within two percent of the dollar figure, or half a cent', () => {
    for (const currency of NEW_LISTS) {
      for (const usd of SERVICE_DOLLARS) {
        const list = now(currency);
        const cents = Math.round(serviceAmount(usd, list) * 100);
        const exact = (usd * 100 * Number(list.perEur)) / Number(list.usdPerEur);
        expect(Math.abs(cents - exact), `$${usd} in ${currency}`).toBeLessThanOrEqual(
          Math.max(exact * 0.02, 0.5)
        );
      }
    }
  });

  it('stand in the table as the rule makes them', () => {
    for (const currency of NEW_LISTS) {
      for (const list of PRICE_LISTS[currency]) {
        const { services, ...bare } = list;
        expect(services, currency).toHaveLength(SERVICE_DOLLARS.length);
        expect(services, currency).toEqual(SERVICE_DOLLARS.map((usd) => serviceAmount(usd, bare)));
      }
    }
  });

  it('take a third digit only where two are too far away', () => {
    expect(serviceAmount(5_000, now('gbp'))).toBe(3_900);
    expect(serviceAmount(15_000, now('gbp'))).toBe(11_700);
    expect(serviceAmount(300, now('huf'))).toBe(103_000);
    expect(serviceAmount(0.25, now('gbp'))).toBe(0.2);
    expect(serviceAmount(0, now('huf'))).toBe(0);
    expect(serviceAmount(9_900, now('usd'))).toBe(9_900);
  });

  it('never reverse the order of two dollar figures', () => {
    // Euros are left out: one amount there was decided and does not follow the rule.
    for (const currency of NEW_LISTS) {
      const amounts = [...SERVICE_DOLLARS]
        .sort((a, b) => a - b)
        .map((usd) => serviceAmount(usd, now(currency)));
      expect(amounts, currency).toEqual([...amounts].sort((a, b) => a - b));
    }
  });

  it('sell AI credits at one price for 1,000', () => {
    expect(aiCreditsCents(50_000, now('usd'))).toBe(5_000);
    expect(aiCreditsCents(50_000, now('gbp'))).toBe(3_900);
    expect(aiCreditsCents(1_500, now('huf'))).toBe(51_000);
    // Exact halves go up: 117.5 and 19.25 times 1,000 hundredths.
    expect(aiCreditsCents(1_250, now('eur'))).toBe(118);
    for (const currency of LIST_CURRENCIES.filter((c) => c !== 'huf')) {
      const thousand = BigInt(aiCreditsCents(1_000, now(currency)));
      for (let credits = 250; credits <= 300_000; credits += 250) {
        const exact = (BigInt(credits) * thousand * 2n + 1_000n) / 2_000n;
        expect(aiCreditsCents(credits, now(currency)), `${credits} ${currency}`).toBe(
          Number(exact)
        );
      }
    }
  });
});

describe('the smallest unit of a currency', () => {
  it('leaves no part of a forint anywhere', () => {
    const huf = now('huf');
    const cents = [
      ...figures(huf),
      ...SERVICE_DOLLARS.map((usd) => serviceAmount(usd, huf) * 100),
      aiCreditsCents(1_001, huf),
      convertCents(12_345, now('eur'), huf),
      vatInCurrency(18_300, 25.5, 'huf'),
      roundMoney(12_345, 'huf'),
    ];
    for (const amount of cents) expect(amount % 100).toBe(0);
    expect(minorDigits('huf')).toBe(0);
    expect(minorDigits('hkd')).toBe(2);
  });

  it('rounds half away from zero, so a refund mirrors its charge', () => {
    expect(roundMoney(12_350, 'huf')).toBe(12_400);
    expect(roundMoney(-12_350, 'huf')).toBe(-12_400);
    expect(Object.is(roundMoney(-10, 'huf'), 0)).toBe(true);
    expect(roundMoney(12_345.5, 'gbp')).toBe(12_346);
  });

  it('gives a refund the VAT of its charge', () => {
    expect([vatInCurrency(5_000, 27, 'huf'), vatInCurrency(-5_000, 27, 'huf')]).toEqual([
      1_400, -1_400,
    ]);
    expect([vatInCurrency(50, 19, 'eur'), vatInCurrency(-50, 19, 'eur')]).toEqual([10, -10]);
    expect(Object.is(vatInCurrency(-1, 19, 'eur'), 0)).toBe(true);
    for (let net = 1; net < 20_000; net += 77) {
      for (const currency of ['huf', 'eur'] as const) {
        const charge = finalCents(net, 'HU', DAY, currency) as number;
        expect(finalCents(-net, 'HU', DAY, currency), `${net} ${currency}`).toBe(
          charge === 0 ? 0 : -charge
        );
      }
    }
  });

  it('gives whole forint for a share of a month as well', () => {
    // 123.45 forint are 123, and 27% of 123 are 33.21.
    expect(finalCents(12_345, 'HU', DAY, 'huf')).toBe(15_600);
    expect(finalCents(12_345, 'HU', DAY, 'eur')).toBe(15_678);
  });

  it('rounds the VAT once', () => {
    // 25.5% of 183 forint is 46.665; of 97 it is 24.735.
    expect(vatInCurrency(18_300, 25.5, 'huf')).toBe(4_700);
    // 0.495 forint: by way of 0.50 it would become 1.
    expect(vatInCurrency(300, 16.5, 'huf')).toBe(0);
    expect(vatInCurrency(43_000, 24, 'gbp')).toBe(10_320);
    expect(finalCents(18_860_000, 'HU', DAY, 'huf')).toBe(23_952_200);
    expect(finalCents(43_000, 'US', DAY, 'gbp')).toBeNull();
  });
});

describe('the way between two lists', () => {
  it('uses the rates of the lists and comes back', () => {
    expect(convertCents(106_900, now('usd'), now('eur'))).toBe(100_000);
    expect(convertCents(100_000, now('eur'), now('gbp'))).toBe(83_609);
    for (const currency of NEW_LISTS) {
      const there = convertCents(55_000, now('usd'), now(currency));
      expect(Math.abs(convertCents(there, now(currency), now('usd')) - 55_000)).toBeLessThan(2);
      expect(convertCents(-55_000, now('usd'), now(currency))).toBe(-there);
    }
    expect(convertCents(123, now('nzd'), now('nzd'))).toBe(123);
  });

  it('uses the dollar rate of each list where the two were made on different days', () => {
    const gbp = { currency: 'gbp', perEur: '0.8', usdPerEur: '1' } as const;
    const aud = { currency: 'aud', perEur: '1.6', usdPerEur: '1.25' } as const;
    // 80 pounds are 100 dollars, and 100 dollars are 128 Australian dollars.
    expect(convertCents(8_000, gbp, aud)).toBe(12_800);
    expect(convertCents(12_800, aud, gbp)).toBe(8_000);
  });
});

describe('the lists that a billing country may choose', () => {
  it('are the one of today while every switch is off', () => {
    for (const country of [...EURO_BILLING_COUNTRIES, 'US', 'AU', 'TR', ' hu ', '', null]) {
      expect(openLists(country, ALL_LISTS_OFF)).toEqual([currencyOf(country)]);
    }
  });

  it('are all nine in the Union and the European Economic Area, euros among them', () => {
    expect(EEA_COUNTRIES).toHaveLength(30);
    for (const country of [...EU_COUNTRIES, 'IS', 'LI', 'NO']) {
      const open = openLists(country, ALL_ON);
      expect(new Set(open), country).toEqual(new Set(LIST_CURRENCIES));
      expect(open, country).toHaveLength(9);
      expect(open[0], country).toBe(country === 'HU' ? 'huf' : 'eur');
    }
  });

  it('are those of the state in its parts that have a code of their own', () => {
    const PARTS = { GF: 'FR', GP: 'FR', MF: 'FR', MQ: 'FR', RE: 'FR', YT: 'FR' };
    for (const [part, state] of Object.entries({ ...PARTS, AX: 'FI', EA: 'ES', IC: 'ES' })) {
      expect(openLists(part, ALL_LISTS_OFF), part).toEqual([currencyOf(part)]);
      expect(openLists(part, ALL_ON), part).toEqual(openLists(state, ALL_ON));
      for (const currency of LIST_CURRENCIES) {
        const one = { [currency]: true };
        expect(openLists(part, one), `${part} ${currency}`).toEqual(openLists(state, one));
      }
    }
    // Decided as elsewhere; the reason stands beside the list of the parts.
    for (const country of ['BL', 'PM', 'SJ']) {
      expect(openLists(country, ALL_ON), country).toEqual(['usd', 'eur']);
    }
  });

  it('are those of elsewhere in the north of Cyprus, once a place names it', () => {
    expect(openLists('CY/north', ALL_ON)).toEqual(['usd', 'eur']);
    expect(openLists('CY', ALL_ON)[0]).toBe('eur');
  });

  it('are found by every spelling of a place, and are dollars and euros without one', () => {
    expect(openLists('EL', ALL_ON)).toEqual(openLists('GR', ALL_ON));
    expect(openLists('UK', ALL_ON)).toEqual(['gbp', 'eur', 'usd']);
    for (const place of ['CA-quebec', 'CA/quebec']) {
      expect(openLists(place, ALL_ON)).toEqual(['cad', 'usd', 'eur']);
    }
    for (const place of [null, undefined, '', 'XX', 'Germany']) {
      expect(openLists(place, ALL_ON)).toEqual(['usd', 'eur']);
    }
  });

  it('never lose euros in the Union, whatever is switched', () => {
    for (const currency of LIST_CURRENCIES) {
      for (const country of EU_COUNTRIES) {
        expect(openLists(country, { [currency]: true })).toContain('eur');
        expect(openLists(country, { ...ALL_ON, [currency]: false })).toContain('eur');
      }
    }
  });

  it('are the same for every country of the Union, for each set of switches', () => {
    for (let bits = 0; bits < 512; bits++) {
      const switches = Object.fromEntries(
        LIST_CURRENCIES.map((c, i) => [c, Boolean(bits & (1 << i))])
      ) as ListSwitches;
      const sets = EEA_COUNTRIES.map((c) => {
        const open = openLists(c, switches);
        return LIST_CURRENCIES.filter((currency) => open.includes(currency)).join();
      });
      expect(new Set(sets).size).toBe(1);
    }
  });

  it('begin with the own money elsewhere, then euros and US dollars', () => {
    expect(openLists('GB', ALL_ON)).toEqual(['gbp', 'eur', 'usd']);
    expect(openLists('AU', ALL_ON)).toEqual(['aud', 'usd', 'eur']);
    expect(openLists('CA', ALL_ON)).toEqual(['cad', 'usd', 'eur']);
    expect(openLists('NZ', ALL_ON)).toEqual(['nzd', 'usd', 'eur']);
    expect(openLists('SG', ALL_ON)).toEqual(['sgd', 'usd', 'eur']);
    expect(openLists('HK', ALL_ON)).toEqual(['hkd', 'usd', 'eur']);
    expect(openLists('TR', ALL_ON)).toEqual(['usd', 'eur']);
    expect(openLists('CH', ALL_ON)).toEqual(['eur', 'usd']);
  });

  it('never hold a list that is switched off', () => {
    for (const currency of NEW_LISTS) {
      const switches = { ...ALL_ON, [currency]: false };
      for (const country of [...EURO_BILLING_COUNTRIES, 'US', 'AU', 'CA', 'NZ', 'SG', 'HK', null]) {
        expect(openLists(country, switches)).not.toContain(currency);
        expect(listForOrder(country, currency, switches, DAY)).toBeNull();
      }
    }
  });
});

describe('orders and renewals', () => {
  it('give a new order the first list, or the chosen one when it is open', () => {
    expect(listForOrder('GB', null, ALL_ON, DAY)?.currency).toBe('gbp');
    expect(listForOrder('GB', null, ALL_LISTS_OFF, DAY)?.currency).toBe('eur');
    expect(listForOrder('DE', 'huf', ALL_ON, DAY)?.currency).toBe('huf');
    expect(listForOrder('HU', 'eur', ALL_ON, DAY)?.currency).toBe('eur');
    expect(listForOrder('US', 'huf', ALL_ON, DAY)).toBeNull();
  });

  it('keep the version an order was made with', () => {
    const [first] = PRICE_LISTS.gbp as [CurrencyPriceList];
    const lists = [first, { ...first, version: 2, from: '2027-06-01' }];
    expect(priceListOn('gbp', '2027-05-31T23:59:59Z', lists).version).toBe(1);
    expect(priceListOn('gbp', '2027-06-01', lists).version).toBe(2);
    expect(priceListOn('gbp', '2020-01-01', lists).version).toBe(1);
    expect(priceListVersion('gbp', 1, lists)).toBe(first);
    const three = [...lists, { ...first, version: 3, from: '2028-01-01' }];
    expect(priceListOn('gbp', '2027-09-01', three).version).toBe(2);
    expect(priceListOn('gbp', '2028-01-01', three).version).toBe(3);
  });

  it('keep the currency at a renewal until the customer asks', () => {
    // The United Kingdom gets pounds for new orders only.
    expect(currencyAtRenewal('eur', null, 'GB', ALL_ON)).toBe('eur');
    expect(currencyAtRenewal('eur', 'gbp', 'GB', ALL_ON)).toBe('gbp');
    expect(currencyAtRenewal('eur', 'gbp', 'GB', ALL_LISTS_OFF)).toBeNull();
    // A list that was switched off later, and a customer that moved.
    expect(currencyAtRenewal('huf', null, 'HU', ALL_LISTS_OFF)).toBe('huf');
    expect(currencyAtRenewal('huf', 'huf', 'US', ALL_LISTS_OFF)).toBe('huf');
  });
});
