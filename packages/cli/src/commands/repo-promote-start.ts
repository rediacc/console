/**
 * Production runs after a promote when it ran before. The machine stops both for the swap and starts none of them: it says what
 * ran, and rdc starts production once the config is saved and the machine knows it. A production that was off stays off, whatever
 * the fork did, and so do the replaced data.
 */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { callFailed } from '../services/executor/busy.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import { commandJobTickets } from '../services/jobs/command-job.js';
import { bindStepHandler } from '../services/jobs/steps.js';
import { type Scalar, stepNameOf } from '../services/jobs/steps-support.js';
import { keyRef, promoteCommand } from '../services/repo/exact-ref.js';
import { wordsOf } from '../services/repo/move.js';
import { deployRepoKeyIfNeeded } from '../services/repo/repo-key-deployment.js';
import { postRepoUpTasks } from './repo-batch-utils.js';

export const SETTLE = 'settlePromote';

/** What the machine says besides that it is done. A machine with an older renet does not say what ran. */
export interface PromoteAnswer {
  app_down?: string;
  autostart_lost?: string;
  ran_before?: { app?: boolean; fork?: boolean };
}

export function readPromoteAnswer(output: string | undefined): PromoteAnswer {
  if (!output) return {};
  try {
    return parseCapturedJson<PromoteAnswer | null>(output) ?? {};
  } catch {
    return {}; // an observer that sees the job later can have no answer to read
  }
}

/** Why production is down after the promote and what starts it; undefined when it ran before, since rdc starts it then. */
export function whyDown(answer: PromoteAnswer, name: string, fork: string): string | undefined {
  const ran = answer.ran_before?.app;
  if (ran === true) return undefined;
  const command = `rdc repo up ${name}`;
  if (ran === false) return t('commands.repo.promote.staysOff', { name, fork, command });
  // A missing field is no "it was off": the machine could not ask, or its renet is older.
  return answer.app_down ?? t('commands.repo.promote.startUnknown', { name, command });
}

/** Whether the config has the promote and the machine was told so. A step that fails does not hold back the one after it. */
export const isSettled = (operation: Scalar | undefined): boolean =>
  commandJobTickets().some(
    ({ steps, stepsDone }) =>
      steps.some(
        ({ name, params }) => stepNameOf(name) === SETTLE && params?.operation === operation
      ) && stepsDone.some((name) => stepNameOf(name) === SETTLE)
  );

/** The name that the replaced data has now; the planned one can have been taken. */
async function wayBack(forkGuid: string): Promise<string | undefined> {
  const repos = await configService.listRepositories();
  const kept = repos.find(({ config }) => config.repositoryGuid === forkGuid);
  return kept && promoteCommand(keyRef(kept.name));
}

bindStepHandler('promoteStart', async ({ machine, params, output }) => {
  const [name, fork, forkGuid] = [params.repo, params.fork, params.forkGuid].map(String);
  if (readPromoteAnswer(output).ran_before?.app !== true) return;
  const command = `rdc repo up ${name}`;
  if (!isSettled(params.operation)) {
    throw new Error(t('commands.repo.promote.startWaits', { name, command }));
  }
  outputService.info(t('commands.repo.promote.startsAgain', { name, fork }));
  await deployRepoKeyIfNeeded(name, machine);
  const result = await getExecutor().execute({
    functionName: 'repository_up',
    machineName: machine,
    datastore: typeof params.datastore === 'string' ? params.datastore : undefined,
    params: { repository: name },
    debug: params.debug === true,
    quietSpinners: true,
    skipRouterRestart: params.skipRouterRestart === true ? true : undefined,
  });
  if (!result.success) {
    outputService.warn(t('commands.repo.promote.startFailed', { name, command }));
    const back = await wayBack(forkGuid);
    if (back) outputService.warn(t('commands.repo.promote.startFailedBack', { command: back }));
    throw callFailed(result, `repository_up failed: ${wordsOf(result)}`);
  }
  outputService.success(t('commands.repo.promote.started', { name, machine }));
  await postRepoUpTasks(name, machine);
});
