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
