/**
 * PLAN-pricing-cpu-ceiling CC4 and PLAN-pricing-seat-repo-caps SR3: the CLI prints the CPU ceiling warning a licence
 * response carries and says nothing when the machine is within its ceiling.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ warn: vi.fn() }));
vi.mock('../../core/output.js', () => ({
  outputService: { warn: m.warn, info: vi.fn() },
}));

import { type CpuCeilingStatus, cpuGraceDaysLeft, warnCpuCeiling } from '../license-cpu.js';

const NOW = new Date('2026-12-02T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

function status(graceDays: number, graceEnded: boolean): CpuCeilingStatus {
  return {
    machineId: 'm1',
    cpuCount: 40,
    ceiling: 16,
    firstOverAt: new Date(NOW.getTime() - 5 * DAY).toISOString(),
    graceEndsAt: new Date(NOW.getTime() + graceDays * DAY).toISOString(),
    graceEnded,
  };
}

describe('warnCpuCeiling', () => {
  beforeEach(() => m.warn.mockReset());

  it('prints nothing without a cpuCeiling block', () => {
    warnCpuCeiling(undefined, NOW);
    expect(m.warn).not.toHaveBeenCalled();
  });

  it('names the count, the ceiling and the days left during the grace', () => {
    warnCpuCeiling(status(25, false), NOW);
    expect(m.warn).toHaveBeenCalledTimes(1);
    const line = String(m.warn.mock.calls[0][0]);
    expect(line).toContain('40 logical CPUs');
    expect(line).toContain('16');
    expect(line).toContain('25 more days');
    expect(line).toContain('never affected');
  });

  it('says the grace has ended once it has', () => {
    warnCpuCeiling(status(-1, true), NOW);
    expect(String(m.warn.mock.calls[0][0])).toContain('grace has ended');
  });

  it('never reports negative days', () => {
    expect(cpuGraceDaysLeft(status(-3, true), NOW)).toBe(0);
  });
});
