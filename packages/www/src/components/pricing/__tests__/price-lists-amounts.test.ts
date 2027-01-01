/** Every amount on the price page in each of the nine lists equals the module of the price lists. */
import { PLAN_PRICING } from '@rediacc/shared/subscription/constants';
import {
  LIST_CURRENCIES,
  listPriceCents,
  priceInList,
} from '@rediacc/shared/subscription/price-lists';
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/translations/en.json';
import { moneyFormatter } from '../buyer';
import { buyerNote, wireListPrices } from '../buyer-prices';
import { SIZE_IT_DEFAULTS, sizeItModel } from '../size-it-model';
import { type SizeItText, sizeItWords } from '../size-it-words';
import { element, list, net, scopeOf, texts, visitor } from './price-lists-test-kit';

const { sizeIt, calculator } = en.pages.pricing;

describe.each(LIST_CURRENCIES)('the %s list on the page', (currency) => {
  const money = moneyFormatter('en');
  const digits = (text: string) => Number(text.replace(/[^\d]/g, '')) * 100;
  const own = list(currency);

  it('has the prices of the module, to the unit', () => {
    for (const [code, item] of [
      ['PROFESSIONAL', 'PROFESSIONAL'],
      ['BUSINESS', 'BUSINESS'],
    ] as const) {
      const usd = PLAN_PRICING[code];
      expect(digits(money(usd.monthlyPriceCents, net(currency)))).toBe(
        listPriceCents(own, item, 'monthly')
      );
      expect(digits(money(usd.annualPriceCents, net(currency)))).toBe(
        listPriceCents(own, item, 'annual')
      );
    }
    expect(digits(money(5_000, net(currency)))).toBe(own.pass.monthlyCents);
    expect(digits(money(90_000, net(currency)))).toBe(priceInList(90_000, own));
  });

  it('gives "Size it" the unit price of the list times the licenses, never a converted sum', () => {
    const { result } = sizeIt;
    const text = {
      ...sizeIt,
      ...result,
      gb: '{{n}} GB',
      free: sizeIt.dock.free,
      freeFor: { everyone: result.free, special: result.freeSpecial },
      spokenFree: { everyone: result.spokenFree, special: result.spokenFreeSpecial },
      licenses: { one: '', many: '', free: '' },
      quoted: calculator.result.enterprise.rate,
      quotedNet: '',
      dockPaid: '{{yearly}} {{monthly}}',
      dockPaidOrFree: '{{yearly}} {{free}}',
      vatGross: '',
      value: Object.fromEntries(
        ['machines', 'people', 'size', 'apps'].map((field) => [
          field,
          { one: '', many: '', more: '' },
        ])
      ),
      names: { community: '', professional: '', business: '', enterprise: '' },
      included: {
        same: '',
        sameAnyPeople: '',
        onlyAnyPeople: '',
        free: '',
        full: '',
        size: '',
        enterprise: '',
        largeApp: '',
      },
    } as unknown as SizeItText;
    const words = sizeItWords(sizeItModel(), text, 'en');
    const shown = words.result({ ...SIZE_IT_DEFAULTS.you, machines: 50 }, net(currency));
    expect(digits(shown.amount)).toBe(own.plans.BUSINESS.annualCents * 10);
    expect(shown.math).toContain(money(PLAN_PRICING.BUSINESS.annualPriceCents, net(currency)));
    const quoted = words.result({ ...SIZE_IT_DEFAULTS.you, machines: 196 }, net(currency));
    expect(quoted.quoted).toBe(`${money(90_000, net(currency))} per license a year`);
    expect(words.result(SIZE_IT_DEFAULTS.you, net(currency)).amount).toBe(money(0, net(currency)));
  });

  it('is named under the prices by its code', () => {
    const note = buyerNote(net(currency), null, texts, 'en');
    expect(note).toContain(`in ${currency.toUpperCase()}, without VAT`);
    expect(note).not.toMatch(/\{\{/);
  });
});

describe('sentences outside the plan table', () => {
  it('follow the list: a price, a sum of a unit price, a service, a number with its code', async () => {
    const [month, year] = [
      PLAN_PRICING.PROFESSIONAL.monthlyPriceCents / 100,
      PLAN_PRICING.PROFESSIONAL.annualPriceCents / 100,
    ];
    const euros = list('eur').plans.PROFESSIONAL;
    const parts = [
      element({ usdTemplate: '{0} a month', usdAmounts: String(month) }),
      element({
        ...{ usdTemplate: 'about {0}, {1}', usdAmounts: `${month},${year}`, usdTimes: '5,0.5' },
      }),
      element({ usdTemplate: '{0}', usdAmounts: '1299', usdService: '' }),
      element({
        usdTemplate: '1,000 credits = {0} {currency}',
        usdAmounts: '1',
        usdService: '',
        usdPlain: '',
      }),
      element({ usdTemplate: 'in {currency}' }),
    ];
    const { place, store } = visitor('DE');
    wireListPrices(scopeOf({ '[data-usd-template]': parts }), store);
    const shown = () => parts.map((part) => part.textContent);
    expect(shown()).toEqual([
      `$${month} a month`,
      `about $${month * 5}, $${year / 2}`,
      '$1,299',
      '1,000 credits = 1 USD',
      'in USD',
    ]);
    await place.ready();
    expect(shown()).toEqual([
      `€${euros.monthlyCents / 100} a month`,
      `about €${euros.monthlyCents / 20}, €${euros.annualCents / 200}`,
      '€1,200',
      '1,000 credits = 0.94 EUR',
      'in EUR',
    ]);
  });
});
