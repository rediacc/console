/** The login summary names the machines of the plan, and warns while there are more than it covers. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const warnMock = vi.hoisted(() => vi.fn());
const infoMock = vi.hoisted(() => vi.fn());

vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars?: Record<string, unknown>) =>
    `${key}${vars ? `:${Object.values(vars).join(':')}` : ''}`,
}));
vi.mock('../../services/core/output.js', () => ({
  outputService: { success: vi.fn(), info: infoMock, warn: warnMock },
}));
vi.mock('../subscription-scope-output.js', () => ({ outputSubscriptionScope: vi.fn() }));

import { planMachines } from '../../services/account/__tests__/plan-machines-fixture.js';
import { renderLoginSummary } from '../subscription-login-summary.js';

const render = (machines?: ReturnType<typeof planMachines>) =>
  renderLoginSummary({ planCode: 'BUSINESS', machines }, undefined, 'https://account.example.org');
const lines = () => infoMock.mock.calls.map(([line]) => String(line));

describe('renderLoginSummary and the machines', () => {
  beforeEach(() => {
    warnMock.mockReset();
    infoMock.mockReset();
  });

  it('warns while there are more machines than the plan covers', () => {
    render(planMachines({ counted: 6, extra: 1, overSince: '2026-12-20T00:00:00.000Z' }));
    expect(String(warnMock.mock.calls[0]?.[0])).toMatch(/^warnings\.machinesOverPlan:6:5:/);
  });

  it('control: within the plan it names the numbers and warns of nothing', () => {
    render(planMachines({ counted: 2, newMachines: 1 }));
    expect(lines()).toContain('commands.auth.login.machines:2:5:1');
    expect(warnMock).not.toHaveBeenCalled();
  });

  it('control: no line when the account names no machines', () => {
    render();
    expect(lines().some((line) => line.includes('machines'))).toBe(false);
  });
});
