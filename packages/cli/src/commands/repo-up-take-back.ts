import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { addReplacedData, dropNetworkId } from '../services/config/pre-promote-entry.js';
import { outputService } from '../services/core/output.js';
import { parseCapturedJson } from '../services/executor/renet-output.js';
import type { RepositoryConfig } from '../types/index.js';
import { ValidationError } from '../utils/errors.js';
import { personOnlyValue } from '../utils/person-only.js';
import { askConfirm } from '../utils/prompt.js';
import { executeRepoFunction } from '../utils/repo-executor.js';
import { isPersonAtTerminal, refOfGuid } from './repo-policy-lineage.js';

/** What `repository_policy_get` says of an app whose old copy runs in its place. */
interface ServingCopy {
  guid: string;
  since?: string;
  app_written?: string;
  copy_written?: string;
  /** Whether the disk key of the app opens the copy; absent when the test failed, or when the renet there knows none. */
  key_opens?: boolean;
  key_error?: string;
}

/** What this config has of the copy: an entry, an archived one, or none. */
type Known = 'entry' | 'archived' | 'missing';

const when = (time: string | undefined) => time ?? t('commands.repo.up.unknownTime');

/** An entry that this config has made of the app. A fork of a restored app names it as its parent only: the grand is the app of old there. */
const isCopyOf = (copy: RepositoryConfig, app: RepositoryConfig) =>
  copy.repositoryGuid !== app.repositoryGuid &&
  [copy.grandGuid, copy.parentGuid].includes(app.repositoryGuid);

/**
 * What `--take-network-back <copy>` adds to a start: it stops the old copy that has run in the place of the app since a promote up to version
 * 4.0.1. The site shows other data from then on, so it needs somebody at a terminal and a yes after the times are shown.
 *
 * Which copy runs there is the word of the machine, which has the images. The config cannot decide it: that promote has lost the entry of the
 * copy where the config was written by an rdc of the same version. Only a copy that the config knows as something else is refused by it. A
 * missing entry is written after the yes, before the stop, since without one nobody could start the copy or fetch the data out of it.
 */
export async function takeBackParams(
  repoKey: string,
  machineName: string,
  copyRef: string | undefined
): Promise<Record<string, unknown>> {
  if (copyRef === undefined) return {};
  if (!isPersonAtTerminal()) {
    throw personOnlyValue(t('errors.agent.takeBackByPerson', { name: repoKey }));
  }
  const app = await configService.getRepository(repoKey);
  if (!app) throw new ValidationError(t('commands.repo.up.notInConfig', { name: repoKey }));
  const copyName = await refOfGuid(copyRef);
  const copy = await configService.getRepository(copyName);
  if (copy && !isCopyOf(copy, app)) {
    throw new ValidationError(t('commands.repo.up.notItsCopy', { name: repoKey, copy: copyName }));
  }
  const found = await servingCopyOf(repoKey, app, machineName, copy === undefined);
  const serving = await theServing(found, repoKey, copyName, copy?.repositoryGuid ?? copyRef);

  const known = copy ? 'entry' : await withoutEntry(serving.guid);
  if (known === 'missing') assertKeyOpens(serving, app, repoKey);
  await confirmTakeBack(serving, repoKey, copyName, known);

  await setEntryRight(known, repoKey, app, { name: copyName, guid: serving.guid });
  return { take_network_back: serving.guid };
}

/** The entry of the copy, so that it can be started by a name on a network of its own. */
async function setEntryRight(
  known: Known,
  repoKey: string,
  app: RepositoryConfig,
  copy: { name: string; guid: string }
): Promise<void> {
  if (known === 'missing') {
    const written = await addReplacedData(repoKey, app.repositoryGuid, copy.guid);
    const vars = { copy: written, guid: copy.guid };
    outputService.info(t('commands.repo.up.copyEntryWritten', vars));
  } else if (known === 'entry' && app.networkId !== undefined) {
    await dropNetworkId(copy.name, app.networkId);
  }
}

/** The copy that a person names has to be the one that the machine names. */
async function theServing(
  serving: ServingCopy | undefined,
  name: string,
  copy: string,
  guid: string
): Promise<ServingCopy> {
  if (!serving) {
    throw new ValidationError(t('commands.repo.up.copyDoesNotServe', { name, copy }));
  }
  if (serving.guid === guid) return serving;
  const vars = { name, copy, serving: await refOfGuid(serving.guid) };
  throw new ValidationError(t('commands.repo.up.otherCopyServes', vars));
}

/** The archive has the disk key of a copy that was deleted from the config only; a second entry of the same GUID would be one too many. */
async function withoutEntry(guid: string): Promise<Known> {
  const archived = await configService.listArchivedRepositories();
  return archived.some((record) => record.repositoryGuid === guid) ? 'archived' : 'missing';
}

/** The entry gets the disk key of the app, so that key has to open the copy, or the data in it would be out of reach after the stop. */
function assertKeyOpens(serving: ServingCopy, app: RepositoryConfig, name: string): void {
  if (!app.credential || serving.key_opens === true) return;
  const vars = { name, copy: serving.guid };
  if (serving.key_opens === false) {
    throw new ValidationError(t('commands.repo.up.keyOpensNotCopy', vars));
  }
  const error = serving.key_error ?? t('commands.repo.up.keyNotTested');
  throw new ValidationError(t('commands.repo.up.keyUnknown', { ...vars, error }));
}

async function confirmTakeBack(
  serving: ServingCopy,
  name: string,
  copy: string,
  known: Known
): Promise<void> {
  const question = t('commands.repo.up.confirmTakeBack', {
    name,
    copy,
    since: when(serving.since),
    appWritten: when(serving.app_written),
    copyWritten: when(serving.copy_written),
  });
  const vars = { name, guid: serving.guid };
  const notes = {
    entry: '',
    archived: `${t('commands.repo.up.copyArchived', vars)}\n`,
    missing: `${t('commands.repo.up.copyWithoutEntry', vars)}\n`,
  };
  if (await askConfirm(`${notes[known]}${question}`)) return;
  throw new ValidationError(t('commands.repo.up.takeBackDeclined', { copy }));
}

async function servingCopyOf(
  repoKey: string,
  app: RepositoryConfig,
  machineName: string,
  tryKey: boolean
): Promise<ServingCopy | undefined> {
  const failed = t('commands.repo.policy.failed');
  const got = await executeRepoFunction(
    'repository_policy_get',
    repoKey,
    machineName,
    { name: app.repositoryGuid, ...(tryKey && { try_copy_key: true }) },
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
