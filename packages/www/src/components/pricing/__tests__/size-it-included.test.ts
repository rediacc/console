/**
 * "Included at this price" (operator request 2026-12-22): the band on each slider and the sentence under the price. At
 * every size the sliders can show, the band ends on the last stop at the same price and the next one costs more; the
 * figures the sentence names cost the same all at once, and one more of any of them costs more.
 */
import { describe, expect, it } from 'vitest';
import en from '../../../i18n/translations/en.json';
import {
  SIZE_IT_FIELDS,
  SIZE_IT_MAX,
  type SizeItCounts,
  type SizeItField,
  sizeItFit,
  stopIndex,
} from '../size-it';
import { includedCounts, includedLine, reachOf, yearlyCents } from '../size-it-included';
import { SIZE_IT_DEFAULTS, sizeItModel } from '../size-it-model';

const model = sizeItModel();
const at = (counts: Partial<SizeItCounts>): SizeItCounts => ({
  ...SIZE_IT_DEFAULTS.you,
  ...counts,
});
const vary = (all: SizeItCounts[], field: SizeItField) =>
  all.flatMap((counts) => model.stops[field].map((n) => ({ ...counts, [field]: n })));
/** Every size on the stops, and sizes between them, as a link or a memory names them. */
const SIZES = [
  ...SIZE_IT_FIELDS.reduce(vary, [at({})]),
  ...[6, 17, 26, 30, 191].map((machines) => at({ machines })),
  ...[101, 260, 1200].map((apps) => at({ apps, machines: 7 })),
];
const priced = SIZES.filter((counts) => sizeItFit(model, counts).plan !== 'enterprise');

/** What is wrong with one slider's reach at a size, or ''. */
function reachFault(counts: SizeItCounts, field: SizeItField): string {
  const price = yearlyCents(model, counts);
  const costs = (n: number) => yearlyCents(model, { ...counts, [field]: n });
  const reach = reachOf(model, counts, field);
  if (!reach) return 'no reach';
  const stops = model.stops[field];
  if (reach.stop < stopIndex(stops, counts[field])) return 'behind the thumb';
  if (stops[reach.stop] > counts[field] && costs(stops[reach.stop]) !== price) return 'dearer stop';
  const next = stops[reach.stop + 1];
  if (next !== undefined && !(costs(next) > price)) return 'next stop is not dearer';
  if (costs(reach.most) !== price) return 'dearer figure';
  if (reach.most < SIZE_IT_MAX && !(costs(reach.most + 1) > price)) return 'one more is not dearer';
  return '';
}

describe('how far a slider goes at the same price', () => {
  it('covers every priced size', () => {
    expect(SIZES.length).toBe(13 * 10 * 9 * 14 + 8);
    expect(priced.length).toBeGreaterThan(10_000);
  });

  it.each(SIZE_IT_FIELDS)(
    '%s: the band ends on the last stop at this price, and one stop further costs more',
    (field) => {
      const faults = priced.filter((counts) => reachFault(counts, field) !== '');
      expect(faults.slice(0, 5)).toEqual([]);
    }
  );

  it('the figures of the sentence cost the same all at once, not only one by one', () => {
    const wrong = priced.filter((counts) => {
      const all = includedCounts(model, counts);
      return !all || yearlyCents(model, all) !== yearlyCents(model, counts);
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('a quoted size has no reach and no sentence of its own', () => {
    const quoted = at({ machines: 196 });
    expect(reachOf(model, quoted, 'apps')).toBeNull();
    expect(includedCounts(model, quoted)).toBeNull();
  });
});

describe('the sentence', () => {
  const { included, machines, people, apps } = en.pages.pricing.sizeIt;
  const nouns = {
    machines: machines.valueMany,
    people: people.valueMany,
    size: included.size,
    apps: apps.valueMany,
  };
  const list = new Intl.ListFormat('en-GB', { type: 'conjunction' });
  const line = (counts: Partial<SizeItCounts>) =>
    includedLine(model, at(counts), {
      ...included,
      item: (field, n) => nouns[field].replace('{{n}}', n.toLocaleString('en-US')),
      join: (items) => list.format(items),
    });

  it('Professional: every slider that still has room', () => {
    expect(line({ machines: 3, people: 5, size: 50, apps: 10 })).toBe(
      'Same price up to 5 machines, 25 people, 100 GB per app and 100 apps.'
    );
    expect(line({ machines: 10, people: 25, size: 50, apps: 10 })).toBe(
      'Same price up to 100 GB per app and 200 apps.'
    );
  });

  it('Business: any number of people', () => {
    expect(line({ machines: 50, people: 50, size: 100, apps: 100 })).toBe(
      'Same price up to 500 GB per app and 2,500 apps, with any number of people.'
    );
    expect(line({ machines: 5, people: 50, size: 500, apps: 250 })).toBe(
      'Same price for any number of people.'
    );
    // The last stop already says "500 or more".
    expect(line({ machines: 3, people: 500, size: 500, apps: 250 })).toBe(
      'Same price up to 5 machines.'
    );
  });

  it('the free account: one person', () => {
    expect(line({ size: 10, apps: 5 })).toBe('Free up to 3 machines, for one person.');
    // The page opens on this one.
    expect(line({})).toBe('Free up to 3 machines, 10 GB per app and 5 apps, for one person.');
    // Its user limit is what makes "for one person" true.
    expect(model.offers[0].people).toBe(1);
  });

  it('a size with no room left says so; a quoted one has no sentence', () => {
    expect(line({ machines: 3, size: 10, apps: 5 })).toBe(included.full);
    expect(line({ machines: 5, people: 25, size: 100, apps: 100 })).toBe(included.full);
    expect(line({ machines: 196 })).toBe('');
  });
});
