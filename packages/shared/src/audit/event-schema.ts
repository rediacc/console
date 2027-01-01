/**
 * Audit event contract shared between the CLI emitter
 * (packages/cli/src/services/core/audit.ts) and the account-server ingest
 * route (private/account/src/routes/license.ts).
 *
 * The event-type union is closed: every renet function the CLI
 * may invoke through localExecutorService, three explicit non-bridge
 * events (sync.upload, sync.download, term.session), and `cli.command`,
 * the executor's (rdc serve) record of a relayed command. New event types
 * must be added here; the CI gate check:ci-audit-coverage fails when a
 * functionName the CLI emits maps to a type this union does not carry.
 */

import { z } from 'zod';

const machineEventTypes = [
  'cli.machine.containers',
  'cli.machine.deprovision',
  'cli.machine.gpu_list',
  'cli.machine.health',
  'cli.machine.id',
  'cli.machine.list',
  'cli.machine.match',
  'cli.machine.mismatch',
  'cli.machine.ping',
  // The audit event of the renet function `machine_prune` (`rdc machine prune`), which check:ci-audit-coverage requires.
  'cli.machine.prune',
  'cli.machine.provision',
  'cli.machine.query',
  'cli.machine.repos',
  'cli.machine.services',
  'cli.machine.ssh_test',
  // Emitted by `machine prune` (packages/cli/src/commands/machine/prune.ts), which prunes orphaned network units on the machine.
  'cli.network_prune',
  // Emitted by the network-id discovery read (packages/cli/src/services/config/network-id-discovery.ts), renet's read-only `network_used` function.
  'cli.network_used',
  // Emitted by `machine repair` (packages/cli/src/commands/machine/repair.ts) for the ACME anchor fix and its Traefik restart; renet's `proxy_acme_fix` takes the fall-through name.
  'cli.proxy_acme_fix',
] as const;

const repoEventTypes = [
  'cli.repo.arriving_drop',
  'cli.repo.autostart_disable',
  'cli.repo.autostart_disable_all',
  'cli.repo.autostart_enable',
  'cli.repo.autostart_enable_all',
  'cli.repo.autostart_list',
  'cli.repo.cat',
  'cli.repo.commit',
  'cli.repo.commit_meta',
  'cli.repo.create',
  'cli.repo.delete',
  'cli.repo.delete_check',
  'cli.repo.delete_end',
  'cli.repo.delete_keep',
  'cli.repo.deleted_list',
  'cli.repo.diff',
  'cli.repo.docker_prune',
  'cli.repo.down',
  'cli.repo.down_all',
  // `repo exact-browse enable|disable|status` (repo-exact-browse.ts).
  'cli.repo.exact_browse_disable',
  'cli.repo.exact_browse_disable_all',
  'cli.repo.exact_browse_enable',
  'cli.repo.exact_browse_status',
  'cli.repo.expand',
  'cli.repo.fork',
  'cli.repo.fsck',
  'cli.repo.gc',
  'cli.repo.guid',
  // `repo health` (repo-health.ts) and `repo repair` / `machine repair` (repo-repair.ts, machine/repair.ts) dispatch repository_health and repository_repair.
  'cli.repo.health',
  'cli.repo.limits_set',
  'cli.repo.limits_show',
  'cli.repo.list',
  'cli.repo.log',
  'cli.repo.merge',
  'cli.repo.migrate',
  'cli.repo.mismatch',
  'cli.repo.mount',
  'cli.repo.move_finish',
  'cli.repo.own_port',
  'cli.repo.ownership',
  'cli.repo.policy_get',
  'cli.repo.policy_set',
  'cli.repo.promote',
  'cli.repo.push_bases',
  'cli.repo.prune',
  'cli.repo.repair',
  'cli.repo.resize',
  'cli.repo.status',
  'cli.repo.template_apply',
  'cli.repo.trim',
  'cli.repo.undelete',
  'cli.repo.unmount',
  'cli.repo.up',
  'cli.repo.up_all',
  'cli.repo.validate',
] as const;

const backupEventTypes = [
  // Chunk-store reads and the restore-test legs: `backup check` browses a stored listing and restores one path, `backup verify --restore-test` compares a copy, and `backup repair` re-uploads chunks. Each reaches the machine through a literal functionName, so each records.
  'cli.backup.browse_at',
  'cli.backup.compare',
  'cli.backup.delete',
  'cli.backup.list',
  'cli.backup.pull',
  'cli.backup.push',
  'cli.backup.repair',
  // `backup_restore` is the chunk-store restore verb. It is deliberately TierNone while `backup_pull` is TierRepoLicenseFull, but the tier says nothing about auditability: it mutates a repo, so it records like the rest.
  'cli.backup.restore',
  'cli.backup.restore_path',
  // `backup snapshot` (the chunk-store snapshot verb): it writes a snapshot into the store, so it records.
  'cli.backup.snapshot',
] as const;

