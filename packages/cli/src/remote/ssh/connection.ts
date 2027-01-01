import { type ChildProcess, type StdioOptions, spawn } from 'node:child_process';
import { DEFAULTS } from '@rediacc/shared/config';
import { writeStderr } from '../../services/core/request-context.js';
import { getPlatform, windowsToUnixPath } from '../utils/platform.js';
import { decodeSSHKey } from '../utils/sshKeyText.js';
import { passCertificateFor } from '../utils/sshPassCertificates.js';
import { addKeyToAgent, isSSHAgentAvailable, startSSHAgent, stopSSHAgent } from './agent.js';
import { certificatePathFor, createTempSSHKeyFile, removeTempSSHKeyFile } from './keyManager.js';
import {
  createTempKnownHostsFile,
  type KnownHostsTarget,
  removeTempKnownHostsFile,
} from './knownHosts.js';

/**
 * Connection method used for SSH
 */
export type ConnectionMethod = 'file-based' | 'ssh-agent';

/**
 * SSH connection setup result
 */
export interface SSHSetupResult {
  sshOptions: string[];
  keyFilePath?: string;
  /** `<keyFilePath>-cert.pub` when the key is a member pass; removed with the key. */
  certificatePath?: string;
  knownHostsPath: string;
  agentPid?: string;
  agentSocketPath?: string;
  connectionMethod: ConnectionMethod;
}

/**
 * Converts a path for SSH compatibility on Windows
 * Handles both Windows OpenSSH and MSYS2 SSH
 *
 * @param path - Path to convert
 * @param sshExecutable - Optional SSH executable path for detection
 * @returns Converted path
 */
function convertPathForSSH(path: string, sshExecutable?: string): string {
  if (!path || getPlatform() !== 'windows') {
    return path;
  }

  // Determine if we're using MSYS2 SSH
  let usingMsys2 = false;
  if (sshExecutable) {
    const lowerPath = sshExecutable.toLowerCase();
    usingMsys2 = lowerPath.includes('msys') || lowerPath.includes('mingw');
  }

  if (usingMsys2) {
    // Convert Windows path to MSYS2 format
    return windowsToUnixPath(path);
  }
  // For Windows OpenSSH, just normalize backslashes to forward slashes
  return path.replaceAll('\\', '/');
}

/**
 * Keepalives on every session, the values the backup-image rsync path already
 * uses. Without them a command that prints nothing for minutes (`docker pull
 * -q`, `sleep 900`) left the TCP connection idle until a NAT on the way
 * forgot it: the remote command finished, its exit never arrived, and ssh,
 * holding an ESTABLISHED socket with only the kernel's 2-hour keepalive,
 * waited forever (term connect -c to hostinger, 2026-11-20). Traffic every
 * 15 s keeps the mapping alive, and a peer that stops answering ends ssh
 * with 255 after a minute.
 */
export const SSH_KEEPALIVE_OPTIONS = [
  '-o',
  'ServerAliveInterval=15',
  '-o',
  'ServerAliveCountMax=4',
] as const;

/**
 * For a session with the key of an app: ssh offers the key it is given with `-i` and nothing else. Any other key could be one of the
 * machine, and the session a shell of the machine. No ssh config is read, since one can add a key, a certificate, an agent, or a
 * shared connection that another key opened. Nothing of it is missed: host, port and user come from the config of rdc, and rdc has
 * reached the machine at that address by itself before.
 */
export const ONLY_THIS_KEY_OPTIONS = [
  '-F',
  'none',
  '-o',
  'IdentitiesOnly=yes',
  '-o',
  'IdentityAgent=none',
  // Without any IdentityFile ssh takes its own defaults, ~/.ssh/id_*, and a `-i` whose file is gone does not count as one.
  '-o',
  'IdentityFile=none',
] as const;

