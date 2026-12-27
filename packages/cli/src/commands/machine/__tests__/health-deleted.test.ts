import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isKnownFindingCode } from '@rediacc/shared/services/machine/findings';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({ configService: {} }));

import { applyDeleted, nameRepoGuids } from '../health-folds.js';

const { deleted } = JSON.parse(
  readFileSync(
    join(
      import.meta.dirname,
      '../../../services/repo/__tests__/fixtures/deleted-week/deleted_list.json'
    ),
    'utf8'
  )
);
const healthy = {
  healthy: true,
  exitCode: 0,
  message: 'All systems healthy',
  details: {} as never,
  issues: [] as string[],
  findings: [],
};

describe('machine health and the deleted repositories that a machine keeps', () => {
  it('warns of one that never ends by itself, and not of one whose week runs', () => {
    const health = nameRepoGuids(applyDeleted(healthy, deleted, 'm1'), () => undefined);
    expect([health.exitCode, health.healthy]).toEqual([1, false]);
    expect(health.findings).toMatchObject([{ code: 'deleted.never-ends', severity: 'warning' }]);
    expect(isKnownFindingCode('deleted.never-ends')).toBe(true);
    expect(health.issues).toHaveLength(1);
    expect(health.issues[0]).toContain('note_unreadable');
    expect(health.issues[0]).toContain('rdc repo deleted list --machine m1');
    // It is read by an AI as well.
    expect(health.issues[0]).not.toContain('--now');
  });

  it('control: running weeks alone leave the verdict as it is', () => {
    expect(applyDeleted(healthy, deleted.slice(0, 1), 'm1')).toEqual(healthy);
    const worse = applyDeleted({ ...healthy, exitCode: 2, healthy: false }, deleted, 'm1');
    expect(worse.exitCode).toBe(2);
  });
});
