/**
 * The typed command paths (`CMD`), the policy flags the contract carries per command
 * (`COMMAND_POLICIES`) and the commands whose action judges its own target
 * (`ACTION_RESOLVED_TARGETS`). command-policy.ts re-exports all of it, so no caller imports this
 * file.
 */
import { COMMAND_METADATA } from '../config/command-metadata.js';

export interface CommandPolicy {
  /** Block grand (non-fork) repos in agent mode. Override: REDIACC_ALLOW_GRAND_REPO */
  grandGuard: boolean;
  /** Block fork repos, command is nonsensical on interim fork environments */
  forkBlocked: boolean;
  /**
   * Block in agent mode. Absolute for most commands (run, mcp, no override).
   * The `cluster <verb>` family is the one exception: it can be deliberately
   * unlocked per cluster by the operator via REDIACC_ALLOW_CLUSTER_OPS,
   * ancestry-verified exactly like REDIACC_ALLOW_GRAND_REPO.
   */
  agentBlocked: boolean;
}

/**
 * Typed command path constants. Use these instead of string literals
 * to get compile-time safety and autocomplete.
 */
export const CMD = {
  REPO_UP: 'repo up',
  REPO_DOWN: 'repo down',
  REPO_DELETE: 'repo delete',
  // Deletes a machine image no config names, addressed by GUID; repo delete's grand guard, judged from the machine's fork marker.
  REPO_ADMIN_ORPHAN_DELETE: 'repo admin orphan delete',

  REPO_SYNC_UPLOAD: 'repo sync upload',
  REPO_SYNC_DOWNLOAD: 'repo sync download',
  REPO_PUSH: 'repo push',
  REPO_PULL: 'repo pull',
  // The plumbing subtree moved under `repo admin` (§5.4). Same guards, new paths.
  REPO_ADMIN_VALIDATE: 'repo admin validate',
  REPO_ADMIN_OWNERSHIP: 'repo admin ownership',
  REPO_ADMIN_TEMPLATE: 'repo admin template apply',
  REPO_ADMIN_AUTOSTART_ENABLE: 'repo admin autostart enable',
  REPO_ADMIN_AUTOSTART_DISABLE: 'repo admin autostart disable',
  REPO_EXACT_BROWSE_ENABLE: 'repo exact-browse enable',
  REPO_EXACT_BROWSE_DISABLE: 'repo exact-browse disable',
  REPO_RESIZE: 'repo resize',
  REPO_EXPAND: 'repo expand',
  // Carries REPO_DOWN's guards: `--offline` stops the repository's Docker daemon, so it is as disruptive as `repo down`.
  REPO_PRUNE: 'repo prune',
  REPO_PROMOTE: 'repo promote',
  REPO_TUNNEL: 'repo tunnel',
  REPO_EXEC: 'repo exec',
  REPO_COMMIT: 'repo commit',
  REPO_BRANCH: 'repo branch',
  REPO_CHECKOUT: 'repo checkout',
  REPO_MERGE: 'repo merge',
  // Feature layer (spec §5.4): gate class B. Replicate and canary never mutate the primary's data, replicate forks it, canary shares it, so grandGuard is
  // the whole gate; no class-D cluster unlock is required (they stay inside one
  // cluster's datastores, and replicate is the flagship agent-safe demo).
  REPO_REPLICATE: 'repo replicate',
  REPO_REPLICATE_REMOVE: 'repo replicate remove',
  REPO_REPLICATE_REFRESH: 'repo replicate refresh',
  REPO_CANARY_CREATE: 'repo canary create',
  REPO_CANARY_WEIGHT: 'repo canary weight',
  REPO_CANARY_REMOVE: 'repo canary remove',
  // NOTE: `repo secret` subcommands intentionally have no CMD entries. The V2 write-only model removed grandGuard from secret commands, mutation-gate is the safety property, not a command-level policy. If a future need arises (e.g. an entirely new agent gate), reintroduce CMD.REPO_SECRET_* and add a metadata entry that references it. These were 'term repo' / 'vscode repo' ,
  // SYNTHETIC paths that never existed in the tree (term has only ever had `connect`). Keyed to the real leaves now, so the policy gate and the command tree finally agree on the same string.
  TERM_CONNECT: 'term connect',
  VSCODE_CONNECT: 'vscode connect',
  RUN: 'run',
  BACKUP_RESTORE: 'backup restore',
  // Client-side image transfers (PLAN-backup-local-image): download only reads a reflink snapshot, upload registers a NEW repo, judged by the grand guard on the name it creates.
  BACKUP_DOWNLOAD: 'backup download',
  BACKUP_UPLOAD: 'backup upload',
  // Deletes a grand repository's whole backup lineage from the chunk store; the repository itself is kept.
  BACKUP_PURGE: 'backup purge',
  CLUSTER_CREATE: 'cluster create',
  CLUSTER_DESTROY: 'cluster destroy',
  CLUSTER_SCALE: 'cluster scale',
  CLUSTER_FORK: 'cluster fork',
  CLUSTER_MIGRATE: 'cluster migrate',
  CLUSTER_JOIN: 'cluster join',
  CLUSTER_EVICT: 'cluster evict',
  CLUSTER_SNAPSHOT_CREATE: 'cluster snapshot create',
  // Datastore mutations are class D: a datastore holds every repo in it, so moving or destroying one is an infrastructure act, not a repo act.
  DATASTORE_CREATE: 'datastore create',
  DATASTORE_ATTACH: 'datastore attach',
  DATASTORE_DETACH: 'datastore detach',
  DATASTORE_FORK: 'datastore fork',
  DATASTORE_RESIZE: 'datastore resize',
  DATASTORE_DELETE: 'datastore delete',
  DATASTORE_SNAPSHOT_CREATE: 'datastore snapshot create',
} as const;

