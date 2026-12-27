import { BAKED_IN_REGIONS } from '@rediacc/shared/regions';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { t } from '../../i18n/index.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { personOnlyValue } from '../../utils/person-only.js';
import { normalizeServerUrl } from './subscription-auth.js';

/**
 * Refuse an agent another account server for a config that is linked to a store or carries a policy: the server
 * answers which policy and which licence hold. The server the config names, by its login or by its link, stays open, and
 * so does a config with neither. Called before a login writes anything or drops the stored token.
 */
export async function assertAgentKeepsServer(configName: string, server: string): Promise<void> {
  if (!isAgentEnvironment() || !(await configFileStorage.exists(configName))) return;
  const config = await configFileStorage.load(configName);
  if (config.remote === undefined && config.policy === undefined) return;
  const known = [config.account?.accountServer, config.remote?.apiUrl].filter((url) => !!url);
  const wanted = normalizeServerUrl(server);
  if (known.some((url) => normalizeServerUrl(url!) === wanted)) return;
  // Nobody has logged in yet: the regions are Rediacc's own, any other server is for a person to name.
  if (known.length === 0 && BAKED_IN_REGIONS.some((r) => `https://${r.domain}` === wanted)) return;
  throw personOnlyValue(t('errors.agent.serverChange', { name: configName, server: wanted }));
}

/**
 * Whether a logout leaves the server's address in the config. An agent's does where the config carries a policy of its
 * own: with the address gone, the next login could name any server.
 */
export async function logoutKeepsServer(configName: string): Promise<boolean> {
  if (!isAgentEnvironment() || !(await configFileStorage.exists(configName))) return false;
  return (await configFileStorage.load(configName)).policy !== undefined;
}
