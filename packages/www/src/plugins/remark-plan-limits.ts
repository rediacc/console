import { PLAN_LIMIT_TABLE } from '@rediacc/shared/subscription/plan-limit-table';
import type { Root, Text } from 'mdast';
import { visit } from 'unist-util-visit';

/**
 * Resolves `{{limit:<PLAN>.<field>}}` in docs prose to the number in the one plan-limit table
 * (packages/shared/src/subscription/plan-limit-table.ts), so a docs page that uses a placeholder
 * never carries a digit that can drift. (The en.json pricing cells are typed copy, held to the table by a test.) An unknown plan or field throws and fails the build.
 */

const PLACEHOLDER_RE = /\{\{limit:([A-Za-z_]+)\.([A-Za-z]+)\}\}/g;

type Row = (typeof PLAN_LIMIT_TABLE)[keyof typeof PLAN_LIMIT_TABLE];

const num = (n: number | null): string => (n === null ? 'Unlimited' : String(n));

/** Every field a placeholder may name, with the table value it reads. */
export const PLAN_LIMIT_FIELDS: Readonly<Record<string, (row: Row) => string>> = {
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

export function planLimitValue(plan: string, field: string): string {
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
  return PLAN_LIMIT_FIELDS[field](PLAN_LIMIT_TABLE[plan as keyof typeof PLAN_LIMIT_TABLE]);
}

export function remarkPlanLimits() {
  return (tree: Root) => {
    visit(tree, 'text', (node: Text) => {
      if (!node.value.includes('{{limit:')) return;
      node.value = node.value.replace(PLACEHOLDER_RE, (_m, plan: string, field: string) =>
        planLimitValue(plan, field)
      );
      if (node.value.includes('{{limit:')) {
        throw new Error(`plan-limits: malformed placeholder in "${node.value}"`);
      }
    });
  };
}
