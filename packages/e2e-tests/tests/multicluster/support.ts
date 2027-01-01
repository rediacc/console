import { readFileSync } from 'node:fs';
import { CliRunner } from '../../src/utils/CliRunner';

/**
 * Shared harness of the local-only multi-cluster suite (agent/plans/PLAN-multicluster-local-suite.md).
 *
 * Three KVM clusters, two sites (D1): `mc-a` (site A, `renet13`) holds the parent, `mc-d` shares A's
 * network at `--net-offset 40` as the fork destination, and `mc-b` (site B, `renet14`) is a second
 * independent Ceph. Every member is named `<cluster>-<pool>-<index>` (resolveK8sMembers), so the
 * control machine of a cluster is `<cluster>-srv-1`.
 *
 * Argv marked TRANSCRIPT-CONFIRM is the best-derived form from the CLI source and is confirmed on the
 * first live run (box M6); the assertion SHAPE is final.
 */

export const SITE_A = 'mc-a';
export const FORK_DEST = 'mc-d';
export const SITE_B = 'mc-b';
export const ALL_CLUSTERS = [SITE_A, FORK_DEST, SITE_B] as const;
export type ClusterName = (typeof ALL_CLUSTERS)[number];

/** Own config namespace: no other suite's `e2e-cli` or `e2e-cluster` file is touched. */
export const CONFIG_NAME = 'e2e-multicluster';

/** Cluster verbs are gate class D; the operator exports the same list in the launching shell (the plan's M6 command). */
export const CLUSTER_OPS_ENV = `${SITE_A},${FORK_DEST},${SITE_B}`;

/** VM RAM, MiB: CI's proven Ceph sizing and the k8s node size (D1). */
export const VM_RAM_WORKER = '3072';
export const VM_RAM_CEPH = '2560';

/** Steady memory of each site in MiB (D1): control 1 GiB, two Ceph VMs, one k8s-server, one k8s-agent. */
export const SITE_MIB = { [SITE_A]: 12 * 1024, [FORK_DEST]: 4 * 1024, [SITE_B]: 12 * 1024 };

/** A phase never starts when it would leave under this much available (D2). */
export const FLOOR_MIB = 3 * 1024;

export const CTRL = (cluster: string): string => `${cluster}-srv-1`;
export const CONTROL_DS = (cluster: string): string => `ds-control-${cluster}`;
export const DS_MOUNT = (datastore: string): string => `/mnt/rediacc-ds/${datastore}`;
export const K3S = '/usr/local/bin/rediacc-k3s';

/** Phase F holds A plus D; phase X holds A plus B, D destroyed first unless MULTICLUSTER_CONCURRENT=1 (D2). */
export function phaseNeedMiB(phase: 'F' | 'X', concurrent: boolean): number {
  if (phase === 'F') return SITE_MIB[SITE_A] + SITE_MIB[FORK_DEST];
  return SITE_MIB[SITE_A] + SITE_MIB[SITE_B] + (concurrent ? SITE_MIB[FORK_DEST] : 0);
}

/** `MemAvailable` of a /proc/meminfo text in MiB, or undefined when the line is absent. */
export function memAvailableMiB(meminfo: string): number | undefined {
  const m = /^MemAvailable:\s+(\d+)\s+kB/m.exec(meminfo);
  return m ? Math.floor(Number(m[1]) / 1024) : undefined;
}

/** The refusal a phase gets when it would leave under FLOOR_MIB, naming the figures; '' when it fits. Fail closed: no reading refuses. */
export function memoryRefusal(
  phase: 'F' | 'X',
  availableMiB: number | undefined,
  concurrent = false
): string {
  const need = phaseNeedMiB(phase, concurrent);
  if (availableMiB === undefined) {
    return `phase ${phase} needs about ${need} MiB and /proc/meminfo has no MemAvailable line, so the headroom is unknown`;
  }
  const left = availableMiB - need;
  if (left >= FLOOR_MIB) return '';
  return (
    `phase ${phase} needs about ${need} MiB and ${availableMiB} MiB is available, which would leave ` +
    `${left} MiB (floor ${FLOOR_MIB} MiB); wait for headroom or stop the host's other load yourself, ` +
    `never another session's VMs`
  );
}

export function readMemAvailableMiB(): number | undefined {
  return memAvailableMiB(readFileSync('/proc/meminfo', 'utf8'));
}

