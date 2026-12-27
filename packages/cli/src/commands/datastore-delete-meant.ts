/**
 * The delete of a detached datastore by the one identity that was meant. The machine compares it right before it touches
 * anything, so a datastore that has got the name since stays as it is.
 */

import { t } from '../i18n/index.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import type { ExecuteResult } from '../services/executor/types.js';
import { objectsIn } from '../services/repo/deleted-week.js';

/** The machine has another datastore under this name; `has` is its identity, null for one without. */
function isAnotherOne({ stdout, stderr, error }: ExecuteResult, ref: string): boolean {
  return [stderr, stdout, error]
    .flatMap(objectsIn)
    .some((said) => said.code === 'not_as_expected' && said.name === ref);
}

/**
 * Delete it, or say why not: `another` when the name belongs to another datastore by now, and nothing was detached or deleted.
 * An engine without the comparison ignores the identity; the caller has compared it a moment before.
 */
export async function deleteMeant(
  ref: string,
  machine: string,
  { datastoreId, debug }: { datastoreId?: string; debug?: boolean }
): Promise<'deleted' | 'another'> {
  const result = await getExecutor().execute({
    functionName: 'datastore_delete',
    machineName: machine,
    // An empty identity is none, and the machine refuses it.
    params: { name: ref, ...(datastoreId ? { datastore_id: datastoreId } : {}) },
    debug,
  });
  if (result.success) return 'deleted';
  if (isAnotherOne(result, ref)) return 'another';
  throw new Error(
    t('commands.datastore.delete.stepFailed', { machine, reason: result.error ?? '-' })
  );
}
