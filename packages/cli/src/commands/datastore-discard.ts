/**
 * `rdc datastore detach <fork> --discard`: what the question names, and the second question when something was deleted in the fork.
 *
 * What lay aside in the original when the fork was made lies there still. An app that was deleted IN the fork can be brought back
 * from there alone, so the machine refuses the discard until the call names each one that a person has seen.
 */

import { t } from '../i18n/index.js';
import { reposInDatastore } from '../services/config/config-datastores.js';
import type { ExecuteResult } from '../services/executor/types.js';
import { readRefusal } from '../services/repo/deleted-week.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { askInPerson } from '../utils/prompt.js';

/** A step of a datastore that the machine did not do, with its answer. */
export class DatastoreStepError extends Error {
  constructor(
    message: string,
    readonly result: ExecuteResult
  ) {
    super(message);
  }
}

/** The apps that this config has in the fork and nowhere else, all by name: the discard takes their disks. Empty for none. */
export async function sayOnlyThere(ref: string): Promise<string> {
  const names = await reposInDatastore(ref);
  if (names.length === 0) return '';
  return t('commands.datastore.detach.discardOnlyThere', { names: names.join(', ') });
}

/**
 * Run the discard, and once more with the names when a person gives them up. Undefined when the answer is no. `--yes` does not
 * answer: it was said before anybody knew of these. One that is deleted after the question is not in the list and refuses again.
 */
export async function discardSeen<T>(
  { ref, machine }: { ref: string; machine: string },
  run: (seen: { discard_deleted?: string }) => Promise<T>
): Promise<T | undefined> {
  try {
    return await run({});
  } catch (error) {
    if (!(error instanceof DatastoreStepError)) throw error;
    const refusal = readRefusal(error.result);
    if (refusal?.code !== 'deleted_apps_there') throw error;
    const there = refusal.unknown ?? [];
    // Nobody can tell what lies there, so there is nothing that a person could give up.
    if (there.length === 0) {
      throw stateMismatch(refusal.message, {
        next: {
          summary: t('commands.datastore.detach.discardLook'),
          options: [
            {
              description: t('commands.repo.undelete.seeList'),
              run: `rdc repo deleted list -m ${machine}`,
            },
          ],
        },
        data: { code: refusal.code },
      });
    }
    const names = there.map(({ guid, name }) => name || guid).join(', ');
    const question = t('commands.datastore.detach.confirmDeleted', { ref, names });
    if (!(await askInPerson(question))) return undefined;
    return await run({ discard_deleted: there.map(({ guid }) => guid).join(',') });
  }
}
