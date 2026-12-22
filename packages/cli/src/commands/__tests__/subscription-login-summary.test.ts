/** The login summary names the machines over the machine limit (operator rulings 2026-12-21). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const warnMock = vi.hoisted(() => vi.fn());
const infoMock = vi.hoisted(() => vi.fn());

vi.mock('../../i18n/index.js', () => ({
  // `plan status` indents its lines under a heading, so its catalog text starts with two spaces.
  t: (key: string, vars?: Record<string, unknown>) =>
    `${key.startsWith('commands.plan.status.remote') ? '  ' : ''}${key}${vars ? `:${Object.values(vars).join(':')}` : ''}`,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { success: vi.fn(), info: infoMock, warn: warnMock },
}));
vi.mock('../subscription-scope-output.js', () => ({ outputSubscriptionScope: vi.fn() }));

import { renderLoginSummary } from '../subscription-login-summary.js';

describe('renderLoginSummary and the machine limit', () => {
  beforeEach(() => warnMock.mockReset());

  it('warns with the count of machines over the limit', () => {
    renderLoginSummary(
      { planCode: 'BUSINESS', activeMachineCount: 4, maxMachines: 3, overLimitCount: 1 },
      undefined,
      'https://account.example.org'
    );
    expect(warnMock).toHaveBeenCalledWith('commands.auth.login.machinesOverLimit:1');
  });

  it('control: no warning within the limit', () => {
    renderLoginSummary(
      { planCode: 'BUSINESS', activeMachineCount: 2, maxMachines: 3, overLimitCount: 0 },
      undefined,
      'https://account.example.org'
    );
    expect(warnMock).not.toHaveBeenCalled();
  });
});

describe("renderLoginSummary and the month's different machines", () => {
  beforeEach(() => infoMock.mockReset());

  const lines = () => infoMock.mock.calls.map(([line]) => line);

  it('shows the count against the monthly limit, after the machines active at once and flush with them', () => {
    renderLoginSummary(
      {
        planCode: 'BUSINESS',
        activeMachineCount: 2,
        maxMachines: 3,
        monthlyMachines: { licensedThisMonth: 11, limitThisMonth: 15 },
      },
      undefined,
      'https://account.example.org'
    );
    expect(lines()).toEqual([
      expect.stringContaining('commands.auth.login.plan'),
      'commands.auth.login.machines:2:3',
      'commands.plan.status.remoteMonthlyMachines:11:15',
    ]);
  });

  it('control: no line when the account server reports no monthly count', () => {
    renderLoginSummary(
      { planCode: 'BUSINESS', activeMachineCount: 2, maxMachines: 3 },
      undefined,
      'https://account.example.org'
    );
    expect(lines().some((line) => line.includes('MonthlyMachines'))).toBe(false);
  });
});
