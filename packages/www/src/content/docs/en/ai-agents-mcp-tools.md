---
title: MCP Tool Reference
description: Every tool the Rediacc MCP servers offer, with its description and whether it is destructive, plus example agent conversations.
category: Reference
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 35
language: en
---

Both MCP servers draw their tools from one registry. The remote server offers every tool except the local-only ones, and the local server offers all of them. A destructive tool changes or deletes data. For a grand repository, the local server asks the human to confirm first. The remote server asks for the human's approval in the portal where that is switched on, and otherwise names the command for the human to run. A read-only grant hides destructive tools entirely.

## Example conversations

- **Check a machine.** "What is the status of the production machine?" The agent calls `machine_status` and gets connection details, containers, services, repositories and resource usage.
- **Deploy.** "Deploy gitlab on the staging machine." The agent calls `repo_up` with the repository and machine names.
- **Follow a long job.** "Restore last night's backup of nextcloud." The agent calls `backup_restore`, then `job_wait` (up to 50 seconds per call) and `job_logs` until the job finishes.
- **Debug.** "The nextcloud repository is slow." The agent calls `machine_health`, `machine_containers` and `repo_logs`, then suggests a fix.

## Remote and local tools

<!-- >>> gen-docs: mcp-tools -->
<!-- The tools a remote MCP client reaches, rendered from packages/shared/src/mcp/tools.generated.json; check:ci-mcp-docs-parity holds every locale copy to the same names in the same order. -->

Scans: the tools in `packages/shared/src/mcp/tools.generated.json` a remote MCP client reaches (every surface except `local`), one row per tool.

