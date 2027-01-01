/**
 * Per-repo SSH key deployment service.
 * Deploys/removes repo public keys to remote machines' authorized_keys
 * with the sandbox-gateway command= prefix for server-side isolation.
 */

import { parseOpenSshPublicKey } from '@rediacc/shared/config-schema';
import { t } from '../../i18n/index.js';
import type { SFTPClient } from '../../remote/sftp/index.js';
import { stateMismatch } from '../../utils/cli-exit-error.js';
import { debugLog } from '../../utils/debug.js';
import { REPO_KEY_COMMENT } from '../../utils/ssh-keygen.js';
import { configService } from '../config/config-resources.js';
import { confirmConfigSaved } from '../config/save-before-machine.js';
import { plainWords } from '../core/foreign-text.js';
import { writeStderr } from '../core/request-context.js';
import { buildAuthorizedKeysRewrite } from '../machine/authorized-keys-rewrite.js';
import { machineConnections } from '../machine/machine-connection.js';
import { REMOTE_RENET_PATH } from '../renet/renet-provisioner.js';
import { giveKeysToReposOn, giveRepoKey } from './repo-key.js';
import { repoDatastorePath } from './repo-location.js';

const GATEWAY_BIN = REMOTE_RENET_PATH;

// The blob is compared as one whole field, so only base64 characters are admitted; the type is a plain word, so no option can stand in its place.
const SAFE_KEY_BLOB = /^[A-Za-z0-9+/]+={0,2}$/;
const SAFE_KEY_TYPE = /^[a-z0-9][a-z0-9@.-]*$/;

const SAFE_KEY_REF = /^[A-Za-z0-9._:-]+$/;

// The datastore is written into the command= entry, which sshd hands to a shell, so only plain absolute path characters are admitted.
const SAFE_DATASTORE_PATH = /^\/[A-Za-z0-9._/-]+$/;

/** What renet has opened for the key of an app: its addresses, and the ports on 127.0.0.1 that VS Code needs ("61000-61009"), which are missing when other apps have them all. */
interface KeyForwards {
  forwards: boolean;
  ports?: string;
}

/** A line that forwards nothing. renet knows the addresses of the app and opens the line for those alone (`limitRepoKeys`). */
const CLOSED = 'restrict,pty,';

/** What every line for this app has in it: the exact "<repo> --guid <guid> " unit, so a sibling fork or a longer name is never touched. */
const lineMarker = (repoName: string, repositoryGuid: string): string =>
  `sandbox-gateway ${repoName} --guid ${repositoryGuid} `;

/**
 * Build the authorized_keys deployment script for a repo key: replace its line or add one (`buildAuthorizedKeysRewrite`), and take out the line of any other key for the same app, as one that was made at the same time on another computer. A line that is limited already and has the same command stays as renet has written it. Exported for snapshot testing, the script must stay byte-identical across transport changes.
 *
 * --datastore follows --guid: renet's prune scanner (pkg/prune sandboxGatewayLineRegex) reads "<repo> --guid <uuid>" as one unit and treats a line with anything between the repo name and --guid as orphaned.
 */
