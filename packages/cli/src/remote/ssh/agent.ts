import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { debugLog } from '../../utils/debug.js';
import { commandExists, getPlatform } from '../utils/platform.js';
import { decodeSSHKey } from '../utils/sshKeyText.js';
import { passCertificateFor } from '../utils/sshPassCertificates.js';

/**
 * Default timeout for SSH agent operations in milliseconds (10 seconds)
 * Matches Python CLI behavior
 */
const SSH_AGENT_TIMEOUT_MS = 10000;

/**
 * Why rdc never uses an ssh-agent on win32. The Win32-OpenSSH agent service persists every added key
 * DPAPI-encrypted under HKCU\Software\OpenSSH\Agent\Keys, and the key survives a service stop, Disabled
 * and a reboot (measured on a Windows 11 VM), so each team and repo key rdc added would stay in the user's
 * agent for good; `ssh-agent -s` does not run there either. Win32 passes the key file to ssh with -i and
 * IdentitiesOnly instead, which every caller supports.
 */
const WINDOWS_AGENT_REFUSAL =
  'rdc does not use the Windows ssh-agent service: it keeps every added key in the registry';

/**
 * SSH agent result containing socket path and agent PID.
 */
export interface SSHAgentResult {
  socketPath: string;
  agentPid: string;
}

/**
 * Starts an SSH agent process
 *
 * @param timeoutMs - Timeout in milliseconds (default: 10000)
 * @returns Promise resolving to agent socket path and PID
 * @throws Error if SSH agent cannot be started or times out
 */
export function startSSHAgent(timeoutMs = SSH_AGENT_TIMEOUT_MS): Promise<SSHAgentResult> {
  if (getPlatform() === 'windows') {
    return Promise.reject(new Error(WINDOWS_AGENT_REFUSAL));
  }

  return new Promise((resolve, reject) => {
    let timedOut = false;

    // Set up timeout
    const timeoutId = setTimeout(() => {
      timedOut = true;
      agent.kill();
      reject(
        new Error(
          `ssh-agent startup timed out after ${timeoutMs / 1000}s. ` +
            `This may indicate system resource constraints or a hung ssh-agent process.`
        )
      );
    }, timeoutMs);

    // Start ssh-agent and capture its output
    const agent = spawn('ssh-agent', ['-s'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });

    let stdout = '';
    let stderr = '';

    agent.stdout.on('data', (data: Buffer) => {
      stdout += data.toString();
    });

    agent.stderr.on('data', (data: Buffer) => {
      stderr += data.toString();
    });

    agent.on('close', (code) => {
      clearTimeout(timeoutId);
      if (timedOut) return;

      if (code !== 0) {
        reject(new Error(`ssh-agent exited with code ${code}: ${stderr}`));
        return;
      }

      // Parse SSH_AUTH_SOCK and SSH_AGENT_PID from output
      // Output format: SSH_AUTH_SOCK=/tmp/ssh-xxx/agent.123; export SSH_AUTH_SOCK;
      const sockMatch = /SSH_AUTH_SOCK=([^;]+)/.exec(stdout);
      const pidMatch = /SSH_AGENT_PID=(\d+)/.exec(stdout);

      if (!sockMatch || !pidMatch) {
        reject(new Error(`Failed to parse ssh-agent output: ${stdout}`));
        return;
      }

      resolve({
        socketPath: sockMatch[1],
        agentPid: pidMatch[1],
      });
    });

    agent.on('error', (err) => {
      clearTimeout(timeoutId);
      if (timedOut) return;
      reject(new Error(`Failed to start ssh-agent: ${err.message}`));
    });
  });
}

/**
 * Adds an SSH private key to the running agent
 *
 * @param privateKey - SSH private key content
 * @param socketPath - Path to the SSH agent socket
 * @param timeoutMs - Timeout in milliseconds (default: 10000)
 * @param certificate - OpenSSH certificate line for the key (a member pass); ssh-add loads it from
 *   `<key>-cert.pub` and the agent then offers key and certificate. Looked up by the key when omitted.
 * @throws Error if key cannot be added or times out
 */