/** What the ssh config of most systems sends along: without it a terminal has the language of the machine. */
const SEND_LANGUAGE = ['LANG', 'LC_*', 'COLORTERM', 'NO_COLOR'].flatMap((name) => [
  '-o',
  `SendEnv=${name}`,
]);

/**
 * Builds SSH options array for a connection
 *
 * @param options - Connection setup options
 * @returns Array of SSH options (without -o prefix where applicable)
 */
export function buildSSHOptions(options: {
  knownHostsPath: string;
  keyFilePath?: string;
  /** The key's OpenSSH certificate, named with `CertificateFile` beside `-i`. */
  certificateFilePath?: string;
  port?: number;
  strictHostKeyChecking?: boolean;
  sshExecutable?: string;
  /** Force TTY allocation with -tt (default: false) */
  forceTTY?: boolean;
  /** Offer `keyFilePath` and nothing else ({@link ONLY_THIS_KEY_OPTIONS}). */
  onlyThisKey?: boolean;
}): string[] {
  const {
    knownHostsPath,
    keyFilePath,
    certificateFilePath,
    port = 22,
    strictHostKeyChecking = true,
    sshExecutable,
    forceTTY = false,
    onlyThisKey = false,
  } = options;

  // Convert paths for SSH compatibility
  const convertedKnownHostsPath = convertPathForSSH(knownHostsPath, sshExecutable);
  const convertedKeyFilePath = keyFilePath
    ? convertPathForSSH(keyFilePath, sshExecutable)
    : undefined;

  const opts: string[] = [];

  // Force TTY allocation for interactive sessions (like Python CLI's -tt flag)
  if (forceTTY) {
    opts.push('-tt');
  }
  if (onlyThisKey) opts.push(...ONLY_THIS_KEY_OPTIONS, ...SEND_LANGUAGE);

  opts.push(
    '-o',
    `StrictHostKeyChecking=${strictHostKeyChecking ? 'yes' : 'no'}`,
    '-o',
    `UserKnownHostsFile=${convertedKnownHostsPath}`,
    '-p',
    String(port),
    // Security options
    '-o',
    'PasswordAuthentication=no',
    '-o',
    'PubkeyAuthentication=yes',
    '-o',
    'PreferredAuthentications=publickey',
    ...SSH_KEEPALIVE_OPTIONS
  );

  // IdentitiesOnly keeps ssh to the given key: a user's agent full of other keys would otherwise be offered first and can exhaust the server's MaxAuthTries.
  if (convertedKeyFilePath) {
    opts.push('-i', convertedKeyFilePath, '-o', 'IdentitiesOnly=yes');
    // ssh also loads `<key>-cert.pub` on its own; naming it makes the certificate login explicit.
    if (certificateFilePath) {
      opts.push('-o', `CertificateFile=${convertPathForSSH(certificateFilePath, sshExecutable)}`);
    }
  }

  return opts;
}

/**
 * Sets up SSH connection using SSH agent
 *
 * @param sshKey - SSH private key content
 * @param known_hosts - Known hosts entry from vault (REQUIRED)
 * @param target - Host and port ssh dials (the pinned keys are written under it)
 * @param sshExecutable - Optional SSH executable for path conversion
 * @param forceTTY - Force TTY allocation with -tt (default: false)
 * @returns SSH setup result with options and agent info
 */
