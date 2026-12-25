/**
 * What a `repo delete` leaves in the backup store. A fork, and an app that an older rdc restored, store with another app.
 * The server deletes nothing of theirs when they are deleted, and nothing of others when that app is: it cannot tell
 * whether they are still in use. So what stays, counts against the quota until a person deletes it, and that is said here.
 */

import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import { configService } from '../services/config/config-resources.js';
import { outputService } from '../services/core/output.js';
import { type GuestSnapshots, listGuests } from './backup-purge-others.js';

const short = (name: string): string => name.replace(/:latest$/, '');
const amount = ({ count, atLeast }: GuestSnapshots): string => `${count}${atLeast ? '+' : ''}`;
const reasonOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** The command that deletes the lineage whole: by the name of its app, or by the id once that is not in the config. */
async function purgeCommand(
  lineage: string
): Promise<{ command: string; app: string | undefined }> {
  const all = await configService.listRepositories();
  const app = all.find((r) => r.config.repositoryGuid === lineage)?.name;
  return app === undefined
    ? { command: `rdc backup purge --lineage ${lineage}`, app }
    : { command: `rdc backup purge ${short(app)}`, app: short(app) };
}

/** After the delete of a repository that stores with another app. */
export async function sayWhatStays(
  name: string,
  { repositoryGuid, grandGuid }: { repositoryGuid: string; grandGuid?: string }
): Promise<void> {
  if (getSubscriptionTokenState().kind !== 'ready' || !grandGuid) return;
  const { command, app } = await purgeCommand(grandGuid);
  const shown = short(name);
  try {
    const guests = await listGuests(grandGuid);
    const own = guests.find((guest) => guest.repositoryGuid === repositoryGuid);
    if (!own) return;
    const others = guests.filter((guest) => guest !== own).map((guest) => short(guest.name));
    const along = [app ?? 'the app they are stored with', ...others].join(', ');
    outputService.warn(
      `The ${amount(own)} cloud backup(s) of "${shown}" stay, and they count against the backup storage of the subscription. They are stored with those of ${app ?? 'an app that is not in this config'}, and all of them at once can only be deleted together with those. The command for that is "${command}". It also deletes the backups of: ${along}`
    );
  } catch (error) {
    outputService.warn(
      `Whether "${shown}" has cloud backups could not be read (${reasonOf(error)}). If it has, they stay and count against the backup storage of the subscription. The command "${command}" deletes them, together with those of every repository that is stored there`
    );
  }
}

/** After the delete of an app: its own backups expire, those of others that are stored with them do not. */
export async function sayWhoStays(name: string, lineage: string): Promise<void> {
  const shown = short(name);
  try {
    const guests = await listGuests(lineage);
    if (guests.length === 0) return;
    const { command } = await purgeCommand(lineage);
    const list = guests.map((guest) => `${short(guest.name)} (${amount(guest)})`).join(', ');
    outputService.warn(
      `The cloud backups of others that are stored with those of "${shown}" stay, and count against the backup storage of the subscription: ${list}. The command that deletes all of them: ${command}`
    );
  } catch (error) {
    outputService.warn(
      `Whether others have cloud backups stored with those of "${shown}" could not be read (${reasonOf(error)}). If so, those stay`
    );
  }
}
