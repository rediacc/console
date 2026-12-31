/**
 * Machine bootstrap primitives shared by cloud-machine provisioning and cluster
 * provisioning: wait for SSH, scan host keys, and run `renet setup` over SSH.
 *
 * Lifted out of services/tofu/provision.ts so createCloudMachine (single
 * machine) and createCluster (pool members) share one bootstrap path.
 */

import { setTimeout as sleep } from 'node:timers/promises';
import { NETWORK_DEFAULTS } from '@rediacc/shared/config';
import { ERROR_CODES } from '../../types/errors.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { scanHostKeys } from '../../utils/host-keys.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { configService } from '../config/config-resources.js';
import { programText } from '../core/foreign-text.js';
import { outputService } from '../core/output.js';
import { writeStdout } from '../core/request-context.js';
import { createQuietStderrPump } from '../executor/stderr-pump.js';
import { machineConnections } from '../machine/machine-connection.js';
import { acquireRemoteRenet, readSSHKey } from './renet-execution.js';

// Re-exported so the provisioning call sites (services/tofu/provision.ts, services/cluster/cluster-provision.ts) keep importing it from the bootstrap module they already depend on. The implementation lives in utils/host-keys.ts because the command layer needs it too.
export { scanHostKeys };

/** Poll until SSH is reachable (host keys scannable), or throw after timeout. */
export async function waitForSSH(ip: string, port: number, timeoutMs = 120_000): Promise<void> {
  const start = Date.now();
  const interval = 5_000;
  let lastReason = 'no scan attempted';

  while (Date.now() - start < timeoutMs) {
    // A host key read means sshd is answering; a rejection is the "not up yet" signal and its reason is kept for the final error.
    try {
      await scanHostKeys(ip, port);
      return;
    } catch (error) {
      lastReason = error instanceof Error ? error.message : String(error);
    }
    await sleep(interval);
  }

  throw new Error(
    `SSH not reachable at ${ip}:${port} after ${timeoutMs / 1000}s (last scan: ${lastReason})`
  );
}

/**
 * Bootstrap a machine via SSH: provision the renet binary, then run
 * `renet setup --auto`. The machine must already exist in config.
 */
export async function bootstrapMachine(
  machineName: string,
  options: { debug?: boolean }
): Promise<void> {
  const updatedConfig = await configService.getLocalConfig();
  const machine = updatedConfig.machines[machineName]!;
  const sshPrivateKey =
    updatedConfig.sshPrivateKey ?? (await readSSHKey(updatedConfig.ssh.privateKeyPath));

  const { remotePath: remoteRenetPath } = await acquireRemoteRenet(
    'provision',
    updatedConfig,
    machine,
    sshPrivateKey,
    { debug: options.debug, explicitSetup: true, machineName }
  );

  const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
  let failure: string | undefined;
  let failureExit = 1;

  try {
    const datastorePath = machine.datastore ?? NETWORK_DEFAULTS.DATASTORE_PATH;
    const datastoreSize = updatedConfig.datastoreSize ?? NETWORK_DEFAULTS.DATASTORE_SIZE;
    const cmd = `sudo ${shellQuote(remoteRenetPath)} setup --auto --datastore ${shellQuote(datastorePath)} --datastore-size ${shellQuote(datastoreSize)}`;
    // renet's setup narrates itself at info level, and those lines are 121+ columns. Withhold them and replay only if setup actually failed, so the terminal (and the tutorial recording) shows the steps, not the logrus.
    const stderrPump = createQuietStderrPump({ echoAll: options.debug });
    const clean = programText();
    const exitCode = await lease.sftp.execStreaming(cmd, {
      onStdout: (data) => {
        if (options.debug) writeStdout(clean(data));
      },
      onStderr: (data) => stderrPump.write(String(data)),
    });
    stderrPump.flush(exitCode !== 0);
    if (exitCode !== 0) {
      failure = `Machine setup exited with code ${exitCode}`;
      failureExit = exitCode > 0 ? exitCode : 1;
    }
  } finally {
    lease.release();
  }
  if (failure !== undefined) {
    outputService.warn(failure);
    throw new CliExitError(ERROR_CODES.INFRA_FAILED, failure, { exitCode: failureExit });
  }
}
