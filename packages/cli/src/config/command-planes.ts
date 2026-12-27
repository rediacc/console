/**
 * Command planes, where each command actually executes.
 *
 * A plane is a claim the web console and the `rdc --proxy` thin client trust:
 * a machine-plane command is offered for remote execution on the operator's
 * behalf, a config-plane command is not. Nothing in the type system checks it,
 * so two gates do: check-command-planes.ts cross-checks every plane against the
 * import graph, and plane-coverage.test.ts fails when a command resolves none.
 *
 * Kept separate from command-metadata.ts because planes resolve by ancestor
 * inheritance (a domain entry is the default, the rest are exceptions), which
 * none of the MCP or policy annotations do, and because that file is already
 * at its max-lines budget.
 */

/**
 * - `machine`: reaches a customer machine, renet execute (services/executor/
 *   local-executor), services/machine/*, remote/ssh, remote/sftp, or
 *   services/tofu.
 * - `config`: only reads or writes local CLI config and resource state.
 * - `other`: neither, local tooling (self-update, diagnostics, local KVM dev
 *   VMs, the MCP server) and account-server HTTPS calls (licensing, the
 *   encrypted remote-config store). An account-server call is NOT `machine`.
 */
export type CommandPlane = 'config' | 'machine' | 'other';

export interface PlaneMeta {
  plane?: CommandPlane;
  /**
   * The command's default invocation needs a TTY or never returns on its own:
   * an interactive shell, $EDITOR, a tunnel or stream held until Ctrl+C, or a
   * browser callback. Such commands cannot be driven by a headless executor or
   * a web console, so they are never proxyable regardless of plane.
   */
  interactive?: boolean;
}

/**
 * Domain entries are the default; everything else is an exception that breaks
 * its domain's default, with the evidence for it.
 */
