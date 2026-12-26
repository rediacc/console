import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isKnownFork } from '../services/config/grand-tag.js';
import { outputService } from '../services/core/output.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import { bindStepHandler } from '../services/jobs/steps.js';
import type { RepositoryConfig } from '../types/index.js';
import { getOutputFormat } from '../utils/errors.js';
import { askChoice } from '../utils/prompt.js';
import { recordedDatastoreMount } from '../utils/repo-executor.js';
import { resolveRepoRef } from '../utils/repo-target.js';
import { parseRepositoryListOutput } from './repo-list-parser.js';
import { isPersonAtTerminal, whoSays } from './repo-policy-lineage.js';

/**
 * Whether what is restored is a copy, which starts without its mailers, schedules and workers, or the app itself. The copy
 * of a fork is one. Everything else is for the person at the terminal to say, because a backup looks the same in both
 * cases. Enter says what is likely: a copy while the app is still on its machine, and the app itself when it is gone or
 * its machine does not answer, as in a disaster. With nobody to ask it is taken for the app: one that lost its mail would
 * be noticed too late.
 */
export async function isRestoredCopy(
  source: Pick<RepositoryConfig, 'repositoryGuid' | 'grandGuid' | 'parentGuid' | 'lineage' | 'tag'>,
  name: string,
  sourceKey: string
): Promise<boolean> {
  if (isKnownFork(source)) return true;
  if (!isPersonAtTerminal() || getOutputFormat() !== 'table') return false;
  outputService.info(t('commands.backup.restore.lookingForApp', { name: sourceKey }));
  const there = await isStillThere(sourceKey, source.repositoryGuid);
  const vars = { name, source: sourceKey };
  const answer = await askChoice(
    there
      ? t('commands.backup.restore.askCopyBeside', vars)
      : t('commands.backup.restore.askCopy', vars),
    [
      { name: t('commands.backup.restore.isApp'), value: 'app' },
      { name: t('commands.backup.restore.isCopy'), value: 'copy' },
    ],
    there ? 'copy' : 'app'
  );
  return answer === 'copy';
}

/** Whether the machine of a repository answers and has it. Whatever goes wrong here means that nobody can reach it. */
async function isStillThere(sourceKey: string, guid: string): Promise<boolean> {
  try {
    const { machineName } = await resolveRepoRef(sourceKey, { readOnly: true });
    const listed = await getExecutor().execute({
      functionName: 'repository_list',
      machineName,
      datastore: await recordedDatastoreMount(sourceKey),
      params: {},
      captureOutput: true,
      quietSpinners: true,
      probe: true,
    });
    if (!listed.success || !listed.stdout) return false;
    return parseRepositoryListOutput(listed.stdout).some((repo) => repo.name === guid);
  } catch {
    return false;
  }
}

/**
 * Mark what a pull has brought as a copy of this lineage: a pull says nothing about it. It throws when the machine did not
 * take it, so that nothing of it starts like a real app.
 */
export async function markRestoredCopy(
  name: string,
  machine: string,
  copyOf: string,
  datastore: string | undefined
): Promise<void> {
  const repo = await configService.getRepository(name);
  const result = await getExecutor().execute({
    functionName: 'repository_policy_set',
    machineName: machine,
    datastore,
    params: { name: repo?.repositoryGuid, grand: copyOf, lineage_by: 'proven', ...whoSays() },
    captureOutput: true,
    quietSpinners: true,
    probe: true,
  });
  if (result.success) return;
  const error = result.error ?? '-';
  throw new Error(t('commands.backup.restore.copyNotMarked', { name, error }));
}

bindStepHandler('markRestoredCopy', ({ machine, params }) =>
  markRestoredCopy(
    String(params.repo),
    machine,
    String(params.copyOf),
    typeof params.datastore === 'string' ? params.datastore : undefined
  )
);