async function setupSSHAgentConnection(
  sshKey: string,
  certificate: string | undefined,
  known_hosts: string,
  target: KnownHostsTarget,
  sshExecutable?: string,
  forceTTY = false
): Promise<SSHSetupResult> {
  // Security: ALWAYS require host key from service
  if (!known_hosts || known_hosts.trim().length === 0) {
    throw new Error(
      'Security Error: No host key found in vault. ' +
        'The service MUST provide a host key for all SSH connections.'
    );
  }

  // Validate and decode the SSH key
  try {
    decodeSSHKey(sshKey);
  } catch (e) {
    throw new Error(`SSH key validation failed: ${e instanceof Error ? e.message : String(e)}`);
  }

  // Start SSH agent
  const agentResult = await startSSHAgent();

  try {
    // Add key to agent
    await addKeyToAgent(sshKey, agentResult.socketPath, undefined, certificate);

    // Create known hosts file
    const knownHostsPath = await createTempKnownHostsFile(known_hosts, target);

    // Build SSH options (no key file needed, agent will provide it)
    const sshOptions = buildSSHOptions({
      knownHostsPath,
      port: target.port,
      strictHostKeyChecking: true,
      sshExecutable,
      forceTTY,
    });

    return {
      sshOptions,
      knownHostsPath,
      agentPid: agentResult.agentPid,
      agentSocketPath: agentResult.socketPath,
      connectionMethod: 'ssh-agent',
    };
  } catch (error) {
    // Clean up agent if key addition fails
    await stopSSHAgent(agentResult.agentPid);
    throw error;
  }
}

/**
 * Sets up SSH connection using file-based keys
 *
 * @param sshKey - SSH private key content
 * @param known_hosts - Known hosts entry from vault (REQUIRED)
 * @param target - Host and port ssh dials (the pinned keys are written under it)
 * @param sshExecutable - Optional SSH executable for path conversion
 * @param forceTTY - Force TTY allocation with -tt (default: false)
 * @param onlyThisKey - Offer this key and nothing else (default: false)
 * @returns SSH setup result with options and file paths
 */
async function setupSSHConnection(
  sshKey: string,
  certificate: string | undefined,
  known_hosts: string,
  target: KnownHostsTarget,
  sshExecutable?: string,
  forceTTY = false,
  onlyThisKey = false
): Promise<SSHSetupResult> {
  // Security: ALWAYS require host key from service
  if (!known_hosts || known_hosts.trim().length === 0) {
    throw new Error(
      'Security Error: No host key found in vault. ' +
        'The service MUST provide a host key for all SSH connections. ' +
        'Contact your administrator to add the host key to the machine vault.'
    );
  }

  // Validate and decode the SSH key
  try {
    decodeSSHKey(sshKey);
  } catch (e) {
    throw new Error(`SSH key validation failed: ${e instanceof Error ? e.message : String(e)}`);
  }

  // Create temporary files. The certificate is resolved once, here, so the path recorded for cleanup and handoff is the one createTempSSHKeyFile writes, even when the pass was recorded after the connection was constructed.
  const cert = certificate ?? passCertificateFor(sshKey);
  const keyFilePath = await createTempSSHKeyFile(sshKey, cert);
  const certificatePath = cert ? certificatePathFor(keyFilePath) : undefined;
  const knownHostsPath = await createTempKnownHostsFile(known_hosts, target);

  // Build SSH options
  const sshOptions = buildSSHOptions({
    knownHostsPath,
    keyFilePath,
    certificateFilePath: certificatePath,
    port: target.port,
    strictHostKeyChecking: true,
    sshExecutable,
    forceTTY,
    onlyThisKey,
  });

  return {
    sshOptions,
    keyFilePath,
    certificatePath,
    knownHostsPath,
    connectionMethod: 'file-based',
  };
}

/**
 * Cleans up SSH connection resources
 *
 * @param result - SSH setup result to clean up
 */
async function cleanupSSHConnection(result: SSHSetupResult): Promise<void> {
  const cleanupPromises: Promise<void>[] = [];

  if (result.keyFilePath) {
    cleanupPromises.push(removeTempSSHKeyFile(result.keyFilePath));
  }

  if (result.knownHostsPath) {
    cleanupPromises.push(removeTempKnownHostsFile(result.knownHostsPath));
  }

  if (result.agentPid) {
    // Kill SSH agent process
    try {
      process.kill(Number.parseInt(result.agentPid, 10));
    } catch {
      // Ignore errors when killing agent
    }
  }

  await Promise.all(cleanupPromises);
}

/**
 * SSH Connection constructor options
 */