export function buildKeyDeploymentScript(
  repoName: string,
  sshPublicKey: string,
  repositoryGuid: string,
  datastore: string
): string {
  if (!repositoryGuid) {
    throw new Error(`refusing to deploy a repo key for ${repoName} without a GUID`);
  }
  if (!SAFE_KEY_REF.test(repoName) || !SAFE_KEY_REF.test(repositoryGuid)) {
    throw new Error(
      `refusing to deploy a repo key for ${JSON.stringify(repoName)}: unsafe characters`
    );
  }
  if (!SAFE_DATASTORE_PATH.test(datastore) || datastore.split('/').includes('..')) {
    throw new Error(
      `refusing to bind repo key ${repoName} to datastore ${JSON.stringify(datastore)}: not a plain absolute path`
    );
  }
  const guidFlag = ` --guid ${repositoryGuid}`;
  const command = `command="${GATEWAY_BIN} sandbox-gateway ${repoName}${guidFlag} --datastore ${datastore}"`;
  // One line, and of that the type and the blob alone: whatever else the config has there does not reach the machine, and the comment is the one of every such key.
  const key = parseOpenSshPublicKey(sshPublicKey.trim());
  if (!key || !SAFE_KEY_TYPE.test(key.type) || !SAFE_KEY_BLOB.test(key.blob)) {
    throw new Error(
      `refusing to deploy a repo key for ${repoName}: its public key is not one line of a type and a base64 blob`
    );
  }
  // The whole key blob identifies the key: a 50-character prefix of an ed25519 key holds only ~13 characters of key material, so two keys could delete each other's lines.
  const keyLine = `${CLOSED}${command} ${key.type} ${key.blob} ${REPO_KEY_COMMENT}`;

  // A line is the key's when one of its whitespace fields is exactly the blob (command= options never hold it). The first one is replaced where it stands, further ones go, as does another key of this app, and a new key comes last; so a key that is already there as it should be changes nothing.
  return buildAuthorizedKeysRewrite({
    awk: '{ mine = 0; for (i = 1; i <= NF; i++) if ($i == ENVIRON["KEY_BLOB"]) mine = 1; if (!mine) { if (!index($0, ENVIRON["KEY_APP"])) print; next } if (!done) print (index($0, ENVIRON["KEY_CLOSED"]) == 1 && index($0, ENVIRON["KEY_COMMAND"]) ? $0 : ENVIRON["KEY_LINE"]); done = 1 } END { if (!done) print ENVIRON["KEY_LINE"] }',
    env: {
      KEY_BLOB: key.blob,
      KEY_LINE: keyLine,
      KEY_CLOSED: CLOSED,
      KEY_COMMAND: command,
      KEY_APP: lineMarker(repoName, repositoryGuid),
    },
    create: true,
  });
}

/**
 * Let renet open the lines of the keys for the addresses of their apps. An app that is not there yet has none, and a renet that does not know the command leaves the lines closed: a session works all the same, and only a tunnel does not. Returns whether the key of this app reaches the app's addresses.
 */
async function limitRepoKeys(sftp: SFTPClient, repositoryGuid = ''): Promise<KeyForwards> {
  const name = SAFE_KEY_REF.test(repositoryGuid) ? ` --name ${repositoryGuid}` : '';
  try {
    const said = await sftp.exec(`sudo ${GATEWAY_BIN} repository app-keys${name}`);
    const { forwards, ports } = JSON.parse(said) as { forwards?: unknown; ports?: unknown };
    return {
      forwards: forwards === true,
      ports: typeof ports === 'string' && ports ? ports : undefined,
    };
  } catch (error) {
    debugLog(`renet did not open the lines of the keys: ${error}`);
    return { forwards: false };
  }
}

/**
 * Deploy a repo's SSH public key to a machine's authorized_keys over an
 * established shared SSH session (team key, unsandboxed).
 * Idempotent, replaces the existing line holding the same key blob.
 */
export async function deployRepoKey(
  sftp: SFTPClient,
  repoName: string,
  sshPublicKey: string,
  repositoryGuid: string,
  datastore: string
): Promise<void> {
  await sftp.exec(buildKeyDeploymentScript(repoName, sshPublicKey, repositoryGuid, datastore));
  debugLog(`Deployed SSH key for repo ${repoName}`);
}

/**
 * Deploy a repo's key, and make one first for a repo that has none (`make: false` leaves that to a command that changes the repo). Resolves machine config and team key automatically.
 * Non-fatal, logs warning on failure.
 */
export async function deployRepoKeyIfNeeded(
  repoName: string,
  machineName: string,
  { make = true }: { make?: boolean } = {}
): Promise<void> {
  try {
    await deployKey(repoName, machineName, make);
  } catch (error) {
    // Log visibly, silent failures here cause hard-to-debug connection issues
    writeStderr(
      `Warning: failed to deploy SSH key for ${repoName}: ${plainWords(error instanceof Error ? error.message : String(error))}\n`
    );
  }
}

