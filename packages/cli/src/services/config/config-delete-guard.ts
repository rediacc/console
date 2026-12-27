/**
 * What `config delete` looks at before a config file goes: the disk keys in it. A disk opens only with its key, and the
 * backup copy of the file goes too, so for a config that is kept nowhere else this is the end of those disks and their backups.
 */

import { configFileStorage } from '../../adapters/config-file-storage.js';
import { t } from '../../i18n/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import type { RdcConfig } from '../../types/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { isOpsVmAddress, isTestServer } from '../../utils/ops-vm.js';

/** So many names stand in the question; the others are counted. */
const NAMED = 5;

/** The repositories whose disk key is in the config, those of its archive included. */
function keysIn(config: RdcConfig): string[] {
  const { repositories = {}, deletedRepositories = [] } = config.resources ?? {};
  const live = Object.entries(repositories).flatMap(([name, { tags }]) =>
    Object.entries(tags).flatMap(([tag, { credential }]) => (credential ? [`${name}:${tag}`] : []))
  );
  const archived = deletedRepositories.flatMap(({ name, tag, credential }) =>
    credential ? [`${name}:${tag}`] : []
  );
  return [...new Set([...live, ...archived])].map((ref) => ref.replace(/:latest$/, ''));
}

/** A test account server, and no machine that is not a VM of the ops fleet. */
function isTestConfig({ account, resources }: RdcConfig): boolean {
  const machines = Object.values(resources?.machines ?? {});
  return isTestServer(account?.accountServer) && machines.every(({ ip }) => isOpsVmAddress(ip));
}

/** Refuse an AI while the config holds a disk key, or cannot be read. A person is asked. False when the answer is no. */
export async function mayDeleteConfig(name: string): Promise<boolean> {
  // The delete itself says that there is none.
  if (!(await configFileStorage.exists(name))) return true;
  const config = await configFileStorage.load(name).catch(() => undefined);
  const keys = config && keysIn(config);
  if (keys?.length === 0) return true;
  if (isAiAsking()) {
    if (config && isTestConfig(config)) return true;
    throw new CliExitError(
      ERROR_CODES.PERMISSION_DENIED,
      t('commands.config.delete.agentRefused', { name }),
      { details: ['AGENT_BLOCKED'] }
    );
  }
  const { askConfirm } = await import('../../utils/prompt.js');
  if (!keys) return await askConfirm(t('commands.config.delete.confirmUnread', { name }));
  const apps = keys.slice(0, NAMED).join(', ');
  const about = { name, count: keys.length, apps };
  return await askConfirm(
    keys.length > NAMED
      ? t('commands.config.delete.confirmKeysMore', { ...about, more: keys.length - NAMED })
      : t('commands.config.delete.confirmKeys', about)
  );
}
