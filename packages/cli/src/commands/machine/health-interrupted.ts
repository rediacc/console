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
export function interruptedFindings(listed: Listed): HealthFinding[] {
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

/** The run of one schedule, destination and datastore that ended last. A run by hand has no schedule. */
interface EndedRun {
  schedule?: string;
  /** The destination; absent for the home destination. */
  store?: string;
  at: string;
  result: string;
  missed?: Record<string, string>;
  /** The run backed up nothing at all, and why. */
  reason?: string;
}

/** The runs to judge: the last of each kind. An older renet knows only the one that ended last of all; an empty list accuses nobody. */
function endedRuns({ backup_coverage: coverage }: Listed): EndedRun[] {
  const { last_runs: each } = (coverage ?? {}) as { last_runs?: EndedRun[] };
  return each ?? (coverage?.last_run ? [coverage.last_run] : []);
}

/** The subject of a finding about a run that names no schedule. */
const NO_SCHEDULE = 'backup';

/** What one failed run left out, each finding under what makes it another one than those of the other runs. */
function findingsOf(run: EndedRun): [string, HealthFinding][] {
  const { schedule, store, at, reason } = run;
  const which = `The last run${schedule ? ` of the backup schedule ${schedule}` : ''}`;
  if (reason) {
    const finding = withFix({
      code: 'backup.run.refused',
      severity: 'error',
      subject: schedule ?? NO_SCHEDULE,
      detail: `${which} (${at}) backed up nothing: ${reason}`,
    });
    return [[JSON.stringify([schedule, reason]), finding]];
  }
  const where = store ? ` to ${store}` : '';
  return Object.entries(run.missed ?? {}).map(([guid, why]) => [
    JSON.stringify([schedule, store, guid, why]),
    withFix({
      code: 'backup.run.missed',
      severity: 'error',
      subject: guid,
      detail: `${which}${where} (${at}) made no backup of ${guid}: ${why}`,
      target: { repository: guid },
    }),
  ]);
}

/**
 * What the last backup runs left out. A repository that was only busy is no finding: the next run takes it. The same said
 * twice of one destination is one finding, the newest: the runs by hand come sorted by their time.
 */
function missedFindings(listed: Listed): HealthFinding[] {
  const failed = endedRuns(listed).filter((run) => run.result === 'failed');
  return [...new Map(failed.flatMap(findingsOf)).values()];
}

/** The finding without a fix that starts the app: its own finding names the only way on, and until then a start is refused. */
function withoutStart(finding: HealthFinding, cutOff: ReadonlySet<string>): HealthFinding {
  const { fix, ...rest } = finding;
  const starts = fix?.action === 'repo-up' || fix?.action === 'repo-repair';
  return starts && cutOff.has(finding.target?.repository ?? '') ? rest : finding;
}

/** Fold both into the verdict. An older renet sends neither, and that says nothing. */
export function applyInterrupted(health: MachineHealthResult, listed: Listed): MachineHealthResult {
  const added = [...interruptedFindings(listed), ...missedFindings(listed)];
  if (added.length === 0) return health;
  const cutOff = new Set((listed.interrupted ?? []).map((left) => left.guid));
  return {
    ...health,
    issues: [...health.issues, ...added.map((f) => f.detail)],
    findings: [...health.findings.map((f) => withoutStart(f, cutOff)), ...added],
    exitCode: Math.max(health.exitCode, ...added.map((f) => severityExitCode(f.severity))),
    healthy: false,
    message: health.exitCode >= severityExitCode('error') ? health.message : 'System has errors',
  };
}