/**
 * The same for a session that goes on with this key: refused when its line cannot be written, since the machine does not have to know the key then. Makes no key (requireRepoKey has).
 */
export async function placeRepoKey(
  repoName: string,
  machineName: string
): Promise<KeyForwards | undefined> {
  try {
    return await deployKey(repoName, machineName, false);
  } catch (error) {
    throw stateMismatch(
      t('errors.repoKey.notPlaced', {
        repository: repoName,
        machine: machineName,
        reason: error instanceof Error ? error.message : String(error),
      })
    );
  }
}

/**
 * The same for a caller that forwards a port with the key: refuse when the line has stayed closed, since the SSH service would only say that forwarding is prohibited. Nothing comes back when the app has no key of its own.
 */
export async function openRepoKey(
  repoName: string,
  machineName: string
): Promise<KeyForwards | undefined> {
  const opened = await placeRepoKey(repoName, machineName);
  if (opened?.forwards !== false) return opened;
  throw stateMismatch(t('commands.repo.tunnel.keyClosed', { repository: repoName }), {
    next: {
      summary: t('commands.repo.tunnel.keyClosedNext', { machine: machineName }),
      options: [
        {
          description: t('commands.repo.tunnel.updateRenet'),
          run: `rdc machine setup ${machineName}`,
        },
      ],
    },
  });
}

/** Returns nothing when there is no key to deploy, and throws when it was not deployed. */
async function deployKey(
  repoName: string,
  machineName: string,
  make: boolean
): Promise<KeyForwards | undefined> {
  let repo = await configService.getRepository(repoName);
  if (make && repo && !repo.sshPublicKey) {
    await giveRepoKey(repoName);
    repo = await configService.getRepository(repoName);
  }
  if (!repo?.sshPublicKey) {
    debugLog(`deployRepoKey: no sshPublicKey for ${repoName} (repo found: ${!!repo})`);
    return undefined;
  }

  const localConfig = await configService.getLocalConfig();
  const machine = localConfig.machines[machineName];
  if (!machine) {
    debugLog(`deployRepoKey: machine ${machineName} not found`);
    return undefined;
  }
  // renet sandbox-gateway takes the --datastore of the key line as authoritative and refuses a session whose client value disagrees, so a wrong binding locks the repo's sessions out.
  const datastore = await repoDatastorePath(repoName, machine.datastore);
  // The key of an app that was registered just now is saved first too.
  await confirmConfigSaved();

  const lease = await machineConnections.acquire(machineName);
  try {
    const sftp = await lease.ensure();
    await deployRepoKey(sftp, repoName, repo.sshPublicKey, repo.repositoryGuid, datastore);
    debugLog(`Deployed SSH key for ${repoName} to ${machineName}`);
    return await limitRepoKeys(sftp, repo.repositoryGuid);
  } finally {
    lease.release();
  }
}

/**
 * Build the authorized_keys removal script for one repo key line, matched by `lineMarker`.
 */
export function buildKeyRemovalScript(repoName: string, repositoryGuid: string): string {
  if (!SAFE_KEY_REF.test(repoName) || !SAFE_KEY_REF.test(repositoryGuid)) {
    throw new Error(
      `refusing to remove repo key for ${JSON.stringify(repoName)}: unsafe characters`
    );
  }
  return buildAuthorizedKeysRewrite({
    awk: 'index($0, ENVIRON["MARKER"]) == 0',
    env: { MARKER: lineMarker(repoName, repositoryGuid) },
    create: false,
  });
}

/**
 * Remove a repo's key line from a machine's authorized_keys. Best-effort: a failure is reported on stderr and never thrown, so a rollback keeps the error that triggered it.
 */
