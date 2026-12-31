/** What is left after an app came back (`rdc repo undelete`): its autostart, its addresses, its rights, and newer backups. */

import { t } from '../i18n/index.js';
import { linesOfFamily } from '../services/backup/backup-lines.js';
import { outputService } from '../services/core/output.js';
import { getExecutor } from '../services/executor/executor-factory.js';
import type { ExecuteResult } from '../services/executor/types.js';
import type { UndeleteAnswer } from '../services/repo/deleted-contract.js';
import { readRefusal } from '../services/repo/deleted-week.js';
import { faultOf, machineWords } from '../services/repo/machine-words.js';
import type { Returning } from '../services/repo/undelete.js';
import { sayWhatStaysDown } from './repo-autostart-stays-down.js';

/** Why a call failed. What rdc says of a license is its own text, and an AI may read it. */
const whyNot = (result: ExecuteResult): string =>
  result.licenseFailureReason && result.error
    ? result.error
    : machineWords(result.error ?? '-', faultOf(result, readRefusal(result)?.code));

/** Its autostart went with the delete; it had one, so it gets it again. The machine wants the license for that, so rdc fetches it here. */
export async function switchAutostartOn({
  guid,
  name,
  machine,
  datastore,
}: Returning): Promise<boolean> {
  const result = await getExecutor().execute({
    functionName: 'repository_autostart_enable',
    machineName: machine,
    ...(datastore !== undefined && { datastore }),
    params: { repository: guid },
    label: name,
    captureOutput: true,
    probe: true,
  });
  if (result.success) {
    await sayWhatStaysDown(machine, { guid, name, datastore });
  } else {
    const command = `rdc repo admin autostart enable ${name}`;
    outputService.warn(
      t('commands.repo.undelete.autostartFailed', { name, reason: whyNot(result), command })
    );
  }
  return result.success;
}

/** The old network number is another one's by now: name both, and the files that still have the old one. */
function sayNetwork(name: string, { networkId, searched }: UndeleteAnswer): void {
  const { old, new: now } = networkId;
  if (old === null || old === now) return;
  outputService.warn(
    now === null
      ? t('commands.repo.undelete.networkNone', { name, old })
      : t('commands.repo.undelete.networkOther', { name, old, now })
  );
  if (searched.files.length > 0) {
    outputService.warn(
      t('commands.repo.undelete.networkFiles', { files: searched.files.join(', ') })
    );
  }
  if (!searched.done || !searched.complete) {
    outputService.warn(t('commands.repo.undelete.networkNotSearched', { old }));
  }
}

/** What is left for a person: grants are never given back by themselves, and nothing was started. */
export function sayWhatIsLeft(
  { name, machine }: Returning,
  answer: UndeleteAnswer | undefined,
  hasLicence: boolean
): void {
  if (answer) sayNetwork(name, answer);
  // The sentence of the machine has the command in it that sets them.
  if (answer?.limitsLost) outputService.warn(answer.limitsLost);
  if (answer?.dockerGrants) {
    const grants = JSON.stringify(answer.dockerGrants);
    outputService.warn(t('commands.repo.undelete.grants', { name, machine, grants }));
  }
  outputService.info(t('commands.repo.undelete.start', { command: `rdc repo up ${name}` }));
  if (!hasLicence) outputService.info(t('commands.repo.undelete.licence', { machine }));
}

/** After a move, the other machine can have made backups that are newer than this copy. */
export async function sayNewerBackups({ guid, name, machine }: Returning): Promise<void> {
  try {
    const lines = await linesOfFamily(guid, guid);
    const newest = (isHere: boolean) =>
      lines
        .filter((l) => l.repositoryGuid === guid && (l.machineName === machine) === isHere)
        .flatMap((l) => Object.values(l.anchors).map((id) => ({ id, machine: l.machine })))
        .sort((a, b) => Number(a.id > b.id) - Number(a.id < b.id))
        .at(-1);
    const [here, there] = [newest(true), newest(false)];
    if (!there || (here && here.id >= there.id)) return;
    outputService.warn(
      t('commands.repo.undelete.newerBackup', {
        name,
        machine,
        there: there.machine,
        snapshot: there.id,
      })
    );
  } catch {
    // Without an account there are no backups to compare.
  }
}