export type CommandPath = (typeof CMD)[keyof typeof CMD];

/**
 * Backward-compatible Map view of COMMAND_METADATA for consumers that expect a Map.
 * Constructed lazily from the unified metadata.
 */
function buildPoliciesMap(): ReadonlyMap<CommandPath, CommandPolicy> {
  const entries: [CommandPath, CommandPolicy][] = [];
  for (const [path, meta] of Object.entries(COMMAND_METADATA)) {
    if (meta.grandGuard || meta.forkBlocked || meta.agentBlocked) {
      entries.push([
        path as CommandPath,
        {
          grandGuard: meta.grandGuard ?? false,
          forkBlocked: meta.forkBlocked ?? false,
          agentBlocked: meta.agentBlocked ?? false,
        },
      ]);
    }
  }
  return new Map(entries);
}

export const COMMAND_POLICIES: ReadonlyMap<CommandPath, CommandPolicy> = buildPoliciesMap();

/**
 * Commands whose target the action itself resolves, so the root hook cannot read it off the
 * parsed arguments and leaves the decision to the action (agent/plans/PLAN-rmcp-decide.md
 * Design 3). Each action calls `enforceResolvedTarget` once it holds the target; `judgedAs`
 * names the contract entry whose flags the decision reads when it differs from the command's own.
 * Every other command is judged once, by `enforceRootCommand`, before its action runs.
 */
export const ACTION_RESOLVED_TARGETS: ReadonlyMap<string, { reason: string; judgedAs?: string }> =
  new Map<string, { reason: string; judgedAs?: string }>([
    [CMD.BACKUP_DOWNLOAD, { reason: 'each of the variadic refs is resolved and judged in turn' }],
    [CMD.BACKUP_UPLOAD, { reason: 'the repo name comes from the image file name' }],
    [
      CMD.BACKUP_PURGE,
      {
        reason:
          'the target is the ref, else the lineage of a repository the config no longer names',
      },
    ],
    [CMD.BACKUP_RESTORE, { reason: 'the target repo is derived from the artifact ref' }],
    [CMD.REPO_PROMOTE, { reason: 'the target is the grand the fork replaces, not the fork named' }],
    [
      CMD.REPO_CHECKOUT,
      { reason: 'the target is the --from working fork, else the repo the commit belongs to' },
    ],
    [
      CMD.REPO_ADMIN_ORPHAN_DELETE,
      {
        reason:
          "the image is addressed by GUID and its fork state is read from the machine's marker",
      },
    ],
    [CMD.TERM_CONNECT, { reason: 'the target is a machine or a repo, told apart in the action' }],
    [CMD.VSCODE_CONNECT, { reason: 'the target is a machine or a repo, told apart in the action' }],
    [CMD.CLUSTER_JOIN, { reason: 'the cluster is named by the --cluster option' }],
    [CMD.CLUSTER_EVICT, { reason: 'the cluster is the one the named machine belongs to' }],
    [
      'cluster rehearse',
      {
        reason: 'a rehearsal forks the cluster, so it is judged as cluster fork',
        judgedAs: CMD.CLUSTER_FORK,
      },
    ],
  ]);
