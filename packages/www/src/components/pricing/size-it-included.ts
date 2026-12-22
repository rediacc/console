/**
 * "Included at this price" (operator request 2026-12-22): how far each "Size it" slider can go while the others stay
 * where they are and the price does not change, and the sentence that says it. Every figure is found by asking the
 * block's own pricing (size-it.ts sizeItFit), never read from a plan limit, so it cannot promise what the result
 * would then charge for. Pure, like size-it.ts.
 */
import {
  SIZE_IT_FIELDS,
  SIZE_IT_MAX,
  type SizeItCounts,
  type SizeItField,
  type SizeItModel,
  sizeItFit,
  stopIndex,
} from './size-it';

/** The yearly list price of a size in cents; a size no self-serve plan holds is past every price. */
export function yearlyCents(model: SizeItModel, counts: SizeItCounts): number {
  const { plan, licenses } = sizeItFit(model, counts);
  if (plan === 'enterprise') return Number.POSITIVE_INFINITY;
  return (model.prices[plan]?.annualCents ?? 0) * licenses;
}

export interface Reach {
  /** The most of the figure the price still covers; SIZE_IT_MAX when nothing on this slider changes the price. */
  most: number;
  /** The furthest slider stop at the same price; the thumb's own when the next one costs more. */
  stop: number;
}

/** How far one slider goes at the same price, or null for a size that is quoted. */
export function reachOf(
  model: SizeItModel,
  counts: SizeItCounts,
  field: SizeItField
): Reach | null {
  const price = yearlyCents(model, counts);
  if (!Number.isFinite(price)) return null;
  const same = (n: number) => yearlyCents(model, { ...counts, [field]: n }) === price;
  const stops = model.stops[field];
  let stop = stopIndex(stops, counts[field]);
  while (stop + 1 < stops.length && same(stops[stop + 1])) stop++;
  if (same(SIZE_IT_MAX)) return { most: SIZE_IT_MAX, stop };
  // The price never drops as a slider goes up, so the last count at this price is found by halving.
  let low = Math.max(counts[field], stops[stop]);
  let high = SIZE_IT_MAX;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (same(middle)) low = middle;
    else high = middle;
  }
  return { most: low, stop };
}

/** Every slider at the most its price covers, all at once; null for a size that is quoted. */
export function includedCounts(model: SizeItModel, counts: SizeItCounts): SizeItCounts | null {
  const all = { ...counts };
  for (const field of SIZE_IT_FIELDS) {
    const reach = reachOf(model, counts, field);
    if (!reach) return null;
    all[field] = reach.most;
  }
  return all;
}

/** The sentence's translated words; `{{list}}` takes the figures. */
export interface IncludedWords {
  same: string;
  sameAnyPeople: string;
  onlyAnyPeople: string;
  free: string;
  full: string;
  /** A figure with its noun ("25 people"). */
  item: (field: SizeItField, n: number) => string;
  join: (items: string[]) => string;
}

/**
 * "Same price up to 5 machines, 25 people, 100 GB per app and 100 apps.": each slider that still has room, together. A
 * slider at its edge is left out, and people read "any number of people" where they never change the price. '' for a
 * size that is quoted. The figures hold together and not only one by one: a plan's price covers a fixed count of each
 * figure whatever the others show (size-it-included.test.ts prices the whole combination at every size).
 */
export function includedLine(
  model: SizeItModel,
  counts: SizeItCounts,
  words: IncludedWords
): string {
  const most = includedCounts(model, counts);
  if (!most) return '';
  const lastPeople = model.stops.people.at(-1) ?? SIZE_IT_MAX;
  const anyPeople = most.people === SIZE_IT_MAX && counts.people < lastPeople;
  const items = SIZE_IT_FIELDS.filter(
    (field) => most[field] > counts[field] && most[field] !== SIZE_IT_MAX
  ).map((field) => words.item(field, most[field]));
  if (items.length === 0) return anyPeople ? words.onlyAnyPeople : words.full;
  const paid = anyPeople ? words.sameAnyPeople : words.same;
  const sentence = yearlyCents(model, counts) === 0 ? words.free : paid;
  return sentence.replace('{{list}}', words.join(items));
}
