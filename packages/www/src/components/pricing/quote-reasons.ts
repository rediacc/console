/**
 * Why the quote form's estimate is Enterprise (private/account plan-resolver.ts reasons), so the form says what the
 * "Size it" block says: one large app needs a quote whatever its machines, and names no license count or price.
 */
export interface QuoteReason {
  code: string;
  tier: string;
  dimension?: string;
}

/** Whether the largest app alone rules Business out: the resolver then prices Enterprise at its license minimum. */
export function quotedForAppSize(tier: string, reasons: readonly QuoteReason[]): boolean {
  const against = reasons.filter((reason) => reason.tier === 'BUSINESS' && reason.dimension);
  return (
    tier === 'ENTERPRISE' && against.length > 0 && against.every((r) => r.dimension === 'size')
  );
}

/**
 * The license count from which an Enterprise price is no longer shown, only the list price per license (operator decision
 * 2026-12-23): no six-figure amount stands on the page. The PDF follows the same count (private/account quote-text.ts);
 * scripts/gates/check-pricing-consistency.ts holds the two equal.
 */
export const ENTERPRISE_PRICE_ON_REQUEST_FROM = 100;

/** Whether the page shows this result without a price: one large app, or an Enterprise of that many licenses. */
export function pricedOnRequest(resolution: {
  tier: string;
  floatingLicences: number;
  reasons: readonly QuoteReason[];
}): boolean {
  const { tier, floatingLicences, reasons } = resolution;
  return (
    quotedForAppSize(tier, reasons) ||
    (tier === 'ENTERPRISE' && floatingLicences >= ENTERPRISE_PRICE_ON_REQUEST_FROM)
  );
}

/** Whether machines alone rule Business out, so a buyer could begin with fewer of them on Business. */
export function canStartOnBusiness(tier: string, reasons: readonly QuoteReason[]): boolean {
  const against = reasons.filter((reason) => reason.tier === 'BUSINESS' && reason.dimension);
  return (
    tier === 'ENTERPRISE' &&
    against.length > 0 &&
    against.every((r) => r.dimension === 'machines' || r.dimension === 'monthlyMachines')
  );
}
