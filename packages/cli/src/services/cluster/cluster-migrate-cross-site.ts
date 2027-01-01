/**
 * Cross-site cluster migrate (docs/design/03-fork-attach-snapshots.md section 4, PLAN-cluster-crosssite-transport D3).
 * Every Ceph datastore of the cluster crosses as a host-relayed rbd stream (`renet datastore send | receive`):
 * a hot full copy and iterated diffs while the source serves, adopt and verify on site B, then the downtime window
 * (down, final diff, attach, identity rewrite, agent re-join, health gate). The source datastores are detached and kept; one whose detach fails stays attached and is named in the result.
 * The mount path of every datastore is unchanged across the leg, so PV objects in kine need no rewrite.
 */

import { DEFAULTS } from '@rediacc/shared/config';
import type { ClusterPool, MachineConfig } from '../../types/index.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { getCluster } from '../config/config-cluster-ops.js';
import { auditService } from '../core/audit.js';
import { outputService } from '../core/output.js';
import { parseCapturedJson } from '../executor/local-executor.js';
import { machineConnections } from '../machine/machine-connection.js';
import { resolveCephMembers } from './cluster-ceph.js';
import { ClusterPhasePendingError } from './cluster-job.js';
import {
  allocateAgentNetworkId,
  clusterMount,
  dispatch,
  type K8sMember,
  k8sPoolsOf,
  resolveK8sMembers,
  serverUrl,
} from './cluster-kube.js';
import { describeMigrateAttachFailure, type RollbackState } from './cluster-migrate-messages.js';

/** Diff rounds shipped while the source still serves. */
export const CROSS_SITE_MAX_DIFF_ROUNDS = 3;
/** A round that ships fewer bytes than this ends the pre-copy early. */
export const CROSS_SITE_EARLY_STOP_BYTES = 64 * 1024 * 1024;

/** The Ceph cluster name on site B (the name `renet datastore create` gives it). */
const DEST_CEPH_CLUSTER = 'ceph';

type DatastoreRecordObject = Record<string, unknown> & {
  ceph?: { pool?: string; image?: string; clusterName?: string };
};

/** Where site B is, resolved from the dest machine's cluster. */
export interface CrossSiteTarget {
  destClusterName: string;
  destPool: string;
}

/** The operations the arm needs, injected so the call order is testable without a fleet. */
export interface CrossSiteDeps {
  dispatch: (
    functionName: string,
    machineName: string,
    params: Record<string, unknown>,
    opts?: { debug?: boolean; capture?: boolean }
  ) => Promise<{ stdout?: string }>;
  /** Run `srcCommand` on `srcMachine` and `dstCommand` on `dstMachine`, piping one into the other; resolves the byte count. */
  pipe: (
    srcMachine: string,
    srcCommand: string,
    dstMachine: string,
    dstCommand: string
  ) => Promise<{ bytes: number }>;
  captureRecord: (machine: string, name: string, debug?: boolean) => Promise<DatastoreRecordObject>;
  verifyRegistered: (machine: string, name: string, debug?: boolean) => Promise<void>;
  healthGate: (machine: string, mountPath: string, debug?: boolean) => Promise<void>;
  /** The dest cluster's k8s agents and a fresh networkID for one of them. */
  listDestAgents: (destClusterName: string) => Promise<K8sMember[]>;
  allocateAgentNetworkId: (machine: string) => Promise<number>;
  clusterMount: (clusterName: string) => string;
  serverUrl: (ip: string) => string;
}

export interface CrossSiteContext {
  clusterName: string;
  control: K8sMember;
  destMachineName: string;
  destMachine: MachineConfig;
  target: CrossSiteTarget;
  /** Every Ceph datastore of the cluster, control first. */
  datastores: string[];
  controlDs: string;
  controlDsMount: string;
  debug?: boolean;
}

function renetCommand(...args: string[]): string {
  return ['sudo', DEFAULTS.CONTEXT.RENET_BINARY, ...args].map((a) => shellQuote(a)).join(' ');
}

function sendCommand(name: string, snap: string, fromSnap?: string): string {
  const args = ['datastore', 'send', '--name', name, '--snap', snap];
  if (fromSnap) args.push('--from-snap', fromSnap);
  return renetCommand(...args);
}

function receiveCommand(
  name: string,
  pool: string,
  image: string,
  snap: string,
  diff: boolean
): string {
  const args = [
    'datastore',
    'receive',
    '--name',
    name,
    '--pool',
    pool,
    '--image',
    image,
    '--snap',
    snap,
  ];
  if (diff) args.push('--diff');
  return renetCommand(...args);
}

