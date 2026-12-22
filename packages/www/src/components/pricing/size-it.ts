/**
 * The pricing page's "Size it" block and audience switch (PLAN-pricing-audience-tabs.md PT1b, PT11; R9; operator
 * decision 2026-12-22): four counts, the machines the visitor runs, the people who use Rediacc, the largest app in GB
 * and the number of apps, name the cheapest plan that fits, the fewest licenses that cover them and both totals; the
 * switch "Individuals" / "Teams and companies" / "All plans" filters the plan table's columns and follows the counts.
 * This module is pure and imports nothing, so the client scripts carry no plan constants: the page builds a
 * SizeItModel on the server from the shared constants (size-it-model.ts sizeItModel) and hands it over as JSON.
 *
 * The licenses are a minimum: one license works on one machine at a time, so it covers its monthly machines
 * (MONTHLY_MACHINES_PER_LICENSE) one after the other, and a visitor who works on several at once needs one for each.
 * The plan, the licenses and the totals follow the calculator's rules (private/account plan-resolver.ts resolvePlan
 * and selfServePrice): a self-serve plan costs its per-license price times the licenses, monthly or yearly, and the
 * yearly saving is twelve monthly payments less the yearly price. With VAT shown, every figure is the net one times
 * (1 + rate), as the VAT toggle does for the table's prices.
 */

/** The plans the block can name, smallest first. */
export type SizeItPlan = 'community' | 'professional' | 'business' | 'enterprise';

/** Who the table is shown for: each audience shows three of the five plans. */
export type Audience = 'you' | 'teams';
export const AUDIENCES: readonly Audience[] = ['you', 'teams'];
/** The switch's three buttons: an audience, or all five plans. */
export type AudienceView = Audience | 'all';
export const AUDIENCE_VIEWS: readonly AudienceView[] = ['you', 'teams', 'all'];

/** The visitor's figures: machines run, people, the largest app in GB, the number of apps. */
export interface SizeItCounts {
  machines: number;
  people: number;
  size: number;
  apps: number;
}
/** The four sliders, in their order. */
export type SizeItField = keyof SizeItCounts;
export const SIZE_IT_FIELDS: readonly SizeItField[] = ['machines', 'people', 'size', 'apps'];

/** What one plan holds. Machines and apps grow with its licenses; people and the app size never do. */
export interface SizeItOffer {
  plan: Exclude<SizeItPlan, 'enterprise'>;
  /** The most licenses it sells (1 for the free account, whose one machine slot stands for its license). */
  maxLicenses: number;
  /** Different machines a month, and apps, per license. */
  machinesPerLicense: number;
  appsPerLicense: number;
  /** The most people it has room for, or null for no user limit. */
  people: number | null;
  /** The largest app it holds, in GB. */
  size: number;
}

export interface SizeItModel {
  /** The free account and the self-serve plans, smallest first; a size none of them holds is Enterprise. */
  offers: SizeItOffer[];
  /** Per-license prices in cents (PLAN_PRICING) of the plans the block prices. */
  prices: Partial<Record<SizeItPlan, { monthlyCents: number; annualCents: number }>>;
  /** The counts each audience opens with. */
  defaults: Record<Audience, SizeItCounts>;
  /**
   * The slider stops, ascending: they land on every plan boundary. The last stop stands for everything from there
   * on: one past the largest self-serve ceiling, or a round figure where that plan has no limit (people). A count from the address is the real one and the thumb rests on the
   * stop at or below it.
   */
  stops: Record<SizeItField, number[]>;
  /** The most free Professional can hold (people: the education and open-source cap). */
  freePro: SizeItCounts;
}

/** The plan table's columns each audience shows; the fold adds free Professional for Individuals. */
export const AUDIENCE_COLUMNS: Readonly<Record<Audience, readonly string[]>> = {
  you: ['free', 'community', 'professional'],
  teams: ['professional', 'business', 'enterprise'],
};
export const AUDIENCE_FOLD_COLUMNS: Readonly<Record<Audience, readonly string[]>> = {
  you: ['free', 'community', 'professionalFree', 'professional'],
  teams: ['professional', 'business', 'enterprise'],
};
/** The phone picker's two plans when an audience opens: the smaller fitting plan beside the next. */
export const AUDIENCE_PAIR: Readonly<Record<Audience, readonly [string, string]>> = {
  you: ['community', 'professional'],
  teams: ['professional', 'business'],
};

/** The remembered button and slider values (localStorage), read on a visit whose address names no size. */
export const VIEW_KEY = 'rediacc_pricing_audience';
export const SIZE_KEY = 'rediacc_pricing_size';

/** The highest count the address takes; any larger figure is clamped to it. */
export const SIZE_IT_MAX = 9999;

/** A whole count from 1 to SIZE_IT_MAX, or null when the value is not a positive number. */
export function sizeCount(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(SIZE_IT_MAX, Math.floor(n));
}

/**
 * The fewest licenses of a plan that cover the machines and the apps, or null when a ceiling (its people, its app
 * size or its license range) does not hold the counts.
 */