export async function addKeyToAgent(
  privateKey: string,
  socketPath: string,
  timeoutMs = SSH_AGENT_TIMEOUT_MS,
  certificate: string | undefined = passCertificateFor(privateKey)
): Promise<void> {
  if (getPlatform() === 'windows') {
    throw new Error(WINDOWS_AGENT_REFUSAL);
  }

  // Create a temporary file for the key
  const tempDir = join(tmpdir(), 'rediacc-ssh');
  if (!existsSync(tempDir)) {
    mkdirSync(tempDir, { recursive: true, mode: 0o700 });
  }

  const tempKeyPath = join(
    tempDir,
    `key-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`
  );

  // ssh-add uses libcrypto's stricter PEM parser, CRLF line endings or a missing trailing newline cause "error in libcrypto" even on keys that `ssh -i` accepts. Normalize before writing.
  const normalizedKey = decodeSSHKey(privateKey);
  const tempCertPath = `${tempKeyPath}-cert.pub`;

  try {
    // Write the key to temp file with proper permissions
    writeFileSync(tempKeyPath, normalizedKey, { mode: 0o600 });
    if (certificate) writeFileSync(tempCertPath, `${certificate.trim()}\n`, { mode: 0o600 });

    await new Promise<void>((resolve, reject) => {
      let timedOut = false;

      // Set up timeout
      const timeoutId = setTimeout(() => {
        timedOut = true;
        sshAdd.kill();
        reject(
          new Error(
            `ssh-add timed out after ${timeoutMs / 1000}s. ` +
              `The SSH key may be invalid or require a passphrase.`
          )
        );
      }, timeoutMs);

      // Use ssh-add with the agent socket
      const sshAdd = spawn('ssh-add', [tempKeyPath], {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          SSH_AUTH_SOCK: socketPath,
        },
      });

      let stderr = '';
      sshAdd.stderr.on('data', (data: Buffer) => {
        stderr += data.toString();
      });

      sshAdd.on('close', (code) => {
        clearTimeout(timeoutId);
        if (timedOut) return;

        if (code === 0) {
          resolve();
        } else {
          reject(new Error(`ssh-add failed with code ${code}: ${stderr}`));
        }
      });

      sshAdd.on('error', (err) => {
        clearTimeout(timeoutId);
        if (timedOut) return;
        reject(new Error(`Failed to run ssh-add: ${err.message}`));
      });
    });
  } finally {
    // Always clean up the temp key file and its certificate
    for (const path of [tempKeyPath, tempCertPath]) {
      try {
        unlinkSync(path);
      } catch {
        // Ignore cleanup errors (no certificate was written for a plain key)
      }
    }
  }
}

/**
 * Stops an SSH agent process by killing it
 *
 * @param agentPid - PID of the SSH agent process to kill
 * @param gracePeriodMs - Grace period in milliseconds before forceful kill (default: 1000)
 */
export async function stopSSHAgent(agentPid: string, gracePeriodMs = 1000): Promise<void> {
  const pid = Number.parseInt(agentPid, 10);
  // kill(0, ...) and kill(-n, ...) signal a whole process group, never one agent.
  if (!Number.isInteger(pid) || pid <= 0) {
    return;
  }

  try {
    // Try graceful kill first
    process.kill(pid, 'SIGTERM');

    // Wait for grace period
    await new Promise((resolve) => setTimeout(resolve, gracePeriodMs));

    // Check if still running and force kill
    try {
      process.kill(pid, 0); // Check if process exists
      process.kill(pid, 'SIGKILL'); // Force kill
    } catch {
      // Process already dead
    }
  } catch {
    // Process may already be dead
  }
}

/**
 * Checks if ssh-agent is available on the system
 *
 * @returns True if ssh-agent is available
 */
export function isSSHAgentAvailable(): Promise<boolean> {
  if (getPlatform() === 'windows') {
    debugLog('win32: file-based keys, since the ssh-agent service would persist them');
    return Promise.resolve(false);
  }
  return commandExists('ssh-agent');
}