/** The source record re-pointed at site B's pool: only the Ceph fields change, so the mount path and cluster backref are unchanged. */
export function repointRecord(rec: DatastoreRecordObject, pool: string): DatastoreRecordObject {
  return {
    ...rec,
    ceph: { ...rec.ceph, pool, clusterName: DEST_CEPH_CLUSTER },
  };
}

/** Read `sudo ceph fsid` on one monitor, refusing with the reason when it cannot be read. */
export async function readCephFsid(machineName: string): Promise<string> {
  const lease = await machineConnections.acquire(machineName);
  try {
    const out = (await lease.sftp.exec('sudo ceph fsid')).trim();
    if (!/^[0-9a-f-]{36}$/i.test(out)) {
      throw new Error(`printed ${JSON.stringify(out.slice(0, 80))} instead of a fsid`);
    }
    return out.toLowerCase();
  } catch (err) {
    throw new Error(
      `Cannot read the Ceph fsid on "${machineName}" (\`sudo ceph fsid\`), so the migrate cannot tell an in-Ceph move from a cross-site one: ${err instanceof Error ? err.message : String(err)}`,
      { cause: err }
    );
  } finally {
    lease.release();
  }
}

/** Default pipe: two pooled SSH sessions, one per machine, relayed through this host. */
export async function pipeBetweenMachines(
  srcMachine: string,
  srcCommand: string,
  dstMachine: string,
  dstCommand: string
): Promise<{ bytes: number }> {
  const src = await machineConnections.acquire(srcMachine);
  try {
    const dst = await machineConnections.acquire(dstMachine);
    try {
      return await src.sftp.pipeTo(dst.sftp, srcCommand, dstCommand);
    } finally {
      dst.release();
    }
  } finally {
    src.release();
  }
}

/**
 * Decide the arm by fact: a dest machine in a cluster whose Ceph fsid differs from the source's is cross-site (returns its target),
 * the same fsid and a dest outside any cluster keep the in-Ceph remap (returns null).
 * A dest cluster without a Ceph pool, or a monitor whose fsid cannot be read, refuses with the reason.
 */
export async function detectCrossSite(
  clusterName: string,
  sourceCephPools: ClusterPool[],
  destMachineName: string,
  destMachine: MachineConfig,
  readFsid: (machineName: string) => Promise<string> = readCephFsid
): Promise<CrossSiteTarget | null> {
  const destClusterName = destMachine.cluster?.cluster;
  if (!destClusterName || destClusterName === clusterName) return null;
  const dest = await getCluster(destClusterName);
  const destCephPools = dest.pools.filter((p) => p.role === 'ceph');
  if (destCephPools.length === 0) {
    throw new Error(
      `cluster migrate "${clusterName}" -> "${destMachineName}": the destination cluster "${destClusterName}" has no Ceph pool, so there is nowhere on site B to receive the datastores.`
    );
  }
  const srcMon = (await resolveCephMembers(clusterName, sourceCephPools))[0];
  const destMon = (await resolveCephMembers(destClusterName, destCephPools))[0];
  if (!srcMon || !destMon) {
    throw new Error(
      `Cannot find a Ceph monitor to read the fsid from for "${clusterName}" or "${destClusterName}".`
    );
  }
  const [srcFsid, destFsid] = [await readFsid(srcMon.name), await readFsid(destMon.name)];
  if (srcFsid === destFsid) return null;
  return { destClusterName, destPool: dest.ceph?.pool ?? DEFAULTS.CEPH.POOL };
}

/** Best-effort cleanup step: a failure warns and the sequence continues. */
async function tryStep(label: string, step: () => Promise<unknown>): Promise<boolean> {
  try {
    await step();
    return true;
  } catch (err) {
    outputService.warn(
      `  cross-site cleanup: ${label} failed (continuing): ${err instanceof Error ? err.message : String(err)}`
    );
    return false;
  }
}

/** What one cross-site run tracks across its phases. */
interface RunState {
  ctx: CrossSiteContext;
  deps: CrossSiteDeps;
  records: Map<string, DatastoreRecordObject>;
  adopted: string[];
  attached: string[];
  snapPrefix: string;
  lastSnap: string;
  /** The nodes that join at the destination, each with its number. */
  agents: { node: K8sMember; networkId: number }[];
}

function rpc(s: RunState, fn: string, machine: string, params: Record<string, unknown>) {
  return s.deps.dispatch(fn, machine, params, { debug: s.ctx.debug });
}

function imageOf(s: RunState, ds: string): string {
  return s.records.get(ds)?.ceph?.image ?? '';
}

