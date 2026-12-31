/**
 * SSH Config Management for VS Code Remote SSH
 * Ported from desktop/src/cli/core/vscode_shared.py
 */

import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DEFAULTS } from '@rediacc/shared/config';
import { getSSHHome } from '../utils/platform.js';
import { buildMachineEnvironment, buildRepositoryEnvironment } from './envCompose.js';
import { getKeysDirectory, normalizePathForSSH } from './keyPersistence.js';
import type { SSHConfigEntry } from './types.js';

/**
 * Default SSH config file path for rediacc connections
 */
export function getSSHConfigPath(): string {
  const home = getSSHHome();
  const sshPath = join(home, '.ssh', 'config_rediacc');
  return sshPath;
}

/**
 * Generates a unique connection name for VS Code
 *
 * @param team - Team name
 * @param machine - Machine name
 * @param repository - Optional repository name
 * @returns Sanitized connection name
 */
export function generateConnectionName(team: string, machine: string, repository?: string): string {
  // Sanitize names for SSH config host
  const sanitize = (s: string) => s.replaceAll(/[^a-zA-Z0-9_-]/g, '-');

  if (repository) {
    return `rediacc-${sanitize(team)}-${sanitize(machine)}-${sanitize(repository)}`;
  }
  return `rediacc-${sanitize(team)}-${sanitize(machine)}`;
}

/**
 * Formats an SSH config entry as a config block
 */
function formatConfigEntry(entry: SSHConfigEntry): string {
  const lines: string[] = [
    `Host ${entry.host}`,
    `  HostName ${entry.hostname}`,
    `  User ${entry.user}`,
    `  Port ${entry.port}`,
  ];
  if (entry.identityFile) lines.push(`  IdentityFile ${entry.identityFile}`);
  if (entry.userKnownHostsFile) lines.push(`  UserKnownHostsFile ${entry.userKnownHostsFile}`);
  lines.push('  IdentitiesOnly yes', '  PasswordAuthentication no', '  PubkeyAuthentication yes');
  // Neither a key of an agent nor an open connection of another key stands in for the one above.
  lines.push('  IdentityAgent none', '  ControlPath none');

  // SSH keepalive settings to prevent disconnection during long sessions
  const serverAliveInterval = entry.serverAliveInterval ?? DEFAULTS.SSH.SERVER_ALIVE_INTERVAL;
  const serverAliveCountMax = entry.serverAliveCountMax ?? DEFAULTS.SSH.SERVER_ALIVE_COUNT_MAX;
  lines.push(`  ServerAliveInterval ${serverAliveInterval}`);
  lines.push(`  ServerAliveCountMax ${serverAliveCountMax}`);

  if (entry.remoteCommand) {
    lines.push(`  RemoteCommand ${entry.remoteCommand}`);
  }

  if (entry.requestTTY) {
    lines.push(`  RequestTTY ${entry.requestTTY}`);
  }

  // One line for all of them: ssh takes the first SetEnv of a host and ignores the others. A value with a space stands in quotes.
  const variables = Object.entries(entry.setEnv ?? {}).map(([key, value]) =>
    String(value).includes(' ') ? `${key}="${value}"` : `${key}=${value}`
  );
  if (variables.length > 0) lines.push(`  SetEnv ${variables.join(' ')}`);

  return lines.join('\n');
}

/**
 * Parses SSH config file into host blocks, each without the blank lines behind it: the writer puts one between two
 * blocks, and a block that kept its own would grow with every write.
 */
function parseSSHConfig(content: string): Map<string, string> {
  const hosts = new Map<string, string>();
  const lines = content.split('\n');
  let currentHost = '';
  let currentBlock: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (
      trimmed.toLowerCase().startsWith('host ') &&
      !trimmed.toLowerCase().startsWith('hostname')
    ) {
      // Save previous block
      if (currentHost) {
        hosts.set(currentHost, currentBlock.join('\n').trimEnd());
      }
      // Start new block
      currentHost = trimmed.substring(5).trim().split(/\s+/)[0];
      currentBlock = [line];
    } else if (currentHost) {
      currentBlock.push(line);
    }
  }

  // Save last block
  if (currentHost) {
    hosts.set(currentHost, currentBlock.join('\n').trimEnd());
  }

  return hosts;
}

