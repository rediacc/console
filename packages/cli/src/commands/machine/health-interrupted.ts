/**
 * What `machine health` says of work that was cut off, and of a backup run that left something out: a merge, a promote or
 * a push that stopped halfway leaves a repository without its own name, and no other line of the verdict would tell why it
 * is down and has no backups.
 */

import type { MachineHealthResult, parseListResult } from '@rediacc/shared/services/machine';
import {
  type HealthFinding,
  severityExitCode,
  withFix,
} from '@rediacc/shared/services/machine/findings';

type Listed = Partial<
  Pick<NonNullable<ReturnType<typeof parseListResult>>, 'interrupted' | 'backup_coverage'>
>;

/** One finding for each repository. The names are GUIDs until `nameRepoGuids`, and `text` is the whole sentence of renet. */
function interruptedFindings(listed: Listed): HealthFinding[] {
  return (listed.interrupted ?? []).map((left) => {
    const skipped = left.backups_skipped ?? [];
    const because =
      skipped.length > 0 ? `. Because of it these had no backup: ${skipped.join(', ')}` : '';
    return withFix({
      code: 'repo.interrupted',
      severity: 'error',
      subject: left.guid,
      detail: `${left.text}${because}`,
      target: { repository: left.guid, command: left.command },
    });
  });
}

/** What the last backup run left out. A repository that was only busy is no finding: the next run takes it. */
function missedFindings(listed: Listed): HealthFinding[] {
  const run = listed.backup_coverage?.last_run;
  if (run?.result !== 'failed') return [];
  return Object.entries(run.missed ?? {}).map(([guid, reason]) =>
    withFix({
      code: 'backup.run.missed',
      severity: 'error',
      subject: guid,
      detail: `The last run (${run.at}) made no backup of ${guid}: ${reason}`,
      target: { repository: guid },
    })
  );
}

/** Fold both into the verdict. An older renet sends neither, and that says nothing. */
export function applyInterrupted(health: MachineHealthResult, listed: Listed): MachineHealthResult {
  const added = [...interruptedFindings(listed), ...missedFindings(listed)];
  if (added.length === 0) return health;
  return {
    ...health,
    issues: [...health.issues, ...added.map((f) => f.detail)],
    findings: [...health.findings, ...added],
    exitCode: Math.max(health.exitCode, ...added.map((f) => severityExitCode(f.severity))),
    healthy: false,
    message: health.exitCode >= severityExitCode('error') ? health.message : 'System has errors',
  };
}
