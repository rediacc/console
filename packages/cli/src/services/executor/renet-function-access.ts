/**
 * Which renet access each renet function needs, see {@link RenetAccess}.
 *
 * A `Record` over the generated {@link RenetFunctionName} union, so a renet
 * function added to the contract breaks tsc here until someone classifies it.
 * `'read-only'` functions run whatever renet the machine already has (with a
 * drift warning); everything that changes the machine, and everything that
 * runs an arbitrary command (`container_exec`, `repository_exec`), provisions.
 */

import {
  RENET_FUNCTIONS,
  type RenetFunctionName,
} from '@rediacc/shared/renet-contract/data/functions.generated';
import type { RenetAccess } from '../renet/renet-execution.js';
import { deletedFunction } from '../repo/deleted-contract.js';

export const RENET_FUNCTION_ACCESS: Record<RenetFunctionName, RenetAccess> = {
  backup_browse: 'read-only',
  backup_browse_at: 'provision',
  backup_churn_probe: 'provision',
  backup_compare: 'read-only',
  backup_delete: 'provision',
  backup_list: 'read-only',
  backup_repair: 'provision',
  backup_pull: 'provision',
  backup_push: 'provision',
  backup_restore: 'provision',
  backup_restore_path: 'provision',
  backup_snapshot: 'provision',
  backup_toc_key: 'provision',
  backup_verify: 'read-only',
  ceph_client_mount: 'provision',
  ceph_client_unmount: 'provision',
  ceph_clone_delete: 'provision',
  ceph_clone_flatten: 'provision',
  ceph_clone_image: 'provision',
  ceph_clone_list: 'read-only',
  ceph_clone_mount: 'provision',
  ceph_clone_unmount: 'provision',
  ceph_image_create: 'provision',
  ceph_image_delete: 'provision',
  ceph_image_format: 'provision',
  ceph_image_info: 'read-only',
  ceph_image_list: 'read-only',
  ceph_image_map: 'provision',
  ceph_image_resize: 'provision',
  ceph_image_unmap: 'provision',
  ceph_snapshot_create: 'provision',
  ceph_snapshot_delete: 'provision',
  ceph_snapshot_list: 'read-only',
  ceph_snapshot_protect: 'provision',
  ceph_snapshot_rollback: 'provision',
  ceph_snapshot_unprotect: 'provision',
  container_exec: 'provision',
  container_inspect: 'read-only',
  container_kill: 'provision',
  container_list: 'read-only',
  container_logs: 'read-only',
  container_pause: 'provision',
  container_remove: 'provision',
  container_restart: 'provision',
  container_start: 'provision',
  container_stats: 'read-only',
  container_stop: 'provision',
  container_unpause: 'provision',
  kube_health: 'read-only',
  kube_kubeconfig: 'read-only',
  machine_converge_runtime: 'provision',
  machine_gpu_list: 'read-only',
  machine_ping: 'read-only',
  machine_ssh_test: 'read-only',
  machine_uninstall: 'provision',
  machine_version: 'read-only',
  network_used: 'read-only',
  repository_autostart_disable: 'provision',
  repository_autostart_disable_all: 'provision',
  repository_autostart_enable: 'provision',
  repository_autostart_enable_all: 'provision',
  repository_autostart_list: 'read-only',
  repository_cat: 'read-only',
  repository_commit: 'provision',
  repository_commit_meta: 'provision',
  repository_create: 'provision',
  repository_delete: 'provision',
  // An older renet cannot answer these, and nothing falls back to a delete without a week. The question of a caller that must change nothing goes out `asIs`.
  repository_delete_check: 'provision',
  repository_delete_end: 'provision',
  repository_delete_keep: 'provision',
  repository_deleted_list: 'provision',
  repository_undelete: 'provision',
  repository_diff: 'read-only',
  repository_docker_prune: 'provision',
  repository_down: 'provision',
  repository_down_all: 'provision',
  repository_exact_browse_disable: 'provision',
  repository_exact_browse_disable_all: 'provision',
  repository_exact_browse_enable: 'provision',
  repository_exact_browse_status: 'read-only',
  repository_exec: 'provision',
  repository_expand: 'provision',
  // Their action `status` only looks (LOOKING).
  repository_exposure: 'provision',
  repository_route_hold: 'provision',
  repository_fork: 'provision',
  repository_freeze: 'provision',
  repository_gpu_grant: 'provision',
  repository_gpu_revoke: 'provision',
  repository_permission_grant: 'provision',
  repository_permission_revoke: 'provision',
  repository_permission_show: 'read-only',
  forensics_level: 'provision',
  repository_limits_set: 'provision',
  repository_limits_show: 'read-only',
  repository_health: 'read-only',
  // It asks before a machine or a datastore is destroyed: a renet from before the function would leave it unanswered.
  // The copies that a push has left: it lists them, and removes those that are named.
  repository_push_bases: 'provision',
  repository_put_aside_list: 'provision',
  repository_repair: 'provision',
  repository_info: 'read-only',
  // An app package, put on a machine as one job, and what is known of its disk afterwards (../blueprint/install-engine.ts).
  repository_install: 'provision',
  repository_install_status: 'provision',
  // A wish for the route server of the machine (../repo/own-port.ts).
  repository_own_port: 'provision',
  // They ask the Docker of the app and open files for reading only.
  repository_listens: 'read-only',
  repository_writes: 'read-only',
  repository_list: 'read-only',
  repository_log: 'read-only',
  repository_logs: 'read-only',
  repository_merge: 'provision',
  repository_mount: 'provision',
  repository_ownership: 'provision',
  repository_policy_get: 'read-only',
  repository_policy_set: 'provision',
  repository_promote: 'provision',
  repository_prune: 'provision',
  proxy_acme_fix: 'provision',
  repository_resize: 'provision',
  repository_route_reset: 'provision',
  repository_route_switch: 'provision',
  repository_status: 'read-only',
  repository_template_apply: 'provision',
  repository_thaw: 'provision',
  repository_trim: 'provision',
  repository_unmount: 'provision',
  repository_up: 'provision',
  repository_up_all: 'provision',
  repository_validate: 'read-only',
  repository_vscode_expose: 'provision',
  repository_vscode_unexpose: 'provision',
  setup: 'provision',
};

/** Functions whose action `status` changes nothing on the machine. */
const LOOKING: ReadonlySet<string> = new Set<RenetFunctionName>([
  'repository_exposure',
  'repository_route_hold',
]);

const KNOWN_FUNCTIONS: ReadonlySet<string> = new Set<string>(RENET_FUNCTIONS);

/**
 * The access a dispatch of `functionName` needs. A name outside the contract is
 * `'read-only'`: an unclassified function must never swap the machine's binary.
 * A converge dispatched with `dry_run` only plans, so it runs the remote renet
 * as it is (an upload would mutate the machine the dry run promised to leave alone).
 * So does the action `status` of a function that can also change something.
 */
export function renetAccessFor(
  functionName: string | undefined,
  params?: Record<string, unknown>
): RenetAccess {
  if (functionName === undefined) return 'read-only';
  const byHand = deletedFunction(functionName);
  if (byHand) return byHand.access;
  if (!KNOWN_FUNCTIONS.has(functionName)) return 'read-only';
  if (functionName === 'machine_converge_runtime' && params?.dry_run === true) return 'read-only';
  if (LOOKING.has(functionName) && params?.action === 'status') return 'read-only';
  return RENET_FUNCTION_ACCESS[functionName as RenetFunctionName];
}
