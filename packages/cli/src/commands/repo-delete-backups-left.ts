/**
 * What a `repo delete` leaves in the backup store. A fork, and an app that an older rdc restored, store with another app.
 * The server deletes nothing of theirs when they are deleted, and nothing of others when that app is: it cannot tell
 * whether they are still in use. So what stays, counts against the quota until a person deletes it, and that is said here.
 */

import { t } from '../i18n/index.js';
import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import { configService } from '../services/config/config-resources.js';
import { isOriginalKey, shortName } from '../services/config/short-name.js';
import { outputService } from '../services/core/output.js';
import { type GuestSnapshots, listGuests } from './backup-purge-others.js';

const amount = ({ count, atLeast }: GuestSnapshots): string => `${count}${atLeast ? '+' : ''}`;
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The command that deletes the lineage whole by its id. It works also when no entry of the config has the app any more. */
export const purgeByIdCommand = (lineage: string): string =>
  `rdc backup purge --lineage ${lineage}`;

/** The command that deletes the lineage whole: by the name of its app, or by the id once that is not in the config. */
export async function purgeCommand(
  lineage: string
): Promise<{ command: string; app: string | undefined }> {
  const all = await configService.listRepositories();
  const app = all.find((r) => r.config.repositoryGuid === lineage)?.name;
  if (app === undefined) return { command: purgeByIdCommand(lineage), app };
  const name = shortName(app);
  const [family] = app.split(':');
  const originals = all.filter((r) => r.name.split(':')[0] === family && isOriginalKey(r.name));
  // Two originals differ by their tag alone, so the id stands beside it.
  const said = originals.length > 1 ? `${name} (${lineage})` : name;
  return { command: `rdc backup purge ${name}`, app: said };
}

/** After the delete of a repository that stores with another app. */
export async function sayWhatStays(
  name: string,
  { repositoryGuid, grandGuid }: { repositoryGuid: string; grandGuid?: string }
): Promise<void> {
  if (getSubscriptionTokenState().kind !== 'ready' || !grandGuid) return;
  const { command, app } = await purgeCommand(grandGuid);
  const shown = shortName(name);
  try {
    const guests = await listGuests(grandGuid);
    const own = guests.find((guest) => guest.repositoryGuid === repositoryGuid);
    if (!own) return;
    const others = guests.filter((guest) => guest !== own).map((guest) => shortName(guest.name));
    const along = [app ?? t('commands.repo.delete.backupsLeft.hostApp'), ...others].join(', ');
    outputService.warn(
      t('commands.repo.delete.backupsLeft.ownStay', {
        amount: amount(own),
        name: shown,
        app: app ?? t('commands.repo.delete.backupsLeft.unknownApp'),
        command,
        along,
      })
    );
  } catch (error) {
    outputService.warn(
      t('commands.repo.delete.backupsLeft.ownUnknown', {
        name: shown,
        reason: reasonOf(error),
        command,
      })
    );
  }
}

/** After the delete of an app: its own backups expire, those of others that are stored with them do not. */
export async function sayWhoStays(name: string, lineage: string): Promise<void> {
  const shown = shortName(name);
  try {
    const guests = await listGuests(lineage);
    if (guests.length === 0) return;
    const { command } = await purgeCommand(lineage);
    const list = guests.map((guest) => `${shortName(guest.name)} (${amount(guest)})`).join(', ');
    outputService.warn(
      t('commands.repo.delete.backupsLeft.othersStay', { name: shown, list, command })
    );
  } catch (error) {
    outputService.warn(
      t('commands.repo.delete.backupsLeft.othersUnknown', { name: shown, reason: reasonOf(error) })
    );
  }
}
