import { type PlannedStep, planStep } from '../services/jobs/steps.js';
import type { RestoreOptions } from './backup.js';

/**
 * The steps every restore route plans after its record: the stats report, the registration
 * rollback on failure, the backup-unit re-render (G4: the restore registered a new repository on
 * the target machine) and, with `--up`, the deploy.
 */
export function restoreTailSteps(
  target: { name: string; guid: string; machine: string; datastore: string | undefined },
  /** The lineage of the source, whose rules the app does not take along. */
  lineage: string,
  options: RestoreOptions,
  /** The licence of a chunk restore names the source's lineage and has to be issued again for the app itself. */
  {
    ownLicence = false,
    copy = false,
  }: {
    ownLicence?: boolean;
    /** A pull has brought a copy, which nothing marks yet: before a start, or alone. */
    copy?: boolean;
  } = {}
): PlannedStep[] {
  const { name: targetName, guid, machine: targetMachine, datastore } = target;
  const at = datastore === undefined ? {} : { datastore };
  const mark = copy ? { copyOf: lineage } : {};
  return [
    planStep('reportRestoreStats'),
    planStep('reportRestoreDamage'),
    planStep('rollbackRestoreRegistration', { repo: targetName, guid }),
    ...(ownLicence ? [planStep('ownRestoredLicence', { repo: targetName })] : []),
    ...(copy && !options.up
      ? [planStep('markRestoredCopy', { repo: targetName, ...mark, ...at })]
      : []),
    planStep('reconcileBackupSchedules', { machine: targetMachine }),
    planStep('sayRulesLeftBehind', { repo: targetName, machine: targetMachine, lineage }),
    ...(options.up
      ? [
          planStep('restoreDeploy', {
            repo: targetName,
            ...mark,
            ...at,
            ...(options.healthWindow === undefined ? {} : { healthWindow: options.healthWindow }),
            ...(options.healthTimeout === undefined
              ? {}
              : { healthTimeout: options.healthTimeout }),
            debug: options.debug === true,
          }),
        ]
      : []),
  ];
}