export const COMMAND_PLANES: Record<string, PlaneMeta> = {
  // ── Domain defaults ───────────────────────────────────────────────────
  machine: { plane: 'machine' },
  repo: { plane: 'machine' },
  // The packages are built into rdc: `list` and `show` read no config and reach no machine.
  blueprint: { plane: 'machine' },
  'blueprint list': { plane: 'other' },
  'blueprint show': { plane: 'other' },
  cluster: { plane: 'machine' },
  term: { plane: 'machine' },
  // Every `job` verb SSHes to a machine to drive `renet job ...` against its spool. Not interactive: even `logs --follow` streams to stdout and ends on its own when the job finishes, so a headless executor can drive it.
  job: { plane: 'machine' },
  datastore: { plane: 'machine' },
  vscode: { plane: 'machine' },
  // schedule/run/status/cancel/list/restore all reach a machine (systemd timers, renet, SSH). Only the `strategy` subgroup is config-only (see below).
  backup: { plane: 'machine' },
  config: { plane: 'config' },
  // auth login/logout/register/token are account-server HTTPS, and auth status reads the local token; the plan -m forms are not (below).
  auth: { plane: 'other' },
  plan: { plane: 'other' },
  notices: { plane: 'other' },
  // Local KVM/QEMU dev VMs, driven by spawning the *local* renet binary (services/executor/ops-executor). Never uses the machine-plane services.
  ops: { plane: 'other' },
  doctor: { plane: 'other' },
  legal: { plane: 'other' },
  feedback: { plane: 'other' },
  // The forensics reads are account-server HTTPS (the investigation API); `forensics verify` reads a local evidence directory.
  // `incident declare` writes the account record and runs its machine steps as child `rdc` commands, so it imports no machine-plane service.
  incident: { plane: 'other' },
  forensics: { plane: 'other' },
  // The `forensics_level` renet function on the repository's machine.
  'forensics level': { plane: 'machine' },
  // Curated advisories (PLAN-ai-security-fixes-mobile CL1): list, show and import read the account server's public signed feed and the locally imported feed files.
  advisory: { plane: 'other' },
  // The probe spec runs over the repository's Docker daemon through renet's container_list, container_inspect and container_exec.
  'advisory check': { plane: 'machine' },
  // Stack labels (PLAN-ai-security-fixes-mobile SL2): the proposal reads the repository's containers through renet's container_list and container_exec.
  stack: { plane: 'machine' },
  version: { plane: 'other' },
  // Prints a shell completion script built from the generated contract; reads no config and reaches no machine.
  completion: { plane: 'other' },
  tools: { plane: 'other' },
  update: { plane: 'other' },
  // `use` and `status` read and write this config, the installed CLI and the preview's public endpoints. `leave` also switches each touched server's renet back over SSH, so it reaches a machine; it asks before it does and replaces the local CLI, so it is interactive and never offered to a headless executor.
  preview: { plane: 'other' },
  'preview leave': { plane: 'machine', interactive: true },
  // Reads and writes one file of this device; no config and no machine.
  telemetry: { plane: 'other' },
  mcp: { plane: 'other' },

  // ── machine: config-CRUD leaves only touch the config file ───────────── add/remove/list write or read the config record; provider add/remove/list register cloud-provider credentials in the config; `infra set`/`show` edit the machine's infra block in the config; `infra tls status`/`clear` read and clear the LOCAL cert cache. All would produce the CALLER's answer, so they must
  // stay config-plane inside a machine-default domain (spec/03 §4.9). `setup`, `scan-keys`, `infra push`, `infra tls pull`/`push`, provision, deprovision, prune, health, status all reach the machine via the default.
  'machine list': { plane: 'config' },
  'machine add': { plane: 'config' },
  'machine remove': { plane: 'config' },
  // Reads the host keys of an address that is in no config; no machine of the config is reached, so there is no machine job.
  'machine fingerprint': { plane: 'other' },
  provider: { plane: 'config' },
  'machine infra set': { plane: 'config' },
  'machine infra show': { plane: 'config' },
  'machine access set': { plane: 'config' },
  'machine access remove': { plane: 'config' },
  'machine access show': { plane: 'config' },
  'machine infra tls status': { plane: 'config' },
  'machine infra tls clear': { plane: 'config' },

  // ── backup: named strategy records are config-only; the rest reach a machine ─ `backup strategy set/remove/list/show` edit strategy records in the config (backup-strategy.ts imports no executor or SSH).
  'backup strategy': { plane: 'config' },
  // `backup store key set|remove` writes one secret of the config; `set` reads the list of the stores from the account server and reaches no machine.
  'backup store': { plane: 'config' },
  // `backup usage`/`backup manifests` are account-tunnel READS (accountServerFetch), not machine executor commands, control-plane, so `other` (like `subscription`). `backup verify` DOES reach a machine (backup_verify verb), so it keeps the backup-domain machine default.
  'backup usage': { plane: 'other' },
  'backup reconcile': { plane: 'other' },
  'backup manifests': { plane: 'other' },
  // `backup retention` (and its set/clear children) is the same shape: it reads and writes the policy through accountServerFetch and never touches a machine. Without these entries it inherits the backup-domain MACHINE default and becomes proxyCapable, which would offer a policy that decides what gets DELETED for execution against the wrong target.
  'backup retention': { plane: 'other' },
  'backup retention set': { plane: 'other' },
  'backup retention clear': { plane: 'other' },
  // `preview` reads the policy and manifests through accountServerFetch; `snapshots delete` deletes manifests through it. Neither touches a machine.
  'backup retention preview': { plane: 'other' },
  'backup snapshots delete': { plane: 'other' },
  // The delayed-deletion window and `undelete` are accountServerFetch calls against the control plane; no machine is reached. (`backup churn` drives a machine and keeps the backup domain's machine default.)
  'backup immutability show': { plane: 'other' },
  'backup immutability set': { plane: 'other' },
  'backup undelete': { plane: 'other' },
  // `purge` deletes a whole lineage through accountServerFetch, the same control-plane call as `snapshots delete`; no machine is reached.
  'backup purge': { plane: 'other' },

  // ── repo: config-side ref and secret ops, and the local template catalog ─ The one git-like ref op that never leaves the config: it rewrites the repository's `branches` map. (`repo log`, `commit`, `checkout`, `merge`, `gc` and `fsck` all read or write objects on the machine.)
  // Docker-storage classification and reclaim run through renet on the machine (`repository_docker_prune`).
  'repo prune': { plane: 'machine' },
  'repo branch': { plane: 'config' },
  // The repo ref resolves from this config; the rows come from the account server's forensics store, not from the machine.
  'repo flows': { plane: 'other' },
  'repo opens': { plane: 'other' },
  // The store IS the encrypted config (repo-secrets-store imports no executor or SSH). Values reach the machine later, via `repo up`.
  'repo secret': { plane: 'config' },
  // Resource-state reads; the rest of both families dispatch to the machine.
  'repo replicate status': { plane: 'config' },
  'repo canary status': { plane: 'config' },
  // Archived-record bookkeeping: list/restore/purge write the config's archive map and nothing else (a purge only asks the machines which disks they still keep). These
  // leaves were `config repository {list,restore,purge}-archived`, config-plane by
  // their old domain's default, and the §5.4 relocation into `repo` silently flipped them to repo's MACHINE default, which made them proxyCapable. Through the proxy that is a wrong-target bug in the §4.9 sense: the effect is the CALLER's config, so a remote `archive purge` would permanently delete the proxy host's archived records instead. The plane gate cannot see this, it
  // checks domains, not leaves, and `repo` plainly reaches machines.
  'repo admin archive': { plane: 'config' },
  // Prints the compiled-in catalog (templates/embedded.generated.ts). No config, no machine. `repo admin template apply` inherits repo's machine default. Moved under `repo admin` with its command in w2b (§5.4).
  'repo admin template list': { plane: 'other' },
  // Holds an SSH tunnel open until Ctrl+C.
  'repo tunnel': { interactive: true },

  // ── cluster ─────────────────────────────────────────────────────────── Prints the cluster's config block (configService.listClusters); it does not query the live cluster, so it is the one config-plane leaf in the domain.
  'cluster status': { plane: 'config' },

  // ── config: machine/provider/infra/cert-cache moved to the `machine` noun ─ (their planes now live under `machine …` above). `config reconcile` reaches every machine (renet list all) to rebuild state, so it is honestly machine-plane, and it is config's ONLY machine leaf, which keeps Rule 2 satisfied now that the machine/infra leaves left. It is barred
  // from the proxy (PROXY_EXCLUSIONS) because its effect is the CALLER's state.
  'config reconcile': { plane: 'machine' },
  // Rotates the ORGANIZATION's config-encryption key via the account server (HTTPS), not a machine.
  'vault rotate-key': { plane: 'other' },
  // The zero-knowledge config store on the account server (HTTPS), not a machine.
  vault: { plane: 'other' },
  // Opens a browser and blocks polling the server relay until the handoff arrives or the code expires.
  'vault enable': { interactive: true },
  // $EDITOR round-trip on the decrypted config (unless --dump/--apply).
  'config edit': { interactive: true },
  // Hard-refuses a non-TTY stdin before re-wrapping field keys.
  'config field rotate': { interactive: true },
  // watchFile-based follow; never exits on its own.
  'config audit tail': { interactive: true },

  // ── vscode: only connect and the remote code-server lifecycle are remote ─ list/cleanup edit the local ~/.ssh/config block; check probes the local VS Code install. (`vscode serve status`/`stop` inherit machine: they drive the remote code-server over SSH.)
  'vscode list': { plane: 'config' },
  'vscode cleanup': { plane: 'config' },
  'vscode check': { plane: 'other' },
  // Launches the local VS Code GUI, or holds an SSH tunnel open until SIGINT.
  'vscode connect': { interactive: true },

  // ── term ────────────────────────────────────────────────────────────── `term connect -c "<cmd>"` is a non-interactive one-shot, but the default invocation is an interactive `ssh -tt` with stdio inherited.
  'term connect': { interactive: true },

  // ── subscription: the -m forms push license contracts over SSH ───────── Each SFTPs renet to the machine and runs `renet repository license-*` on it, so they are machine-plane even though the domain default is `other`. w2b flattened `activation status` / `repo status` into `status -m`, and
  // `refresh {activation,repos,repo}` into `refresh [-m] [--repo]`, so `status`
  // is now a machine-plane exception too (the account-only form was not).
  'plan status': { plane: 'machine' },
  'plan refresh': { plane: 'machine' },

  // ── ops ─────────────────────────────────────────────────────────────── Spawns `ssh` with stdio inherited into a local dev VM.
  'ops ssh': { interactive: true },

  // ── serve ───────────────────────────────────────────────────────────── The executor daemon. `plane: machine` is honest, running machine operations on a caller's behalf is its entire job, and it imports local-executor to do it. `interactive` because it listens until SIGINT and never returns, which is also what keeps it out of the proxy: forwarding `rdc serve` to an executor
  // would ask the executor to start another one.
  serve: { plane: 'machine', interactive: true },

  // ── server ──────────────────────────────────────────────────────────── The self-hosted account server as a repo: every verb except `bundle` and `cert mint` (plane `other`, below) reaches the machine over SSH (services/server/box.ts); `status` also probes the server's HTTPS health endpoint, and `cert apply <domain>` gets its cert from the account server (`delegation/issue`) or `--cert` and applies it on the machine, with `repo up` run as a child `rdc`. `install` is interactive: it asks for missing values on a TTY, prints the one-time recovery bundle only there, and drives child `rdc` and local `docker`, none of which an executor could do on the caller's behalf.
  server: { plane: 'machine' },
  'server install': { plane: 'machine', interactive: true },
  // bundle runs local docker and writes local files; mint calls the account server under the caller's login: neither reaches a machine.
  'server bundle': { plane: 'other' },
  'server cert mint': { plane: 'other' },
};