/** The whole file: the blocks with one blank line between them, and nothing for no block. */
const fileOf = (hosts: Map<string, string>): string =>
  hosts.size === 0 ? '' : `${[...hosts.values()].join('\n\n')}\n`;

/**
 * Adds or updates an SSH config entry
 *
 * @param entry - SSH config entry to add
 */
export function addSSHConfigEntry(entry: SSHConfigEntry): void {
  const configPath = getSSHConfigPath();
  const configDir = dirname(configPath);

  // Ensure directory exists
  if (!existsSync(configDir)) {
    mkdirSync(configDir, { recursive: true, mode: 0o700 });
  }

  let existingContent = '';
  if (existsSync(configPath)) {
    existingContent = readFileSync(configPath, 'utf8');
  }

  // Parse existing config
  const hosts = parseSSHConfig(existingContent);

  // Add/update entry
  hosts.set(entry.host, formatConfigEntry(entry));

  // Write back
  const newContent = fileOf(hosts);
  writeFileSync(configPath, newContent, { mode: 0o600 });
}

/**
 * Removes an SSH config entry by host name
 *
 * @param host - Host name to remove
 */
export function removeSSHConfigEntry(host: string): void {
  const configPath = getSSHConfigPath();

  if (!existsSync(configPath)) {
    return;
  }

  const content = readFileSync(configPath, 'utf8');
  const hosts = parseSSHConfig(content);

  const removed = hosts.get(host);
  if (removed !== undefined) {
    hosts.delete(host);
    const newContent = fileOf(hosts);
    writeFileSync(configPath, newContent, { mode: 0o600 });
    removeOrphanedIdentityKey(removed, Array.from(hosts.values()));
  }
}

function readIdentityFile(block: string): string | undefined {
  for (const line of block.split('\n')) {
    const match = /^\s*IdentityFile\s+(.+?)\s*$/i.exec(line);
    if (match) return match[1].replace(/^"(.*)"$/, '$1');
  }
  return undefined;
}

/**
 * Deletes the per-repo key a removed block's IdentityFile named, only when it
 * lives directly in the rediacc_keys directory, is not a known_hosts file, and
 * no remaining block still references it.
 */
function removeOrphanedIdentityKey(removedBlock: string, remainingBlocks: string[]): void {
  const identity = readIdentityFile(removedBlock);
  if (!identity) return;
  const normalized = identity.replaceAll('\\', '/');
  const keysDir = normalizePathForSSH(getKeysDirectory()).replaceAll('\\', '/');
  const name = basename(normalized);
  // '.' and '..' pass the dirname test but name a directory, never a key.
  if (!name || name === '.' || name === '..') return;
  // A repo named `known_hosts` yields the same file name as the per-machine
  // known_hosts file, so that name is never removed here.
  if (name.endsWith('_known_hosts') || dirname(normalized) !== keysDir) return;
  const stillUsed = remainingBlocks.some(
    (b) => readIdentityFile(b)?.replaceAll('\\', '/') === normalized
  );
  if (stillUsed) return;
  try {
    unlinkSync(join(getKeysDirectory(), name));
  } catch {
    // Missing or unremovable key: nothing to clean
  }
}

/**
 * Options for writing a machine-level SSH config entry (no key paths required).
 * The entry is written under the host `rediacc--<machineName>` (double-dash form).
 */
interface AddMachineSSHConfigOptions {
  machineName: string;
  host: string;
  port: number;
  sshUser: string;
  datastore?: string;
  teamName?: string;
}

/**
 * Writes (or updates) an SSH config block for a machine under
 * `rediacc--<machineName>` so that `ssh rediacc--<name>` works without
 * needing to go through the VS Code flow first.
 * IdentityFile and UserKnownHostsFile are intentionally omitted here;
 * the VS Code connect flow adds them via its own `addSSHConfigEntry` call.
 *
 * Returns the file it wrote, so callers can report the real path instead of
 * guessing at `~/.ssh/config_rediacc` (under WSL getSSHHome resolves to the
 * WINDOWS home, so that guess is wrong).
 */