// Every datastore verb `packages/cli/src/commands/datastore.ts` dispatches. It goes through a `dispatch(functionName, …)` helper rather than a `functionName: '…'` literal, so check_audit_coverage.py — which greps for the literal — cannot see most of them: it only ever flagged `fork` and `volumes_close`. The rest were emitting event types absent from this union, which makes
// functionNameToEventType return null and the audit record vanish, on exactly the class-D ops (attach, delete, resize) that most need an audit trail. `init`, `ceph_init` and `ceph_unfork` are the mirror image: literals for functions that no longer exist (#34 / the P4 rename).
const datastoreEventTypes = [
  'cli.datastore.adopt',
  'cli.datastore.attach',
  'cli.datastore.ceph_fork',
  'cli.datastore.create',
  'cli.datastore.delete',
  'cli.datastore.detach',
  'cli.datastore.forget',
  'cli.datastore.fork',
  'cli.datastore.list',
  'cli.datastore.resize',
  'cli.datastore.snapshot_create',
  'cli.datastore.snapshot_delete',
  'cli.datastore.snapshot_list',
  'cli.datastore.status',
  'cli.datastore.volumes_close',
  'cli.datastore.volumes_open',
] as const;

// `repo logs` / `repo exec` and the container listing they resolve names from (repo-container.ts, new in P4), and the container restart `machine repair` issues. Dotted, like every other group — the fall-through would have produced `cli.container_exec`.
const containerEventTypes = [
  'cli.container.exec',
  'cli.container.list',
  'cli.container.logs',
  'cli.container.restart',
] as const;

const explicitEventTypes = ['cli.sync.upload', 'cli.sync.download', 'cli.term.session'] as const;

// Cluster + k8s-namespace lifecycle ops. functionNameToEventType has no
// cluster_/kube_ prefix rule, so these map through the `cli.${functionName}`
// fall-through (underscores preserved), unlike the dotted machine/repo groups.
const clusterEventTypes = [
  'cli.ceph_client_config_export',
  'cli.ceph_health',
  'cli.ceph_install_prerequisites',
  'cli.cluster_create',
  'cli.cluster_destroy',
  'cli.cluster_evict',
  'cli.cluster_fork',
  'cli.cluster_join',
  'cli.cluster_migrate',
  'cli.cluster_scale',
  'cli.kube_delete',
  'cli.kube_health',
  'cli.kube_namespace_create',
  'cli.kube_namespace_delete',
  'cli.kube_namespace_fork',
  'cli.setup',
] as const;

export const MACHINE_OP_EVENT_TYPES = [
  ...machineEventTypes,
  ...repoEventTypes,
  ...backupEventTypes,
  ...datastoreEventTypes,
  ...containerEventTypes,
] as const;

/** Every type a renet function name maps to, the range of functionNameToEventType. */
const FUNCTION_EVENT_TYPES = [
  ...MACHINE_OP_EVENT_TYPES,
  ...clusterEventTypes,
  ...explicitEventTypes,
] as const;
type FunctionEventType = (typeof FUNCTION_EVENT_TYPES)[number];

// The executor (rdc serve) records one event per relayed command, including a command that reached no mapped function (`machine status`, a config read). That command has no function-derived type, so it records under this one, keyed by its command path.
const commandEventTypes = ['cli.command'] as const;

export const ALL_EVENT_TYPES = [...FUNCTION_EVENT_TYPES, ...commandEventTypes] as const;

export const auditEventTypeEnum = z.enum(ALL_EVENT_TYPES);
type AuditEventType = z.infer<typeof auditEventTypeEnum>;

export type { AuditEventType };

const baseData = z.object({
  functionName: z.string().min(1).max(100),
  machineName: z.string().min(1).max(200),
  repoName: z.string().min(1).max(200).optional(),
  // Set by the executor (rdc serve) on a `repository_create` or `repository_fork` event: the GUID of the repository image the call made, so `executor_orphans` joins the event to the image GUID `repo admin orphan list` reports.
  guid: z
    .string()
    .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
    .optional(),
  success: z.boolean(),
  exitCode: z.number().int(),
  durationMs: z.number().int().min(0),
  cliVersion: z.string().min(1).max(50),
  error: z.string().max(500).optional(),
  // Set by the executor (rdc serve) only: the command path that ran (`repo up`) and whether the contract marks it destructive. The CLI's own emitter omits both.
  commandPath: z.string().min(1).max(200).optional(),
  destructive: z.boolean().optional(),
  // Set by the executor for a command that ran as a job: the job and how its record ended (`started` when the request handed the ticket back before the job finished, else its terminal state). A job's start and its terminal state are two events of one job id.
  jobId: z.string().min(1).max(100).optional(),
  outcome: z.enum(['started', 'succeeded', 'failed', 'cancelled']).optional(),
  // Set by the executor from the command request: the key the account Worker joins this event to the console run that caused it (`console.command.run`).
  requestId: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,199}$/)
    .optional(),
});

