import { repoLineageOf } from '@rediacc/shared/policy';
import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { isMadeByFork } from '../services/config/grand-tag.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import type { RepositoryConfig } from '../types/index.js';
import { getOutputFormat } from '../utils/errors.js';
import { askChoice } from '../utils/prompt.js';
import { executeRepoFunction } from '../utils/repo-executor.js';
import {
  assertLineageTaken,
  isPersonAtTerminal,
  recordLineage,
  refOfGuid,
  whoSays,
} from './repo-policy-lineage.js';

/** The question about a repository, when the machine does not agree with the config on what it is, or nobody knows. */
async function openQuestion(
  repoKey: string,
  repo: RepositoryConfig,
  machineSays: { egress?: { lineage?: string }; lineage_said?: unknown }
): Promise<string | undefined> {
  // What a person has said there once is not asked again.
  if (machineSays.lineage_said) return undefined;
  const lineage = machineSays.egress?.lineage;
  const vars = { name: repoKey, parent: repo.grandGuid ? await refOfGuid(repo.grandGuid) : '-' };
  if (isMadeByFork(repo)) {
    return lineage === 'original' ? t('commands.repo.up.askLostMark', vars) : undefined;
  }
  return lineage === 'unproven' ? t('commands.repo.up.askLineage', vars) : undefined;
}

/**
 * Before a start: ask what a repository is where the config and the machine do not agree on it. The machine marks one as
 * a fork and nothing proves it, as an uploaded or restored one; or this config has made it as a fork and the machine
 * calls it an app, because an older renet has lost the mark, or because this is the wrong config. The question names both
 * repositories, and the machine keeps the answer. With nobody to ask nothing is stated: the start goes on, the
 * repository runs open, and renet says so.
 */
export async function askLineageBeforeStart(repoKey: string, machineName: string): Promise<void> {
  if (!isPersonAtTerminal() || getOutputFormat() !== 'table') return;
  const repo = await configService.getRepository(repoKey);
  if (!repo || (!isMadeByFork(repo) && repoLineageOf(repo) !== 'unproven')) return;
  const params = { name: repo.repositoryGuid };
  const messages = {
    starting: t('commands.repo.up.checkingLineage', { name: repoKey }),
    completed: '',
    failed: t('commands.repo.policy.failed'),
  };
  const got = await executeRepoFunction(
    'repository_policy_get',
    repoKey,
    machineName,
    params,
    { captureOutput: true, probe: true, failureIsAnswer: true },
    messages
  );
  if (!got.success) return;
  const question = await openQuestion(repoKey, repo, parseCapturedJson(got.stdout));
  if (question === undefined) return;

  const answer = await askChoice(question, [
    { name: t('commands.repo.up.lineageOriginal'), value: 'original' },
    { name: t('commands.repo.up.lineageFork'), value: 'fork' },
    { name: t('commands.repo.up.lineageLater'), value: 'later' },
  ]);
  if (answer === 'later') return;
  const set = await executeRepoFunction(
    'repository_policy_set',
    repoKey,
    machineName,
    {
      ...params,
      grand: answer === 'fork' ? repo.grandGuid : repo.repositoryGuid,
      lineage_by: 'person',
      ...whoSays(),
    },
    { captureOutput: true },
    messages
  );
  if (!set.success) throw new Error(t('commands.repo.policy.failed'));
  assertLineageTaken(parseCapturedJson<Record<string, unknown>>(set.stdout), answer, repoKey);
  await recordLineage(repoKey, answer);
}