export async function removeRepoKeyIfDeployed(
  repoName: string,
  machineName: string,
  repositoryGuid: string
): Promise<void> {
  const remove = async () => {
    const lease = await machineConnections.acquire(machineName);
    try {
      const sftp = await lease.ensure();
      await sftp.exec(buildKeyRemovalScript(repoName, repositoryGuid));
    } finally {
      lease.release();
    }
    debugLog(`Removed SSH key for ${repoName} from ${machineName}`);
  };
  try {
    // A second try gets a new connection. A line that stays all the same forwards nothing once renet has looked at the keys again.
    await remove().catch(remove);
  } catch (error) {
    writeStderr(
      `Warning: failed to remove SSH key for ${repoName} from ${machineName}: ${plainWords(error instanceof Error ? error.message : String(error))}\n`
    );
  }
}

/** Counts the sandbox-gateway lines in authorized_keys that carry no --guid, the lines renet's prune scanner treats as orphaned. Prints a bare integer; exits 0 whatever grep finds. */
export const COUNT_UNGUIDED_KEY_LINES_SCRIPT =
  "grep 'sandbox-gateway' \"$HOME/.ssh/authorized_keys\" 2>/dev/null | grep -vc -e ' --guid ' || true";

async function warnOnUnguidedKeyLines(sftp: SFTPClient, machineName: string): Promise<void> {
  try {
    const remaining = Number.parseInt(
      (await sftp.exec(COUNT_UNGUIDED_KEY_LINES_SCRIPT)).trim(),
      10
    );
    if (remaining > 0) {
      writeStderr(
        `Warning: ${remaining} authorized_keys line(s) on ${machineName} carry no --guid; the repos they belong to have no key in the active config, so setup could not re-deploy them\n`
      );
    }
  } catch (error) {
    debugLog(`unguided key line check failed on ${machineName}: ${error}`);
  }
}

/** A config that cannot be written keeps no key that exists from being deployed: a visible warning, never thrown. */
async function giveMissingKeys(machineName: string): Promise<void> {
  try {
    await giveKeysToReposOn(machineName);
  } catch (error) {
    writeStderr(
      `Warning: repos on ${machineName} without an SSH key of their own got none: ${plainWords(error instanceof Error ? error.message : String(error))}\n`
    );
  }
}

/**
 * Deploy ALL repo keys to a machine over a single shared SSH session, after its repos without one got theirs.
 * Used after setup-machine.
 */
export async function deployAllRepoKeys(machineName: string): Promise<number> {
  const localConfig = await configService.getLocalConfig();
  const machine = localConfig.machines[machineName];
  if (!machine) return 0;

  await giveMissingKeys(machineName);
  const repos = await configService.listRepositories();
  if (!repos.some(({ config }) => config.sshPublicKey)) return 0;
  await confirmConfigSaved();

  const lease = await machineConnections.acquire(machineName);
  let deployed = 0;
  try {
    const sftp = await lease.ensure();
    for (const { name, config } of repos) {
      if (!config.sshPublicKey) continue;
      const datastore = () => repoDatastorePath(name, machine.datastore);
      deployed += (await deployOneKey(sftp, name, machineName, config, datastore)) ? 1 : 0;
    }
    await limitRepoKeys(sftp);
    await warnOnUnguidedKeyLines(sftp, machineName);
  } finally {
    lease.release();
  }
  return deployed;
}

/** One repo's key during setup; a failure is a visible warning, never thrown. */
async function deployOneKey(
  sftp: SFTPClient,
  name: string,
  machineName: string,
  config: { sshPublicKey?: string; repositoryGuid: string },
  datastore: () => Promise<string>
): Promise<boolean> {
  try {
    await deployRepoKey(
      sftp,
      name,
      config.sshPublicKey as string,
      config.repositoryGuid,
      await datastore()
    );
    return true;
  } catch (error) {
    writeStderr(
      `Warning: failed to deploy SSH key for ${name} to ${machineName}: ${plainWords(error instanceof Error ? error.message : String(error))}\n`
    );
    return false;
  }
}
