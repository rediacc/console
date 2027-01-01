/**
 * Unified Command Metadata, single source of truth for per-command policy and MCP annotations.
 *
 * Replaces the separate COMMAND_POLICIES map (command-policy.ts) and MCP tool-definitions.ts.
 * Keyed by full command path (e.g., "repo up", "config provider add").
 *
 * - Commands with `mcp` field are auto-derived as MCP tools from the Commander tree.
 * - Commands with `mcpExcludeReason` are explicitly excluded from MCP.
 * - Commands with `grandGuard`/`forkBlocked`/`agentBlocked` are judged by the CLI decision step (utils/command-policy.ts enforceRootCommand) through decide().
 */

interface McpMeta {
  destructive: boolean;
  idempotent: boolean;
  timeout: 'read' | 'write';
  /** Field name in MCP args that contains the repository name (for grand repo guard). */
  repoArg?: string;
  /** Override the Commander description for LLM-optimized text. Falls back to Commander .description(). */
  descriptionOverride?: string;
  /** Commander options (long names without --) to exclude from the MCP Zod schema. */
  excludeOptions?: string[];
  /** Commander positional args, or options by long name, that are optional in CLI but required in MCP. */
  requiredArgs?: string[];
  /** Always append these raw argv fragments to the command (e.g., ['--yes']). */
  appendArgs?: string[];
  /** The stdio server runs the tool only after the person at the client confirmed that call; the yes of the model does not count. */
  asksPerson?: true;
}

/**
 * Where an MCP tool is served (PLAN-rmcp-local-mcp Design 2-3, decision D57).
 *
 * - `proxy`: served by the hosted MCP Worker through the executor today. Exactly the tools whose contract command is `proxyCapable`; scripts/generate-mcp-registry.ts refuses a disagreement either way.
 * - `executor`: not proxy-capable yet, and made to run on the executor against the session config by LM10 of that plan.
 * - `in-memory`: not proxy-capable yet, and re-implemented by LM10 against the granted config the executor already holds.
 * - `local`: never served remotely. Admitted only on one of the two bases D57 allows: the tool reads or writes the caller's own disk, or it needs a terminal.
 *
 * `reason` is the written verdict; .ci/config/mcp-surface.json records the same verdict per tool, and the coverage test holds the two equal.
 */
export type McpSurface =
  | { kind: 'proxy' }
  | { kind: 'executor' | 'in-memory'; reason: string }
  | { kind: 'local'; basis: 'caller-disk' | 'terminal'; reason: string };

const PROXY: McpSurface = { kind: 'proxy' };

export interface CommandMeta {
  /** Block grand (non-fork) repos in agent mode. Override: REDIACC_ALLOW_GRAND_REPO */
  grandGuard?: boolean;
  /**
   * The command makes a new grand repo named by `namePositional`, so an agent needs a grand-repo
   * opt-in naming it (decide.ts rule 7). Override: REDIACC_ALLOW_GRAND_REPO, or a grant's
   * `allowGrandRepos`; an ops-VM placement is exempt.
   */
  createsGrand?: { namePositional: string; nameOption?: string };
  /** Block fork repos, command is nonsensical on interim fork environments */
  forkBlocked?: boolean;
  /** Absolute agent block, command is fundamentally incompatible with agent usage. No override. */
  agentBlocked?: boolean;
  /**
   * Only reads the repo it names and writes a new one (a fork); the named repo is never changed, so the AI chat's grand-repo hold does not apply and the command runs without an approval card.
   */
  readsGrandOnly?: boolean;
  /** MCP tool metadata. If present, auto-derive an MCP tool from Commander. */
  mcp?: McpMeta;
  /** Where the MCP tool is served; required beside every `mcp` entry (the coverage test refuses one without it). */
  mcpSurface?: McpSurface;
  /** If set, this command is explicitly excluded from MCP with this reason. */
  mcpExcludeReason?: string;
}

export const READ_TIMEOUT = 120_000;
export const WRITE_TIMEOUT = 300_000;