| Tool | Destructive | Description |
|---|---|---|
| `advisory_check` | no | Run an advisory's probe spec over every running container of the named repositories (every repository of the config when none is named) and print one verdict per container: exposed, vulnerable-unreachable, unaffected or unknown. |
| `advisory_list` | no | List the curated advisories of the account server's signed feed and of the feed files imported with rdc advisory import. |
| `advisory_show` | no | Show one curated advisory: severity, the KEV flag, source ids, components, the probe spec and its publication. |
| `backup_browse` | no | List the files a repository contains. |
| `backup_cancel` | no | Cancel a running backup on a remote machine. |
| `backup_check` | no | Prove that the newest snapshot of this repository from its machine opens with the passphrase, by restoring one file. |
| `backup_immutability_show` | no | Show the delayed-deletion window in force |
| `backup_list` | no | List backup artifacts on a machine. |
| `backup_manifests` | no | List backup snapshot manifests recorded on the server, each with the repository and the machine it came from. |
| `backup_reconcile` | yes | Reset a repository's stored-bytes ledger to what the store holds (never deletes backup data) |
| `backup_repair` | yes | Re-upload backup data the store lost or holds wrong, from this machine's copy |
| `backup_restore` | yes | Turn a backup artifact into a live repository. |
| `backup_retention` | no | Show the snapshot retention policy the server is enforcing. |
| `backup_retention_preview` | no | Show which snapshots the next sweep would delete and the space it would free. |
| `backup_run` | no | Run a backup now. |
| `backup_snapshot` | no | Upload a backup snapshot: everything the first time, only what changed after that. |
| `backup_status` | no | Show backup status and timer state on a remote machine. |
| `backup_strategy_list` | no | List all backup strategies |
| `backup_strategy_show` | no | Show backup strategy details |
| `backup_toc-key_sync` | yes | Install the repository's listing key on its machine, or replace a different one |
| `backup_undelete` | no | Cancel a delayed snapshot delete before it takes effect |
| `backup_usage` | no | Show backup storage quota, stored bytes, and per-repo usage |
| `backup_verify` | no | Verify a repository's backup anchor against the backup store. |
| `blueprint_list` | no | List the apps that can be installed, with what each one does and needs. |
| `blueprint_show` | no | Show what an app needs, which questions it asks, and the command that installs it. |
| `cluster_snapshot_list` | no | List the cluster's group snapshots. |
| `cluster_status` | no | List all clusters, or pass a cluster name to show that cluster's full config. |
| `config_access_list` | no | List the config's access keys |
| `config_prune` | yes | Remove dead weight from the local config file at ~/.config/rediacc/&lt;config&gt;.json. |
| `config_reconcile` | yes | Rebuild the local state bucket from what the machine reports. |
| `config_show` | no | Show current config details |
| `datastore_list` | no | List named datastores, where they are attached, and what they hold. |
| `datastore_snapshot_list` | no | List a datastore's snapshots. |
| `datastore_status` | no | Show one datastore: its backend, attachment, usage, repositories and snapshots. |
| `feedback_list` | no | List the feedback reports visible to this machine: id, short fingerprint, status and dates. |
| `feedback_report` | no | Build a report from the newest failed command (--last), a recorded command (--command &lt;n&gt;) or a message alone, print exactly what would be sent, and send it after confirmation. |
| `feedback_show` | no | Show one feedback report by its id (or a unique prefix of it), with its status, occurrence count and dates. |
| `incident_status` | no | List the incidents of the organization, or show one with its scope, window, machine steps and the early-warning, notification and final-report deadline clocks. |
| `job_cancel` | yes | Cancel a running detached job |
| `job_dismiss` | yes | Give up on job tickets locally: their owed steps are dropped and the ticket stops showing up. |
| `job_gc` | yes | Remove finished jobs and their logs |
| `job_list` | no | List detached jobs on a machine, newest first |
| `job_logs` | no | Replay or follow a detached job's event log |
| `job_status` | no | Show a detached job's status |
| `job_wait` | no | Wait up to 50 s for a job to finish. |
| `legal_credits` | no | Show the third-party components bundled with rdc, with their versions, licenses and source archive URLs. |
| `legal_terms` | no | Print the legal document links in the language of the consent texts with the binding English links, the current Terms of Service version with its checksum and archive URL, the acceptance on record (from the account server when logged in, from this config when anonymous), and the contracting entity. |
| `machine_access_show` | no | Show the access keys bound to a machine and the ranges each resolves to there |
| `machine_add` | no | Register an existing machine that is reachable over SSH. |
| `machine_containers` | no | List Docker containers on a machine. |
| `machine_converge` | yes | Restart every repository daemon still running on an older runtime layout, one repository at a time, so it moves onto the current one. |
| `machine_deprovision` | yes | Destroy a cloud-provisioned machine and remove it from the config. |
| `machine_gpu_list` | no | List the GPUs detected on a machine, the CDI device names its specs define, and the repositories each device is granted to. |
| `machine_health` | no | Check machine health for CI/CD pipelines. |
| `machine_infra_show` | no | Show infrastructure configuration for a machine (base domain, public IPs, ports), and shared TLS settings (cert email, CF DNS token) |
| `machine_infra_tls_status` | no | Show cached certificate inventory |
| `machine_list` | no | List machines |
| `machine_provision` | yes | Provision a new machine on a cloud provider using OpenTofu. |
| `machine_prune` | yes | Remove orphaned datastore resources and stale snapshots from a machine. |
| `machine_remove` | yes | Remove a machine from the config. |
| `machine_repos` | no | List deployed repositories on a machine. |
| `machine_restart-services` | yes | Restart the Rediacc services on a machine that still run a replaced version, one at a time, each confirmed running the new version before the next. |
| `machine_scan-keys` | yes | Record the machine's SSH host keys in the config, in place of the ones it holds. |
| `machine_services` | no | List the Rediacc-managed services on a machine (name, state, sub-state, restart count, memory, repository resolved to name with original in repository_guid) |
| `machine_setup` | yes | Finish onboarding a machine: install the Rediacc server agent and prepare it to host repositories. |
| `machine_status` | no | Get connection details (ip, user, port, datastore), system info, containers (repository resolved to name, original in repository_guid, domain, autoRoute), services (repository resolved to name), repositories (name resolved from GUID, original in guid), and resource usage for a machine. |
| `provider_add` | no | Add a cloud provider |
| `provider_list` | no | List configured cloud providers for machine provisioning |
| `provider_remove` | yes | Remove a cloud provider configuration |
| `repo_admin_fsck` | no | Validate config refs (branches/HEAD) against the objects present on a machine; report dangling refs and orphan commits. |
| `repo_cat` | no | Read a bounded window of a file in a repository to stdout (diagnostics go to stderr). |
| `repo_checkout` | yes | Instantly clone an immutable commit (or branch tip) into a fresh writable working fork and point HEAD at it. |
| `repo_commit` | no | Freeze a mounted working fork into a new immutable commit (git-like). |
| `repo_create` | yes | Create a new repository. |
| `repo_delete` | yes | Delete a repository: an original is kept for at least seven days and can be brought back; a copy goes at once. 'repo undelete' brings the original back with its data. |
| `repo_deleted_list` | no | List the deleted repositories that machines still keep, with the machine, the name, the GUID, the size and the earliest time at which each one is deleted for good. |
| `repo_diff` | no | Git-style file-level diff between two forked repositories. |
| `repo_down` | yes | Stop repository Docker containers (runs Rediaccfile down). |
| `repo_exec` | yes | Run a command inside a repository container. |
| `repo_flows` | no | List the network flows recorded for a repository in a time window: time, process, destination, bytes out and in, and the destination's ASN and country when known. |
| `repo_fork` | yes | Create a near-instant fork of a repository with a NEW GUID and its own network (fully independent copy). |
| `repo_gc` | yes | Reachability garbage-collection: delete immutable commit objects on a machine that no branch/HEAD reaches. |
| `repo_health` | no | Run the repository's Rediaccfile health() checks and exit 0 (ok), 1 (warning) or 2 (error). |
| `repo_list` | no | List repositories on a machine. |
| `repo_log` | no | Print the commit history reachable from a working fork's current commit (or a commit reference), walking the parent chain recorded by 'rdc repo commit'. |
| `repo_logs` | no | Show application logs from a repository's containers. |
| `repo_merge` | yes | Lifecycle-safe merge of a source commit/fork into a target working fork. |
| `repo_migrate` | yes | Move a repository and its forks to another machine with a short stop; the old machine keeps the old disks for at least seven days. |
| `repo_opens` | no | List the file opens recorded for a repository in a time window: time, process and path, with sensitive paths marked. |
| `repo_own-port` | no | Give a port of an app its own number on the machine. |
| `repo_pull` | yes | Pull repository from another machine. |
| `repo_push` | yes | Push a repository backup to storage or directly to another machine. |
| `repo_replicate` | no | Provision read replicas of a repository. |
| `repo_replicate_remove` | yes | Remove every replica set of a repository: delete its generated k8s objects (label-scoped), discard its fork datastores, drop its snapshot, and forget the state. |
| `repo_replicate_status` | no | Show managed replica sets: replicas, hosting nodes, fork datastores, snapshot, and refresh timestamps. |
| `repo_secret_get` | no | Show the SHA-256 digest of a secret. |
| `repo_secret_list` | no | List secret keys and modes (never values, never digests). |
| `repo_status` | no | Get repository status (mount state, Docker daemon running, container count, disk usage). |
| `repo_trim` | yes | Reclaim datastore pool space from mounted repositories (online, zero downtime). |
| `repo_undelete` | no | Bring back a deleted repository whose disk its machine still keeps, by its name or its GUID, with @machine when more than one machine keeps it. |
| `repo_up` | yes | Deploy/update a repository (runs the Rediaccfile up() steps, starts what is not running). |

