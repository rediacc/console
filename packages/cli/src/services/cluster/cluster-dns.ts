/** The public DNS records of a cluster: published from its control node at creation, removed at teardown. */

import { t } from '../../i18n/index.js';
import type { ClusterConfig } from '../../types/index.js';
import { resolveControlNode } from '../config/config-cluster-ops.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import {
  ensureClusterDnsRecords,
  pushInfraConfig,
  removeClusterDnsRecords,
} from '../provision/infra-provision.js';
import { infraPushFailed } from '../provision/infra-push-failed.js';
import { isKvmProvider } from '../tofu/provider-resolver.js';

/** Base domain from a non-cluster-member machine, for public DNS inheritance. */
async function findSiblingBaseDomain(excludeControlNode: string): Promise<string | undefined> {
  const machines = await configService.listMachines();
  for (const m of machines) {
    if (m.name !== excludeControlNode && m.config.infra?.baseDomain) {
      return m.config.infra.baseDomain;
    }
  }
  return undefined;
}

/**
 * Push infra to the control node and publish the cluster's wildcard DNS
 * (`*.{cluster}.{controlNode}.{base}`) so k8s-repo URLs resolve. Best-effort and
 * cloud-only: KVM control nodes sit on a private LAN with no public DNS. The
 * DNS calls are the wave-4 seam (ensureClusterDnsRecords).
 */
export async function configureControlNodeDns(
  clusterName: string,
  cluster: ClusterConfig,
  options: { baseDomain?: string; debug?: boolean }
): Promise<void> {
  if (isKvmProvider(cluster.provider)) return;
  try {
    const controlNode = await resolveControlNode(clusterName);
    const machine = await configService.getLocalMachine(controlNode);
    const baseDomain = options.baseDomain ?? (await findSiblingBaseDomain(controlNode));
    if (!baseDomain) {
      outputService.info(
        `Cluster "${clusterName}": no base domain available; skipping public DNS. Set infra on a machine or pass --base-domain to publish cluster URLs.`
      );
      return;
    }
    await configService.setMachineInfra(controlNode, { baseDomain, publicIPv4: machine.ip });
    try {
      await pushInfraConfig(controlNode, { debug: options.debug, onRefusal: 'warn' });
    } catch (error) {
      // The records below are written by no other command, and the push can be repeated.
      outputService.warn(infraPushFailed(controlNode, error));
    }
    const local = await configService.getLocalConfig();
    const updated = await configService.getLocalMachine(controlNode);
    await ensureClusterDnsRecords(controlNode, clusterName, updated.infra ?? { baseDomain }, {
      cfDnsApiToken: local.cfDnsApiToken,
    });
  } catch (error) {
    outputService.warn(
      `Cluster "${clusterName}" DNS/infra setup skipped: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

/** Remove the cluster's public DNS during teardown (best-effort, cloud-only). */
export async function removeControlNodeDns(
  clusterName: string,
  cluster: ClusterConfig
): Promise<void> {
  if (isKvmProvider(cluster.provider)) return;
  try {
    const controlNode = await resolveControlNode(clusterName);
    const machine = await configService.getLocalMachine(controlNode);
    if (!machine.infra) return;
    const local = await configService.getLocalConfig();
    await removeClusterDnsRecords(controlNode, clusterName, machine.infra, {
      cfDnsApiToken: local.cfDnsApiToken,
    });
  } catch (error) {
    // Best-effort, and said: the records may still be there.
    const message = error instanceof Error ? error.message : String(error);
    outputService.warn(t('commands.machine.deprovision.dnsCleanupFailed', { message }));
  }
}
