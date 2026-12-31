/**
 * `repo delete <name>@<machine>` of a disk that an older rdc left in its place after a move, while the app lives elsewhere. A
 * person asks for this one. `repo migrate` never gets here: its source is put aside by the machine itself.
 */

import { t } from '../i18n/index.js';
import { configService } from '../services/config/config-resources.js';
import { liveNamed } from '../services/config/live-by-name.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { callFailed } from '../services/executor/busy.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import type { ExecuteResult } from '../services/executor/types.js';
import type { DeleteKeepAnswer } from '../services/repo/deleted-contract.js';
import { refusalSentence } from '../services/repo/deleted-refusal.js';
import {
  IS_A_COPY,
  readKeepAnswer,
  readRefusal,
  saysWeekUnknown,
  weekUnknown,
} from '../services/repo/deleted-week.js';
import { logForAi } from '../utils/ai-asking.js';
import { deleteAsMeant, type Meant } from './repo-delete-expected.js';
import { refusalGuidance } from './repo-delete-week.js';
import { recordSource, saySourceKept } from './repo-migrate-source.js';

interface Left {
  guid: string;
  repoKey: string;
  from: string;
  to: string;
  /** The mount it lies in on `from`; undefined for the default one. */
  datastore?: string;
  debug?: boolean;
  /** Who was asked has heard that it can be a copy, which goes at once. */
  mayBeCopy: boolean;
}

/** Put it aside. Throws when it stays where it is. */
export async function keepLeftDisk(source: Left): Promise<void> {
  const { repoKey, from, to } = source;
  const config = await liveNamed(source.guid);
  if (!config) throw new Error(t('errors.repositoryNotFound', { name: repoKey }));
  const guid = config.repositoryGuid;
  const meant = { name: repoKey, record: config, machine: from, datastore: source.datastore };
  const keep = 'repository_delete_keep';
  const result = await deleteAsMeant(meant, keep, (expect) =>
    call(source, keep, { moved_to: to, ...expect })
  );
  if (!result.success) {
    const isCopy = readRefusal(result)?.code === IS_A_COPY;
    // A yes to a week is no yes to a delete at once.
    if (!isCopy || !source.mayBeCopy) throw failed(source, result);
    const kept = await deleteCopy(source, meant);
    if (kept) await leftIsKept(source, guid, kept);
    return;
  }
  const answer = readKeepAnswer(result.stdout, guid);
  if (!answer) throw new Error(t('commands.repo.migrate.sourceNoEnd', { machine: from }));
  await leftIsKept(source, guid, answer);
}

async function leftIsKept(
  { repoKey: name, from, to }: Left,
  guid: string,
  answer: DeleteKeepAnswer
): Promise<void> {
  const moving = { guid, name, from, to };
  const kept = { ...answer, endless: false };
  await recordSource(moving, kept);
  await saySourceKept(moving, kept);
}

const call = (
  { repoKey, from, datastore, debug }: Left,
  functionName: string,
  params: object
): Promise<ExecuteResult> =>
  getExecutor().execute({
    functionName,
    machineName: from,
    datastore,
    // The machine finds the network of the disk itself: the one in the config is that of the repository at its own place.
    params: { repository: repoKey, network_id: 0, ...params },
    ...logForAi(),
    debug,
    quietSpinners: true,
  });

function failed({ repoKey, from }: Left, result: ExecuteResult): Error {
  if (saysWeekUnknown(result.error, result.stderr, result.stdout)) return weekUnknown(from);
  const refusal = readRefusal(result);
  const said = refusal && (refusalSentence(refusal, repoKey, from) ?? refusal.message);
  const guidance = refusal && refusalGuidance(repoKey, from, refusal);
  const words = said ?? result.error ?? t('commands.repo.delete.failed');
  return callFailed(result, guidance ? `${words} ${guidance}` : words);
}

/**
 * A copy has no week. One that had stayed there before had a record of that. The machine has the last word: with an end in its
 * answer it keeps the disk all the same, and that answer is returned.
 */
async function deleteCopy(source: Left, meant: Meant): Promise<DeleteKeepAnswer | undefined> {
  const { repoKey, from } = source;
  const guid = meant.record.repositoryGuid;
  const gone = await deleteAsMeant(meant, 'repository_delete', (expect) =>
    call(source, 'repository_delete', expect)
  );
  if (!gone.success) throw failed(source, gone);
  const kept = readKeepAnswer(gone.stdout, guid);
  if (kept) return kept;
  if (currentRequestContext() === undefined) {
    await configService.setArchivedAside([{ guid, machine: from }]);
  }
  outputService.success(
    t('commands.repo.delete.copyDeleted', { repository: repoKey, machine: from })
  );
  return undefined;
}