/** One group snapshot on the source, then one stream per datastore (full when `from` is unset, a diff otherwise); resolves the bytes shipped. */
async function shipRound(s: RunState, snap: string, from?: string): Promise<number> {
  const { ctx } = s;
  await rpc(s, 'datastore_snapshot_create', ctx.control.name, {
    group: ctx.clusterName,
    snapshot: snap,
    quiesce: true,
  });
  let shipped = 0;
  for (const ds of ctx.datastores) {
    const res = await s.deps.pipe(
      ctx.control.name,
      sendCommand(ds, snap, from),
      ctx.destMachineName,
      receiveCommand(ds, ctx.target.destPool, imageOf(s, ds), snap, from !== undefined)
    );
    shipped += res.bytes;
  }
  return shipped;
}

/** Hot pre-copy while the source serves: the full stream, then diff rounds until one ships little. */
async function preCopy(s: RunState): Promise<void> {
  await shipRound(s, s.lastSnap);
  for (let round = 2; round <= CROSS_SITE_MAX_DIFF_ROUNDS + 1; round++) {
    const snap = `${s.snapPrefix}-${round}`;
    const shipped = await shipRound(s, snap, s.lastSnap);
    s.lastSnap = snap;
    if (shipped < CROSS_SITE_EARLY_STOP_BYTES) return;
  }
}

/** Adopt the re-pointed records on site B and verify them, before anything destructive (finding #18). */
async function adoptAll(s: RunState): Promise<void> {
  for (const ds of s.ctx.datastores) {
    const record = repointRecord(s.records.get(ds) ?? {}, s.ctx.target.destPool);
    const recordB64 = Buffer.from(JSON.stringify(record)).toString('base64');
    s.adopted.push(ds);
    await rpc(s, 'datastore_adopt', s.ctx.destMachineName, {
      name: ds,
      record_b64: recordB64,
      plain: true,
    });
    await s.deps.verifyRegistered(s.ctx.destMachineName, ds, s.ctx.debug);
  }
}

/** Undo what site B holds: detach what attached, forget what was adopted. Each step is best effort. */
async function undoDest(s: RunState): Promise<void> {
  const to = s.ctx.destMachineName;
  for (const ds of s.attached) {
    await tryStep(`detach ${ds} on ${to}`, () => rpc(s, 'datastore_detach', to, { name: ds }));
  }
  for (const ds of s.adopted) {
    await tryStep(`forget ${ds} on ${to}`, () => rpc(s, 'datastore_forget', to, { name: ds }));
  }
}

/**
 * Restart the source control plane after a failed cutover, in the order of the in-Ceph rollback: re-attach the control datastore (its own copy, which nobody else has), then an identity rewrite to its own IP (CA kept).
 * Both steps are tried even when the first fails, except that a phase still running reports 'running' at once: the next step needs its result. Any other failure reports 'failed'.
 */
async function restartSource(s: RunState): Promise<RollbackState> {
  const { control, controlDs, controlDsMount } = s.ctx;
  const steps: [string, Record<string, unknown>][] = [
    ['datastore_attach', { name: controlDs }],
    [
      'kube_identity_rewrite',
      {
        mount_path: controlDsMount,
        operation: 'migrate',
        mode: 'server',
        new_node_ip: control.ip,
      },
    ],
  ];
  let state: RollbackState = 'rolled-back';
  for (const [fn, params] of steps) {
    try {
      await rpc(s, fn, control.name, params);
    } catch (err) {
      outputService.warn(
        `  rollback ${fn} on ${control.name} not finished: ${err instanceof Error ? err.message : String(err)}`
      );
      if (err instanceof ClusterPhasePendingError) return 'running';
      state = 'failed';
    }
  }
  return state;
}

/** Final diff, then attach on site B. A failure restarts the source and reports the step that failed. */
async function cutover(s: RunState): Promise<void> {
  const { ctx } = s;
  let step = 'final diff';
  try {
    await shipRound(s, `${s.snapPrefix}-final`, s.lastSnap);
    for (const ds of ctx.datastores) {
      step = `attach of ${ds}`;
      await rpc(s, 'datastore_attach', ctx.destMachineName, { name: ds });
      s.attached.push(ds);
    }
  } catch (err) {
    await undoDest(s);
    const rollback = await restartSource(s);
    throw new Error(
      describeMigrateAttachFailure({
        clusterName: ctx.clusterName,
        rollback,
        controlName: ctx.control.name,
        controlDs: ctx.controlDs,
        controlDsMount: ctx.controlDsMount,
        controlIp: ctx.control.ip,
        original: `${step}: ${err instanceof Error ? err.message : String(err)}`,
      })
    );
  }
}

