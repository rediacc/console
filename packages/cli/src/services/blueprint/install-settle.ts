/**
 * What rdc gives back after an install that failed: the place of the license and the entry in the config.
 *
 * The entry has the only key of the disk, so both go only when the machine is certain that nothing of the app is left. It runs as a step of the job, so whoever sees the end of the job does it, also when the command that started the install is long gone.
 */

import { settleDeletedRepoLicense } from '../account/license-retire.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { bindStepHandler } from '../jobs/steps.js';
import { str } from '../jobs/steps-support.js';
import { deleteCommand, keyRef } from '../repo/exact-ref.js';
import { type AppDisk, diskIn, INSTALL_STATUS } from './install-engine.js';
import { say } from './install-texts.js';
import { call } from './machine-call.js';

/** The name of the step, as its plan and the registry have it. */
export const SETTLE_STEP = 'settleInstall';

/** For what stays: the command that shows it, and the one that removes it. */
export const leftCommands = (repo: string): { look: string; remove: string } => ({
  look: `rdc repo status ${repo}`,
  // A delete takes no bare name, and the install gives every app this tag.
  remove: deleteCommand(keyRef(`${repo}:latest`), undefined, '--archive-config'),
});

/** The sentence about what became of the repository. */
export const diskSentence = (disk: AppDisk, repo: string): string =>
  disk === 'gone' ? say('undo.gone') : say(`undo.${disk}`, { repo, ...leftCommands(repo) });

/** Takes back what rdc made for an app of which nothing is on the machine. The GUID says which one it is: by now the name can be that of another app. */
export async function giveBack(repo: string, guid: string): Promise<void> {
  const entry = await configService.getRepository(repo);
  if (entry?.repositoryGuid !== guid) return;
  await settleDeletedRepoLicense(repo, guid);
  await configService.removeRepository(repo);
}

/**
 * Asked only when the job has ended. `known` is what the answer of the install said already; without it the machine is asked. An entry that is gone was given back before.
 */
export async function settleFailedInstall(
  repo: string,
  guid: string,
  known?: AppDisk
): Promise<AppDisk> {
  const entry = await configService.getRepository(repo);
  if (entry?.repositoryGuid !== guid) return 'gone';
  const { placement } = entry;
  const machine = placement && 'machine' in placement ? placement.machine : undefined;
  if (known !== 'gone' && machine === undefined) return 'unknown';
  const disk =
    known === 'gone' || machine === undefined
      ? 'gone'
      : diskIn(await call(INSTALL_STATUS, machine, { repository: repo }));
  if (disk === 'gone') await giveBack(repo, guid);
  return disk;
}

bindStepHandler(SETTLE_STEP, async ({ params, own, jobId }) => {
  const repo = str(params, 'repo');
  // Without a job there was nothing that could make a disk.
  const disk = await settleFailedInstall(
    repo,
    str(params, 'guid'),
    jobId === '' ? 'gone' : undefined
  );
  // The command that waits for its own install says it itself.
  if (!own) outputService.warn(`${say('failed.other')} ${diskSentence(disk, repo)}`);
});
