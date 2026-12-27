/**
 * What `machine deprovision` says and asks before a server and everything on it is destroyed: which apps lie there, by the
 * machine's own list, and which of them have a backup in the cloud. Only a person answers it.
 */

import { t } from '../../i18n/index.js';
import { newestBackups } from '../../services/backup/backup-lines.js';
import { configService } from '../../services/config/config-resources.js';
import { outputService } from '../../services/core/output.js';
import { currentRequestContext } from '../../services/core/request-context.js';
import { ERROR_CODES } from '../../types/errors.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { isOpsVmMachine } from '../../utils/ops-vm.js';

/** So many apps stand in the question; the others are counted. */
const NAMED = 5;

/**
 * Refuse an AI at a terminal, whatever flags it passes. A test VM of the ops fleet, by its address in this config, is for
 * development alone and is no exception to protect. A served request has its own question for a person.
 */
export async function assertPersonDestroys(name: string): Promise<void> {
  if (currentRequestContext() !== undefined || !isAgentEnvironment()) return;
  if (await isOpsVmMachine(name)) return;
  throw new CliExitError(
    ERROR_CODES.PERMISSION_DENIED,
    t('commands.machine.deprovision.agentRefused', { name }),
    { details: ['AGENT_BLOCKED'] }
  );
}

/** Say what is lost, and ask. `isSure`: --force has answered already. */
export async function mayDestroy(
  name: string,
  holds: readonly string[],
  isSure: boolean
): Promise<boolean> {
  const apps = await sayApps(holds);
  if (isSure) {
    outputService.info(apps);
    return true;
  }
  const { askConfirm } = await import('../../utils/prompt.js');
  return await askConfirm(t('commands.machine.deprovision.confirm', { name, apps }));
}

async function sayApps(holds: readonly string[]): Promise<string> {
  if (holds.length === 0) return t('commands.machine.deprovision.holdsNothing');
  const names = holds.map((name) => name.replace(/:latest$/, ''));
  const count = holds.length;
  let backups: ReadonlyMap<string, string>;
  try {
    backups = await newestBackups();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    const unread = t('commands.machine.deprovision.backupsUnread', { reason });
    return `${sayList(names, count, undefined)} ${unread}`;
  }
  const guids = new Map(
    (await configService.listRepositories()).map((r) => [r.name, r.config.repositoryGuid])
  );
  const all = holds.map((key, i) => ({ app: names[i], when: backups.get(guids.get(key) ?? '') }));
  // The ones that are lost for good come first, so that none of them is only counted while a safe one is named.
  const bare = all.filter(({ when }) => when === undefined);
  const safe = all.filter(({ when }) => when !== undefined);
  const said = [
    ...bare.map(({ app }) => t('commands.machine.deprovision.noBackup', { app })),
    ...safe.map(({ app, when }) =>
      t('commands.machine.deprovision.hasBackup', { app, when: when?.slice(0, 10) })
    ),
  ];
  return sayList(said, count, Math.max(0, bare.length - NAMED));
}

/** `bareMore`: how many of those that are only counted have no backup; undefined when nobody could say. */
function sayList(said: readonly string[], count: number, bareMore: number | undefined): string {
  const apps = said.slice(0, NAMED).join(', ');
  const more = count - NAMED;
  if (more <= 0) return t('commands.machine.deprovision.holds', { count, apps });
  return bareMore === undefined
    ? t('commands.machine.deprovision.holdsMore', { count, apps, more })
    : t('commands.machine.deprovision.holdsMoreBare', { count, apps, more, bare: bareMore });
}
