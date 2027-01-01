/** The server of VS Code in the folder of a repository. */
import { t } from '../i18n/index.js';
import { SSHConnection, spawnSSH } from '../remote/ssh/index.js';
import { outputService } from '../services/core/output.js';
import type { ConnectionDetails } from '../services/machine/ssh-connection.js';
import { ENGINE_TOO_OLD, insideCommand } from '../services/repo/repo-inside-command.js';

/** `$1` the shared server, `$2` the repository, `$3` the owner. Runs confined to the repository. */
export const COPY_SERVER = `
set -e
to="$2/.vscode-server"
mkdir -p "$to"
if [ -d "$1" ]; then cp -a "$1/." "$to/"; fi
chown -R "$3" "$to"
`;

/**
 * Prepares a per-repo VS Code server directory on the remote machine.
 * Copies the shared server installation (if available) and sets ownership
 * to the universal user so the sandboxed VS Code server can write to it.
 * The folder is the repository's, so the work is confined to it. VS Code opens without the copy too (it fetches its server), so a failure is a warning.
 */
export async function preparePerRepoVSCodeServer(
  connectionDetails: ConnectionDetails,
  teamKey: string,
  renetPath: string
): Promise<void> {
  const repoPath = `${connectionDetails.datastore}/mounts/${connectionDetails.repositoryGuid}`;
  const sharedServerPath = `${connectionDetails.datastore}/.vscode-server`;
  const sshConn = new SSHConnection(teamKey, connectionDetails.known_hosts, {
    host: connectionDetails.host,
    port: connectionDetails.port,
  });

  try {
    await sshConn.setup();
    const dest = `${connectionDetails.user}@${connectionDetails.host}`;
    const user = connectionDetails.universalUser;
    const cmd = insideCommand(
      renetPath,
      repoPath,
      ['sh', '-c', COPY_SERVER, 'vscode', sharedServerPath, repoPath, `${user}:${user}`],
      [sharedServerPath]
    );

    const child = spawnSSH(dest, sshConn.sshOptions, cmd, {
      env: process.env,
      stdio: 'pipe',
      agentSocketPath: sshConn.agentSocketPath,
    });

    let stderr = '';
    child.stderr?.on('data', (data: Buffer) => {
      stderr += data.toString();
    });
    const code = await new Promise<number | null>((resolve) => {
      child.on('close', (exit) => resolve(exit));
      child.on('error', () => resolve(null));
    });
    if (code === 0) return;
    const reason =
      code === ENGINE_TOO_OLD
        ? t('commands.vscode.connect.engineTooOld')
        : (stderr.trim().split('\n').at(-1) ?? '');
    outputService.warn(t('commands.vscode.connect.serverNotCopied', { reason }));
  } finally {
    await sshConn.cleanup();
  }
}
