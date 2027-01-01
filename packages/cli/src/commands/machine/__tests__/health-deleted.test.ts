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
    expect(health.issues[0]).toContain('does not end by itself, so');
    expect(health.issues[0]).not.toContain('note_unreadable');
    expect(health.issues[0]).toContain('rdc repo deleted list --machine m1');
    // It is read by an AI as well.
    expect(health.issues[0]).not.toContain('--now');
  });

  it.each([
    ['runs_nowhere' as const, 'is not finished, and it is stopped here'],
    ['ending_failed' as const, 'goes on with it by itself'],
  ])('says of %s what it is, and not that it stays', (problem, said) => {
    const [issue] = applyDeleted(healthy, [{ ...deleted[0], problem }], 'm1').issues;
    expect(issue).toContain(said);
    expect(issue).not.toMatch(/does not end by itself|_/);
  });

  it('warns of a datastore that takes no more notes, and does not say that the deleted app stays', () => {
    const noted = [{ ...deleted[0], problem: 'note_not_written' as const }];
    const health = applyDeleted(healthy, noted, 'm1');
    expect(health.exitCode).toBe(1);
    expect(health.findings).toMatchObject([{ code: 'deleted.no-notes', severity: 'warning' }]);
    expect(isKnownFindingCode('deleted.no-notes')).toBe(true);
    expect(health.issues[0]).toContain('still deleted for good by itself');
  });

  it('names an app that has an older disk beside the one in use, and stays healthy', () => {
    const both = [{ ...deleted[0], livesHere: true }];
    const health = applyDeleted(healthy, both, 'm1');
    expect([health.exitCode, health.healthy]).toEqual([0, true]);
    expect(health.findings).toMatchObject([{ code: 'deleted.older-disk', severity: 'info' }]);
    expect(isKnownFindingCode('deleted.older-disk')).toBe(true);
    expect(health.issues[0]).toMatch(/is in use, and an older disk.*rdc repo deleted list/);
    expect(health.issues[0]).not.toContain('--old-disk');
  });

  it('control: running weeks alone leave the verdict as it is', () => {
    expect(applyDeleted(healthy, deleted.slice(0, 1), 'm1')).toEqual(healthy);
    const worse = applyDeleted({ ...healthy, exitCode: 2, healthy: false }, deleted, 'm1');
    expect(worse.exitCode).toBe(2);
  });
});
