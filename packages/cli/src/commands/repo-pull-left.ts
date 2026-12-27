/**
 * The last word of a `repo pull` without `--up`: what arrived does not run, and no boot starts it before its name has done so once.
 *
 * That matters most where the app ran on this machine before the pull. It was up until then, and nobody expects it to stay down.
 */

import { t } from '../i18n/index.js';
import { shortName } from '../services/config/short-name.js';
import { outputService } from '../services/core/output.js';
import { notRunningYet } from '../services/repo/never-started.js';
import { isPersonAtTerminal } from './repo-policy-lineage.js';

/** `notStarted` of a pull's result. Missing with an older renet. */
interface NotStarted {
  /** Whether its autostart is on for this machine; null when nobody can tell. */
  autostart?: boolean | null;
  /** An app of this GUID had been started here before the pull. */
  ranHere?: boolean;
}

export interface LeftStopped {
  /** The name as the command got it. */
  repository: string;
  /** Its key in the config; missing on the ticket of an rdc before this one. */
  entry?: string;
  machine: string;
  datastore?: string;
  notStarted: unknown;
  /** The command that made the pull runs this itself, and shows it on a terminal. */
  canAsk: boolean;
}

/** Say it, and ask a person whether to start it now. The answer is no by default: the app can still run where it came from. */
export async function sayLeftStopped(left: LeftStopped): Promise<void> {
  const { autostart, ranHere } = (left.notStarted ?? {}) as NotStarted;
  const name = shortName(left.repository);
  if (autostart !== true && ranHere !== true) {
    outputService.info(notRunningYet(left.repository));
    return;
  }
  outputService.warn(
    autostart === true
      ? t('commands.repo.pull.leftWithAutostart', { name })
      : t('commands.repo.pull.leftRanHere', { name })
  );
  if (left.entry === undefined || !left.canAsk || !isPersonAtTerminal()) return;
  const { askInPerson } = await import('../utils/prompt.js');
  if (!(await askInPerson(t('commands.repo.pull.startNow', { name })))) return;
  const { postPullDeploy } = await import('./repo-backup.js');
  await postPullDeploy(left.entry, left.machine, { datastore: left.datastore });
}
