/**
 * The account portal deep links that open the free Professional application and the Startup
 * programme application. Free Professional
 * (PLAN-pricing-free-professional R2, operator decision 2026-12-17): the subscription page with
 * `apply=free-professional` and the eligibility kind the pricing context already knows, as query
 * parameters (never a hash: the portal's sign-in round trip keeps the query and drops the hash).
 * A visitor who is not signed in signs in or signs up first and lands back on the same link.
 * The kinds mirror FREE_PROFESSIONAL_ELIGIBILITY_KINDS in packages/shared/src/subscription/constants.ts.
 */
import { ACCOUNT_PATH } from '../../config/constants';

export const FREE_PROFESSIONAL_APPLY_KINDS = [
  'individual',
  'noncommercial',
  'education',
  'oss',
  'organization',
] as const;
export type FreeProfessionalApplyKind = (typeof FREE_PROFESSIONAL_APPLY_KINDS)[number];

/** The application deep link, with the kind preselected when the context names one. */
export function freeProfessionalApplyHref(kind?: string | null): string {
  const params = new URLSearchParams({ apply: 'free-professional' });
  if (kind && (FREE_PROFESSIONAL_APPLY_KINDS as readonly string[]).includes(kind)) {
    params.set('kind', kind);
  }
  return `${ACCOUNT_PATH}subscription?${params.toString()}`;
}

/**
 * The deep link that opens the Startup programme application (operator decision 2026-12-17): the
 * same subscription page with `apply=startup`; the portal's application-intent helper opens the
 * startup application after sign-in.
 */
export function startupApplyHref(): string {
  return `${ACCOUNT_PATH}subscription?apply=startup`;
}
