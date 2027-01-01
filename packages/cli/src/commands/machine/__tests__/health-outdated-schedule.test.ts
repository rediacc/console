import { FINDING_CODES_BY_SOURCE } from '@rediacc/shared/findings';
import { isKnownFindingCode } from '@rediacc/shared/services/machine/findings';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({ configService: {} }));

import { applyOutdatedSchedule } from '../health-folds.js';

const healthy = {
  healthy: true,
  exitCode: 0,
  message: 'All systems healthy',
  details: {} as never,
  issues: [] as string[],
  findings: [],
};

describe('machine health and backup units that this config would write differently', () => {
  it('is one warning that names the units and the command', () => {
    const health = applyOutdatedSchedule(healthy, { units: ['nightly', 'weekly'] }, 'm1');
    expect([health.exitCode, health.healthy]).toEqual([1, false]);
    expect(health.findings).toMatchObject([
      { code: 'backup.schedule.outdated', severity: 'warning' },
    ]);
    expect(health.issues).toEqual([expect.stringContaining('nightly, weekly')]);
    expect(health.issues[0]).toContain('rdc backup schedule -m m1');
    expect(isKnownFindingCode('backup.schedule.outdated')).toBe(true);
    expect(Object.values(FINDING_CODES_BY_SOURCE).flat()).toContain('backup.schedule.outdated');
  });

  it('never makes an error of it, and hides none', () => {
    expect(applyOutdatedSchedule(healthy, { units: [] }, 'm1')).toBe(healthy);
    const bad = { ...healthy, exitCode: 2 };
    expect(applyOutdatedSchedule(bad, { units: ['nightly'] }, 'm1').exitCode).toBe(2);
  });

  it('says that nobody could compare them, with the reason and without an effect on the exit code', () => {
    const health = applyOutdatedSchedule(healthy, { failed: 'no way to m1' }, 'm1');
    expect([health.exitCode, health.healthy]).toEqual([0, true]);
    expect(health.findings).toMatchObject([
      { code: 'backup.schedule.not-compared', severity: 'info' },
    ]);
    expect(health.issues).toEqual([expect.stringContaining('no way to m1')]);
    expect(isKnownFindingCode('backup.schedule.not-compared')).toBe(true);
  });
});