export function addMachineSSHConfigEntry(opts: AddMachineSSHConfigOptions): string {
  const hostName = generateConnectionName(opts.teamName ?? '', opts.machineName);
  const setEnv: Record<string, string> = {
    REDIACC_MACHINE: opts.machineName,
  };
  if (opts.teamName) setEnv.REDIACC_TEAM = opts.teamName;
  if (opts.datastore) setEnv.REDIACC_DATASTORE_PATH = opts.datastore;
  addSSHConfigEntry({
    host: hostName,
    hostname: opts.host,
    user: opts.sshUser,
    port: opts.port,
    identityFile: '',
    userKnownHostsFile: '',
    setEnv,
  });
  return getSSHConfigPath();
}

/**
 * Removes the machine-level SSH config block for the given machine name.
 */
export function removeMachineSSHConfigEntry(machineName: string, teamName?: string): void {
  removeSSHConfigEntry(generateConnectionName(teamName ?? '', machineName));
}

/**
 * Lists all rediacc SSH config entries
 *
 * @returns Array of host names
 */
export function listSSHConfigEntries(): string[] {
  const configPath = getSSHConfigPath();

  if (!existsSync(configPath)) {
    return [];
  }

  const content = readFileSync(configPath, 'utf8');
  const hosts = parseSSHConfig(content);

  return Array.from(hosts.keys()).filter((h) => h.startsWith('rediacc-'));
}

/**
 * Options for building a VS Code SSH config entry
 */
interface BuildSSHConfigOptions {
  /** Team name */
  teamName: string;
  /** Machine name */
  machineName: string;
  /** Repository name (optional - for repository connections) */
  repositoryName?: string;
  /** SSH host IP or hostname */
  host: string;
  /** SSH port */
  port: number;
  /** SSH user */
  sshUser: string;
  /** Path to identity file */
  identityFile: string;
  /** Path to known hosts file */
  knownHostsFile: string;
  /** Datastore path on remote machine */
  datastore: string;
  /** Repository path within datastore (e.g., /home/myrepo) */
  repositoryPath?: string;
  /** Universal user for switching (if different from sshUser) */
  universalUser?: string;
  /** Network ID */
  networkId?: string;
  /** Additional environment variables */
  additionalEnv?: Record<string, string>;
  /** SSH keepalive interval in seconds (default: 60) */
  serverAliveInterval?: number;
  /** Max missed keepalives before disconnect (default: 3) */
  serverAliveCountMax?: number;
  /** Repo working directory for sandbox isolation (e.g., /mnt/rediacc/mounts/<guid>) */
  workingDirectory?: string;
  /** Path to renet binary on remote machine */
  renetPath?: string;
}

/**
 * Builds a complete SSH config entry with environment variables and user switching
 * Matches Python CLI's VS Code SSH config generation behavior
 *
 * @param options - Build options
 * @returns SSHConfigEntry ready to be added to config
 */
export function buildVSCodeSSHConfigEntry(options: BuildSSHConfigOptions): SSHConfigEntry {
  const {
    teamName,
    machineName,
    repositoryName,
    host,
    port,
    sshUser,
    identityFile,
    knownHostsFile,
    datastore,
    repositoryPath,
    universalUser,
    networkId,
    additionalEnv,
    serverAliveInterval,
    serverAliveCountMax,
  } = options;

  // Generate connection name
  const connectionHost = generateConnectionName(teamName, machineName, repositoryName);

  // Build environment variables
  let envVars: Record<string, string>;
  if (repositoryName && repositoryPath) {
    envVars = buildRepositoryEnvironment({
      teamName,
      machineName,
      repositoryName,
      datastore,
      repositoryPath,
      universalUser: universalUser ?? sshUser,
      networkId,
      additionalEnv,
    });
    // The server of VS Code makes a socket below TMPDIR, and the usual path of a session is too long for one (renet sandbox-gateway).
    envVars.REDIACC_SHORT_TMPDIR = '1';
  } else {
    envVars = buildMachineEnvironment({
      teamName,
      machineName,
      datastore,
      universalUser: universalUser ?? sshUser,
    });
  }

  // Sandbox is enforced server-side via ForceCommand in authorized_keys. No client-side RemoteCommand needed for sandbox, the gateway reads REDIACC_REPOSITORY from SetEnv to determine which repo to sandbox.

  const entry: SSHConfigEntry = {
    host: connectionHost,
    hostname: host,
    user: sshUser,
    port,
    identityFile,
    userKnownHostsFile: knownHostsFile,
    setEnv: envVars,
    serverAliveInterval,
    serverAliveCountMax,
  };

  return entry;
}
