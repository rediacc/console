/**
 * The executor's host-key rule: a container executor connects only to a machine whose host key is
 * pinned in the config (`knownHosts`).
 *
 * A laptop may still reach a machine with no pinned key (a first `machine setup` records it). An
 * executor may not: it runs against a config the account server delivered, on a network the
 * operator does not watch, so an unpinned connection there cannot tell the machine from an impostor
 * that would then receive the SSH session and everything sent over it. The container executor is
 * recognised by REDIACC_EXECUTOR_ORG_ID, which the proxy sets on every container and nothing else
 * sets (workers/proxy/src/org-executor-support.ts `executorEnv`).
 */
const EXECUTOR_ENV = 'REDIACC_EXECUTOR_ORG_ID';

/** Wire code of the refusal, carried on the error and in its message. */
export const HOST_KEY_UNPINNED_CODE = 'SSH_HOST_KEY_UNPINNED';

/** An executor refused to connect to a machine with no pinned host key. */
export class HostKeyUnpinnedError extends Error {
  readonly code = HOST_KEY_UNPINNED_CODE;
  constructor(host: string, port: number, machineName?: string) {
    const name = machineName?.trim() ? machineName.trim() : '<machine>';
    super(
      `${HOST_KEY_UNPINNED_CODE}: refusing SSH to ${host}:${port} from the executor, because the machine has no pinned host key (knownHosts) and the connection could not tell it from an impostor. ` +
        `Pin it with "rdc machine scan-keys ${name}" on a device that holds this config, then retry.`
    );
    this.name = 'HostKeyUnpinnedError';
  }
}

/** Whether this process is a container executor, which connects only to pinned machines. */
export function requiresPinnedHostKey(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env[EXECUTOR_ENV]?.trim());
}

/** Throw HostKeyUnpinnedError when an executor is about to connect to a machine with no pinned key. */
export function assertHostKeyPinned(
  target: { host: string; port: number; knownHosts?: string; machineName?: string },
  env: NodeJS.ProcessEnv = process.env
): void {
  if (requiresPinnedHostKey(env) && !target.knownHosts?.trim()) {
    throw new HostKeyUnpinnedError(target.host, target.port, target.machineName);
  }
}
