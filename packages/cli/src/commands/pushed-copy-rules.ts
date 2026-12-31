/** Who may touch the copy that a push left on another machine, and when. */

import { t } from '../i18n/index.js';
import { sameCodeText } from '../services/config/same-server.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { configsWithHomeOn } from '../services/repo/homes-in-configs.js';
import { assertNoMove, type PushedCopy } from '../services/repo/pushed-copy.js';
import { andForPerson, isAiAsking } from '../utils/ai-asking.js';
import { stateMismatch } from '../utils/cli-exit-error.js';
import { isOpsVmMachine } from '../utils/ops-vm.js';
import { kindOf } from './repo-delete-week.js';

/** A service sees one config, and another one can have the repository on that machine as its own. `command` is for a terminal. */
export function refuseService({ machine }: PushedCopy, command: string): void {
  if (currentRequestContext() === undefined) return;
  throw stateMismatch(
    andForPerson(
      t('commands.repo.delete.pushed.atTerminal', { machine }),
      t('commands.repo.delete.pushed.atTerminalNext', { command })
    )
  );
}

/** The copy of an original is for a person alone, and so is one of which the config cannot say what it is. The test machines of operations are left out. */
export async function isForPersonAlone(copy: PushedCopy): Promise<boolean> {
  if (!isAiAsking() || (await kindOf(copy.record)) === 'copy') return false;
  return !(await isOpsVmMachine(copy.machine));
}

/** Every config of this computer has its home elsewhere, and no move is open. */
export async function assertHomeElsewhere(copy: PushedCopy): Promise<void> {
  const { key: repository, record, machine } = copy;
  const homes = await configsWithHomeOn(record.repositoryGuid, machine);
  if (homes.length > 0) {
    const about = { repository, machine, configs: homes.map(({ config }) => config).join(', ') };
    const why = homes.flatMap(({ sameCode }) =>
      sameCode === undefined ? [] : [sameCodeText(sameCode, machine)]
    );
    throw stateMismatch([t('commands.repo.delete.pushed.homeThere', about), ...why].join(' '));
  }
  await assertNoMove(copy);
}