export function concurrentMode(): boolean {
  return process.env.MULTICLUSTER_CONCURRENT === '1';
}

/** The runner every test file shares: its own config namespace, cluster ops unlocked, tables not JSON, no colour. */
export function makeRunner(): CliRunner {
  return CliRunner.create({
    configName: CONFIG_NAME,
    env: {
      REDIACC_ALLOW_CLUSTER_OPS: CLUSTER_OPS_ENV,
      VM_RAM_WORKER,
      VM_RAM_CEPH,
      NO_COLOR: '1',
    },
  });
}

/** `rdc cluster create` argv of one site: the declaration flags plus the topology of D1. */
export function createArgv(cluster: ClusterName): string[] {
  const net =
    cluster === SITE_B
      ? ['--net-name', 'renet14', '--net-base', '192.168.114']
      : ['--net-name', 'renet13', '--net-base', '192.168.113'];
  const fork = cluster === FORK_DEST ? ['--net-offset', '40', '--control-id', '41'] : [];
  const pools =
    cluster === FORK_DEST
      ? ['srv:k8s-server:1']
      : ['ceph:ceph:2', 'srv:k8s-server:1', 'agt:k8s-agent:1'];
  return [
    'cluster',
    'create',
    cluster,
    '--provider',
    'kvm',
    ...net,
    ...fork,
    ...pools.flatMap((p) => ['--pool', p]),
  ];
}

export interface Shell {
  code: number;
  out: string;
}

/** Run `cmd` on a cluster machine through `rdc term <machine> -c` (TRANSCRIPT-CONFIRM). */
export async function sh(runner: CliRunner, machine: string, cmd: string): Promise<Shell> {
  const r = await runner.run(['term', machine, '-c', cmd]);
  return { code: r.code, out: `${r.stdout}${r.stderr}` };
}

/** Run `cmd` on a cluster machine with `input` on its stdin (`rdc term` hands its stdin to the remote command). */
export async function shWithInput(
  runner: CliRunner,
  machine: string,
  cmd: string,
  input: string
): Promise<Shell> {
  const r = await runner.runWithInput(['term', machine, '-c', cmd], input);
  return { code: r.code, out: `${r.stdout}${r.stderr}` };
}

/**
 * The `/api` probe of `server` with a base64 client certificate and key (review 86ea3e64.1): the command
 * names neither, so the key never sits in the local or the remote argv; both arrive on stdin, one line
 * each, and land in a 0700 temporary directory through shell builtins (`read`, `printf`).
 */
export function apiProbe(
  server: string,
  cred: { cert: string; key: string }
): { cmd: string; input: string } {
  const cmd =
    `umask 077; d=$(mktemp -d) && IFS= read -r c && IFS= read -r k && ` +
    `printf %s "$c" | base64 -d > "$d/c.crt" && printf %s "$k" | base64 -d > "$d/c.key" && ` +
    `curl -sk -o /dev/null -w '%{http_code}' --cert "$d/c.crt" --key "$d/c.key" '${server}/api'; rm -rf "$d"`;
  return { cmd, input: `${cred.cert}\n${cred.key}\n` };
}

/** `kubectl` of the cluster's own k3s against the kubeconfig inside its control datastore (or a fork's). */
export function kubectlCmd(datastore: string, args: string): string {
  return `sudo ${K3S} kubectl --kubeconfig ${DS_MOUNT(datastore)}/.rediacc/k3s/kubeconfig.yaml ${args}`;
}

/** The records `rdc datastore list <place>` prints, one object per datastore (the CLI answers JSON with `-o json`). */
export interface DatastoreRow {
  name: string;
  cluster?: string;
  attachedTo?: string;
  writes?: string;
}

export async function datastores(runner: CliRunner, place?: string): Promise<DatastoreRow[]> {
  const { result, json } = await runner.runJson<DatastoreRow[]>([
    'datastore',
    'list',
    ...(place ? [place] : []),
  ]);
  if (result.code !== 0 || !Array.isArray(json)) {
    throw new Error(
      `datastore list ${place ?? ''} exited ${result.code}: ${result.stderr.slice(-400)}`
    );
  }
  return json;
}

export const sleep = (ms: number): Promise<void> => new Promise((res) => setTimeout(res, ms));

