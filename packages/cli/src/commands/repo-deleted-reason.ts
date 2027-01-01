/** Why a deleted repository does not end as a week does, in the words of rdc, and the commands that a person has for it. */

import { t } from '../i18n/index.js';
import type { DeletedEntry } from '../services/repo/deleted-contract.js';
import { nowCommand } from '../services/repo/deleted-refusal.js';
import { deleteCommand, keyRef } from '../services/repo/exact-ref.js';
import { oldDiskCommand } from '../services/repo/two-disks.js';
import { isAiAsking } from '../utils/ai-asking.js';
import { utcTime } from '../utils/utc-time.js';
import { bringBackNext } from './repo-delete-week.js';

export type ReasonedEntry = DeletedEntry & { machine: string; inConfig: boolean };
type Problem = NonNullable<DeletedEntry['problem']>;

/** The delete that ends it now, for a person. Beside the app in use it is the one of the older disk. */
export function wayOut({ guid, machine, inConfig, livesHere }: ReasonedEntry): string {
  if (isAiAsking()) return t('commands.repo.deleted.list.problemPerson');
  const command = livesHere
    ? oldDiskCommand(keyRef(guid), machine)
    : nowCommand(keyRef(guid), machine);
  return inConfig
    ? t('commands.repo.deleted.list.problemEnd', { command })
    : t('commands.repo.deleted.list.problemNoRecord');
}

/** A way that goes on with it. Beside the app in use `repo delete <guid>` means that app, so only the way out is left there. */
const goesOn =
  (say: (again: string, back: string) => string) =>
  (entry: ReasonedEntry): string => {
    const { guid, machine, inConfig, livesHere } = entry;
    if (isAiAsking() || !inConfig || livesHere) return wayOut(entry);
    const [back] = bringBackNext(guid, machine).options;
    return say(deleteCommand(keyRef(guid), machine), back.run);
  };

const about = ({ guid, name, machine }: ReasonedEntry) => ({ name: name ?? guid, guid, machine });

/** The words of the machine, where they have a command that rdc does not know. The list of an AI comes without them. */
const machineSays = ({ problemText }: ReasonedEntry): string =>
  problemText ? ` ${problemText}` : '';

/** One sentence for each reason. The type asks for one as soon as the contract has a new reason. */
export const SENTENCES: Record<Problem, (entry: ReasonedEntry) => string> = {
  // A delete finishes both, and so does the way back.
  no_end: (entry) => {
    const why = t('commands.repo.deleted.list.whyCutOff', about(entry));
    if (isAiAsking()) return `${why} ${t('commands.repo.deleted.list.finishPerson')}`;
    const way = goesOn((again, back) => t('commands.repo.deleted.list.wayFinish', { again, back }));
    return `${why} ${way(entry)}`;
  },
  note_unreadable: (entry) => {
    const way = goesOn((again) => t('commands.repo.deleted.list.wayAnew', { again }));
    return `${t('commands.repo.deleted.list.whyNoNote', about(entry))} ${way(entry)}`;
  },
  // Either the machine does not know the datastore, and the same delete repairs that, or the timer is off, and its words say how.
  not_counted: (entry) => {
    const way = goesOn((again) => t('commands.repo.deleted.list.wayCounted', { again }));
    const why = t('commands.repo.deleted.list.whyNotCounted', about(entry));
    return `${why}${machineSays(entry)} ${way(entry)}`;
  },
  not_this_datastore: (entry) =>
    `${t('commands.repo.deleted.list.whyOtherDatastore', about(entry))} ${wayOut(entry)}`,
  not_this_image: (entry) =>
    `${t('commands.repo.deleted.list.whyOtherDisk', about(entry))} ${wayOut(entry)}`,
  ending_failed: (entry) => t('commands.repo.deleted.list.whyEnding', about(entry)),
  // The disk here can be the only one, so no way to end it is named.
  runs_nowhere: (entry) =>
    `${t('commands.repo.deleted.list.whyRunsNowhere', about(entry))}${machineSays(entry)}`,
  note_not_written: (entry) => {
    const end = entry.earliestEnd ?? entry.until;
    const when = end === null ? '-' : utcTime(end);
    return t('commands.repo.deleted.list.notNoted', { ...about(entry), when });
  },
  not_set_aside: (entry) => {
    const why = t('commands.repo.deleted.list.neverAside', about(entry));
    if (isAiAsking()) return `${why} ${t('commands.repo.deleted.list.problemPerson')}`;
    const again = deleteCommand(keyRef(entry.guid), entry.machine);
    return `${why} ${t('commands.repo.deleted.list.wayAgain', { again })}`;
  },
};

/**
 * A newer renet can have a reason that this rdc does not know, and it can be one for which nobody may end the disk. So the code is said and
 * no command that deletes: a newer rdc knows the reason.
 */
export function reasonOf(entry: ReasonedEntry, code: string): string {
  if (Object.hasOwn(SENTENCES, code)) return SENTENCES[code as Problem](entry);
  const why = t('commands.repo.deleted.list.whyUnknown', { ...about(entry), code });
  const next = isAiAsking()
    ? t('commands.repo.deleted.list.finishNewer')
    : t('commands.repo.deleted.list.wayUpdate', { again: 'rdc update' });
  return `${why} ${next}`;
}
