/**
 * The DNS records with a public address that is taken out of the infra settings of a machine.
 *
 * Looked at are the names that rdc writes itself for the machine and for what this config has on it, and of those only the records of
 * the right type with exactly that address. Every other record is left, and is no fault.
 */

import { isIPv6 } from 'node:net';
import { t } from '../../i18n/index.js';
import type { InfraConfig, RdcConfig } from '../../types/index.js';
import {
  listClustersFromConfig,
  resolveControlNodeFromConfig,
} from '../config/config-cluster-logic.js';
import { configService } from '../config/config-resources.js';
import { outputService } from '../core/output.js';
import { machineOf } from '../repo/machine-of.js';
import { CloudflareDnsClient } from './cloudflare-dns.js';
import { clusterDnsNames, machineDnsNames, repoDnsName } from './dns-names.js';

export interface TakenAddress {
  type: 'A' | 'AAAA';
  content: string;
}

/** The addresses that go. A change to another address takes nothing away: the next push writes it into the same records. */
export function addressesTaken(before: InfraConfig, change: Partial<InfraConfig>): TakenAddress[] {
  const taken: TakenAddress[] = [];
  const isGone = (key: 'publicIPv4' | 'publicIPv6') => key in change && change[key] === undefined;
  if (before.publicIPv4 && isGone('publicIPv4')) {
    taken.push({ type: 'A', content: before.publicIPv4 });
  }
  if (before.publicIPv6 && isGone('publicIPv6')) {
    taken.push({ type: 'AAAA', content: before.publicIPv6 });
  }
  return taken;
}

interface FoundRecord extends TakenAddress {
  id: string;
  name: string;
}

export interface TakenRecords {
  /** Nothing public to look for: the machine has no domain, or one that is only local. */
  isPublic: boolean;
  found: FoundRecord[];
  /** Why nobody could look, and the names that can still have the address then. */
  unread?: { reason: string; names: string[] };
  /** Deletes the found records one after the other and says what became of each. */
  remove: () => Promise<void>;
}

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** One IPv6 address can be written in several ways. */
function oneSpelling(address: string): string {
  if (!isIPv6(address) || address.includes('%')) return address;
  return new URL(`http://[${address}]`).hostname;
}

const hasAddress = (content: string, { content: taken }: TakenAddress): boolean =>
  oneSpelling(content) === oneSpelling(taken);

function isControlNode(config: RdcConfig | null, cluster: string, machine: string): boolean {
  try {
    return resolveControlNodeFromConfig(config, cluster) === machine;
  } catch {
    // A cluster without a control node has never got a record.
    return false;
  }
}

/** Every name that rdc writes for the machine: its own, and those of the apps and clusters that this config has on it. */
async function namesOf(machine: string, baseDomain: string): Promise<string[]> {
  const names = machineDnsNames(machine, baseDomain);
  for (const { name, config } of await configService.listRepositories()) {
    if ((await machineOf(config.placement)) === machine) {
      names.push(repoDnsName(machine, name, baseDomain));
    }
  }
  const config = await configService.getCurrent();
  for (const { name } of listClustersFromConfig(config)) {
    if (isControlNode(config, name, machine)) {
      names.push(...clusterDnsNames(machine, name, baseDomain));
    }
  }
  return [...new Set(names)];
}

async function recordsWith(
  client: CloudflareDnsClient,
  zoneId: string,
  name: string,
  taken: TakenAddress
): Promise<FoundRecord[]> {
  const records = await client.listRecords(zoneId, taken.type, name);
  return records
    .filter((record) => record.type === taken.type && record.name === name)
    .filter((record) => hasAddress(record.content, taken))
    .map(({ id }) => ({ ...taken, id, name }));
}

/** Read again right before the delete: a record that has another address by now belongs to whoever changed it. */
async function removeRecord(
  client: CloudflareDnsClient,
  zoneId: string,
  record: FoundRecord
): Promise<void> {
  const { id, type, name } = record;
  try {
    const now = await recordsWith(client, zoneId, name, record);
    if (!now.some((one) => one.id === id)) {
      outputService.info(t('commands.machine.infra.set.recordChanged', { type, name }));
      return;
    }
    await client.deleteRecord(zoneId, id);
    outputService.info(t('commands.machine.deprovision.dnsDeleted', { type, name }));
  } catch (error) {
    const message = messageOf(error);
    outputService.warn(t('commands.machine.deprovision.dnsNotDeleted', { type, name, message }));
  }
}

/** Only reads. Nothing is deleted before the caller asks for it. */
export async function recordsOfTaken(
  machine: string,
  { baseDomain }: InfraConfig,
  taken: readonly TakenAddress[]
): Promise<TakenRecords> {
  const nothing = { found: [], remove: () => Promise.resolve() };
  if (!baseDomain || baseDomain.endsWith('.local')) return { ...nothing, isPublic: false };

  const names = await namesOf(machine, baseDomain);
  const unread = (reason: string): TakenRecords => ({
    ...nothing,
    isPublic: true,
    unread: { reason, names },
  });
  const { cfDnsApiToken } = await configService.getLocalConfig();
  if (!cfDnsApiToken) return unread(t('commands.machine.infra.set.noToken'));

  const client = new CloudflareDnsClient(cfDnsApiToken);
  try {
    const zoneId = await client.getZoneId(baseDomain);
    const found: FoundRecord[] = [];
    for (const name of names) {
      for (const one of taken) found.push(...(await recordsWith(client, zoneId, name, one)));
    }
    const remove = async () => {
      for (const record of found) await removeRecord(client, zoneId, record);
    };
    return { isPublic: true, found, remove };
  } catch (error) {
    return unread(messageOf(error));
  }
}