/** Poll `fn` until it is true; false after `timeoutMs`. */
export async function poll(fn: () => Promise<boolean>, timeoutMs = 240_000, stepMs = 5_000) {
  const attempts = Math.max(1, Math.ceil(timeoutMs / stepMs));
  for (let i = 0; i < attempts; i++) {
    if (await fn()) return true;
    await sleep(stepMs);
  }
  return fn();
}

/**
 * The largest gap in seconds between consecutive timestamps (one per line) of a readyz log; 0 for fewer than two
 * stamps, the window's bounds counting as stamps.
 * With `window`, its start and end bound the samples (review 86ea3e64.3): an outage that began before the first
 * sample or ran past the last one counts up to the window's edge, where without it the gap was invisible. With no
 * samples at all, both bounds give end minus start.
 */
export function maxGapSeconds(log: string, window?: { start?: number; end?: number }): number {
  const stamps = log
    .split('\n')
    .map((l) => Number(l.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (window?.start !== undefined && Number.isFinite(window.start)) stamps.unshift(window.start);
  if (window?.end !== undefined && Number.isFinite(window.end)) stamps.push(window.end);
  let gap = 0;
  for (let i = 1; i < stamps.length; i++) gap = Math.max(gap, stamps[i] - stamps[i - 1]);
  return gap;
}

/** The seconds of a `<MARK> <epoch>` line the readyz window prints, or undefined when it printed none. */
export function windowStamp(text: string, mark: 'START' | 'END'): number | undefined {
  const m = new RegExp(`^${mark} (\\d+(?:\\.\\d+)?)\\s*$`, 'm').exec(text);
  return m ? Number(m[1]) : undefined;
}

/** The seconds of the verb's `Cutover downtime: <n>s.` line, or undefined when it printed none. */
export function cutoverDowntimeSeconds(text: string): number | undefined {
  const m = /Cutover downtime:\s+([\d.]+)s/.exec(text.replaceAll(/\s+/g, ' '));
  return m ? Number(m[1]) : undefined;
}

/** Both channels, whitespace-collapsed, for fragment matches that must not depend on where a wrap fell. */
export const bothChannels = (r: { stdout: string; stderr: string }): string =>
  `${r.stdout}${r.stderr}`.replaceAll(/\s+/g, ' ');

/** The clusters this config declares, by name. */
export async function declaredClusters(runner: CliRunner): Promise<Set<string>> {
  const { json } = await runner.runJson<{ name: string }[]>(['cluster', 'status']);
  return new Set((Array.isArray(json) ? json : []).map((c) => c.name));
}

/**
 * The clusters the global teardown destroys, from `cluster status`'s exit code and JSON. A status that
 * failed or answered no array falls back to every `mc-*` name the suite declares, with a warning that
 * names the failure, so a red run still tears down (review 86ea3e64.2).
 */
export function teardownTargets(
  code: number,
  json: unknown,
  stderr: string
): { targets: ClusterName[]; warning: string } {
  if (code === 0 && Array.isArray(json)) {
    const declared = new Set(json.map((c: unknown) => (c as { name?: unknown } | null)?.name));
    return { targets: ALL_CLUSTERS.filter((c) => declared.has(c)), warning: '' };
  }
  return {
    targets: [...ALL_CLUSTERS],
    warning:
      `cluster status exited ${code}${Array.isArray(json) ? '' : ' with no JSON list'}: ${stderr.slice(-400)}; ` +
      `destroying every declared name (${ALL_CLUSTERS.join(', ')})`,
  };
}

/** Create `cluster` unless it is already declared (a rerun under KEEP_CLUSTER=1 finds it again). Throws with the stderr tail on a non-zero exit. */
export async function ensureCluster(runner: CliRunner, cluster: ClusterName): Promise<boolean> {
  if ((await declaredClusters(runner)).has(cluster)) return false;
  const res = await runner.run(createArgv(cluster));
  if (res.code !== 0) {
    throw new Error(`cluster create ${cluster} exited ${res.code}: ${res.stderr.slice(-800)}`);
  }
  return true;
}

/** Destroy `cluster` when it is declared; the next phase's memory depends on it. */
export async function destroyCluster(runner: CliRunner, cluster: ClusterName): Promise<void> {
  if (!(await declaredClusters(runner)).has(cluster)) return;
  const res = await runner.run(['cluster', 'destroy', cluster, '--force']);
  if (res.code !== 0) {
    throw new Error(`cluster destroy ${cluster} exited ${res.code}: ${res.stderr.slice(-800)}`);
  }
}
