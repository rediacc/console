/**
 * The services an Enterprise order of this size includes at no charge (operator decision 2026-12-23). They come by
 * themselves from the list value of the whole contract on; Rediacc provides them, whoever sells.
 *
 * The thresholds and list values are the price list's (private/account catalog.default.ts unlockThreshold and price),
 * which the website cannot import: __tests__/enterprise-extras.test.ts holds the two equal. When the server's answer
 * carries the included services itself (private/account included-services.ts), this table goes: the same test fails from
 * that day on.
 */
export type ExtraId = 'review' | 'seats' | 'drills' | 'support';

export interface FreeExtra {
  id: ExtraId;
  /** The price list's service and option. */
  service: string;
  option: string;
  /** USD of list value from which it is included. */
  from: number;
  /** Its list value in USD where that is one figure; 24/7 support depends on the order and would tell its total. */
  value?: number;
  /** The list price of one seat of a training. */
  perSeat?: number;
  /** The smaller one it holds, which is then not named beside it. */
  holds?: ExtraId;
}

export const FREE_EXTRAS: readonly FreeExtra[] = [
  { id: 'review', service: 'security', option: 'standard', from: 50_000, value: 7499 },
  { id: 'seats', service: 'training', option: 'monthly', from: 100_000, perSeat: 1000 },
  {
    id: 'drills',
    service: 'security',
    option: 'priority',
    from: 250_000,
    value: 19_999,
    holds: 'review',
  },
  { id: 'support', service: 'support', option: 'premium', from: 500_000 },
];

export interface ExtraTexts extends Record<ExtraId, string> {
  valued: string;
  plain: string;
  seat: string;
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => values[key] ?? '');

/** "Included at no charge: Security review, list value $7,499", or without an amount where that would tell the total. */
export function extraLine(
  extra: FreeExtra,
  texts: ExtraTexts,
  money: (usd: number) => string
): string {
  const service = texts[extra.id];
  if (extra.perSeat !== undefined) {
    const amount = fill(texts.seat, { amount: money(extra.perSeat) });
    return fill(texts.valued, { service, amount });
  }
  if (extra.value === undefined) return fill(texts.plain, { service });
  return fill(texts.valued, { service, amount: money(extra.value) });
}

/** What an order of this list value includes, and whether a larger one includes more. */
export function extrasFor(contractUsd: number): { included: FreeExtra[]; more: boolean } {
  const reached = FREE_EXTRAS.filter((extra) => contractUsd >= extra.from);
  const held = new Set(reached.map((extra) => extra.holds));
  return {
    included: reached.filter((extra) => !held.has(extra.id)),
    more: reached.length < FREE_EXTRAS.length,
  };
}
