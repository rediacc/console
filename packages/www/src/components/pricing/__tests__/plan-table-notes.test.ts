/**
 * The line under each plan button (plan-table-notes.ts): the license count it says is the one its link carries, and a
 * plan too small for the visitor's size names the limit.
 */
import { describe, expect, it } from 'vitest';
import catalog from '../../../i18n/translations/en.json';
import { FREE_LICENSE_FACTS } from '../plan-table';
import { type NoteData, noteLimits, planNotes } from '../plan-table-notes';
import { planUpgradeHref } from '../plan-upgrade';
import { licensesNeeded, SIZE_IT_FIELDS, type SizeItCounts, sizeItPlan } from '../size-it';
import { sizeItModel } from '../size-it-model';

const model = sizeItModel();
const { ctaNote, values } = catalog.pages.pricing.table;
const data: NoteData = {
  text: { ...ctaNote, more: values.atLeast, gb: values.gb, short: ctaNote },
  does: { free: ctaNote.free, community: ctaNote.community, enterprise: ctaNote.enterprise },
  limits: noteLimits(model, { size: FREE_LICENSE_FACTS.repoSizeGb }),
};
const notes = planNotes(model, data, 'en');
const size = (counts: Partial<SizeItCounts> = {}): SizeItCounts => ({
  machines: 1,
  people: 1,
  size: 1,
  apps: 1,
  ...counts,
});
/** Every slider stop with the others small, then every pair of machines and apps, then figures only an address names. */
const SIZES: SizeItCounts[] = [
  ...SIZE_IT_FIELDS.flatMap((field) => model.stops[field].map((n) => size({ [field]: n }))),
  ...model.stops.machines.flatMap((machines) =>
    model.stops.apps.map((apps) => size({ machines, apps }))
  ),
  size({ machines: 17, people: 30 }),
  size({ machines: 9999, people: 9999, size: 9999, apps: 9999 }),
];
/** The length of each line of a note. */
const lengths = (text: string) => text.split('\n').map((line) => line.length);
const everySize = (plan: string) => SIZES.map((counts) => [plan, counts] as const);
const PAID = ['professional', 'business'] as const;

describe('the line under a plan button', () => {
  it('says the license count the link asks for, at every size', () => {
    for (const counts of SIZES) {
      for (const plan of PAID) {
        const licenses = notes.licenses(plan, counts) ?? 0;
        const href = planUpgradeHref(plan, licenses);
        const said = /^([\d,]+) licenses?, billed yearly/.exec(notes.note(plan, counts))?.[1];
        expect(href, JSON.stringify(counts)).toContain(`licences=${said}&term=annual`);
      }
    }
    expect(notes.note('professional', size())).toBe('1 license, billed yearly');
    expect(notes.note('business', size({ machines: 12 }))).toBe('3 licenses, billed yearly');
  });

  it('names a limit exactly where the plan does not hold the size', () => {
    for (const counts of SIZES) {
      for (const offer of model.offers) {
        const isShort = notes.note(offer.plan, counts).includes('Your size:');
        expect(isShort, `${offer.plan} ${JSON.stringify(counts)}`).toBe(
          licensesNeeded(offer, counts) === null
        );
      }
      const best = sizeItPlan(model, counts);
      expect(notes.note(best, counts)).not.toContain('Your size:');
    }
  });

  it("never calls the typical team the visitor's size", () => {
    for (const counts of SIZES) {
      for (const plan of ['free', 'community', ...PAID, 'enterprise']) {
        const [does] = notes.note(plan, counts).split('\n');
        expect(notes.note(plan, counts, false)).toBe(does);
      }
    }
  });

  it('in the words of the sliders', () => {
    const at = (plan: string, counts: Partial<SizeItCounts>) =>
      notes.note(plan, size(counts)).split('\n');
    expect(at('professional', { machines: 50 })).toEqual([
      '5 licenses, billed yearly',
      'Covers up to 25 machines a month. Your size: 50.',
    ]);
    expect(at('business', { machines: 500 })[1]).toBe(
      'Covers up to 195 machines a month. Your size: over 195.'
    );
    expect(at('professional', { people: 500 })[1]).toBe(
      'Users included: 25. Your size: 500 or more.'
    );
    expect(at('professional', { size: 501 })[1]).toBe(
      'Holds apps up to 100 GB. Your size: over 500 GB.'
    );
    expect(at('community', { machines: 5 })).toEqual([
      'Opens sign-up',
      'Covers up to 3 machines a month. Your size: 5.',
    ]);
    expect(at('free', { size: 5 })[1]).toBe('Holds apps up to 3 GB. Your size: 5 GB.');
    expect(at('free', { machines: 50 })).toEqual(['Opens the installation guide']);
    expect(at('enterprise', { machines: 9999 })).toEqual([ctaNote.enterprise]);
    expect(at('professionalFree', { machines: 9999 })).toEqual(['']);
  });

  it('is never longer than the text its place is kept for', () => {
    const plans = ['free', 'community', 'professional', 'business'];
    for (const [plan, counts] of plans.flatMap(everySize)) {
      const kept = notes.longest(plan).map(lengths);
      const [does, short = 0] = lengths(notes.note(plan, counts));
      const label = `${plan} ${JSON.stringify(counts)}`;
      expect(does, label).toBeLessThanOrEqual(Math.max(...kept.map((note) => note[0])));
      expect(short, label).toBeLessThanOrEqual(Math.max(...kept.map((note) => note[1])));
    }
  });
});
