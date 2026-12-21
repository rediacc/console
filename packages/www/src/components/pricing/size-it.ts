/**
 * The pricing page's "Size it" block and audience switch (PLAN-pricing-audience-tabs.md PT1b, PT11; R9): two
 * counts, machines active at once and people who use Rediacc, name the plan that fits, its licenses and both
 * totals, and the switch "Individuals" / "Teams and companies" / "All plans" filters the plan table's columns and
 * follows the counts. This module is pure and imports nothing, so the client scripts carry no plan constants: the
 * page builds a SizeItModel on the server from the shared constants (plan-table.ts sizeItModel) and hands it over
 * as JSON.
 *
 * The totals follow the calculator's price rule (private/account plan-resolver.ts selfServePrice): a self-serve
 * plan costs its per-license price times the licenses, monthly or yearly, and the yearly saving is twelve monthly
 * payments less the yearly price. With VAT shown, every figure is the net one times (1 + rate), as the VAT toggle
 * does for the table's prices.
 */

/** The plans the block can name, smallest first. */
export type SizeItPlan = 'community' | 'professional' | 'business' | 'enterprise';

/** Who the table is shown for: each audience shows three of the five plans. */
export type Audience = 'you' | 'teams';
export const AUDIENCES: readonly Audience[] = ['you', 'teams'];
/** The switch's three buttons: an audience, or all five plans. */
export type AudienceView = Audience | 'all';
export const AUDIENCE_VIEWS: readonly AudienceView[] = ['you', 'teams', 'all'];

export interface SizeItStep {
  plan: SizeItPlan;
  /** The most machines active at once the plan covers, or null for no ceiling. */
  machines: number | null;
  /** The most people the plan has room for, or null for no user limit. */
  people: number | null;
}

export interface SizeItCounts {
  machines: number;
  people: number;
}

export interface SizeItModel {
  /** The plans in order; the first whose ceilings hold both counts fits. The last has no ceilings. */
  ladder: SizeItStep[];
  /** Per-license prices in cents (PLAN_PRICING) of the plans the block prices. */
  prices: Partial<Record<SizeItPlan, { monthlyCents: number; annualCents: number }>>;
  /** The most licenses each self-serve plan sells (PLAN_FLOATING_LICENCES). */
  licenceMax: Partial<Record<SizeItPlan, number>>;
  /** The counts each audience opens with: 1 and 1 for you, 3 and 5 for teams. */
  defaults: Record<Audience, SizeItCounts>;
  /**
   * The slider stops, ascending: they land on every plan boundary. The last stop stands for itself "or more"
   * (40 or more machines, 26 or more people); a count from the address is the real one and the thumb rests on the
   * stop at or below it.
   */
  stops: { machines: number[]; people: number[] };
  /** The most machines and people free Professional can hold (people: the education and open-source cap). */
  freePro: SizeItCounts;
}

/** The plan table's columns each audience shows; the fold adds free Professional for you. */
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

/** The highest count the address takes; any larger figure is clamped to it. */
export const SIZE_IT_MAX = 9999;

/** A whole count from 1 to SIZE_IT_MAX, or null when the value is not a positive number. */
export function sizeCount(value: unknown): number | null {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(n) || n < 1) return null;
  return Math.min(SIZE_IT_MAX, Math.floor(n));
}

/** The smallest plan whose machine and user ceilings hold both counts. */
export function sizeItPlan(model: SizeItModel, { machines, people }: SizeItCounts): SizeItPlan {
  const fits = (step: SizeItStep) =>
    (step.machines === null || machines <= step.machines) &&
    (step.people === null || people <= step.people);
  return (model.ladder.find(fits) ?? model.ladder[model.ladder.length - 1]).plan;
}

/** The index of the stop a count rests on: the highest stop at or below it (17 rests on 15, 40 and up on 40+). */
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

/** Whether a count sits on the last stop, which reads "N or more". */
export function isOrMore(stops: readonly number[], count: number): boolean {
  return count >= stops[stops.length - 1];
}

/** How far along the track a stop sits, 0 to 1: the slider's fill and its ticks share it. */
export function stopFraction(stops: readonly number[], index: number): number {
  return stops.length > 1 ? Math.min(1, Math.max(0, index / (stops.length - 1))) : 0;
}

/**
 * The plan boundaries a slider marks with a tick: each plan ceiling that is a stop between the first and the last
 * (5 and 39 machines, 25 people), as the fraction of the track it sits at.
 */
export function boundaryTicks(
  model: SizeItModel,
  field: keyof SizeItCounts
): { value: number; at: number }[] {
  const stops = model.stops[field];
  const ceilings = model.ladder.map((step) => step[field]).filter((n): n is number => n !== null);
  return [...new Set(ceilings)]
    .map((value) => ({ value, index: stops.indexOf(value) }))
    .filter(({ index }) => index > 0 && index < stops.length - 1)
    .map(({ value, index }) => ({ value, at: stopFraction(stops, index) }));
}

