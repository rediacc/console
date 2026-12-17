/**
 * The account portal deep link that opens the free Professional application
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