export function licensesNeeded(offer: SizeItOffer, counts: SizeItCounts): number | null {
  if (offer.people !== null && counts.people > offer.people) return null;
  if (counts.size > offer.size) return null;
  const licenses = Math.max(
    1,
    Math.ceil(counts.machines / offer.machinesPerLicense),
    Math.ceil(counts.apps / offer.appsPerLicense)
  );
  return licenses <= offer.maxLicenses ? licenses : null;
}

export interface SizeItFit {
  plan: SizeItPlan;
  /** The licenses to buy: 0 on the free account and for Enterprise, which is quoted. */
  licenses: number;
}

/** The cheapest plan and license count that hold the counts (the smaller plan on equal prices), else Enterprise. */
export function sizeItFit(model: SizeItModel, counts: SizeItCounts): SizeItFit {
  let best: SizeItFit = { plan: 'enterprise', licenses: 0 };
  let bestCents = Number.POSITIVE_INFINITY;
  for (const offer of model.offers) {
    const licenses = licensesNeeded(offer, counts);
    if (licenses === null) continue;
    const price = model.prices[offer.plan];
    const cents = (price?.annualCents ?? 0) * licenses;
    if (cents >= bestCents) continue;
    best = { plan: offer.plan, licenses: price ? licenses : 0 };
    bestCents = cents;
  }
  return best;
}

export function sizeItPlan(model: SizeItModel, counts: SizeItCounts): SizeItPlan {
  return sizeItFit(model, counts).plan;
}

/** The index of the stop a count rests on: the highest stop at or below it (17 rests on 15). */
export function stopIndex(stops: readonly number[], count: number): number {
  let index = 0;
  for (let i = 0; i < stops.length; i++) if (stops[i] <= count) index = i;
  return index;
}

/** The count a stop stands for. */
export function stopValue(stops: readonly number[], index: number): number {
  const i = Math.min(stops.length - 1, Math.max(0, Math.round(index)));
  return stops[i];
}

/**
 * Whether a count sits on the last stop: "over N" past the largest self-serve ceiling, "N or more" for people, whom
 * the largest self-serve plan never limits.
 */
export function isOver(stops: readonly number[], count: number): boolean {
  return count >= stops[stops.length - 1];
}

/** How far along the track a stop sits, 0 to 1: the slider's fill and its ticks share it. */
export function stopFraction(stops: readonly number[], index: number): number {
  return stops.length > 1 ? Math.min(1, Math.max(0, index / (stops.length - 1))) : 0;
}

/** Whether the largest self-serve plan has no limit on a figure, so its slider's last stop reads "N or more". */
export function isOpenEnded(model: SizeItModel, field: SizeItField): boolean {
  return model.offers.some((offer) => ceilingOf(offer, field) === null);
}

/** The most of one figure a plan holds at its largest size, or null for no limit. */
export function ceilingOf(offer: SizeItOffer, field: SizeItField): number | null {
  if (field === 'machines') return offer.maxLicenses * offer.machinesPerLicense;
  if (field === 'apps') return offer.maxLicenses * offer.appsPerLicense;
  return offer[field];
}

/**
 * The audience a size belongs to, by the size alone: one person whose plan is the Free account or Professional is an
 * individual; more people, Business and Enterprise are teams. The same size gives the same audience whichever way a
 * slider came to it (Professional is in both tables). The switch follows the sliders this way and never moves them.
 */
export function audienceFor(model: SizeItModel, counts: SizeItCounts): Audience {
  const alone = counts.people <= 1 && AUDIENCE_COLUMNS.you.includes(sizeItPlan(model, counts));
  return alone ? 'you' : 'teams';
}

/**
 * The two columns the phone picker shows for a matched plan: the plan beside the next visible column up, or the
 * one below when it is the last (Free account beside Professional, Enterprise beside Business).
 */
export function pairFor(plan: string, visible: readonly string[]): [string, string] {
  const i = visible.indexOf(plan);
  if (i < 0) return [visible[0], visible[1] ?? visible[0]];
  return [plan, visible[i + 1] ?? visible[i - 1] ?? plan];
}

export interface SizeItTotals {
  /** Licenses billed. */
  licenses: number;
  /** Dollars a month, a year, and the yearly saving against twelve monthly payments. */
  monthly: number;
  yearly: number;
  saved: number;
}

/**
 * The totals for a plan and its licenses, net or with VAT at `vatRate` percent; null for a plan the page never
 * prices (Enterprise is quoted through a partner). A free plan is zero.
 */
export function sizeItTotals(
  model: SizeItModel,
  plan: SizeItPlan,
  licenses: number,
  vatRate = 0
): SizeItTotals | null {
  if (plan === 'enterprise') return null;
  const price = model.prices[plan];
  if (!price) return { licenses: 0, monthly: 0, yearly: 0, saved: 0 };
  const monthlyCents = price.monthlyCents * licenses;
  const yearlyCents = price.annualCents * licenses;
  const factor = 1 + vatRate / 100;
  return {
    licenses,
    monthly: (monthlyCents * factor) / 100,
    yearly: (yearlyCents * factor) / 100,
    saved: ((monthlyCents * 12 - yearlyCents) * factor) / 100,
  };
}