export interface SSHConnectionCtorOptions {
  /** Host the ssh command dials; the pinned keys are written under it for OpenSSH. */
  host: string;
  /** SSH port number (default: 22) */
  port?: number;
  /** Whether to try SSH agent first (default: true) */
  preferAgent?: boolean;
  /** Force TTY allocation with -tt for interactive sessions (default: false) */
  forceTTY?: boolean;
  /** Offer this key and nothing else: for the key of an app (`ConnectionDetails.ownKey`). The key goes to ssh as a file then. */
  onlyThisKey?: boolean;
  /** OpenSSH certificate line for the key (a member pass); looked up by the key when absent. */
  certificate?: string;
}

/**
 * SSH Connection context manager class
 * Provides automatic resource cleanup on exit
 */
export class SSHConnection {
  private readonly sshKey: string;
  private readonly certificate: string | undefined;
  private readonly known_hosts: string;
  private readonly host: string;
  private readonly port: number;
  private readonly preferAgent: boolean;
  private readonly forceTTY: boolean;
  private readonly onlyThisKey: boolean;
  private setupResult: SSHSetupResult | null = null;
  private isSetup = false as boolean;

  /**
   * Creates an SSH connection context
   *
   * @param sshKey - SSH private key content
   * @param known_hosts - Host key from vault (REQUIRED for security)
   * @param options - Connection options (host, port, preferAgent, forceTTY)
   */
  constructor(sshKey: string, known_hosts: string, options: SSHConnectionCtorOptions) {
    if (!known_hosts || known_hosts.trim().length === 0) {
      throw new Error(
        'Security Error: known_hosts is required for SSH connections. ' +
          'The service must provide a host key from the vault.'
      );
    }
    this.sshKey = sshKey;
    this.certificate = options.certificate ?? passCertificateFor(sshKey);
    this.known_hosts = known_hosts;

    this.host = options.host;
    this.port = options.port ?? DEFAULTS.SSH.PORT;
    this.onlyThisKey = options.onlyThisKey ?? false;
    this.preferAgent = !this.onlyThisKey && (options.preferAgent ?? true);
    this.forceTTY = options.forceTTY ?? false;
  }

  /**
   * Sets up the SSH connection
   *
   * If preferAgent is true, attempts to use SSH agent first and falls back
   * to file-based connections if agent setup fails.
   */
  async setup(): Promise<SSHSetupResult> {
    if (this.isSetup && this.setupResult) {
      return this.setupResult;
    }

    // Try SSH agent if preferred
    if (this.preferAgent) {
      try {
        // Check if ssh-agent is available
        const agentAvailable = await isSSHAgentAvailable();
        if (agentAvailable) {
          this.setupResult = await setupSSHAgentConnection(
            this.sshKey,
            this.certificate,
            this.known_hosts,
            { host: this.host, port: this.port },
            undefined, // sshExecutable
            this.forceTTY
          );
          this.isSetup = true;
          return this.setupResult;
        }
      } catch (error) {
        // Log the error prominently (matches Python CLI behavior)
        writeStderr(
          `Warning: SSH agent setup failed, using file-based keys instead.\n` +
            `  Reason: ${error instanceof Error ? error.message : String(error)}\n`
        );
      }
    }

    // Fall back to file-based connections
    this.setupResult = await setupSSHConnection(
      this.sshKey,
      this.certificate,
      this.known_hosts,
      { host: this.host, port: this.port },
      undefined, // sshExecutable
      this.forceTTY,
      this.onlyThisKey
    );
    this.isSetup = true;

    return this.setupResult;
  }

  /**
   * Cleans up SSH resources
   */
  async cleanup(): Promise<void> {
    if (this.setupResult) {
      await cleanupSSHConnection(this.setupResult);
      this.setupResult = null;
      this.isSetup = false;
    }
  }