/** Indexed for lookup: a Map.get() is honestly optional, a Record index is not. */
const PLANES = new Map<string, PlaneMeta>(Object.entries(COMMAND_PLANES));

/** Walk a command path from the most specific entry up to its domain. */
function resolveAncestor<T>(
  commandPath: string,
  pick: (meta: PlaneMeta) => T | undefined
): T | undefined {
  const parts = commandPath.split(' ');
  for (let i = parts.length; i > 0; i--) {
    const meta = PLANES.get(parts.slice(0, i).join(' '));
    if (!meta) continue;
    const value = pick(meta);
    // An explicit `false` is an answer, not a miss: it lets a leaf opt out of an ancestor's flag.
    if (value !== undefined) return value;
  }
  return undefined;
}

/**
 * Resolve a command's execution plane, inheriting from the nearest ancestor.
 *
 * "repo secret list" checks "repo secret list", then "repo secret", then
 * "repo", so a domain entry supplies the default and only exceptions need an
 * entry of their own.
 *
 * Throws on an unresolvable path: every command must declare a plane, directly
 * or by inheritance, so a new command cannot reach the web console or the proxy
 * unclassified.
 */
export function getCommandPlane(commandPath: string): CommandPlane {
  const plane = resolveAncestor(commandPath, (m) => m.plane);
  if (plane) return plane;

  const domain = commandPath.split(' ')[0];
  throw new Error(
    `No plane for command "${commandPath}". Add an entry to COMMAND_PLANES in ` +
      `command-planes.ts (or give its domain "${domain}" a default). A plane says where the ` +
      'command runs: machine (reaches a customer machine), config (local config only), or ' +
      'other (local tooling / account server).'
  );
}

/** True when the command needs a TTY or never returns (see PlaneMeta.interactive). */
export function isInteractiveCommand(commandPath: string): boolean {
  return resolveAncestor(commandPath, (m) => m.interactive) ?? false;
}
