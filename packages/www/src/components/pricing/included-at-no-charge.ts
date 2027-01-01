/**
 * The services an Enterprise order of this size includes at no charge (operator decision 2026-12-23), in the page's
 * language. Which ones they are, and what they are worth, is the server's answer (private/account visitor-resolution.ts
 * `included`), in the currency of its price: the page knows no threshold. The words belong to an option of the price
 * list; __tests__/included-at-no-charge.test.ts holds the two together.
 */
type ServiceId = 'review' | 'seats' | 'drills' | 'support';

/** One included service of the server's answer. */
export interface IncludedService {
  catalogItem: string;
  optionId: string;
  /** Its list value where that is one figure; 24/7 support depends on the order and would tell its total. */
  listValueCents?: number;
  /** The list price of one seat of a training. */
  perSeatCents?: number;
}

/** The price list's service and option, and the words for it. */
const SERVICE_WORDS: Readonly<Record<string, ServiceId>> = {
  'security/standard': 'review',
  'training/monthly': 'seats',
  'security/priority': 'drills',
  'support/premium': 'support',
};

export interface IncludedTexts extends Record<ServiceId, string> {
  valued: string;
  plain: string;
  seat: string;
}

const fill = (template: string, values: Record<string, string>) =>
  template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => values[key] ?? '');

const idOf = ({ catalogItem, optionId }: IncludedService): ServiceId | undefined =>
  SERVICE_WORDS[`${catalogItem}/${optionId}`];

/** "Included at no charge: Security review, list value $7,499", or without an amount where that would tell the total. */
function includedLine(
  id: ServiceId,
  service: IncludedService,
  texts: IncludedTexts,
  money: (amount: number) => string
): string {
  const name = texts[id];
  const { listValueCents, perSeatCents } = service;
  if (perSeatCents !== undefined) {
    const amount = fill(texts.seat, { amount: money(perSeatCents / 100) });
    return fill(texts.valued, { service: name, amount });
  }
  if (listValueCents === undefined) return fill(texts.plain, { service: name });
  return fill(texts.valued, { service: name, amount: money(listValueCents / 100) });
}

/**
 * A line for each included service, and whether a larger order includes more: 24/7 support comes last. A service without
 * words of its own is left out, since the server's label is English.
 */
export function includedLines(
  included: readonly IncludedService[],
  texts: IncludedTexts,
  money: (amount: number) => string
): { lines: string[]; more: boolean } {
  const lines = included.flatMap((service) => {
    const id = idOf(service);
    return id ? [includedLine(id, service, texts, money)] : [];
  });
  return { lines, more: !included.some((service) => idOf(service) === 'support') };
}
