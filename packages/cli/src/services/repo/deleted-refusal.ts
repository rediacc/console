/**
 * What rdc says when a machine refuses a delete, the end of a week, or the way back. The machine gives a code and facts; the
 * sentence is written here, so a person and an AI read the same one, and it never names a delete at once. `unsettled` alone has the
 * machine's words with it, for a person.
 */

import { t } from '../../i18n/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { utcTime } from '../../utils/utc-time.js';
import type { DeleteRefusal } from './deleted-contract.js';
import { deleteCommand, type ExactRef } from './exact-ref.js';

interface About extends Record<string, string> {
  repository: string;
  machine: string;
  /** The earliest end of the week. */
  when: string;
  /** Where a migrate took it. */
  to: string;
  /** The mount of the datastore. */
  datastore: string;
  /** The name that the machine has for it. */
  name: string;
  /** What the machine said; empty for an AI. */
  why: string;
}

const SENTENCES: Readonly<Record<string, (about: About) => string>> = {
  is_a_copy: (about) => t('services.deletedWeek.refusal.isACopy', about),
  kube_not_supported: (about) => t('services.deletedWeek.refusal.kubeNotSupported', about),
  already_aside: (about) => t('services.deletedWeek.refusal.alreadyAside', about),
  guid_in_use: (about) => t('services.deletedWeek.refusal.guidInUse', about),
  ending: (about) => t('services.deletedWeek.refusal.ending', about),
  not_aside: (about) => t('services.deletedWeek.refusal.notAside', about),
  not_over: (about) => t('services.deletedWeek.refusal.notOver', about),
  name_in_use: (about) => t('services.deletedWeek.refusal.nameInUse', about),
  moved: (about) => t('services.deletedWeek.refusal.moved', about),
  not_as_expected: (about) => t('services.deletedWeek.refusal.notAsExpected', about),
  kept_as_another_name: (about) => t('services.deletedWeek.refusal.keptAsAnotherName', about),
  not_found: (about) => t('services.deletedWeek.refusal.notFound', about),
  no_room_for_note: (about) => t('services.deletedWeek.refusal.noRoomForNote', about),
  cannot_rename_here: (about) => t('services.deletedWeek.refusal.cannotRenameHere', about),
  still_open: (about) => t('services.deletedWeek.refusal.stillOpen', about),
  busy: (about) => t('services.deletedWeek.refusal.busy', about),
  // Many things end with this code, so the machine's own words say which. They can name a delete at once, which no AI is told.
  unsettled: (about) =>
    about.why
      ? t('services.deletedWeek.refusal.unsettledWhy', about)
      : t('services.deletedWeek.refusal.unsettled', about),
};

/** The sentence for a refusal, or undefined for a code of a later renet. */
export function refusalSentence(
  refusal: DeleteRefusal,
  repository: string,
  machine: string
): string | undefined {
  const unknown = t('services.deletedWeek.refusal.unknown');
  return Object.hasOwn(SENTENCES, refusal.code)
    ? SENTENCES[refusal.code]({
        repository,
        machine,
        when: refusal.earliestEnd ? utcTime(refusal.earliestEnd) : unknown,
        to: refusal.movedTo ?? unknown,
        datastore: refusal.datastore ?? unknown,
        name: refusal.name ?? repository,
        why: isAiAsking() ? '' : refusal.message,
      })
    : undefined;
}

/** The delete at once, for a person. With the machine, since without it the command goes to where the config has the app. */
export const nowCommand = (ref: ExactRef, machine: string): string =>
  deleteCommand(ref, machine, '--now');
