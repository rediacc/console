import { PLAN_LIMIT_TABLE } from '@rediacc/shared/subscription/plan-limit-table';

/**
 * The value side of the `{{limit:<PLAN>.<field>}}` docs placeholder, shared by the remark plugin
 * (`remark-plan-limits.ts`, the rendered page) and the search-index generator, which reads the
 * markdown without Astro's remark pipeline and would otherwise index the raw placeholder.
 */

/** A null limit reads "No limit", the wording of the generated plan-limits table and the pricing table. */
const num = (n) => (n === null ? 'No limit' : String(n));

/** Every field a placeholder may name, with the table value it reads. */
export const PLAN_LIMIT_FIELDS = {
  floatingMin: (r) => String(r.floatingLicences.min),
  floatingMax: (r) => num(r.floatingLicences.max),
  machinesPerLicence: (r) => String(r.machinesPerLicence),
  defaultActivations: (r) => String(r.defaultActivations),
  repoSizeGb: (r) => String(r.limits.maxRepositorySizeGb),
  issuancesPerMonth: (r) => String(r.limits.maxRepoLicenseIssuancesPerMonth),
  maxUsers: (r) => num(r.caps.maxUsers),
  maxRepositories: (r) => num(r.caps.maxRepositories),
  maxCpusPerMachine: (r) => num(r.caps.maxCpusPerMachine),
  monthlyPriceUsd: (r) => String(r.pricing.monthlyPriceCents / 100),
  annualPriceUsd: (r) => String(r.pricing.annualPriceCents / 100),
};

const PLACEHOLDER_RE = /\{\{limit:([A-Za-z_]+)\.([A-Za-z]+)\}\}/g;

/**
 * @param {string} plan
 * @param {string} field
 * @returns {string}
 */
export function planLimitValue(plan, field) {
  if (!Object.hasOwn(PLAN_LIMIT_TABLE, plan)) {
    throw new Error(
      `plan-limits: unknown plan "${plan}" in {{limit:${plan}.${field}}} (known: ${Object.keys(PLAN_LIMIT_TABLE).join(', ')})`
    );
  }
  if (!Object.hasOwn(PLAN_LIMIT_FIELDS, field)) {
    throw new Error(
      `plan-limits: unknown field "${field}" in {{limit:${plan}.${field}}} (known: ${Object.keys(PLAN_LIMIT_FIELDS).join(', ')})`
    );
  }
  return PLAN_LIMIT_FIELDS[field](PLAN_LIMIT_TABLE[plan]);
}

/**
 * Replace every `{{limit:...}}` in `text`; an unknown plan or field throws and a placeholder left
 * over afterwards throws as well.
 * @param {string} text
 * @returns {string}
 */
export function resolvePlanLimits(text) {
  if (!text.includes('{{limit:')) return text;
  const out = text.replace(PLACEHOLDER_RE, (_m, plan, field) => planLimitValue(plan, field));
  if (out.includes('{{limit:')) throw new Error(`plan-limits: malformed placeholder in "${out}"`);
  return out;
}
