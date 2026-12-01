/**
 * The production `ContainerRuntime`: the repository's own Docker daemon, reached through renet's
 * read functions `container_list` and `container_inspect` and the engine-built probe commands through
 * `container_exec` (each runs `docker -H unix:///var/run/rediacc/docker-<networkId>.sock ...` on the
 * repository's machine). Loaded only by `rdc advisory check`, the one advisory verb that reaches a
 * machine.
 */

import { recordedDatastoreMount } from '../../utils/repo-executor.js';
import { resolveRepoRef } from '../../utils/repo-target.js';
import { ensureRepositoryNetworkId } from '../config/network-id-discovery.js';
import { getExecutor } from '../executor/executor-factory.js';
import type { ExecuteOptions } from '../executor/types.js';
import type {
  ContainerDetails,
  ContainerRuntime,
  ContainerSummary,
  PublishedPort,
} from './probe-engine.js';

/** One container row of a `docker ps --format json` line, or null when the line is not one. */
function containerRow(line: string): ContainerSummary | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('{')) return null;
  let entry: { Names?: unknown; Image?: unknown };
  try {
    entry = JSON.parse(trimmed) as typeof entry;
  } catch {
    return null;
  }
  if (typeof entry.Names !== 'string') return null;
  const name = entry.Names.split(',')[0]?.trim();
  if (!name) return null;
  return { name, image: typeof entry.Image === 'string' ? entry.Image : '' };
}

/** Container rows of `docker ps --format json` output (one JSON object per line). */
export function parseContainerList(stdout: string): ContainerSummary[] {
  return stdout.split('\n').flatMap((line) => containerRow(line) ?? []);
}

type PortBindings = Record<string, { HostIp?: string; HostPort?: string }[] | null>;

interface InspectRecord {
  Config?: { Image?: string; Env?: string[] | null; Labels?: Record<string, string> | null };
  NetworkSettings?: { Ports?: PortBindings | null };
}

/** The first record of a `docker inspect` JSON array, or undefined when none parses. */
function firstRecord(stdout: string): InspectRecord | undefined {
  const start = stdout.indexOf('[');
  const end = stdout.lastIndexOf(']');
  if (start === -1 || end <= start) return undefined;
  try {
    return (JSON.parse(stdout.slice(start, end + 1)) as InspectRecord[])[0];
  } catch {
    return undefined;
  }
}

function publishedPorts(bindings: PortBindings): PublishedPort[] {
  return Object.entries(bindings).flatMap(([key, list]) =>
    (list ?? []).map((b) => ({
      containerPort: Number.parseInt(key, 10),
      hostIp: b.HostIp ?? '',
      hostPort: b.HostPort ?? '',
    }))
  );
}

/** The first record of `docker inspect` output, or null when none parses. */
export function parseInspect(stdout: string): ContainerDetails | null {
  const record = firstRecord(stdout);
  if (!record) return null;
  return {
    image: record.Config?.Image ?? '',
    env: record.Config?.Env ?? [],
    labels: record.Config?.Labels ?? {},
    ports: publishedPorts(record.NetworkSettings?.Ports ?? {}),
  };
}

/** The runtime of one repository ref. */
export async function repoRuntime(
  ref: string
): Promise<{ repo: string; runtime: ContainerRuntime }> {
  const { repoKey, machineName, kubeCluster } = await resolveRepoRef(ref, { readOnly: true });
  await ensureRepositoryNetworkId(repoKey);
  const datastore = await recordedDatastoreMount(repoKey);
  const call = (functionName: string, params: Record<string, unknown>): ExecuteOptions => ({
    functionName,
    machineName,
    datastore,
    params: { repository: repoKey, ...params },
    captureOutput: true,
    ...(kubeCluster !== undefined && { kubeCluster }),
  });
  const runtime: ContainerRuntime = {
    async listContainers() {
      const result = await getExecutor().execute(call('container_list', {}));
      if (!result.success) {
        throw new Error(result.error ?? `container_list failed on ${machineName}`);
      }
      return parseContainerList(result.stdout ?? '');
    },
    async inspect(container) {
      const result = await getExecutor().execute(call('container_inspect', { container }));
      return result.success ? parseInspect(result.stdout ?? '') : null;
    },
    async exec(container, command) {
      const result = await getExecutor().execute(call('container_exec', { container, command }));
      return {
        ok: result.success,
        exitCode: result.exitCode,
        output: `${result.stdout ?? ''}\n${result.stderr ?? ''}`,
      };
    },
  };
  return { repo: repoKey, runtime };
}
