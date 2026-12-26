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

  it('keeps a worse verdict', () => {
    const critical = { ...healthy, exitCode: 3, message: 'System has critical issues' };
    const health = applyInterrupted(critical, {
      interrupted: [{ guid: GUID, operation: 'push', path: '/p', text: 'cut off' }],
    });
    expect([health.exitCode, health.message]).toEqual([3, 'System has critical issues']);
  });
});
