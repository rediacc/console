import { randomUUID } from 'node:crypto';
import { DEFAULTS } from '@rediacc/shared/config';
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { pendingExitCode, runCommandJob } from '../services/jobs/command-job.js';
import { outstandingSteps } from '../services/jobs/run-job.js';
import { type PlannedStep, planStep } from '../services/jobs/steps.js';
import { deployRepoKeyIfNeeded } from '../services/repo/repo-key-deployment.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { formatStepDuration } from '../utils/timeline.js';
import {
  type FamilyMemberMode,
  type MigrateOptions,
  migrateParams,
  type SourceDatastore,
} from './repo-migrate.js';
import { isPersonAtTerminal } from './repo-policy-lineage.js';

/** Run the source job with its steps and settle what it answers: the ticket, a pre-cutover failure, or the summary. */
export async function runMigrateJob(
  args: {
    name: string;
    repoKey: string;
    repoConfig: {
      repositoryGuid: string;
      parentGuid?: string;
      grandGuid?: string;
    };
    from: string;
    to: string;
    options: MigrateOptions;
    migrationStart: number;
  },
  member?: FamilyMemberMode
): Promise<'done' | 'pending'> {
  const { name, repoKey, repoConfig, from, to, options } = args;
  const { debug } = options;
  // Captured BEFORE the cutover rewrites placement to `{machine: to}`: every source-side leg (both pushes, both downs, the source delete) must dispatch against the datastore the repo actually lives in. See SourceDatastore.
  const sourceDatastore = await recordedDatastoreMount(repoKey);

  // The source job (renet repository_migrate): the hot push retaining a fresh base, the source stop (or the CRIU checkpoint), the delta push against that base, the source unmount, then the `cutover_complete` marker. The placement rewrite fires on the marker; the target up, DNS and the source delete run once the job succeeded.
  await deployRepoKeyIfNeeded(repoKey, to);
  outputService.info(`\n${t('commands.repo.migrate.phase1')}`);
  const outcome = await runCommandJob(
    'repo migrate',
    {
      functionName: 'repository_migrate',
      machineName: from,
      datastore: sourceDatastore,
      params: migrateParams(repoKey, repoConfig, to, randomUUID(), options),
      ...(debug === undefined ? {} : { debug }),
    },
    migrateJobSteps({ name, repoKey, from, to, options, sourceDatastore }, member)
  );
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return 'pending';
  }
  if (!outcome.result.success) {
    // A pre-cutover failure never reaches the marker, so placement still names the source (spec/03 §5.4 exit-14 row).
    throw new Error(
      `repository_migrate failed: ${outcome.result.error ?? DEFAULTS.CLOUD.UNKNOWN_ERROR}`
    );
  }
  // A step that failed (the target did not come up) already said why and kept the source; the migrate did not complete.
  const unfinished = outstandingSteps(outcome.steps);
  if (unfinished.length > 0) {
    throw new Error(`repo migrate did not complete: ${unfinished.join(', ')} failed`);
  }
  if (!member) {
    outputService.info(`  Total: ${formatStepDuration(Date.now() - args.migrationStart)}`);
  }
  return 'done';
}

/**
 * The steps a source job owes. A lone repo gets the placement rewrite, the result report and the target start. A
 * family member gets the report and the placement step, which flips only for the final member (`finalMember`): the family is
 * single-valued, so the flip happens once, and the starts and source deletes follow in the loop.
 */
export function migrateJobSteps(
  ctx: {
    name: string;
    repoKey: string;
    from: string;
    to: string;
    options: MigrateOptions;
    sourceDatastore: SourceDatastore;
  },
  member: FamilyMemberMode | undefined
): PlannedStep[] {
  const { name, repoKey, from, to, options, sourceDatastore } = ctx;
  const placement = planStep('migratePlacement', {
    repo: name,
    machine: to,
    ...(member ? { finalMember: member.finalMember } : {}),
  });
  const reports = [
    planStep('reportMigrateResult'),
    planStep('reportTransfer', { repo: name, target: to }),
  ];
  if (member) return [placement, ...reports];
  return [
    placement,
    ...reports,
    planStep('migrateComplete', {
      repo: name,
      ref: repoKey,
      source: from,
      target: to,
      skipDns: options.skipDns === true,
      keepSource: options.keepSource === true,
      // The one who waits for the job later can be somebody else.
      person: isPersonAtTerminal(),
      ...(sourceDatastore === undefined ? {} : { datastore: sourceDatastore }),
      debug: options.debug === true,
    }),
  ];
}