/**
 * Envelope carried by every event, independent of its type.
 *
 * `idempotencyKey` is minted per event by the emitter and is the server-side
 * dedup key: the ingest route inserts under a unique index, so replaying a
 * batch (a retried flush, a proxy re-delivery) stores each event exactly once
 * and the reported `accepted` count reflects rows actually written.
 *
 * `onBehalfOfTokenId` names the API token whose user actually performed the
 * operation, for events relayed by a broker (rdc serve) that authenticates to
 * the account server with its OWN token. The ingest route verifies the named
 * token lives in the same organization as the authenticating token before
 * attributing the event to it, so a caller can never forge attribution.
 */
const eventEnvelope = {
  idempotencyKey: z.uuid(),
  onBehalfOfTokenId: z.uuid().optional(),
};

// Machine/repo/backup/datastore ops AND cluster/k8s-namespace ops all carry the same plain baseData, so they share one discriminated-union branch. Kept as one branch (not two) because the audit.ts fall-through assigns a union-typed `type` that TypeScript can only resolve against a single branch.
const baseOpEventTypes = [...MACHINE_OP_EVENT_TYPES, ...clusterEventTypes] as const;
const machineOpEvent = z.object({
  type: z.enum(baseOpEventTypes),
  data: baseData,
  ...eventEnvelope,
});

const syncEvent = z.object({
  type: z.enum(['cli.sync.upload', 'cli.sync.download']),
  data: baseData.extend({
    filesTransferred: z.number().int().min(0).optional(),
    bytesTransferred: z.number().int().min(0).optional(),
  }),
  ...eventEnvelope,
});

const termEvent = z.object({
  type: z.literal('cli.term.session'),
  data: baseData.extend({
    sessionDurationMs: z.number().int().min(0).optional(),
  }),
  ...eventEnvelope,
});

// A relayed command that reached no mapped function: the command path is the identity, and a function or machine is recorded when the command observed one.
const commandEvent = z.object({
  type: z.literal('cli.command'),
  data: baseData.extend({
    functionName: z.string().min(1).max(100).optional(),
    machineName: z.string().min(1).max(200).optional(),
    commandPath: z.string().min(1).max(200),
    destructive: z.boolean(),
  }),
  ...eventEnvelope,
});

export const AuditEventSchema = z.discriminatedUnion('type', [
  machineOpEvent,
  syncEvent,
  termEvent,
  commandEvent,
]);
type AuditEvent = z.infer<typeof AuditEventSchema>;

export type { AuditEvent };

export const AuditEventsRequestSchema = z.object({
  events: z.array(AuditEventSchema).min(1).max(50),
});
type AuditEventsRequest = z.infer<typeof AuditEventsRequestSchema>;

export type { AuditEventsRequest };

export const AuditEventsResponseSchema = z.object({
  accepted: z.number().int().min(0),
});
type AuditEventsResponse = z.infer<typeof AuditEventsResponseSchema>;

export type { AuditEventsResponse };

/**
 * Map a renet function name to its canonical event type.
 * Returns `null` if the function maps to no type in the closed union, so a
 * caller never emits an unrecognized type that would fail server-side
 * validation. The CLI's own emitter drops such an event; the executor records
 * it as `cli.command` instead, keeping its one-event-per-command guarantee.
 * `cli.command` itself is never returned: no function name maps to it.
 */
export function functionNameToEventType(functionName: string): FunctionEventType | null {
  const candidate = mapToEventTypeString(functionName);
  return (FUNCTION_EVENT_TYPES as readonly string[]).includes(candidate)
    ? (candidate as FunctionEventType)
    : null;
}

function mapToEventTypeString(functionName: string): string {
  if (functionName.startsWith('repository_')) {
    return `cli.repo.${functionName.slice('repository_'.length)}`;
  }
  if (functionName.startsWith('backup_')) {
    return `cli.backup.${functionName.slice('backup_'.length)}`;
  }
  if (functionName.startsWith('datastore_')) {
    return `cli.datastore.${functionName.slice('datastore_'.length)}`;
  }
  if (functionName.startsWith('machine_')) {
    return `cli.machine.${functionName.slice('machine_'.length)}`;
  }
  if (functionName.startsWith('container_')) {
    return `cli.container.${functionName.slice('container_'.length)}`;
  }
  if (functionName === 'sync_upload') return 'cli.sync.upload';
  if (functionName === 'sync_download') return 'cli.sync.download';
  if (functionName === 'term_connect') return 'cli.term.session';
  return `cli.${functionName}`;
}