101 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## Local-only tools

These tools read the caller's own disk, so only `rdc mcp serve` offers them.

<!-- >>> gen-docs: mcp-tools-local -->
<!-- The tools only the local MCP server offers, from the same registry. -->

Scans: the tools in `packages/shared/src/mcp/tools.generated.json` only the local `rdc mcp serve` offers (surface `local`), one row per tool.

| Tool | Destructive | Description |
|---|---|---|
| `cluster_kubeconfig` | no | Fetch the kubeconfig from the cluster control node over SSH and cache it locally (0600) for kubectl. |
| `config_audit_log` | no | Read the audit log of mutations made through this config. |
| `config_audit_verify` | no | Verify the audit log's hash chain has not been tampered with. |
| `config_current` | no | Show the active config: name, file, resolved server and channel, token state |
| `config_list` | no | List all config files |
| `forensics_verify` | no | Recompute the audit day-file hash chain and the signed forensics batch chains of an evidence directory (an rdc incident export directory) and list every gap and edit. |
| `incident_export` | no | Write the incident's window to a directory: the incident record with its clocks, the merged timeline, the bytes-out aggregates, the raw chain manifest and the raw files it lists under their manifest keys. |
| `server_status` | no | Show the health, tier, certificate and image of an installed server |
| `version` | no | Print the CLI version, platform, update channel and the active license: the plan when logged in, "anonymous (FREE per repository)" without a login, and "unknown (server unreachable)" when the account server cannot be reached. |

9 row(s). Generated by `npx tsx scripts/gen/gen-docs.ts --write`; do not hand-edit.

<!-- <<< gen-docs -->

## Related

- [MCP server setup](/en/docs/ai-agents-mcp)
- [Remote MCP server](/en/docs/ai-agents-mcp-remote)
- [AI Agent Safety](/en/docs/ai-agents-safety)