  /**
   * The resources a handed-off process must remove when it finishes
   * (temp key, known_hosts, agent pid), plus the agent socket it needs in its
   * environment. Non-destructive: nothing is released until `release()`.
   */
  get handoffResources(): {
    keyFilePath?: string;
    certificatePath?: string;
    knownHostsPath?: string;
    agentPid?: string;
    agentSocketPath?: string;
  } {
    const r = this.setupResult;
    return {
      keyFilePath: r?.keyFilePath,
      certificatePath: r?.certificatePath,
      knownHostsPath: r?.knownHostsPath,
      agentPid: r?.agentPid,
      agentSocketPath: r?.agentSocketPath,
    };
  }

  /**
   * Forgets the resources without removing them: ownership moved to another
   * process, so a later `cleanup()` is a no-op.
   */
  release(): void {
    this.setupResult = null;
    this.isSetup = false;
  }

  /**
   * Gets the SSH options for command construction
   */
  get sshOptions(): string[] {
    if (!this.setupResult) {
      throw new Error('SSH connection not set up. Call setup() first.');
    }
    return this.setupResult.sshOptions;
  }

  /**
   * Gets the connection method being used
   */
  get connectionMethod(): ConnectionMethod {
    return this.setupResult?.connectionMethod ?? 'file-based';
  }

  /**
   * Checks if using SSH agent
   */
  get isUsingAgent(): boolean {
    return this.connectionMethod === 'ssh-agent';
  }

  /**
   * Gets the SSH agent socket path if using ssh-agent
   */
  get agentSocketPath(): string | undefined {
    return this.setupResult?.agentSocketPath;
  }

  /**
   * Executes a callback with automatic cleanup
   *
   * @param callback - Function to execute with SSH options
   * @returns Result of the callback
   */
  async withConnection<T>(callback: (sshOptions: string[]) => Promise<T>): Promise<T> {
    try {
      await this.setup();
      return await callback(this.sshOptions);
    } finally {
      await this.cleanup();
    }
  }
}

/**
 * Spawns an SSH process with the given options
 *
 * @param destination - SSH destination (user@host)
 * @param sshOptions - SSH options array
 * @param command - Optional remote command to execute
 * @param options - Spawn options including optional agent socket
 * @returns ChildProcess
 */
export function spawnSSH(
  destination: string,
  sshOptions: string[],
  command?: string,
  options?: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    stdio?: StdioOptions;
    agentSocketPath?: string;
  }
): ChildProcess {
  const args = [...sshOptions, destination];
  if (command) {
    args.push(command);
  }

  // Build environment with agent socket if provided
  let env = options?.env ?? process.env;
  if (options?.agentSocketPath) {
    env = {
      ...env,
      SSH_AUTH_SOCK: options.agentSocketPath,
    };
  }

  return spawn('ssh', args, {
    cwd: options?.cwd,
    env,
    stdio: options?.stdio ?? DEFAULTS.PROCESS.STDIO,
  });
}

/**
 * Tests SSH connectivity to a host
 *
 * @param host - Hostname or IP address
 * @param port - Port number (default: 22)
 * @param timeout - Timeout in milliseconds (default: 5000)
 * @returns Object with success status and optional error message
 */
export async function testSSHConnectivity(
  host: string,
  port = 22,
  timeout = 5000
): Promise<{ success: boolean; error?: string }> {
  const net = await import('node:net');

  return new Promise((resolve) => {
    const socket = new net.Socket();

    const timer = setTimeout(() => {
      socket.destroy();
      resolve({
        success: false,
        error: `Connection to ${host}:${port} timed out after ${timeout}ms`,
      });
    }, timeout);

    socket.on('connect', () => {
      clearTimeout(timer);
      socket.destroy();
      resolve({ success: true });
    });

    socket.on('error', (err) => {
      clearTimeout(timer);
      socket.destroy();
      resolve({ success: false, error: `Connection to ${host}:${port} failed: ${err.message}` });
    });

    socket.connect(port, host);
  });
}