/** Identity rewrite on site B (CA kept), the dest cluster's agents re-join, then the health gate. */
async function rewriteAndJoin(s: RunState): Promise<void> {
  const { ctx, deps } = s;
  const to = ctx.destMachineName;
  await rpc(s, 'kube_identity_rewrite', to, {
    mount_path: ctx.controlDsMount,
    operation: 'migrate',
    mode: 'server',
    new_node_ip: ctx.destMachine.ip,
  });
  const tokenRes = await deps.dispatch(
    'kube_join_token',
    to,
    { mount_path: ctx.controlDsMount },
    { debug: ctx.debug, capture: true }
  );
  const token = /K10[^"\s]+/.exec(tokenRes.stdout ?? '')?.[0];
  if (!token) throw new Error('Could not read the migrated control-plane join token.');
  for (const { node: agent, networkId } of s.agents) {
    outputService.info(`  agent join ${agent.name} (${agent.ip})...`);
    await rpc(s, 'kube_join', agent.name, {
      mount_path: deps.clusterMount(ctx.target.destClusterName),
      network_id: networkId,
      role: 'agent',
      token,
      endpoint: deps.serverUrl(ctx.destMachine.ip),
      bind_ip: agent.ip,
    });
  }
  await deps.healthGate(to, ctx.controlDsMount, ctx.debug);
}

async function captureRecords(
  ctx: CrossSiteContext,
  deps: CrossSiteDeps
): Promise<Map<string, DatastoreRecordObject>> {
  const records = new Map<string, DatastoreRecordObject>();
  for (const ds of ctx.datastores) {
    const rec = await deps.captureRecord(ctx.control.name, ds, ctx.debug);
    if (!rec.ceph?.image) {
      throw new Error(
        `Datastore "${ds}" has no Ceph image in its record on ${ctx.control.name}; cannot migrate it cross-site.`
      );
    }
    records.set(ds, rec);
  }
  return records;
}

/** The down step; a failure after it can leave the source control plane stopped, so the destination is undone and the source restarted. */
async function stopSource(s: RunState): Promise<void> {
  const { ctx } = s;
  try {
    await rpc(s, 'kube_prep_fork', ctx.control.name, {
      mount_path: ctx.controlDsMount,
      node: '',
    });
  } catch (err) {
    // A down that fails part-way can leave the source control plane stopped: restart it, as a failed cutover does (review e73c462a.2).
    await undoDest(s);
    const rollback = await restartSource(s);
    throw new Error(
      describeMigrateAttachFailure({
        clusterName: ctx.clusterName,
        rollback,
        controlName: ctx.control.name,
        controlDs: ctx.controlDs,
        controlDsMount: ctx.controlDsMount,
        controlIp: ctx.control.ip,
        original: `down of the source control plane: ${err instanceof Error ? err.message : String(err)}`,
      })
    );
  }
}

/** The source datastores are detached and kept: the images are the rollback copy until the operator deletes them. Returns those that stayed attached. */
async function detachSources(s: RunState): Promise<string[]> {
  const stillAttached: string[] = [];
  for (const ds of s.ctx.datastores) {
    const detached = await tryStep(`detach ${ds} on ${s.ctx.control.name}`, () =>
      rpc(s, 'datastore_detach', s.ctx.control.name, { name: ds })
    );
    if (!detached) stillAttached.push(ds);
  }
  return stillAttached;
}

/** Run the cross-site migrate. The source serves until the down step; a failure before it leaves the source untouched. */
export async function migrateCrossSite(ctx: CrossSiteContext, deps: CrossSiteDeps): Promise<void> {
  const now = Date.now;
  const startTime = now();
  const { clusterName, control, destMachineName: to, datastores } = ctx;
  outputService.info(
    `Migrate "${clusterName}" -> "${to}" (cross-site: ${datastores.length} datastore(s) relayed to cluster "${ctx.target.destClusterName}")...`
  );
  const records = await captureRecords(ctx, deps);
  // Asked while the source still serves: a node that does not say its numbers stops nothing then.
  const agents: RunState['agents'] = [];
  for (const node of await deps.listDestAgents(ctx.target.destClusterName)) {
    agents.push({ node, networkId: await deps.allocateAgentNetworkId(node.name) });
  }
  const snapPrefix = `xsite-${now()}`;
  const s: RunState = {
    ctx,
    deps,
    records,
    adopted: [],
    attached: [],
    snapPrefix,
    lastSnap: `${snapPrefix}-1`,
    agents,
  };

  try {
    await preCopy(s);
    await adoptAll(s);
  } catch (err) {
    await undoDest(s);
    throw err;
  }
  // The cutover clock starts at the down: everything above ran while the source served.
  const downStart = now();
  await stopSource(s);
  await cutover(s);
  await rewriteAndJoin(s);
  const downtimeMs = now() - downStart;

  const stillAttached = await detachSources(s);
  auditService.recordOperation({
    functionName: 'cluster_migrate',
    machineName: clusterName,
    success: true,
    exitCode: 0,
    durationMs: now() - startTime,
  });
  outputService.success(
    `Cluster "${clusterName}" migrated to "${to}" (cross-site, ${datastores.length} datastore(s)). Cutover downtime: ${(downtimeMs / 1000).toFixed(1)}s. ` +
      `${stillAttached.length === 0 ? 'The source datastores are detached and kept' : `The source datastores are kept; ${stillAttached.join(', ')} could not be detached and stay attached`}; delete them once site B is confirmed:\n${datastores
        .map((ds) => `  rdc datastore delete ${ds}@${control.name}`)
        .join('\n')}`
  );
}

/** Hand the migrate to the cross-site arm with this module's cluster primitives. */
export async function runCrossSite(a: {
  clusterName: string;
  control: K8sMember;
  options: { to: string; debug?: boolean };
  destMachine: MachineConfig;
  crossSite: CrossSiteTarget;
  controlDs: string;
  controlDsMount: string;
  /** The fork module owns these two, so they arrive as arguments (no import cycle). */
  listDatastores: (machine: string, cluster: string, debug?: boolean) => Promise<string[]>;
  healthGate: (machine: string, mountPath: string, debug?: boolean) => Promise<void>;
}): Promise<void> {
  const debug = a.options.debug;
  await migrateCrossSite(
    {
      clusterName: a.clusterName,
      control: a.control,
      destMachineName: a.options.to,
      destMachine: a.destMachine,
      target: a.crossSite,
      datastores: await a.listDatastores(a.control.name, a.clusterName, debug),
      controlDs: a.controlDs,
      controlDsMount: a.controlDsMount,
      debug,
    },
    {
      dispatch,
      pipe: async (srcMachine, srcCommand, dstMachine, dstCommand) =>
        pipeBetweenMachines(srcMachine, srcCommand, dstMachine, dstCommand),
      captureRecord: readDatastoreRecord,
      verifyRegistered: verifyDatastoreRegistered,
      healthGate: a.healthGate,
      listDestAgents: async (destClusterName) =>
        (
          await resolveK8sMembers(destClusterName, k8sPoolsOf(await getCluster(destClusterName)))
        ).filter((m) => m.role === 'k8s-agent'),
      allocateAgentNetworkId,
      clusterMount,
      serverUrl,
    }
  );
}

/**
 * Capture a datastore's full registry record (base64 of its JSON) from
 * `datastore_list` on a machine, the migrate record-ferry (finding #18), mirroring
 * how the fork path ferries `datastore fork --json`. The list emits each row as the
 * flattened Record plus its `name`, so the captured object carries the ceph
 * pool/image + cluster backref the dest needs to reconstruct the row.
 */
export async function captureDatastoreRecord(
  machineName: string,
  name: string,
  debug?: boolean
): Promise<string> {
  return Buffer.from(JSON.stringify(await readDatastoreRecord(machineName, name, debug))).toString(
    'base64'
  );
}

/** A datastore's registry record as `datastore_list` reports it on a machine. */
async function readDatastoreRecord(
  machineName: string,
  name: string,
  debug?: boolean
): Promise<Record<string, unknown>> {
  const res = await dispatch('datastore_list', machineName, {}, { debug, capture: true });
  const records = parseCapturedJson<Record<string, unknown>[]>(res.stdout);
  const rec = records.find((r) => r.name === name);
  if (!rec) {
    throw new Error(
      `Datastore "${name}" is not registered on ${machineName}; cannot migrate its cluster.`
    );
  }
  return rec;
}

/**
 * Post-adopt gate: confirm a datastore name is now in a machine's registry. Runs
 * BEFORE the source is downed, so a registry miss aborts cleanly with the source
 * still serving (finding #18: the failure can never strand a downed source).
 */
export async function verifyDatastoreRegistered(
  machineName: string,
  name: string,
  debug?: boolean
): Promise<void> {
  const res = await dispatch('datastore_list', machineName, {}, { debug, capture: true });
  const records = parseCapturedJson<{ name: string }[]>(res.stdout);
  if (!records.some((r) => r.name === name)) {
    throw new Error(
      `Migrate pre-flight failed: after adopt, "${name}" is still not registered on ${machineName}. ` +
        `Refusing to down the source. Nothing destructive has happened.`
    );
  }
}
