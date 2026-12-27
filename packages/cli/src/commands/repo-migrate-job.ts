import { randomUUID } from 'node:crypto';
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { setExitCode } from '../services/core/request-context.js';
import { withPassword } from '../services/executor/vault-inputs.js';
import {
  type CommandJobOutcome,
  pendingExitCode,
  runCommandJob,
} from '../services/jobs/command-job.js';
import { outstandingSteps } from '../services/jobs/run-job.js';
import { type PlannedStep, planStep } from '../services/jobs/steps.js';
import { readRefusal } from '../services/repo/deleted-week.js';
import type { Moving } from '../services/repo/move.js';
import { deployRepoKeyIfNeeded } from '../services/repo/repo-key-deployment.js';
import { ERROR_CODES } from '../types/errors.js';
import { CliExitError } from '../utils/cli-exit-error.js';
import { type MigrateOptions, migrateParams } from './repo-migrate.js';
import { readLimits } from './repo-migrate-limits.js';
import { type MoveOf, moveFailed, moveRefused } from './repo-migrate-said.js';
import { readForkSettings } from './repo-migrate-settings.js';
import { isPersonAtTerminal } from './repo-policy-lineage.js';

/** One member of a move, with the relatives that the target can take data from. */
export interface MigrateTask {
  move: MoveOf;
  member: Moving;
  seeds: readonly string[];
  options: MigrateOptions;
}

const PASSWORD_CODES: ReadonlySet<string> = new Set(['password_needed', 'password_wrong']);

/**
 * Run a job of the move. The password comes from the config. When the config has none, or a wrong one, the machine refuses before
 * the first byte, and a person at the terminal is asked for it; it is used for this run and not written down.
 */
async function withKey(
  { member }: MigrateTask,
  run: () => Promise<CommandJobOutcome>
): Promise<CommandJobOutcome> {
  let outcome = await run();
  while (outcome.kind !== 'pending' && !outcome.result.success) {
    const code = readRefusal(outcome.result)?.code;
    if (code === undefined || !PASSWORD_CODES.has(code) || !isPersonAtTerminal()) break;
    const { askPassword } = await import('../utils/prompt.js');
    const about = { name: member.name, from: member.from };
    if (code === 'password_wrong') {
      outputService.warn(t('commands.repo.migrate.passwordWrong', about));
    }
    outputService.info(t('commands.repo.migrate.passwordWhy', about));
    const password = await askPassword(t('commands.repo.migrate.passwordPrompt', about));
    if (password === '') break;
    outcome = await withPassword(member.guid, password, run);
  }
  return outcome;
}

async function runJob(
  task: MigrateTask,
  { firstCopyOnly, steps }: { firstCopyOnly: boolean; steps: PlannedStep[] }
): Promise<'done' | 'pending'> {
  const { move, member } = task;
  const { name, from, to, datastore, debug } = member;
  await deployRepoKeyIfNeeded(name, to);
  const outcome = await withKey(task, () =>
    runCommandJob(
      'repo migrate',
      {
        functionName: 'repository_migrate',
        machineName: from,
        datastore,
        params: migrateParams(task, { retainBase: randomUUID(), firstCopyOnly }),
        ...(debug === undefined ? {} : { debug }),
      },
      steps
    )
  ).catch(async (error: unknown) => {
    const isBusy = error instanceof CliExitError && error.code === ERROR_CODES.BUSY;
    throw isBusy ? await moveRefused(move, member, error) : error;
  });
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return 'pending';
  }
  if (!outcome.result.success) throw await moveFailed(move, member, outcome.result);
  // A step that failed (the target did not come up) has said why; the source stays aside and nothing is lost.
  const unfinished = outstandingSteps(outcome.steps);
  if (unfinished.length > 0) {
    throw new Error(`repo migrate did not complete: ${unfinished.join(', ')} failed`);
  }
  return 'done';
}

/** The first copy of a member of a family, while it runs. It waits on the target under a name that no engine starts. */
export function copyFirst(task: MigrateTask): Promise<'done' | 'pending'> {
  const steps = [
    planStep('reportMigrateResult'),
    planStep('reportTransfer', { repo: task.move.name, target: task.move.to }),
  ];
  return runJob(task, { firstCopyOnly: true, steps });
}

/** The source job of one app: the last copy, the stop, the disk aside, the name of the copy. Its steps then bring it up. */
export async function runMigrateJob(
  task: MigrateTask,
  { alone }: { alone: boolean }
): Promise<'done' | 'pending'> {
  const settings = await readForkSettings(task.member);
  const limits = await readLimits(task.member);
  return await runJob(task, {
    firstCopyOnly: false,
    steps: migrateJobSteps(task, { alone, settings, limits }),
  });
}

/**
 * The steps after a source job. `moveArrived` rides the marker that the machine gives once the copy has its name, and from then on
 * the app can start on the target. `alone`: no loop comes after it that writes the backup units of both machines.
 */
export function migrateJobSteps(
  { move, member, options }: Pick<MigrateTask, 'move' | 'member' | 'options'>,
  { alone, settings, limits }: { alone: boolean; settings?: string; limits?: string }
): PlannedStep[] {
  const app = {
    repo: move.name,
    ref: member.name,
    guid: member.guid,
    source: member.from,
    target: member.to,
    ...(member.datastore === undefined ? {} : { datastore: member.datastore }),
  };
  return [
    planStep('moveArrived', app),
    planStep('reportMigrateResult'),
    planStep('reportTransfer', { repo: move.name, target: move.to }),
    planStep('moveComplete', {
      ...app,
      alone,
      skipDns: options.skipDns === true,
      keepSource: move.keepSource,
      // The one who waits for the job later can be somebody else.
      person: isPersonAtTerminal(),
      ...(settings === undefined ? {} : { settings }),
      ...(limits === undefined ? {} : { limits }),
      debug: options.debug === true,
    }),
  ];
}
