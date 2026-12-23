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
  example: sizeIt.example,
  over: sizeIt.over,
  overShort: sizeIt.overShort,
  orMoreShort: sizeIt.orMoreShort,
  licenseOne: sizeIt.licenseOne,
  licenseMany: sizeIt.licenseMany,
  switched: sizeIt.switched,
  gb: table.values.gb,
  free: dock.free,
  quoted: '$900 per license a year',
  quotedNet: 'for businesses, without VAT',
  dockPaid: dock.paid,
  dockPaidOrFree: dock.paidOrFree,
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
  freeFor: {
    everyone: result.free.replace('{{price}}', '$0'),
    special: result.freeSpecial.replace('{{price}}', '$0'),
  },
  spokenFree: { everyone: result.spokenFree, special: result.spokenFreeSpecial },
  licenses: sizeIt.licenses,
  elsewhere: {
    you: sizeIt.elsewhere.free,
    teams: sizeIt.elsewhere.plan,
    show: { you: 'Individuals', teams: 'Teams' },
  },
  included: {
    ...included,
    enterprise: 'Limits in your quote.',
    largeApp: sizeIt.points.largeApp.replace('{{size}}', '500 GB'),
  },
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
      sub: '',
      covers: 'Up to 3 machines a month, one at a time.',
      math: '',
      free: '',
      marked: true,
    });
  });

  it('a paid plan that may be free: the amount apart from its words, and one price aloud', () => {
    const state = at({ machines: 3, people: 2 });
    expect(state).toMatchObject({
      name: 'Professional',
      licenses: '1 license',
      before: '',
      amount: '$550',
      after: 'a year',
      free: '$0 if you qualify',
      covers: '1 license: up to 5 machines a month, one at a time.',
      sub: '$53 a month if paid monthly. Yearly saves $86.',
      dock: '$550/yr or $0 if you qualify',
    });
    expect(state.spoken.match(/\$/g)).toHaveLength(1);
  });

  it('a paid plan past free Professional says both prices, with VAT when it is shown', () => {
    const state = at({ machines: 50 }, 19);
    expect(state).toMatchObject({ licenses: '10 licenses', amount: '$8,330', free: '' });
    expect(state.math).toContain(result.vatIncluded);
    expect(state.spoken).toContain('$8,330 a year. $797 a month if paid monthly.');
  });

  it('Enterprise shows its list price per license, and no total', () => {
    expect(at({ machines: 196 })).toMatchObject({
      amount: '',
      quoted: '$900 per license a year',
      sub: 'for businesses, without VAT',
      included: 'Limits in your quote.',
      marked: false,
    });
  });
});

describe('free Professional beside the price', () => {
  it('3 to 10 people: education and open source only; up to 2, everyone who qualifies', () => {
    for (const people of [3, 5, 10]) {
      const state = at({ machines: 3, people });
      expect(state.free).toBe('$0 for education and open source');
      expect(state.dock).toBe('$550/yr or $0 for education and open source');
      expect(state.spoken).toContain('or free of charge for education and open source.');
    }
    for (const people of [1, 2]) expect(at({ machines: 4, people }).free).toBe('$0 if you qualify');
    expect(at({ people: 11 }).free).toBe('');
  });
});

describe('the license line', () => {
  it('follows the machines and the apps: machines a month, and as many at once as licenses', () => {
    expect(at({ machines: 25 }).covers).toBe('5 licenses: up to 25 machines a month, 5 at once.');
    expect(at({ apps: 1000 }).covers).toBe('4 licenses: up to 20 machines a month, 4 at once.');
    expect(at({ machines: 196 }).covers).toBe('');
  });
});

describe('why a size is quoted', () => {
  it('one large app alone needs a quote; the 40 licenses belong to machines and apps', () => {
    expect(at({ size: 501 }).included).toBe('Apps over 500 GB need a quote.');
    expect(at({ size: 501, machines: 195, people: 500 }).included).toContain('need a quote');
    expect(at({ size: 501, machines: 196 }).included).toBe('Limits in your quote.');
    expect(at({ apps: 9751 }).included).toBe('Limits in your quote.');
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