/** Whether an audience's table shows a plan. */
export function audienceShows(audience: Audience, plan: string): boolean {
  return AUDIENCE_COLUMNS[audience].includes(plan);
}

/**
 * The audience that shows a plan: the current one when it does (Professional is in both), else the one that does.
 * The switch follows the sliders this way and never moves them.
 */
export function audienceFor(plan: SizeItPlan, current: Audience): Audience {
  if (audienceShows(current, plan)) return current;
  return AUDIENCES.find((audience) => audienceShows(audience, plan)) ?? current;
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
  /** Licenses billed: one per machine active at once. */
  licenses: number;
  /** Dollars a month, a year, and the yearly saving against twelve monthly payments. */
  monthly: number;
  yearly: number;
  saved: number;
}

/**
 * The totals for a plan and its machines, net or with VAT at `vatRate` percent; null for a plan the page never
 * prices (Enterprise is quoted through a partner). A free plan is zero.
 */
export function sizeItTotals(
  model: SizeItModel,
  plan: SizeItPlan,
  machines: number,
  vatRate = 0
): SizeItTotals | null {
  if (plan === 'enterprise') return null;
  const price = model.prices[plan];
  if (!price) return { licenses: 0, monthly: 0, yearly: 0, saved: 0 };
  const licenses = machines;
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

/** The licenses a plan button asks the portal for: the machines, within what the plan sells. */
export function licencesFor(model: SizeItModel, plan: SizeItPlan, machines: number): number {
  const max = model.licenceMax[plan] ?? SIZE_IT_MAX;
  return Math.min(max, Math.max(1, Math.floor(machines)));
}

/** Whether a Professional size also fits free Professional, so the result offers "May be free". */
export function mayBeFree(model: SizeItModel, plan: SizeItPlan, counts: SizeItCounts): boolean {
  return (
    plan === 'professional' &&
    counts.machines <= model.freePro.machines &&
    counts.people <= model.freePro.people
  );
}

/** The switch's button a page hash names (#you, #teams, #all), or null. */
export function audienceFromHash(hash: string): AudienceView | null {
  const name = hash.replace(/^#/, '');
  return (AUDIENCE_VIEWS as readonly string[]).includes(name) ? (name as AudienceView) : null;
}

/** The counts a button opens with when the sliders' plan is not among its plans: All plans opens Individuals'. */
export function viewDefaults(model: SizeItModel, view: AudienceView): SizeItCounts {
  return { ...model.defaults[view === 'all' ? 'you' : view] };
}

/** The counts `?machines=N&people=M` name (one alone takes 1 for the other), or null. */
export function countsFromSearch(search: string): SizeItCounts | null {
  const params = new URLSearchParams(search);
  const machines = sizeCount(params.get('machines'));
  const people = sizeCount(params.get('people'));
  if (machines === null && people === null) return null;
  return { machines: machines ?? 1, people: people ?? 1 };
}

export interface SizeItStart {
  audience: AudienceView;
  counts: SizeItCounts;
  /** Whether the address named a size or an audience, so the page scrolls to the block. */
  addressed: boolean;
}

/** The slider values a previous visit left (localStorage), or null when they are missing or not two counts. */
export function storedCounts(value: unknown): SizeItCounts | null {
  if (!value || typeof value !== 'object') return null;
  const { machines, people } = value as Record<string, unknown>;
  const m = sizeCount(machines);
  const p = sizeCount(people);
  return m === null || p === null ? null : { machines: m, people: p };
}

/** The opening with the remembered slider values, or null when there are none or the addressed button cannot show them. */
function keptStart(
  model: SizeItModel,
  preferred: AudienceView,
  addressed: boolean,
  kept: SizeItCounts | null
): SizeItStart | null {
  if (!kept) return null;
  if (preferred === 'all') return { audience: 'all', counts: kept, addressed };
  const audience = audienceFor(sizeItPlan(model, kept), preferred);
  return audience === preferred || !addressed ? { audience, counts: kept, addressed } : null;
}

/**
 * Where the page opens. `?machines=&people=` wins: those counts, and the audience that shows their plan (All plans
 * shows every plan, so it stays). Else the slider values a previous visit left are kept: with All plans, with the
 * button the address or the memory names when that button shows their plan, or with the button that does when only
 * the memory named one; a hash naming a button that cannot show them opens that button's defaults. With no size
 * remembered: the hash (#you, #teams, #all), else the remembered button, else Individuals, each with its default
 * counts (All plans opens at Individuals' 1 and 1). An old `?billing=` link names no size and is ignored.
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
  const counts = countsFromSearch(search);
  if (counts) {
    const audience =
      preferred === 'all' ? 'all' : audienceFor(sizeItPlan(model, counts), preferred);
    return { audience, counts, addressed: true };
  }
  const kept = keptStart(model, preferred, fromHash !== null, storedCounts(storedSize));
  if (kept) return kept;
  return {
    audience: preferred,
    counts: viewDefaults(model, preferred),
    addressed: fromHash !== null,
  };
}
