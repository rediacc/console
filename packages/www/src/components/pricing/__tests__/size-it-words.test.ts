/**
 * The words of the "Size it" result (size-it-words.ts), which the server writes into the page and the script repaints:
 * the lines each kind of plan has, the price split at its own template, the last stop short on screen and in words
 * aloud, and one sentence with one price where the plan may be free.
 */
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/translations/en.json';
import type { SizeItCounts } from '../size-it';
import { SIZE_IT_DEFAULTS, sizeItModel } from '../size-it-model';
import { type SizeItText, sizeItWords } from '../size-it-words';

const { sizeIt, plans, table } = en.pages.pricing;
const { machines, people, apps, result, included, dock } = sizeIt;
const forms = (field: { valueOne: string; valueMany: string; valueMore: string }) => ({
  one: field.valueOne,
  many: field.valueMany,
  more: field.valueMore,
});
const text: SizeItText = {
  ...result,
  over: sizeIt.over,
  overShort: sizeIt.overShort,
  orMoreShort: sizeIt.orMoreShort,
  licenseOne: sizeIt.licenseOne,
  licenseMany: sizeIt.licenseMany,
  switched: sizeIt.switched,
  gb: table.values.gb,
  free: dock.free,
  quoted: table.enterprisePrice,
  dockPaid: dock.paid,
  dockPaidOrFree: dock.paidOrFree.replace('{{free}}', '$0 if you qualify'),
  value: {
    machines: forms(machines),
    people: forms(people),
    size: { one: '', many: '', more: '' },
    apps: forms(apps),
  },
  names: {
    community: plans.community.short,
    professional: plans.professional.name,
    business: plans.business.name,
    enterprise: plans.enterprise.name,
  },
  included: { ...included, enterprise: 'Limits in your quote.' },
};
const words = sizeItWords(sizeItModel(), text, 'en');
const at = (counts: Partial<SizeItCounts>, vat = 0) =>
  words.result({ ...SIZE_IT_DEFAULTS.you, ...counts }, vat);

describe('the lines of the result', () => {
  it('the free account: $0, no license count, no math', () => {
    expect(at({})).toMatchObject({
      name: 'Free account',
      licenses: '',
      amount: '$0',
      after: 'no payment details',
      sub: 'One machine at a time.',
      math: '',
      free: false,
      marked: true,
    });
  });

  it('a paid plan that may be free: the amount apart from its words, and one price aloud', () => {
    const state = at({ machines: 3, people: 5 });
    expect(state).toMatchObject({
      name: 'Professional',
      licenses: '1 license',
      before: '',
      amount: '$550',
      after: 'a year',
      free: true,
      sub: '$53 a month if paid monthly. Yearly saves $86.',
      dock: '$550/yr or $0 if you qualify',
    });
    expect(state.spoken.match(/\$/g)).toHaveLength(1);
  });

  it('a paid plan past free Professional says both prices, with VAT when it is shown', () => {
    const state = at({ machines: 50 }, 19);
    expect(state).toMatchObject({ licenses: '10 licenses', amount: '$8,330', free: false });
    expect(state.math).toContain(result.vatIncluded);
    expect(state.spoken).toContain('$8,330 a year. $797 a month if paid monthly.');
  });

  it('Enterprise has words for a price and nothing under them', () => {
    expect(at({ machines: 196 })).toMatchObject({
      amount: '',
      quoted: 'Quoted through a partner',
      sub: '',
      included: 'Limits in your quote.',
      marked: false,
    });
  });
});

describe('the values', () => {
  it('the last stop is short on screen and in words aloud', () => {
    expect(words.shownValue('machines', 196)).toBe('>195');
    expect(words.shownValue('people', 500)).toBe('500+');
    expect(words.shownValue('size', 501)).toBe('>500 GB');
    expect(words.valueText('machines', 196)).toBe('over 195 machines');
    expect(words.valueText('people', 500)).toBe('500 or more people');
    expect(words.valueText('size', 501)).toBe('over 500 GB');
    expect(words.shownValue('apps', 9750)).toBe('9,750');
    expect(words.valueText('apps', 1)).toBe('1 app');
  });
});
