/** The section on what a license covers: the licenses of the examples, and that each example fits the plan it stands for. */
import { PLAN_LIMIT_TABLE } from '@rediacc/shared/subscription/plan-limit-table';
import { describe, expect, it } from 'vitest';
import { licensesFor, MACHINE_RULE } from '../plan-table';
import { PAY_EXAMPLES } from '../what-you-pay';

const { solo, team, testDays, larger } = PAY_EXAMPLES;
const upTo = (limit: number | null) => limit ?? Number.POSITIVE_INFINITY;

describe('the licenses for a number of servers', () => {
  it.each([
    [1, 1],
    [5, 1],
    [6, 2],
    [10, 2],
    [11, 3],
  ])('%i servers take %i', (servers, licenses) => {
    expect(licensesFor(servers)).toBe(licenses);
  });
});

describe('the examples', () => {
  it('one person fits the Free account, copies included', () => {
    expect(solo.servers).toBeLessThanOrEqual(MACHINE_RULE.freeAccount);
    expect(solo.apps).toBeLessThanOrEqual(upTo(PLAN_LIMIT_TABLE.COMMUNITY.caps.maxRepositories));
    expect(solo.people).toBeLessThanOrEqual(upTo(PLAN_LIMIT_TABLE.COMMUNITY.caps.maxUsers));
    expect(solo.apps + solo.copies).toBeLessThanOrEqual(
      PLAN_LIMIT_TABLE.COMMUNITY.limits.maxRepoLicenseIssuancesPerMonth
    );
  });

  it('the team fits one Professional license', () => {
    expect(licensesFor(team.servers)).toBe(1);
    expect(team.apps).toBeLessThanOrEqual(upTo(PLAN_LIMIT_TABLE.PROFESSIONAL.caps.maxRepositories));
    expect(team.people).toBeLessThanOrEqual(upTo(PLAN_LIMIT_TABLE.PROFESSIONAL.caps.maxUsers));
  });

  it('the test server of the team is gone before a new machine counts', () => {
    expect(testDays).toBeGreaterThan(0);
    expect(testDays).toBeLessThan(MACHINE_RULE.newDays);
  });

  // The word for two licenses stands in the texts of some languages (Croatian, Slovenian): not three.
  it('the larger one takes exactly two licenses', () => {
    expect(licensesFor(larger.servers)).toBe(2);
  });
});
