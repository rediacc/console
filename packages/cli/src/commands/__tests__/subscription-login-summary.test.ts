/** The login summary names the machines over the machine limit (operator rulings 2026-12-21). */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const warnMock = vi.hoisted(() => vi.fn());

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    vars ? `${key}:${Object.values(vars).join(':')}` : key,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { success: vi.fn(), info: vi.fn(), warn: warnMock },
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
