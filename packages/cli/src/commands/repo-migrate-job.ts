import { randomUUID } from 'node:crypto';
import { t } from '../i18n/index.js';
import { outputService } from '../services/core/output.js';
import { currentExitCode, setExitCode } from '../services/core/request-context.js';
import type { ExecuteResult } from '../services/executor/types.js';
import { withPassword } from '../services/executor/vault-inputs.js';
import {
  type CommandJobOutcome,
  pendingExitCode,
  runCommandJob,
} from '../services/jobs/command-job.js';
import { outstandingSteps, type StepRunReport } from '../services/jobs/run-job.js';
import { type PlannedStep, planStep } from '../services/jobs/steps.js';
import { readRefusal } from '../services/repo/deleted-week.js';
import type { Moving } from '../services/repo/move.js';
import { deployRepoKeyIfNeeded } from '../services/repo/repo-key-deployment.js';
import { ERROR_CODES } from '../types/errors.js';
import { CliExitError } from '../utils/cli-exit-error.js';
import { type MigrateOptions, migrateParams } from './repo-migrate.js';
import { readLimits } from './repo-migrate-limits.js';
import { finishLost, followAgain, isLineCut, isOpenEnd, type Known } from './repo-migrate-lost.js';
import { type MoveOf, moveFailed, moveRefused } from './repo-migrate-said.js';
import { readForkSettings } from './repo-migrate-settings.js';
import { isPersonAtTerminal } from './repo-policy-lineage.js';

/** One member of a move, with the relatives that the target can take data from. */
export interface MigrateTask {
  move: MoveOf;
  member: Moving;
  seeds: readonly string[];
  options: MigrateOptions;
  /** What ran on the source before the move (repo-migrate-back.ts). */
  ran?: ReadonlySet<string>;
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

/** The job, with the refusal of its start as the move says it. An error after its start leaves open how it ended. */
async function startJob(
  task: MigrateTask,
  steps: PlannedStep[],
  firstCopyOnly: boolean
): Promise<CommandJobOutcome | { lost: ExecuteResult }> {
  const { move, member } = task;
  const { from, datastore, debug } = member;
  let hasStarted = false;
  const run = () =>
    runCommandJob(
      'repo migrate',
      {
        functionName: 'repository_migrate',
        machineName: from,
        datastore,
        params: migrateParams(task, { retainBase: randomUUID(), firstCopyOnly }),
        onJobStarted: () => void (hasStarted = true),
        ...(debug === undefined ? {} : { debug }),
      },
      steps
    );
  try {
    return await withKey(task, run);
  } catch (error) {
    if (error instanceof CliExitError && error.code === ERROR_CODES.BUSY) {
      throw await moveRefused(move, member, error);
    }
    if (error instanceof CliExitError || !hasStarted) throw error;
    return { lost: lostBy(error) };
  }
}

const lostBy = (error: unknown): ExecuteResult => ({
  success: false,
  exitCode: 1,
  error: error instanceof Error ? error.message : String(error),
  durationMs: 0,
});

/** The end of a job as far as it can be seen: its steps, or its failure, or neither while it is still at work. */
async function endOf(
  task: MigrateTask,
  outcome: CommandJobOutcome | { lost: ExecuteResult }
): Promise<{ steps: StepRunReport } | { failed: ExecuteResult } | undefined> {
  if ('lost' in outcome) return { failed: outcome.lost };
  if (isLineCut(outcome)) return await followAgain(task, outcome);
  if (outcome.kind === 'pending') return undefined;
  return outcome.result.success ? { steps: outcome.steps } : { failed: outcome.result };
}

/** `known` belongs to the last copy, the one job after which the app can run nowhere. */
async function runJob(
  task: MigrateTask,
  { steps, known }: { steps: PlannedStep[]; known?: Known }
): Promise<'done' | 'pending'> {
  await deployRepoKeyIfNeeded(task.member.name, task.move.to);
  const outcome = await startJob(task, steps, !known);
  const end = await endOf(task, outcome);
  if (!end) {
    // Ctrl-C while it was followed again has set its own code.
    const code = 'lost' in outcome ? undefined : pendingExitCode(outcome);
    if (code !== undefined && !currentExitCode()) setExitCode(code);
    return 'pending';
  }
  if ('steps' in end) assertStepsDone(end.steps);
  else if (isOpenEnd(end.failed)) await finishLost(task, end.failed, known ?? { alone: false });
  else throw await moveFailed(task.move, task.member, end.failed);
  return 'done';
}

/** The steps after a job that did well. One that failed (the target did not come up) has said why, and the old disk stays aside. */
function assertStepsDone(steps: StepRunReport): void {
  const left = outstandingSteps(steps);
  if (left.length === 0) return;
  throw new Error(`repo migrate did not complete: ${left.join(', ')} failed`);
}

/** The first copy of a member of a family, while it runs. It waits on the target under a name that no engine starts. */
export function copyFirst(task: MigrateTask): Promise<'done' | 'pending'> {
  const steps = [
    planStep('reportMigrateResult'),
    planStep('reportTransfer', { repo: task.move.name, target: task.move.to }),
  ];
  return runJob(task, { steps });
}

/** The source job of one app: the last copy, the stop, the disk aside, the name of the copy. Its steps then bring it up. */
export async function runMigrateJob(
  task: MigrateTask,
  { alone }: { alone: boolean }
): Promise<'done' | 'pending'> {
  const settings = await readForkSettings(task.member);
  const limits = await readLimits(task.member);
  const known: Known = { alone, settings, limits };
  return await runJob(task, { steps: migrateJobSteps(task, known), known });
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
