/**
 * `vault enable` against a server copy that is still empty: the config of this computer goes up into it.
 *
 * The portal makes an empty first config, and a person who began with the command line then had machines here and nothing
 * there. The enable knew one answer only, to replace the local content by the server copy. This path is taken for a copy
 * that holds nothing at all: no section but the preferences, no policy record, no agent grant, no team. A server that does
 * not name one of these counts as one that has it. Everything else stays with the enable as it was.
 */

import type { RemoteConfigAdapter } from '../adapters/remote-config-adapter.js';
import { RemoteVersionConflictError } from '../adapters/remote-config-errors.js';
import type { PullResult } from '../adapters/remote-config-types.js';
import { t } from '../i18n/index.js';
import { assertStoredKeyConsent } from '../services/config/stored-key-consent.js';
import { outputService } from '../services/core/output.js';
import type { RdcConfig, RemoteConfig } from '../types/index.js';
import { ValidationError } from '../utils/errors.js';
import { askConfirm } from '../utils/prompt.js';
import { nextPreEnableBackupName, writePreEnableBackup } from './config-remote-backup.js';
import { countResources, PREFERENCE_SECTIONS } from './config-remote-enable-content.js';

/** What every config carries about itself or this device; none of it is content. */
const OWN_FIELDS = new Set([
  'schemaVersion',
  'id',
  'version',
  'encryption',
  'remote',
  'preview',
  'renetPath',
]);

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  return typeof value === 'object' && Object.values(value).every(isEmpty);
}

/** Whether a config holds nothing but its own fields and preferences. A section this version does not know counts. */
function holdsNothing(config: RdcConfig): boolean {
  return Object.entries(config).every(
    ([key, value]) => OWN_FIELDS.has(key) || PREFERENCE_SECTIONS.has(key) || isEmpty(value)
  );
}

type Pulled = Pick<PullResult, 'config' | 'version' | 'policy'>;

/** Whether the server copy, as `pulled`, is empty in everything that could belong to it. */
async function isUntouched(
  adapter: RemoteConfigAdapter,
  { configId, teamId }: RemoteConfig,
  pulled: Pulled
): Promise<boolean> {
  if (teamId !== undefined || pulled.policy !== null || !holdsNothing(pulled.config)) return false;
  const entry = (await adapter.listConfigs()).find((one) => one.configId === configId);
  return entry?.hasAgentGrant === false;
}

interface Upload {
  adapter: RemoteConfigAdapter;
  pointer: RemoteConfig;
  pulled: Pulled;
  local: RdcConfig;
  configName: string;
  configPath: string;
  startedAt: Date;
  /** `--upload-local`: the answer of a caller without a terminal. */
  uploadLocal: boolean;
}

async function confirmUpload(upload: Upload): Promise<void> {
  const { local, configName: config, configPath, startedAt, uploadLocal } = upload;
  if (uploadLocal) return;
  if (process.stdin.isTTY !== true) {
    throw new ValidationError(t('commands.vault.enable.uploadHeadless', { config }));
  }
  const { machines, repos } = countResources(local);
  const question = t('commands.vault.enable.uploadConfirm', {
    config,
    machines: String(machines),
    repos: String(repos),
    backupPath: await nextPreEnableBackupName(configPath, startedAt),
  });
  if (!(await askConfirm(question, true))) {
    throw new ValidationError(t('commands.vault.enable.uploadDeclined', { config }));
  }
}

/** The local document under the id of the server copy; a preference that only the server copy has stays. */
function documentFor(local: RdcConfig, { configId }: RemoteConfig, server: RdcConfig): RdcConfig {
  const document: RdcConfig = { ...local, id: configId };
  if (server.account || local.account) document.account = { ...server.account, ...local.account };
  if (server.defaults || local.defaults) {
    document.defaults = { ...server.defaults, ...local.defaults };
  }
  return document;
}

/**
 * Upload the local config into an empty server copy, and answer that copy as it was read back, with the path of the kept
 * local file. Null when the copy is not empty. Nothing is written before the person, or the option, has said yes.
 */
export async function uploadIntoEmpty(
  upload: Upload
): Promise<{ pulled: Pulled; backup: string | null } | null> {
  const { adapter, pointer, local, configName: config, configPath, startedAt } = upload;
  if (!(await isUntouched(adapter, pointer, upload.pulled))) {
    if (upload.uploadLocal) throw new ValidationError(t('commands.vault.enable.uploadNotEmpty'));
    return null;
  }
  await confirmUpload(upload);
  await assertStoredKeyConsent(local, undefined);
  const backup = await writePreEnableBackup(configPath, startedAt);

  // A question can stand for minutes, so the copy is read again right before the write, which names that version.
  const moved = () => new ValidationError(t('commands.vault.enable.uploadMoved', { config }));
  const now = await adapter.pull();
  if (!(await isUntouched(adapter, pointer, now))) throw moved();
  try {
    await adapter.push(documentFor(local, pointer, now.config), now.version, { base: now.config });
  } catch (error) {
    if (error instanceof RemoteVersionConflictError) throw moved();
    throw error;
  }
  const pulled = await adapter.pull();
  outputService.success(
    t('commands.vault.enable.uploaded', { config, version: String(pulled.version) })
  );
  return { pulled, backup };
}