export const COMMAND_METADATA: Record<string, CommandMeta> = {
  // ══════════════════════════════════════════════════════════════════════ Auto-derived MCP tools (read) ══════════════════════════════════════════════════════════════════════

  // ── Detached jobs (they survive the connection that started them) ────── Reading a job's spool is safe. Cancelling stops real work and gc destroys logs, so both are destructive and both auto-confirm via --yes. `job logs --follow` only ends when the job does, which an agent cannot usefully block on, so it is hidden: an agent polls `job status` instead.

  'job list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'job status': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'job logs': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      excludeOptions: ['follow', 'debug'],
    },
  },
  // An agent cannot usefully block on a wait: job_status and job_logs poll, and the ticket envelope names them (PLAN-detached-jobs Design 12).
  'job wait': {
    mcpExcludeReason:
      'An agent cannot usefully block until the job ends; poll with job_status and job_logs.',
  },
  'job cancel': {
    mcpSurface: PROXY,
    mcp: { destructive: true, idempotent: true, timeout: 'write', appendArgs: ['--yes'] },
  },
  'job gc': {
    mcpSurface: PROXY,
    mcp: { destructive: true, idempotent: true, timeout: 'write', appendArgs: ['--yes'] },
  },
  // Dismissing drops this config's local ticket records (it never touches the machine's spool), so it is destructive to that record only and auto-confirms like gc.
  'job dismiss': {
    mcpSurface: PROXY,
    mcp: { destructive: true, idempotent: true, timeout: 'write', appendArgs: ['--yes'] },
  },

  'machine status': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      descriptionOverride:
        'Get connection details (ip, user, port, datastore), system info, containers (repository resolved to name, original in repository_guid, domain, autoRoute), services (repository resolved to name), repositories (name resolved from GUID, original in guid), and resource usage for a machine. How full the disk is, in percent, comes with storage_health=true',
      excludeOptions: [
        'debug',
        'system',
        'repositories',
        'containers',
        'services',
        'network',
        'block-devices',
        'datastores',
        'health-check',
        'stability-check',
        'search',
      ],
    },
  },

  // A read-only probe. It was the one leaf with no classification at all, which fails closed (no MCP exposure) but leaves the question open rather than answered.
  'machine health': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  // The repair verbs act on findings (restarts, prune, a repository's own repair() code); they run through the CLI, where the safety classes, the maintenance window and the journal apply, and the local ops refresher calls the CLI the same way.
  'machine repair': {
    mcpExcludeReason:
      'Runs fixes on a machine (restarts, prune, repository repair()); use the CLI, where the safety classes, the maintenance window and the journal apply',
  },
  'machine list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'machine gpu list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read', excludeOptions: ['debug'] },
  },
  // A tool call has no place for a password, so the options of the first login are not in the tool.
  'machine add': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: false,
      timeout: 'write',
      excludeOptions: ['password', 'password-env', 'ask-password', 'host-key'],
    },
  },
  'machine fingerprint': {
    mcpExcludeReason:
      'Shows a person the fingerprint they compare with their provider before a first login. The comparison is theirs, and an agent could use the command to find out which addresses answer.',
  },
  'machine remove': {
    mcpSurface: PROXY,
    mcp: { destructive: true, idempotent: false, timeout: 'write', excludeOptions: ['yes'] },
  },

  // ── Backup noun (strategies, machine-scoped runs, artifacts) ────────────
  'backup strategy list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'backup strategy show': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'backup run': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: false, timeout: 'write', excludeOptions: ['debug'] },
  },
  'backup status': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read', excludeOptions: ['debug'] },
  },
  'backup cancel': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'write', excludeOptions: ['debug'] },
  },
  'backup list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read', excludeOptions: ['debug'] },
  },
  'backup restore': {
    mcpSurface: PROXY,
    grandGuard: true,
    createsGrand: { namePositional: 'artifact-ref', nameOption: 'as' },
    mcp: { destructive: true, idempotent: false, timeout: 'write', excludeOptions: ['debug'] },
  },
  'backup usage': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  // Applying rewrites the ledger that feeds quota (never deletes data); re-running converges.
  // A dry run or --check changes nothing.
  'backup reconcile': {
    mcpSurface: PROXY,
    mcp: { destructive: true, idempotent: true, timeout: 'read' },
  },
  'backup manifests': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'backup retention': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  // The two MUTATIONS opt OUT of MCP. A retention policy decides what the server DELETES, and an agent that narrows one silently discards snapshots the operator meant to keep; `set` also REPLACES every knob rather than merging, so a partial call is a data-loss shape. The read above is fine.
  'backup retention set': {
    mcpExcludeReason:
      'Declares what the server deletes, and replaces every knob rather than ' +
      'merging, so a partial call silently discards retained snapshots.',
  },
  'backup retention clear': {
    mcpExcludeReason:
      'Removes the policy entirely; the blast radius of getting it wrong is ' +
      'the operator keeping or losing every snapshot of a repository.',
  },
  // A dry run of the policy against the live manifests: it reports which snapshots a prune would delete and deletes nothing.
  'backup retention preview': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'backup snapshots delete': {
    mcpExcludeReason:
      'Deletes snapshots outright; like a retention mutation, a wrong call ' +
      'discards backups the operator meant to keep.',
  },
  // Destructive: every snapshot of the lineage goes at once. Excluded from MCP like `snapshots delete`, and grand-guarded so an agent cannot purge a grand repository's backups without the operator's override.
  'backup purge': {
    grandGuard: true,
    mcpExcludeReason:
      'Deletes every stored snapshot of a repository at once; a wrong call ' +
      'discards all of its backups.',
  },
  // The delayed-deletion window (D-immutable). `show` is a read. `set` changes how long a delete waits, so it opts OUT like a retention mutation: a shortening is itself delayed by the server, but an agent should not move the safety window.
  'backup immutability show': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'backup immutability set': {
    mcpExcludeReason:
      'Changes how long a delete waits before it takes effect, which is the ' +
      "operator's safety window and not an agent's to move.",
  },
  // The key that can delete the backups in a store of the customer's own. A person gives it and takes it away (commands/backup-store-key.ts refuses an AI and a request without a passkey).
  'backup store key set': {
    mcpExcludeReason:
      'Saves a key that can delete backups; a person types it, and it must not land in an agent transcript.',
  },
  'backup store key remove': {
    mcpExcludeReason:
      "Takes away the key a person has saved for their own backup store; not an agent's to decide.",
  },
  // Cancels a delayed delete: it only keeps data, and repeating it is harmless.
  'backup undelete': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'write' },
  },
  // Samples run for minutes to hours, with a reflink base held on the machine until the verb ends, which no MCP timeout covers.
  'backup churn': {
    mcpExcludeReason:
      'Waits minutes to hours between probes and holds a reflink base on the ' +
      'machine until it ends; run it from a terminal.',
  },
  // Opts IN as a write: it asks the server to delete a corrupt chunk and re-uploads from the machine's anchor.
  'backup repair': {
    mcpSurface: PROXY,
    mcp: { destructive: true, idempotent: false, timeout: 'write', excludeOptions: ['debug'] },
  },
  // Opts IN as a write: it restores one file to scratch and records the verdict on the server.
  'backup check': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: false, timeout: 'write', excludeOptions: ['debug'] },
  },
  // Opts IN as a write: it installs a public key, and only --replace ever sends the credential, on stdin. Destructive because --replace overwrites the key already installed on the machine, and the previous key is not kept; idempotent because the same key installed twice leaves the same state.
  'backup toc-key sync': {
    mcpSurface: PROXY,
    mcp: { destructive: true, idempotent: true, timeout: 'write' },
  },
  'backup verify': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read', excludeOptions: ['debug'] },
  },
  // Opts IN as a read, like its `verify` sibling: it opens the repository image read-only and lists it, mutating nothing. Idempotent because the same repository yields the same listing until somebody changes the repository, and the walk itself never writes.
  'backup browse': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read', excludeOptions: ['debug'] },
  },
  // Opts IN, unlike the strategy mutations: it is a machine-plane, non-interactive command an agent legitimately runs. NOT idempotent, because each run mints a new snapshot id and charges quota for whatever it uploads; not destructive, because it only ever adds objects (machine grants carry no delete).
  // Reads the live repo and only adds objects to the store, so it runs without a passkey like a fork (operator ruling ASKED:2026-12-14T08:59Z). With --cold or --accept-identity-change it changes the app, and the guard judges that run like any other change (services/policy/grand-guard.ts).
  'backup snapshot': {
    readsGrandOnly: true,
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: false, timeout: 'write', excludeOptions: ['debug'] },
  },
  'backup strategy set': {
    mcpExcludeReason: 'Backup policy mutation; use CLI directly.',
  },
  'backup strategy remove': {
    mcpExcludeReason: 'Backup policy mutation; use CLI directly.',
  },
  'backup strategy bind': {
    mcpExcludeReason: 'Backup policy mutation; use CLI directly.',
  },
  'backup strategy unbind': {
    mcpExcludeReason: 'Backup policy mutation; use CLI directly.',
  },
  'backup schedule': {
    mcpExcludeReason: 'Installs systemd backup timers on a machine; use CLI directly.',
  },

  'machine infra show': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      descriptionOverride:
        'Show infrastructure configuration for a machine (base domain, public IPs, ports), and shared TLS settings (cert email, CF DNS token)',
    },
  },

  // ══════════════════════════════════════════════════════════════════════ Auto-derived MCP tools (write) ══════════════════════════════════════════════════════════════════════

  // The app packages of rdc itself; nothing is read from a machine or an image.
  'blueprint list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'blueprint show': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'blueprint install': {
    createsGrand: { namePositional: 'app', nameOption: 'repo' },
    mcpExcludeReason:
      'Runs for many minutes and asks a person for answers, secret ones among them; use the form of the chat or the CLI.',
  },
  'blueprint publish': {
    grandGuard: true,
    mcpExcludeReason:
      'Opens an app to the internet, which a person decides; use the portal or the CLI.',
  },

  'repo create': {
    mcpSurface: PROXY,
    createsGrand: { namePositional: 'name' },
    mcp: {
      destructive: true,
      idempotent: false,
      timeout: 'write',
      excludeOptions: ['debug', 'skip-router-restart'],
    },
  },

  'repo up': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      repoArg: 'ref',
      descriptionOverride:
        'Deploy/update a repository (runs the Rediaccfile up() steps, starts what is not running). Containers that already run unchanged are normally left alone, so this is no restart: for one, call repo_down and then repo_up. The machine is derived from the ref placement. Use no-start=true to mount/prepare only (first deploy, after backup pull, or after down --unmount) without running up()',
      requiredArgs: ['ref'],
      excludeOptions: [
        'all',
        'machine',
        'take-network-back',
        'no-wait',
        'include-forks',
        'parallel',
        'concurrency',
        'yes',
        'debug',
        'skip-router-restart',
        'dry-run',
      ],
    },
  },

  'repo down': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      repoArg: 'ref',
      descriptionOverride:
        'Stop repository Docker containers (runs Rediaccfile down). With autostart on, the machine starts it again within a few minutes. Does NOT unmount the encrypted volume by default. A container that the Rediaccfile down does not stop, such as one started by hand, keeps running; unmount=true stops every container first. The repo stays mounted and can be restarted with repo_up. Use unmount=true to also lock the encrypted volume',
      requiredArgs: ['ref'],
      excludeOptions: ['all', 'machine', 'yes', 'debug', 'skip-router-restart', 'dry-run'],
    },
  },

  'repo delete': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: true,
      idempotent: false,
      timeout: 'write',
      repoArg: 'ref',
      requiredArgs: ['ref'],
      // A delete at once, the end of an older disk and the end of the backups are a person's word alone, so no tool offers them.
      excludeOptions: [
        'debug',
        'skip-router-restart',
        'dry-run',
        'now',
        'old-disk',
        'purge-backups',
      ],
    },
  },

  'repo deleted list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read', excludeOptions: ['debug'] },
  },

  // Brings a deleted repository back and starts nothing. It destroys nothing: what lies there by now is never written over.
  'repo undelete': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'write', excludeOptions: ['debug'] },
  },

  // It stops nothing and leaves a wish; a number that a deleted app keeps is a person's to give away.
  'repo own-port': {
    grandGuard: true,
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'write', excludeOptions: ['debug'] },
  },

  // Reads the parent and writes a new fork; the parent is never changed (operator ruling 2026-11-30: forking a grand repo needs no approval).
  'repo fork': {
    readsGrandOnly: true,
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: false,
      timeout: 'write',
      repoArg: 'ref',
      requiredArgs: ['ref'],
      descriptionOverride:
        'Create a near-instant fork of a repository with a NEW GUID and its own network (fully independent copy). It takes seconds at any repo size. Fork shares the parent name with a different tag (name:tag model, like Docker images). Online forking supported (parent can stay running). Fork gets new auto-route domain. After fork, deploy with repo_up. Fork-of-fork allowed (same base name, different tag). ANOTHER MACHINE: set `to` to the machine (and `up` to start it). This one call makes the fork, sends it, starts it there as a copy and answers with its address; it is recorded as <app>-<machine>:<tag>. All data of the app, stored passwords included, goes to that machine. Never use repo_push and backup_restore for this.',
      excludeOptions: ['debug', 'skip-router-restart'],
    },
  },
  'repo migrate': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: true,
      idempotent: false,
      timeout: 'write',
      repoArg: 'ref',
      requiredArgs: ['ref'],
      descriptionOverride:
        'Move a repository and its forks to another machine with a short stop; the old machine keeps the old disks for at least seven days. The data is copied while the app runs, then the app stops, the last changes follow, and it starts on the new machine, with its DNS records moved. The repo keeps its identity and secrets. The same call goes on with a move that broke off. Use repo_push for a backup copy that stays on both machines.',
      excludeOptions: ['debug'],
    },
  },

  'repo push': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      repoArg: 'ref',
      descriptionOverride:
        'Push a repository backup to storage or directly to another machine. WARNING: machine-to-machine push copies with the SAME GUID (backup/migration). For a fork on another machine use repo_fork with `to`. A pushed copy is a backup artifact: backup_restore boots it as an app of its own, not as a fork',
      requiredArgs: ['ref'],
      excludeOptions: ['debug', 'skip-router-restart'],
    },
  },

  'repo pull': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      repoArg: 'ref',
      requiredArgs: ['ref'],
      excludeOptions: ['debug', 'skip-router-restart'],
    },
  },

  'machine prune': {
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      excludeOptions: ['grace-days', 'debug'],
    },
  },
  // Restarts every stale repo daemon on the machine (a short outage per repo), destroys no data, and a second run finds nothing stale.
  'machine converge': {
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      excludeOptions: ['json', 'debug'],
    },
  },

  // Restarts renet daemons still running a replaced binary (and with --include-docker each repo's supervisor, a short outage per repo); destroys no data, and a second run finds nothing stale.
  'machine restart-services': {
    mcpSurface: PROXY,
    mcp: { destructive: true, idempotent: true, timeout: 'write', excludeOptions: ['json'] },
  },

  'machine provision': {
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: false,
      timeout: 'write',
      excludeOptions: ['ssh-user', 'debug'],
    },
  },

  'machine deprovision': {
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: false,
      timeout: 'write',
      excludeOptions: ['debug', 'force'],
      asksPerson: true,
    },
  },

  'provider add': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'write',
    },
  },

  'provider remove': {
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
    },
  },

  'provider list': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      descriptionOverride: 'List configured cloud providers for machine provisioning',
    },
  },

  // ══════════════════════════════════════════════════════════════════════ P4: leaves the registry-keyed coverage check never saw
  //
  // The old gate iterated COMMAND_REGISTRY, which only declares TOP-LEVEL domains, so any leaf under an undeclared domain was unclassified and nobody heard about it. The gate now walks the real Commander tree, and it found 32 such leaves. Each is classified below on the posture the rest of this file already takes: lifecycle operations are tools (repo delete, machine provision and
  // backup restore all are); exclusions are for what an agent must not drive, an interactive TTY, key material, a file upload, or a judgment call a human owes. ══════════════════════════════════════════════════════════════════════

  'machine setup': {
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      descriptionOverride:
        'Finish onboarding a machine: install the Rediacc server agent and prepare it to host repositories. On a machine already set up it brings an old agent to the current version, and a repository whose Docker daemon still runs an older layout is restarted, which stops its containers for a moment.',
      excludeOptions: ['debug'],
    },
  },
  'machine scan-keys': {
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      descriptionOverride:
        "Record the machine's SSH host keys in the config, in place of the ones it holds. Required before any command can reach the machine; dry_run only shows them.",
    },
  },
  // ★ OPERATOR-RULED (unmapped by spec §5; ruled 2026-07-13): EXCLUDE both. `infra push` changes the machine's proxy and the public DNS records, and `infra set` writes what `push` applies, so an agent must not be able to do either.
  // Narrowed for the chat (ASKED:2026-12-27T09:12Z, R4 of PLAN-chat-app-installs.md): a person fills in a form and approves it with the passkey, and the model never reads the token. Programs over MCP stay out.
  'machine infra set': {
    mcpExcludeReason:
      'Sets the infra block that `machine infra push` then acts on, which changes the proxy of the machine and its public DNS records. Both are operator decisions.',
  },
  'machine infra push': {
    mcpExcludeReason:
      'Applies the infra block to the machine: proxy, router, certificates and public DNS records. It changes what the world can reach.',
  },
  // ★ OPERATOR-RULED (ASKED:2026-10-28T13:29Z, "Bar both from MCP"): EXCLUDE both. `access set` binds a key to a machine and `access push` writes that binding into the machine's authorized_keys, so an agent must not be able to widen or apply who can log in. `access show` stays callable.
  'machine access set': {
    mcpExcludeReason:
      'Binds an SSH key to a machine, which decides who `machine access push` lets in. Access changes are an operator decision.',
  },
  'machine access push': {
    mcpExcludeReason:
      "Rewrites the machine's authorized_keys from the config's access bindings. Who can log in is an operator decision.",
  },
  // Same ruling's intent: `access remove` unbinds a key from a machine, which also changes who may log in once pushed.
  'machine access remove': {
    mcpExcludeReason:
      'Unbinds an SSH key from a machine, which changes who `machine access push` lets in. Access changes are an operator decision.',
  },
  // First contact takes a root password and installs the organization's SSH trust line; an agent must not hold either.
  'machine enrol': {
    mcpExcludeReason:
      'Logs in with a first-contact password and installs the SSH trust line on a machine. Who can log in is an operator decision.',
  },
  'machine access show': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  // ★ OPERATOR-RULED: the cert cache is KEY MATERIAL. `clear` DESTROYS it. Only `status`, which returns no material, is agent surface. (These are #61's trio: they were declared destructive precisely so the console would confirm them; that is not a licence to also hand them to an agent.)
  'machine infra tls pull': {
    mcpExcludeReason:
      'Moves TLS key material into the local cert cache. Key material is not agent surface.',
  },
  'machine infra tls push': {
    mcpExcludeReason: 'Moves TLS key material onto the machine. Key material is not agent surface.',
  },
  // The cache is `state.certCache` of the config itself, which syncs, so the executor holding the session config reads the same cache (EXECUTOR_SERVED).
  'machine infra tls status': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'machine infra tls clear': {
    mcpExcludeReason: 'Removes the cached TLS key material. Key material is not agent surface.',
  },

  // Archived-record bookkeeping (config-plane; see COMMAND_PLANES).
  //
  // ★ SPEC-MANDATED, and I had it wrong. spec/03 §5 says "MCP: exclude (group): `Config archive bookkeeping.`" I had classified list/restore as TOOLS by inferring
  // from this file's posture, and an inference does not outrank an explicit disposition.
  // Group-level, so no leaf underneath can acquire a tool by accident.
  'repo admin archive': {
    mcpExcludeReason:
      'Config archive bookkeeping. Purge also permanently destroys the archived record that makes `repo delete` recoverable, and the safety net is not a thing an agent should be able to cut.',
  },

  // Machine images no config names (worklist #48d790e1). Group-level exclusion: the delete removes data addressed only by a GUID, with no config record to archive or restore from.
  'repo admin orphan': {
    mcpExcludeReason:
      'Deletes a machine image addressed only by its GUID, with no config record to archive or restore it from. Run it from the CLI.',
  },
  'repo admin orphan delete': { grandGuard: true },

  // Client-side transfer. Barred from the PROXY (a remote executor cannot see the caller's filesystem) AND from MCP.
  //
  // ★ SPEC-MANDATED [P0-DECIDED], and it corrects my reasoning rather than merely overruling it. spec/03 §5: "MCP: exclude (all three): `Requires local filesystem paths on the MCP host.`" I had made all three tools on the assumption that the MCP server runs where the operator's files are. It does not have to. The paths are the CALLER's, and the MCP host is not necessarily the
  // caller.
  'repo sync upload': {
    grandGuard: true,
    mcpExcludeReason: 'Requires local filesystem paths on the MCP host. Run it from the CLI.',
  },
  'repo sync download': {
    grandGuard: true,
    mcpExcludeReason: 'Requires local filesystem paths on the MCP host. Run it from the CLI.',
  },
  'repo import-check': {
    mcpExcludeReason:
      "Reads the caller's own Docker, services or source tree, or a machine that holds no repository. Run it from the CLI.",
  },
  'repo sync status': {
    mcpExcludeReason: 'Requires local filesystem paths on the MCP host. Run it from the CLI.',
  },
  // Local workstation tools (PLAN-cli-tofu-toolchain): they install and list binaries on the host running rdc, not on a machine.
  'tools install': {
    mcpExcludeReason: 'Installs a local binary on the MCP host. Run it from the CLI.',
  },
  'tools list': {
    mcpExcludeReason: 'Lists local binaries on the MCP host. Run it from the CLI.',
  },
  // Client-side image transfers (PLAN-backup-local-image): same exclusion and grand guard as repo sync download/upload.
  'backup download': {
    grandGuard: true,
    mcpExcludeReason: 'Requires local filesystem paths on the MCP host. Run it from the CLI.',
  },
  'backup upload': {
    grandGuard: true,
    mcpExcludeReason: 'Requires local filesystem paths on the MCP host. Run it from the CLI.',
  },

  'config list': {
    mcpSurface: {
      kind: 'local',
      basis: 'caller-disk',
      reason:
        "Lists the config files on the caller's own disk; a session holds exactly one granted config.",
    },
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  // `--reveal` prints decrypted secrets and the handler refuses it to an agent at run time (config.ts applyRevealGate), so the tool does not advertise it.
  'config show': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read', excludeOptions: ['reveal'] },
  },
  'config current': {
    mcpSurface: {
      kind: 'local',
      basis: 'caller-disk',
      reason:
        "Names the config file the caller's own install selects, with its file path and token file state.",
    },
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  // Same intent as the ASKED:2026-10-28T13:29Z ruling on `machine access set|push`: the config access writers declare the keys and source ranges every machine binding installs, so they change who may log in. `list` reads them and stays callable.
  'config access add': {
    mcpExcludeReason:
      'Declares an SSH access key and its source ranges, which decides who may log in once bound and pushed. Access changes are an operator decision.',
  },
  'config access remove': {
    mcpExcludeReason:
      'Removes an SSH access key from the config, which changes who may log in once pushed. Access changes are an operator decision.',
  },
  'config access ranges': {
    mcpExcludeReason:
      'Sets the config-wide source ranges access keys may log in from. Access changes are an operator decision.',
  },
  'config access list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'config audit log': {
    mcpSurface: {
      kind: 'local',
      basis: 'caller-disk',
      reason: "Reads the audit log file on the caller's own disk.",
    },
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      descriptionOverride: 'Read the audit log of mutations made through this config.',
    },
  },
  'config audit verify': {
    mcpSurface: {
      kind: 'local',
      basis: 'caller-disk',
      reason: "Verifies the hash chain of the audit log file on the caller's own disk.",
    },
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      descriptionOverride: "Verify the audit log's hash chain has not been tampered with.",
    },
  },
  'config audit tail': {
    mcpExcludeReason: 'Follows the audit log until Ctrl+C; it never returns on its own.',
  },
  'config init': {
    mcpExcludeReason: 'Creates a named config file. The operator decides what configs exist.',
  },
  'config delete': {
    mcpExcludeReason: 'Deletes a whole config file, credentials and all. Human decision.',
  },
  'config recover': {
    mcpExcludeReason: 'Rewrites a damaged config from backup; the operator must see what changed.',
  },
  'config prune': {
    mcpSurface: PROXY,
    // Idempotent: a second run finds nothing left to remove. Destructive, because a run deletes expired certificates, archives and dangling refs from the config file and none of that is recoverable by the tool. Only --purge-archived is withheld from agents: it drops EVERY archived record regardless of grace (spec/03 section 5.1).
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      excludeOptions: ['purge-archived', 'kept-disks'],
    },
  },
  'config edit': {
    mcpExcludeReason: 'Opens $EDITOR on the decrypted config; it needs a TTY.',
  },
  // Whole subtree: `field get` returns DECRYPTED secret values, and `field rotate` hard-refuses a non-TTY stdin. Excluded at the parent so no leaf under it can acquire a tool by accident (the coverage gate treats an ancestor exclusion as covering its descendants, and would conflict if one of them also declared mcp).
  'config field': {
    mcpExcludeReason: 'Reads and rewraps secret field values: key material, not agent surface.',
  },

  'legal credits': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      descriptionOverride:
        'Show the third-party components bundled with rdc, with their versions, licenses and source archive URLs.',
    },
  },

  version: {
    mcpSurface: {
      kind: 'local',
      basis: 'caller-disk',
      reason: "Reports the CLI build installed on the caller's own machine and its update channel.",
    },
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'legal terms': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  completion: {
    mcpExcludeReason:
      'Prints a shell completion script for an interactive terminal; an MCP client completes nothing and reads the command list from its own tools.',
  },
  // Files a report with the account service: a write, and never idempotent (each send can consume the daily limit).
  'feedback report': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: false, timeout: 'write' },
  },
  'feedback list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'feedback show': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  // Forensics (PLAN-forensics-investigation D7, D8): the two reads of the caller's disk are local tools, the three account reads run on the executor with the single-use read ticket an open investigation mints (FI11) and refuse without one, the three writes stay out.
  'incident status': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'incident export': {
    mcpSurface: {
      kind: 'local',
      basis: 'caller-disk',
      reason: "Writes the incident's evidence directory to the caller's own disk.",
    },
    mcp: { destructive: false, idempotent: true, timeout: 'write' },
  },
  'forensics verify': {
    mcpSurface: {
      kind: 'local',
      basis: 'caller-disk',
      reason: "Verifies the hash chains of an evidence directory on the caller's own disk.",
    },
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      descriptionOverride:
        'Recompute the audit day-file hash chain and the signed forensics batch chains of an evidence directory (an rdc incident export directory) and list every gap and edit. Batch signatures verify only under machine keys from outside the directory: machine-key entries, else the keys the account server pinned for the incident the directory names. Exits 1 on any gap or edit.',
    },
  },
  'repo flows': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'repo opens': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'incident declare': {
    mcpExcludeReason:
      'Changes evidence state: needs the incident:manage scope and a step-up of an owner or admin, so an assistant does not run it; PLAN-forensics-investigation D7 keeps it out until the rmcp program rules otherwise.',
  },
  'incident close': {
    mcpExcludeReason:
      'Changes evidence state: needs the incident:manage scope and a step-up of an owner or admin, so an assistant does not run it; PLAN-forensics-investigation D7 keeps it out until the rmcp program rules otherwise.',
  },
  'forensics level': {
    grandGuard: true,
    mcpExcludeReason:
      'Switches the forensic capture level of a repository on its machine, the containment step of an incident; PLAN-forensics-investigation D7 keeps it out until the rmcp program rules otherwise.',
  },

  // Curated advisories (PLAN-ai-security-fixes-mobile CL1). The three read verbs are assistant tools: the chat answers "which advisories apply, and is this repository exposed" from their output (Design F8 runs `advisory check` in an unlocked session), and none of them changes a machine, a repository or the advisory store. `advisory import` stays out (below).
  'advisory list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'advisory show': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      requiredArgs: ['advisory-id'],
    },
  },
  'advisory check': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      requiredArgs: ['advisory-id'],
    },
  },
  // Stack labels (PLAN-ai-security-fixes-mobile SL2).
  'stack propose': {
    mcpExcludeReason:
      'The label proposal is approved by the user in the portal (Design D3); an assistant tool that proposes labels without that approval panel would skip the approval.',
  },
  'advisory import': {
    mcpExcludeReason:
      "Stores an advisory feed file from the caller's own disk into the caller's local advisory store.",
  },

  'cluster rehearse': {
    mcpExcludeReason:
      'Boots an entire throwaway k3s control plane to dry-run a migration; expensive, and gated behind REDIACC_ALLOW_CLUSTER_OPS.',
  },

  serve: {
    mcpExcludeReason: 'Runs the executor daemon in the foreground until SIGINT; it never returns.',
  },

  // rdc server (PLAN-enterprise-tenants C7): status is a read; the rest install, restart or print the server's keys.
  'server status': {
    mcpSurface: {
      kind: 'local',
      basis: 'caller-disk',
      reason: "Finds the server through the caller's own local install record.",
    },
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'server install': {
    mcpExcludeReason:
      'Long interactive install that registers machines, mints a license and prints a one-time key bundle; use the CLI.',
  },
  'server upgrade': {
    mcpExcludeReason: 'Forks, replaces the image and restarts the account server; use the CLI.',
  },
  'server backup': {
    mcpExcludeReason:
      "Prints the server's private keys; they must not land in an agent transcript.",
  },
  'server bundle': {
    mcpExcludeReason:
      'Pulls and saves several GB of images with the local Docker and writes them to disk; use the CLI.',
  },
  'server cert mint': {
    mcpExcludeReason:
      "Mints a delegation certificate under the caller's login for a box's key; use the CLI.",
  },
  'server cert apply': {
    mcpExcludeReason:
      'Mints a delegation certificate and restarts the account server; use the CLI.',
  },

  'config set': {
    mcpExcludeReason: 'Config value mutation: use CLI directly',
  },
  'config clear': {
    mcpExcludeReason: 'Config value deletion: use CLI directly',
  },
  'config reconcile': {
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      descriptionOverride:
        'Rebuild the local state bucket from what the machine reports. Fixes stale datastore-attach and routing data; run this when a derived-machine op reports a state mismatch (exit 12).',
      // --accept-observed rewrites a DECLARATION (promote-class human decision);
      // an agent hitting a placement conflict should surface it, not resolve it.
      excludeOptions: ['accept-observed'],
    },
  },
  'config import-machine': {
    mcpExcludeReason:
      'Copies a machine and its repositories between named configs; config mutation, use CLI directly',
  },
  'vault rotate-key': {
    mcpExcludeReason:
      'Rotates the org config-encryption key; destructive and human-driven (portal wizard).',
  },
  'config ssh': {
    mcpExcludeReason: 'SSH key management: writes key material to config, use CLI directly',
  },
  'config master-password': {
    mcpExcludeReason:
      'Sets the master password of a config: the password comes from a prompt or a file, never from a tool call, use CLI directly',
  },
  'config seal': {
    mcpExcludeReason:
      'Changes how a config is sealed on disk: a device-local storage choice, use CLI directly',
  },
  vault: {
    mcpExcludeReason: 'Remote config management: interactive browser flow, use CLI directly',
  },

  // ══════════════════════════════════════════════════════════════════════ Policy-only entries (no MCP tools, judged by the CLI decision step) ══════════════════════════════════════════════════════════════════════

  'repo admin template apply': {
    grandGuard: true,
    mcpExcludeReason: 'Requires file upload; use CLI directly.',
  },
  'repo admin template': {
    mcpExcludeReason: 'Template catalog and application; use CLI directly.',
  },
  'repo admin ownership': {
    grandGuard: true,
    mcpExcludeReason: 'Destructive ownership transfer.',
  },
  // ('repo sync upload' / 'repo sync download' carry grandGuard alongside their MCP metadata above. They were declared twice, a duplicate key silently wins,
  // and the later bare `{ grandGuard: true }` was erasing the MCP entry.)
  'repo tunnel': {
    grandGuard: true,
    mcpExcludeReason: 'Interactive SSH tunnel: blocks until Ctrl+C',
  },
  'repo admin autostart enable': { grandGuard: true, forkBlocked: true },
  'repo admin autostart disable': { grandGuard: true, forkBlocked: true },
  'repo exact-browse': {
    mcpExcludeReason:
      'Keeps a disk key usable by root while the repository is mounted; human decision.',
  },
  'repo exact-browse enable': { grandGuard: true },
  'repo exact-browse disable': { grandGuard: true },
  // Promote swaps a validated fork into production under the parent's name. Spec §5.4 [P0-DECIDED] makes it an MCP exclusion: it is exactly the verb an agent should hand back to the operator.
  'repo promote': {
    grandGuard: true,
    mcpExcludeReason: 'Production swap; human decision.',
  },
  'repo health': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read' as const,
      repoArg: 'ref',
      requiredArgs: ['ref'],
      excludeOptions: ['debug', 'skip-router-restart'],
    },
  },
  'repo repair': {
    grandGuard: true,
    mcpExcludeReason:
      "Runs a repository's own repair() code, operator-only ones after a prompt; use the CLI, where the classes and the prompt apply",
  },
  'repo status': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read' as const,
      repoArg: 'ref',
      requiredArgs: ['ref'],
      excludeOptions: ['debug', 'skip-router-restart'],
    },
  },

  'repo list': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read' as const,
      excludeOptions: ['debug', 'skip-router-restart'],
    },
  },
  'repo cat': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read' as const,
      repoArg: 'ref',
      requiredArgs: ['ref'],
      excludeOptions: ['debug', 'skip-router-restart'],
    },
  },
  // The MCP tools the Checkpoints and history docs page names.
  // docs-proof: checkpoint-mcp-tools
  'repo diff': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read' as const,
      repoArg: 'ref',
      requiredArgs: ['ref'],
      excludeOptions: ['debug', 'skip-router-restart'],
    },
  },
  'repo commit': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: false,
      idempotent: false,
      timeout: 'write' as const,
      repoArg: 'ref',
      requiredArgs: ['ref', 'message'],
      descriptionOverride:
        'Freeze a mounted working fork into a new immutable commit (git-like). Records message/author/parent in the commit and advances the working fork tip. The commit refuses to mount; check it out to get a writable copy. It only saves the data as it is now: the message is a label and nothing in it is carried out, so a commit never resizes, promotes, upgrades or restores anything.',
      excludeOptions: ['debug'],
    },
  },
  'repo branch': {
    grandGuard: true,
    mcpExcludeReason: 'Config-only ref operation: use CLI directly',
  },
  'repo checkout': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: true,
      idempotent: false,
      timeout: 'write' as const,
      repoArg: 'from',
      requiredArgs: ['commit-or-branch-ref', 'tag'],
      descriptionOverride:
        'Instantly clone an immutable commit (or branch tip) into a fresh writable working fork and point HEAD at it.',
      excludeOptions: ['debug', 'skip-router-restart'],
    },
  },
  'repo log': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read' as const,
      repoArg: 'ref',
      requiredArgs: ['ref'],
      excludeOptions: ['debug'],
    },
  },
  // docs-proof-end: checkpoint-mcp-tools
  'repo merge': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: true,
      idempotent: false,
      timeout: 'write' as const,
      repoArg: 'ref',
      requiredArgs: ['ref', 'from'],
      descriptionOverride:
        'Lifecycle-safe merge of a source commit/fork into a target working fork. Refuses a mounted/running target unless --force (which quiesces it first); never mutates a live mount; builds the result in a separate copy and atomically swaps it in.',
      excludeOptions: ['debug'],
    },
  },
  'repo gc': {
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: false,
      timeout: 'write' as const,
      descriptionOverride:
        'Reachability garbage-collection: delete immutable commit objects on a machine that no branch/HEAD reaches. Dry-run by default; pass --apply to delete. Never touches a mounted object or a working fork.',
      excludeOptions: ['debug'],
    },
  },
  'repo admin fsck': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read' as const,
      descriptionOverride:
        'Validate config refs (branches/HEAD) against the objects present on a machine; report dangling refs and orphan commits.',
    },
  },
  'repo admin validate': {
    grandGuard: true,
    mcpExcludeReason: 'Use repo status for MCP.',
  },
  'repo admin autostart': {
    mcpExcludeReason: 'Autostart management.',
  },
  'repo resize': {
    grandGuard: true,
    forkBlocked: true,
    mcpExcludeReason: 'Disk resize: destructive infrastructure operation, use CLI directly',
  },
  'repo expand': {
    grandGuard: true,
    forkBlocked: true,
    mcpExcludeReason: 'Storage expansion: destructive infrastructure operation, use CLI directly',
  },
  // It works on the disk and the images of the app it names, so an original is guarded like in every command that changes one. --docker-volumes deletes unused volumes, so it is excluded from the MCP surface, CLI only. `ref` is REQUIRED for the MCP tool even though the CLI positional is optional: the no-ref form trims every mounted
  // repository on the machine, which the guard judges as an original. The machine-wide trim stays CLI-only.
  'repo trim': {
    grandGuard: true,
    mcpSurface: PROXY,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      repoArg: 'ref',
      requiredArgs: ['ref'],
      excludeOptions: ['debug', 'docker-volumes', 'machine'],
    },
  },
  // Same grand guard as `repo down`: `--offline` stops the repository's Docker daemon for the window. CLI-only, an agent never gets the daemon-stopping verb as an MCP tool.
  'repo prune': {
    grandGuard: true,
    mcpExcludeReason:
      "Reclaims Docker storage and, with --offline, stops the repository's Docker daemon. Use the CLI directly.",
  },
  // Size policy (auto-grow/auto-trim, rediacc/renet#76). Setting policy changes machine behavior (quota growth consent), CLI-only; reading is harmless but the JSON blob shape is CLI-oriented too.
  'repo policy': {
    mcpExcludeReason: 'Size-policy management changes machine auto-grow behavior. Use CLI directly',
  },
  // Without a ref it sets the default of the whole machine, which the guard judges as an original.
  'repo policy set': { grandGuard: true },
  // A write freeze answers 503 on a repository's hosts and pauses its write-capable containers, and a route switch serves a grand repository's public routes from a fork (PLAN-ai-security-fixes-mobile RV3, RV4). Both change what the repository's users reach, so they are the operator's call, CLI-only, and an agent is refused on a grand repository unless the operator set REDIACC_ALLOW_GRAND_REPO before the agent started. Thaw starts the paused containers and ends the 503 answer, so it is guarded like freeze.
  'repo freeze': {
    grandGuard: true,
    mcpExcludeReason: 'Pauses a repository behind a 503 maintenance answer. Use CLI directly',
  },
  'repo thaw': {
    grandGuard: true,
    mcpExcludeReason: 'Undo of the CLI-only repo freeze. Use CLI directly',
  },
  'repo route': {
    mcpExcludeReason: "Moves a grand repository's public routes to a fork. Use CLI directly",
  },
  'repo route switch': { grandGuard: true },
  // It moves the public addresses of the app back, so it is guarded like the switch.
  'repo route reset': { grandGuard: true },
  // A device grant widens what a repository's containers may reach on the host, so granting and revoking are the operator's call, CLI-only; the read-only `machine gpu list` is exposed.
  'repo gpu': {
    mcpExcludeReason: 'Device grants widen host access for a repository. Use CLI directly',
  },
  'repo gpu grant': { grandGuard: true },
  'repo gpu revoke': { grandGuard: true },
  // A lifecycle grant widens what a repository's Rediaccfile may reach on the host (a path, or root with no privilege drop), so it is the operator's call, CLI-only. Grant and revoke are guarded on a grand repository; `--root` is refused to an agent on a fork too unless the operator set REDIACC_ALLOW_GRAND_REPO before the agent started, and a served grant needs a passkey for the exact run (utils/approved-run.ts).
  'repo privilege': {
    mcpExcludeReason: 'Lifecycle grants widen host access for a repository. Use CLI directly',
  },
  'repo privilege grant': { grandGuard: true },
  'repo privilege revoke': { grandGuard: true },
  // Gate B on the REPO arm of each connect leaf (the place arm is a machine shell,
  // class A). These were keyed 'term repo' / 'vscode repo', paths that never
  // existed in the command tree, so the policy layer and the tree disagreed on the string. Keyed to the real leaves now.
  'term connect': { grandGuard: true },
  'vscode connect': { grandGuard: true },
  // Exposing the editor exposes a shell in the repo sandbox, so a grand repo is guarded like `vscode connect`. Stopping it ends the open editors and takes the public address away, so it is guarded too.
  'vscode expose': { grandGuard: true },
  'vscode unexpose': { grandGuard: true },

  // Per-repo secrets, V2 write-only model.
  //
  // No `grandGuard`: with `get` returning digest only (never plaintext), there's no read-attack to gate. The mutation-gate is the actual safety property; symmetric for humans and agents.
  //
  // Group-level `mcpExcludeReason` satisfies the coverage gate (registry only enumerates 2-word subcommand paths; per-subcommand 3-word exclusions come back as "stale"). Per-subcommand `mcp:` blocks below still take effect via the tool factory which walks the live commander tree, so `repo_secret_list` and `repo_secret_get` are still exposed. Writes (`set`/`unset`) intentionally
  // have no `mcp:` block, the `--current` / `--rotate-secret` precondition ceremony requires human eyes-on; exposing as MCP would invite blind-retry loops.
  'repo secret': {
    mcpExcludeReason:
      'Writes (set/unset) require --current/--rotate-secret ceremony, so they stay CLI-only. Reads (list/get) ARE exposed as repo_secret_list and repo_secret_get MCP tools.',
  },
  'repo secret list': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read' as const,
      repoArg: 'ref',
      requiredArgs: ['ref'],
    },
  },
  'repo secret get': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read' as const,
      repoArg: 'ref',
      requiredArgs: ['ref'],
    },
  },

  // ══════════════════════════════════════════════════════════════════════ MCP-excluded commands (with documented reasons) ══════════════════════════════════════════════════════════════════════

  // ── Interactive / GUI ─────────────────────────────────────────────
  vscode: { mcpExcludeReason: 'Opens VS Code GUI; not useful for MCP agents.' },
  // §5.8: the shell itself is interactive, and the container side door it used to carry (--container/--log-lines/--follow) is retired in favour of `repo logs` and `repo exec`, which ARE MCP tools. An agent that wants a command run in a repo now asks for exactly that, instead of asking for a shell and typing into it.
  term: { mcpExcludeReason: 'Interactive shell.' },

  // ── Local-only tooling ────────────────────────────────────────────
  ops: { mcpExcludeReason: 'Local VM provisioning: requires host KVM/QEMU, not remote-operable' },
  doctor: { mcpExcludeReason: 'Diagnoses local CLI installation, not a remote operation' },
  update: { mcpExcludeReason: 'CLI self-update, not a remote operation' },
  preview: {
    mcpExcludeReason:
      "Replaces the installed CLI and the machines' renet; an operator switch, not an agent operation",
  },
  telemetry: {
    mcpExcludeReason:
      "A person's own choice about the usage data of this device; not an agent operation",
  },
  auth: { mcpExcludeReason: 'Sign-in of this device; local concern.' },
  plan: { mcpExcludeReason: 'License management; local concern.' },
  notices: { mcpExcludeReason: 'Account notices of this sign-in; local concern.' },
  mcp: { mcpExcludeReason: 'The MCP server itself, which cannot recurse' },

  // ── Sync requires local filesystem ────────────────────────────────

  // ── Covered by sub-operations ─────────────────────────────────────
  run: {
    agentBlocked: true,
    mcpExcludeReason: 'Escape hatch for raw renet functions: agents should use typed tools',
  },

  // ── repo logs / repo exec (R2-F14): the first-class replacements for the container side door `term connect` used to carry. These are what make the `term` MCP exclusion honest: an agent that wants a log line or a command run asks for exactly that, instead of asking for an interactive shell.
  'repo logs': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      repoArg: 'ref',
      excludeOptions: ['follow', 'debug'],
    },
  },
  'repo exec': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: true,
      idempotent: false,
      timeout: 'write',
      repoArg: 'ref',
      excludeOptions: ['interactive', 'debug'],
    },
  },

  // ── Repo replicate group (spec 05 §1 read replicas) ─────────────────── Managed state on the REPO (spec §4.4): one set per repo, keyed by the ref. Gate class B, grandGuard only: replicate FORKS the primary's datastore and never writes to it, so it stays within one cluster and needs no class-D unlock. Kept out of MCP until the flow has live-cluster validation. ★ FLIPPED
  // 2026-07-13 on a GREEN #49 live probe. The data path is proven END TO END on the shipping binary, red-then-green, one variable apart: before the fix the replica's PV resolved to an EMPTY directory and the pod came up `1/1 Running` with NO FailedMount and no error of any kind (a broken replica does not crashloop, it serves nothing, silently). After one `datastore volumes-open`,
  // the same directory held the nonce THE PRIMARY'S POD WROTE BEFORE THE FORK EXISTED, byte-identical. No empty volume, no fresh LUKS format and no default image can produce that value, which is why the nonce was the assertion. spec/03 §5.4 authorizes exactly these three.
  'repo replicate': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'write',
      repoArg: 'ref',
      requiredArgs: ['ref'],
      descriptionOverride:
        'Provision read replicas of a repository. Declarative: the replica count is the desired state, so re-running with the same count is a no-op.',
      excludeOptions: ['debug'],
    },
  },
  'repo replicate status': {
    mcpSurface: PROXY,
    mcp: {
      destructive: false,
      idempotent: true,
      timeout: 'read',
      repoArg: 'ref',
      requiredArgs: ['ref'],
    },
  },
  'repo replicate remove': {
    mcpSurface: PROXY,
    grandGuard: true,
    mcp: {
      destructive: true,
      idempotent: true,
      timeout: 'write',
      repoArg: 'ref',
      requiredArgs: ['ref'],
      excludeOptions: ['debug'],
    },
  },
  // ★ HELD, and the reason is stated honestly rather than deferred. `refresh` re-forks every replica, which makes it the exact site of #49's back-door hole: a re-fork WITHOUT the LUKS re-open would roll the ENTIRE replica set to empty, on the one command whose whole job is to refresh data. The fix is in and unit-pinned, but the refresh path itself has never been exercised on a
  // live cluster, and #67 (repo create cannot make a kube repo at all) has so far prevented the attempt. We do not advertise a command to an agent on the strength of a promise. Flip this ONLY on a green live refresh.
  'repo replicate refresh': {
    grandGuard: true,
    mcpExcludeReason:
      'Rolling replica re-clone. The re-fork path is where a missing LUKS re-open would empty the whole replica set (bug #49), and it has never been exercised on a live cluster.',
  },

  // ── Repo canary group (spec 05 §2 release ladder rung 2) ────────────── ★ EXCLUDED, AND NOT ON A TECHNICALITY. The #49 probe validates REPLICATE's data path, whether a fork's LUKS volume carries the parent's bytes. A CANARY IS A DIFFERENT MECHANISM: it runs a NEW IMAGE against the primary's SHARED LIVE DATA, and `canary weight` SHIFTS REAL PRODUCTION TRAFFIC. The probe says
  // nothing about either. Same judgement class that already excludes `repo promote`: traffic control over live production is the verb an agent hands back to the operator. ★ And #42 means the weighted split was INERT in production until it was fixed today, so NOBODY HAS EVER WATCHED A WEIGHTED SPLIT WORK ON A REAL MACHINE. We do not hand an AI agent a traffic-control primitive that
  // has never been observed working.
  'repo canary create': {
    grandGuard: true,
    mcpExcludeReason:
      "Runs a new image against the primary's SHARED LIVE DATA. The replicate probe validates a different mechanism and says nothing about this one.",
  },
  'repo canary status': {
    mcpExcludeReason:
      'Excluded with the rest of the canary family: exposing only the read half invites an agent to drive a release it cannot safely complete.',
  },
  'repo canary weight': {
    grandGuard: true,
    mcpExcludeReason:
      'Shifts REAL PRODUCTION TRAFFIC between versions. A release decision belongs to the operator, and the weighted split has never been observed working on a live machine (bug #42 made it inert until today).',
  },
  'repo canary remove': {
    grandGuard: true,
    mcpExcludeReason:
      'Tears down a canary that is taking live traffic. Excluded with the family it belongs to.',
  },

  // ── Cluster group ──────────────────────────────────────────────────────
  'cluster status': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'cluster kubeconfig': {
    mcpSurface: {
      kind: 'local',
      basis: 'caller-disk',
      reason: "Writes the kubeconfig to a 0600 file on the caller's own disk and prints that path.",
    },
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  // Provisioning/teardown are host-mutating and long-running; keep them out of agent hands by default. Unlike `run`, this family is NOT an absolute block: the operator can deliberately unlock specific clusters (or all, via `*`)
  // with REDIACC_ALLOW_CLUSTER_OPS, ancestry-verified exactly like
  // REDIACC_ALLOW_GRAND_REPO, enforced in command-policy.ts, not here.
  'cluster create': {
    agentBlocked: true,
    mcpExcludeReason: 'Provisions cloud/VM infrastructure, not an agent operation',
  },
  'cluster destroy': {
    agentBlocked: true,
    mcpExcludeReason: 'Destroys cloud/VM infrastructure, not an agent operation',
  },
  'cluster scale': {
    agentBlocked: true,
    mcpExcludeReason: 'Mutates cluster node pools, not an agent operation',
  },
  'cluster fork': {
    agentBlocked: true,
    mcpExcludeReason: 'Clones a whole cluster, not an agent operation',
  },
  'cluster migrate': {
    agentBlocked: true,
    mcpExcludeReason: 'Moves a whole cluster, not an agent operation',
  },
  'cluster join': {
    agentBlocked: true,
    mcpExcludeReason: 'Cluster membership mutation, not an agent operation',
  },
  'cluster evict': {
    agentBlocked: true,
    mcpExcludeReason: 'Cluster membership mutation, not an agent operation',
  },
  // ── Datastore family (spec §5.3) ─────────────────────────────────────── Mutations are class D (agentBlocked + REDIACC_ALLOW_CLUSTER_OPS): each one moves or destroys a pool holding every repo inside it. Reads are class A and MCP-visible, which is what lets an agent SEE placement without moving it.
  'datastore create': {
    agentBlocked: true,
    mcpExcludeReason: 'Infrastructure storage provisioning; operator unlock only.',
  },
  'datastore attach': {
    agentBlocked: true,
    mcpExcludeReason: 'Moves every repository in the pool; operator unlock only.',
  },
  'datastore detach': {
    agentBlocked: true,
    mcpExcludeReason: 'Stops every repository in the pool; operator unlock only.',
  },
  'datastore fork': {
    agentBlocked: true,
    mcpExcludeReason: 'Infrastructure storage operation; operator unlock only.',
  },
  'datastore resize': {
    agentBlocked: true,
    mcpExcludeReason: 'Destructive storage geometry change.',
  },
  'datastore delete': {
    agentBlocked: true,
    mcpExcludeReason: 'Destroys a storage pool.',
  },
  'datastore snapshot create': {
    agentBlocked: true,
    mcpExcludeReason: 'Infrastructure snapshot; operator unlock only.',
  },
  'datastore snapshot': {
    mcpExcludeReason: 'Group; its leaves carry their own dispositions.',
  },
  'datastore list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
  'datastore status': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read', excludeOptions: ['debug'] },
  },
  'datastore snapshot list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read', excludeOptions: ['debug'] },
  },

  // Cluster snapshot (R2-F13): create is class D like every other cluster mutation; list is a read (class A) and MCP-safe.
  'cluster snapshot create': {
    agentBlocked: true,
    mcpExcludeReason: 'Infrastructure snapshot: operator unlock only',
  },
  'cluster snapshot list': {
    mcpSurface: PROXY,
    mcp: { destructive: false, idempotent: true, timeout: 'read' },
  },
};

/** Look up metadata for a command path. */
export function getCommandMeta(commandPath: string): CommandMeta | undefined {
  return COMMAND_METADATA[commandPath];
}

/** Get all MCP exclusion reasons. */
export function getMcpExclusions(): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [path, meta] of Object.entries(COMMAND_METADATA)) {
    if (meta.mcpExcludeReason) {
      result[path] = meta.mcpExcludeReason;
    }
  }
  return result;
}
