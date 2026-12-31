/**
 * What `machine deprovision` says and asks before a server and everything on it is destroyed: which apps lie there, by the
 * machine's own list, and which of them have a backup in the cloud from this machine. Only a person answers it.
 */

import { t } from '../../i18n/index.js';
import { type NewestBackup, newestBackupsSeenFrom } from '../../services/backup/newest-backups.js';
import { configService } from '../../services/config/config-resources.js';
import { shortName } from '../../services/config/short-name.js';
import { outputService } from '../../services/core/output.js';
import { currentRequestContext } from '../../services/core/request-context.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { isOpsVmMachine } from '../../utils/ops-vm.js';
import { personOnly } from '../../utils/person-only.js';

/** So many apps stand in the question; the others are counted. */
const NAMED = 5;

/**
 * Refuse an AI at a terminal, whatever flags it passes. A test VM of the ops fleet, by its address in this config, is for
 * development alone and is no exception to protect. A served request has its own question for a person.
 */
export async function assertPersonDestroys(name: string): Promise<void> {
  if (currentRequestContext() !== undefined || !isAgentEnvironment()) return;
  if (await isOpsVmMachine(name)) return;
  throw personOnly(t('commands.machine.deprovision.agentRefused', { name }), {
    details: ['AGENT_BLOCKED'],
  });
}

/** Say what is lost, and ask. `isSure`: --force has answered already. */
export async function mayDestroy(
  name: string,
  holds: readonly string[],
  isSure: boolean
): Promise<boolean> {
  const apps = await sayApps(name, holds);
  if (isSure) {
    outputService.info(apps);
    return true;
  }
  const { askConfirm } = await import('../../utils/prompt.js');
  return await askConfirm(t('commands.machine.deprovision.confirm', { name, apps }));
}

/** What is known of the cloud backup of one app on the machine. */
function sayApp(app: string, machine: string, backup: NewestBackup | undefined): string {
  if (backup === undefined) return t('commands.machine.deprovision.noBackup', { app });
  const when = backup.at.slice(0, 10);
  switch (backup.from) {
    case 'here':
      return t('commands.machine.deprovision.hasBackup', { app, machine, when });
    case 'elsewhere':
      return t('commands.machine.deprovision.backupElsewhere', {
        ...{ app, machine, when, other: backup.machine },
      });
    default:
      return t('commands.machine.deprovision.backupUnknown', { app, machine, when });
  }
}

async function sayApps(machine: string, holds: readonly string[]): Promise<string> {
  if (holds.length === 0) return t('commands.machine.deprovision.holdsNothing');
  const names = holds.map(shortName);
  let backups: ReadonlyMap<string, NewestBackup>;
  try {
    backups = await newestBackupsSeenFrom(machine);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const unread = t('commands.machine.deprovision.backupsUnread', { reason });
    return `${sayList(machine, names, undefined)} ${unread}`;
  }
  const guids = new Map(
    (await configService.listRepositories()).map((r) => [r.name, r.config.repositoryGuid])
  );
  const all = holds.map((key, i) => ({ app: names[i], backup: backups.get(guids.get(key) ?? '') }));
  // The ones that are lost for good come first, so that none of them is only counted while a safe one is named.
  const order = [undefined, 'elsewhere', 'unknown', 'here'] as const;
  const sorted = order.flatMap((from) => all.filter(({ backup }) => backup?.from === from));
  const bare = sorted.filter(({ backup }) => backup?.from !== 'here').length;
  const said = sorted.map(({ app, backup }) => sayApp(app, machine, backup));
  return sayList(machine, said, Math.max(0, bare - NAMED));
}

/** `bareMore`: how many of those that are only counted are not known to have a backup from this machine; undefined when nobody could say. */
function sayList(machine: string, said: readonly string[], bareMore: number | undefined): string {
  const count = said.length;
  const apps = said.slice(0, NAMED).join(', ');
  const more = count - NAMED;
  if (more <= 0) return t('commands.machine.deprovision.holds', { count, apps });
  return bareMore === undefined
    ? t('commands.machine.deprovision.holdsMore', { count, apps, more })
    : t('commands.machine.deprovision.holdsMoreBare', {
        ...{ count, apps, more, machine, bare: bareMore },
      });
}
