/** The row of an app in the health of a machine, as a connection with limits hears it. */
import { t } from '../../i18n/index.js';
import { lineWithinLimits, NOT_SAID } from '../../services/core/outside-names.js';
import type { RepoHealthFile, RepoHealthLevel } from '../repo-health.js';
import type { RepoHealthEntry } from './health-folds.js';

/** The code of the finding that a level makes; none for ok or "no check". */
export function findingCode(
  level: RepoHealthLevel
): 'repo.health.warning' | 'repo.health.error' | null {
  if (level === 'warning') return 'repo.health.warning';
  return level === 'error' ? 'repo.health.error' : null;
}

const coveredFile = ({ file, exit, level, detail }: RepoHealthFile): RepoHealthFile => ({
  ...{ file, exit, level },
  ...(detail && { detail: lineWithinLimits(detail) }),
});

/** What such a connection hears of an app of which the machine has something to say: made from the fields alone. */
function saidWithinLimits({ guid, name = guid, level }: RepoHealthEntry): string {
  const said = { name, reason: NOT_SAID };
  const code = findingCode(level);
  if (!code) return t('commands.machine.health.hasNote', said);
  return t('commands.machine.health.needsALook', { ...said, code });
}

/**
 * The row of an app that a connection with limits covers. A reason is text of a machine or of an app and can name a path or another app.
 * renet joins its sentences to one text, so the whole of it is replaced. What the app's own check printed stays, as its log does, without the
 * names that the connection does not cover. A field that is not here is left out.
 */
export const coveredRow = (row: RepoHealthEntry): RepoHealthEntry => {
  const { guid, name, network_id, state, level, detail, files, error } = row;
  return {
    ...{ guid, level },
    ...(name && { name }),
    ...(network_id && { network_id }),
    ...(state && { state }),
    ...(detail && { detail: lineWithinLimits(detail) }),
    ...(files && { files: files.map(coveredFile) }),
    ...(error && { error: saidWithinLimits(row) }),
  };
};
