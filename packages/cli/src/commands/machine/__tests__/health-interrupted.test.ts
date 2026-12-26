import { isKnownFindingCode, operatorCommand } from '@rediacc/shared/services/machine/findings';
import { describe, expect, it } from 'vitest';
import { applyInterrupted } from '../health-interrupted.js';

const GUID = '11111111-1111-4111-8111-111111111111';
const healthy = {
  healthy: true,
  exitCode: 0,
  message: 'All systems healthy',
  details: {} as never,
  issues: [] as string[],
  findings: [],
};

describe('machine health', () => {
  it('names a repository that an interrupted work has left, with the command that finishes it', () => {
    const health = applyInterrupted(healthy, {
      interrupted: [
        {
          guid: GUID,
          operation: 'merge',
          path: '/p',
          text: 'The data are whole at /p',
          command: 'sudo renet repository merge-backup --restore',
          backups_skipped: ['a', 'b'],
        },
      ],
    });
    expect(health).toMatchObject({ healthy: false, exitCode: 2, message: 'System has errors' });
    expect(health.issues).toEqual([
      'The data are whole at /p. Because of it these had no backup: a, b',
    ]);
    const [finding] = health.findings;
    expect(finding).toMatchObject({ code: 'repo.interrupted', severity: 'error', subject: GUID });
    expect(isKnownFindingCode(finding.code)).toBe(true);
    expect(finding.fix?.class).toBe('operator-only');
    expect(operatorCommand(finding, 'm1')).toBe(
      "rdc term connect m1 -c 'sudo renet repository merge-backup --restore'"
    );
  });

  it('names what a failed run left out, and says nothing of one that was only busy', () => {
    const run = (result: string) =>
      applyInterrupted(healthy, {
        backup_coverage: { repos: [], last_run: { at: 'T', result, missed: { [GUID]: 'why' } } },
      });
    expect(run('failed').issues).toEqual([`The last run (T) made no backup of ${GUID}: why`]);
    expect(run('failed').findings[0]).toMatchObject({ code: 'backup.run.missed' });
    expect(run('busy')).toBe(healthy);
    expect(applyInterrupted(healthy, {})).toBe(healthy);
  });

  describe('with the last run of each schedule', () => {
    const accused = { at: 'T', result: 'failed', missed: { [GUID]: 'of the last run' } };
    const all = (last_runs?: object[]) =>
      applyInterrupted(healthy, {
        backup_coverage: { repos: [], last_run: accused, last_runs } as never,
      });
    const run = (more: object) => ({ datastore: '/d', at: 'T', result: 'failed', ...more });

    it('a good run after a failed one hides nothing, and each schedule is named', () => {
      const missed = { [GUID]: 'its job runs' };
      const health = all([
        run({ schedule: 'hourly', result: 'success' }),
        run({ schedule: 'nightly', missed }),
        run({ schedule: 'weekly', missed: { [GUID]: 'no space' } }),
        run({ schedule: 'other', result: 'busy', missed }),
      ]);
      expect(health.issues).toEqual([
        `The last run of the backup schedule nightly (T) made no backup of ${GUID}: its job runs`,
        `The last run of the backup schedule weekly (T) made no backup of ${GUID}: no space`,
      ]);
      expect(health.exitCode).toBe(2);
    });

    it('each destination is named, and the same said twice of one is one finding, the newest', () => {
      const byHand = run({ store: 'offsite', missed: { [GUID]: 'its job runs' } });
      const health = all([byHand, { ...byHand, at: 'T2' }, { ...byHand, store: undefined }]);
      expect(health.issues).toEqual([
        `The last run to offsite (T2) made no backup of ${GUID}: its job runs`,
        `The last run (T) made no backup of ${GUID}: its job runs`,
      ]);
    });

    it('a later good run of another app does not hide what an earlier one left out', () => {
      const missed = { [GUID]: 'its job runs' };
      const health = applyInterrupted(healthy, {
        backup_coverage: {
          repos: [],
          last_run: { at: 'T2', result: 'success' },
          last_runs: [run({ missed }), run({ at: 'T2', result: 'success' })],
        } as never,
      });
      expect(health.issues).toEqual([`The last run (T) made no backup of ${GUID}: its job runs`]);
    });

    it('a run that was refused as a whole is one finding for its schedule', () => {
      const [finding, ...others] = all([
        run({ schedule: 'nightly-cold', reason: 'another one is running' }),
      ]).findings;
      expect(others).toEqual([]);
      expect(finding).toMatchObject({
        code: 'backup.run.refused',
        severity: 'error',
        subject: 'nightly-cold',
        detail:
          'The last run of the backup schedule nightly-cold (T) backed up nothing: another one is running',
      });
      expect(isKnownFindingCode(finding.code)).toBe(true);
    });

    it('an empty list accuses nobody, whatever the last run says', () => {
      expect(all([])).toBe(healthy);
    });

    it('without the list, an older renet, the last run counts', () => {
      expect(all().issues).toEqual([`The last run (T) made no backup of ${GUID}: of the last run`]);
    });
  });

  it('keeps a worse verdict', () => {
    const critical = { ...healthy, exitCode: 3, message: 'System has critical issues' };
    const health = applyInterrupted(critical, {
      interrupted: [{ guid: GUID, operation: 'push', path: '/p', text: 'cut off' }],
    });
    expect([health.exitCode, health.message]).toEqual([3, 'System has critical issues']);
  });
});