/** The licenses a plan's button asks the portal for: what the counts need of that plan, within what it sells. */
export function licencesFor(model: SizeItModel, plan: SizeItPlan, counts: SizeItCounts): number {
  const offer = model.offers.find((o) => o.plan === plan);
  if (!offer) return 1;
  // Ceilings that rule the plan out (people, app size) do not change what its licenses would cover.
  const open = { ...offer, people: null, size: counts.size, maxLicenses: SIZE_IT_MAX };
  return Math.min(offer.maxLicenses, licensesNeeded(open, counts) ?? offer.maxLicenses);
}

/** Whether a Professional size also fits free Professional, so the price line carries the free option. */
export function mayBeFree(model: SizeItModel, plan: SizeItPlan, counts: SizeItCounts): boolean {
  return (
    plan === 'professional' &&
    SIZE_IT_FIELDS.every((field) => counts[field] <= model.freePro[field])
  );
}

/** The switch's button a page hash names (one of AUDIENCE_VIEWS), or null. */
export function audienceFromHash(hash: string): AudienceView | null {
  const name = hash.replace(/^#/, '');
  return (AUDIENCE_VIEWS as readonly string[]).includes(name) ? (name as AudienceView) : null;
}

/** The counts a button opens with when the sliders' size does not belong to it: All plans opens Individuals'. */
export function viewDefaults(model: SizeItModel, view: AudienceView): SizeItCounts {
  return { ...model.defaults[view === 'all' ? 'you' : view] };
}

/**
 * Whole counts for every slider, a missing or bad one at Individuals' default, so a link or a memory of the older
 * two-slider block (machines and people) still opens.
 */
function fillCounts(model: SizeItModel, read: (field: SizeItField) => number | null): SizeItCounts {
  const counts = { ...model.defaults.you };
  for (const field of SIZE_IT_FIELDS) counts[field] = read(field) ?? counts[field];
  return counts;
}

/** The counts `?machines=N&people=M&size=GB&apps=K` name (any one alone is enough), or null. */
export function countsFromSearch(model: SizeItModel, search: string): SizeItCounts | null {
  const params = new URLSearchParams(search);
  const read = (field: SizeItField) => sizeCount(params.get(field));
  if (SIZE_IT_FIELDS.every((field) => read(field) === null)) return null;
  return fillCounts(model, read);
}

export interface SizeItStart {
  audience: AudienceView;
  counts: SizeItCounts;
  /** Whether the address named a size or an audience, so the page scrolls to the block. */
  addressed: boolean;
}

/**
 * The slider values a previous visit left (localStorage), or null when its machines or people are missing or not
 * counts. The older block stored those two only.
 */
export function storedCounts(model: SizeItModel, value: unknown): SizeItCounts | null {
  if (!value || typeof value !== 'object') return null;
  const read = (field: SizeItField) => sizeCount((value as Record<string, unknown>)[field]);
  if (read('machines') === null || read('people') === null) return null;
  return fillCounts(model, read);
}

/** The opening with the remembered slider values, or null when there are none or they do not belong to the addressed button. */
function keptStart(
  model: SizeItModel,
  preferred: AudienceView,
  addressed: boolean,
  kept: SizeItCounts | null
): SizeItStart | null {
  if (!kept) return null;
  if (preferred === 'all') return { audience: 'all', counts: kept, addressed };
  const audience = audienceFor(model, kept);
  return audience === preferred || !addressed ? { audience, counts: kept, addressed } : null;
}

/**
 * Where the page opens. A size in the address (`?machines=&people=&size=&apps=`) wins, over a hash too: those counts,
 * and the audience they belong to (audienceFor; All plans shows every plan, so it stays). Else the slider values a
 * previous visit left are kept, with All plans or with the audience they belong to; a hash naming the other audience
 * opens that button's defaults instead. With no size
 * remembered: the hash of a button, else the remembered button, else Individuals, each with its default
 * counts (All plans opens at Individuals'). An old `?billing=` link names no size and is ignored.
 */
export function sizeItStart(
  model: SizeItModel,
  hash: string,
  search: string,
  stored: string | null = null,
  storedSize: unknown = null
): SizeItStart {
  const fromHash = audienceFromHash(hash);
  const remembered = audienceFromHash(`#${stored ?? ''}`);
  const preferred: AudienceView = fromHash ?? remembered ?? 'you';
  const counts = countsFromSearch(model, search);
  if (counts) {
    const audience = preferred === 'all' ? 'all' : audienceFor(model, counts);
    return { audience, counts, addressed: true };
  }
  const kept = keptStart(model, preferred, fromHash !== null, storedCounts(model, storedSize));
  if (kept) return kept;
  return {
    audience: preferred,
    counts: viewDefaults(model, preferred),
    addressed: fromHash !== null,
  };
}
