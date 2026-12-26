import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import { ValidationError } from '../utils/errors.js';
import { askConfirm } from '../utils/prompt.js';
import { executeRepoFunction } from '../utils/repo-executor.js';
import { isPersonAtTerminal, refOfGuid } from './repo-policy-lineage.js';

/** What `repository_policy_get` says of an app whose old copy runs in its place. */
interface ServingCopy {
  guid: string;
  since?: string;
  app_written?: string;
  copy_written?: string;
}

const when = (time: string | undefined) => time ?? t('commands.repo.up.unknownTime');

/**
 * What `--take-network-back <copy>` adds to a start: it stops the old copy that has run in the place of the app since a promote up to version
 * 4.0.1: the site shows other data from then on, so it needs somebody at a terminal, a copy that this config knows as one
 * of this app, and a yes after the times are shown.
 */
export async function takeBackParams(
  repoKey: string,
  machineName: string,
  copyRef: string | undefined
): Promise<Record<string, unknown>> {
  if (copyRef === undefined) return {};
  if (!isPersonAtTerminal()) {
    throw new ValidationError(t('errors.agent.takeBackByPerson', { name: repoKey }));
  }
  const app = await configService.getRepository(repoKey);
  const copyName = await refOfGuid(copyRef);
  const copy = await configService.getRepository(copyName);
  if (!app || !copy || copy.grandGuid !== app.repositoryGuid) {
    throw new ValidationError(t('commands.repo.up.notItsCopy', { name: repoKey, copy: copyName }));
  }
  const serving = await servingCopyOf(repoKey, app.repositoryGuid, machineName);
  if (serving?.guid !== copy.repositoryGuid) {
    throw new ValidationError(
      t('commands.repo.up.copyDoesNotServe', { name: repoKey, copy: copyName })
    );
  }
  const yes = await askConfirm(
    t('commands.repo.up.confirmTakeBack', {
      name: repoKey,
      copy: copyName,
      since: when(serving.since),
      appWritten: when(serving.app_written),
      copyWritten: when(serving.copy_written),
    })
  );
  if (!yes) throw new ValidationError(t('commands.repo.up.takeBackDeclined', { copy: copyName }));
  return { take_network_back: copy.repositoryGuid };
}

async function servingCopyOf(
  repoKey: string,
  guid: string,
  machineName: string
): Promise<ServingCopy | undefined> {
  const failed = t('commands.repo.policy.failed');
  const got = await executeRepoFunction(
    'repository_policy_get',
    repoKey,
    machineName,
    { name: guid },
    { captureOutput: true, probe: true },
    {
      starting: t('commands.repo.up.checkingCopy', { name: repoKey }),
      completed: '',
      failed,
    }
  );
  if (!got.success) throw new Error(failed);
  return parseCapturedJson<{ serving?: ServingCopy }>(got.stdout).serving;
}
