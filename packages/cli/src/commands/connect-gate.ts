/**
 * The checks `term connect` and `vscode connect` share, judged by the shell that the session opens.
 */
import { t } from '../i18n/index.js';
import { writeStderr } from '../services/core/request-context.js';
import { assertAgentMachineAccess } from '../utils/agent-guard.js';
import { enforceResolvedTarget } from '../utils/command-policy.js';
import type { ConnectTarget } from '../utils/repo-target.js';

/** True for a repository whose session is a shell of the machine: one in a cluster, where only kubectl is set to it. */
function isOnMachineShell(target: ConnectTarget): boolean {
  return target.kind === 'repo' && target.kubeCluster !== undefined;
}

/**
 * Judges a session before it opens. A repository is judged as one, and a session that is a shell of the machine as a machine as well.
 */
export async function enforceConnectTarget(command: string, target: ConnectTarget): Promise<void> {
  if (target.kind === 'repo') await enforceResolvedTarget(command, { ref: target.repoKey });
  if (target.kind !== 'repo' || isOnMachineShell(target)) {
    await assertAgentMachineAccess(target.machineName);
  }
}

/** Says of a session under the name of a repository in a cluster what it is, when it opens. */
export function sayMachineShell(target: ConnectTarget): void {
  if (target.kind !== 'repo' || !isOnMachineShell(target)) return;
  const text = t('commands.term.clusterSession', {
    machine: target.machineName,
    repository: target.repoKey,
  });
  writeStderr(`${text}\n`);
}
