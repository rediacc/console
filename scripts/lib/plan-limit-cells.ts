/**
 * Cells of the plan-limit table that a doc provider prints and a gate checks.
 *
 * Apart from doc-providers.ts, because that module names every record under agent/ for its other providers: a gate that imports it counts as a reader of all of them (.ci/policy/record-paths.json) and runs again on every record commit.
 */
import { MACHINES_PER_LICENSE } from '../../packages/shared/src/subscription/constants.ts';
import type { PlanLimitRow } from '../../packages/shared/src/subscription/plan-limit-table.ts';

/** The machines a plan covers: its own number on a plan sold by no license, a number per license on the others. */
export const machinesCell = (r: PlanLimitRow): string => {
  if (r.machines === null) return 'Any number';
  return r.machines.min === r.machines.max
    ? String(r.machines.min)
    : `${MACHINES_PER_LICENSE} per license`;
};

/** The server setups a month: a number per license on a plan that sells licenses, its own number on the others. */
export const setupsCell = (r: PlanLimitRow): string => {
  const count = String(r.limits.maxRepoLicenseIssuancesPerMonth);
  return r.perLicence.includes('maxRepoLicenseIssuancesPerMonth') ? `${count} per license` : count;
};
