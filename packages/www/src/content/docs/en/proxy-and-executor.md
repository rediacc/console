---
title: Proxy & Executor
description: How browser and thin-client commands run through a command service that proves its identity and sees only what each command needs
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: en
---

# Proxy & Executor

By default, `rdc` runs on the operator's machine with its config and SSH keys, and connects to servers directly. The proxy model splits this in two: a thin client, and a **command service** (the executor) that runs the work. The [web console](/en/docs/web-console)'s Run button and the CLI's `--proxy` flag are both thin clients, and they speak the same wire protocol.

## Command intent

A thin client sends the command intent: an identifier for the command (its path in the CLI contract, for example `repo up`) plus the parameters. The command service looks the command up in the same contract, resolves it to the underlying server-side function, and runs it over its own SSH connection. Output streams back to the client.

The command service is the CLI itself, started as a server with `rdc serve`. It has two placements:

- **`--mode daemon`**: runs on a host the organization controls, enrolled headlessly like any CLI (see [Config Storage](/en/docs/config-storage)), so it derives the config key on its own. SSH never leaves the organization's network, and no Rediacc system sees a secret.
- **`--mode container`**: runs in an organization-keyed container hosted per region. It holds no config key, and receives only what each command needs.

## Sessions with the hosted service

The hosted command service never receives the organization key. Each session works like this:

1. **Proven identity.** The service opens the session with an offer signed by its identity key. The browser and the CLI verify the signature against the keys pinned in their own code, and check the session, the organization, the target region and the expiry. A rewritten offer fails the check, and nothing is sealed to it.
2. **Bound session key.** The client and the service agree on a session key bound to the session, the organization and the target, so nothing sealed for one session opens in another.
3. **Per-command material.** For each command, the browser seals the command, its approval and only the secrets that command needs (the target machine's address and SSH key, the repository credential). The service drops them when the command ends.
4. **Sealed output.** The output travels back sealed under the same session key. The account server and the edge carry only ciphertext.
5. **Limits.** A session ends after 30 minutes idle and after 8 hours at most, and when the config locks in the browser.

Dangerous commands carry an approval signed by the member's approval key for exactly that command, and the service runs each approval once. Unattended work, such as scheduled routines and agent grants, receives only the machines and repositories approved for it.

The same user identity spans every leg (opening the session, sealing material, executing commands). The account server never forwards its own credential to the service. For each leg it mints a short-lived token attributed to the actual user, and re-checks that user's membership every time.

The `state` half of a config (host-local runtime data) never travels to the service.

## Known machines only

The command service refuses a machine with no recorded host identity (`SSH_HOST_KEY_UNPINNED`). An admin records it once: the web console scans the machine's host key and the admin confirms the fingerprint, or `rdc machine scan-keys <machine>` records it from the CLI. A changed host key is refused until an admin confirms the new one.

## Machine passes

People and the command service reach machines with machine passes: SSH certificates of about 8 hours, signed by an authority the organization's admins hold. Machines trust the authority, not individual keys. A removed member loses machine access when their pass expires, or at once through the emergency cut-off.

## What can run through a proxy

Not every command makes sense remotely. Each command in the contract carries a `proxyCapable` flag, and the command service enforces it server-side, independent of any policy configuration:

- **Machine-plane, non-interactive commands** (deploy, backup, status, logs, and so on) are proxy-capable.
- **Config-plane commands** are not: they edit the config, which on this path is the browser's job (the web console routes them to its config editor instead).
- **Interactive commands** (terminals, VS Code sessions) are not: there is no TTY across this wire.
- **Client-side transfer commands** (`rdc repo sync`) are not: they move data between the *client's* filesystem and a machine, and the executor does not have the client's files.

The web console reads the same flag to decide whether a command gets a Run button at all, but the executor refuses non-capable commands regardless of what the client sends.

## The mock executor

In development, when no real executor is configured, the account server answers command requests itself with mock streams and clearly fake data (resource names prefixed `mock-`). This makes the entire console exercisable, including forms, streaming, and result rendering, without a machine or an unlock. Real execution requires a real executor.

## Restricting where the executor connects from

The config's `access` bucket holds the allowed IPv4 and IPv6 source ranges for SSH keys. Ranges can be set config-wide, per key and per machine, so a machine accepts a key only from the addresses its executor connects from.

- `rdc config access add <key> --public-key ... --hosted-executor` registers a key and attaches the two ranges of the hosted executor, `104.28.0.0/16` and `2a09:bac0::/29`. Both are observed Cloudflare egress ranges, not a list that Cloudflare publishes, so they can change.
- `rdc machine access set <machine> --key <key>` assigns a key to a machine; `--ipv4`, `--ipv6` and `--clear-ranges` adjust the ranges for that machine.
- `rdc machine access push <machine>` writes the access lines to the machine, and `--dry-run` shows the result without changing anything.
- `rdc machine access show <machine>` prints the access lines in effect.

`machine setup` re-applies the access lines, so a rebuilt machine regains its restrictions.

A push that would lock out the current SSH session, because its address lies outside the ranges of the key in use, is refused with `ACCESS_LOCKOUT`, and nothing is written. A push is refused with `ACCESS_FILE_CHANGED` when the file changed on the machine in the meantime; nothing was applied, so the push is safe to retry.

## Jobs, tickets and polling

Every machine-plane command runs on the machine as a job: a systemd unit that renet owns, with its status and event log kept in a spool on the machine. A dropped connection therefore never stops the work, and any client can pick the job up again by its id.

- **The attach window.** The executor streams a job's events for up to 20 seconds, with a heartbeat line every 10 seconds while the stream is quiet. A job that finishes inside the window returns its result in the same request. A longer job returns a result with `state: running` and the job id, after a `job` line that carries the machine and any overlapping jobs.
- **Polling.** The client then asks `GET /v1/jobs/<id>/poll` for the events after the last line it saw, together with the job's status, and backs off between empty answers. `POST /v1/jobs/<id>/cancel` cancels the job. Both routes apply the same policy as the command that started the job, and the poll that first sees a terminal state writes the audit event once.
- **Tickets.** Each invocation also writes a ticket in the CLI's config directory (`jobs/<config>.jsonl`). `rdc job wait <id>` waits for a job and exits with its exit code, and `rdc job list`, `status`, `logs`, `cancel` and `gc` manage the rest. Ctrl-C during a follow detaches without cancelling and exits with 130, and a follow whose connection could not be re-established exits with 16 and keeps the ticket.
- **Steps.** Work that follows a job, such as recording a result in the config or rendering a listing, is a step recorded on the ticket and in the spool. A step runs once, in whichever place first sees the job finish: the command itself, `rdc job wait`, the notice printed by the next command, or the executor's poll. The claim is taken on the machine, so two observers never run the same step.
- **Overlaps.** A start that overlaps a live job on the same repository or machine prints a warning with the command that attaches to the live job. When the overlap policy refuses the start, the command exits with 15 (`BUSY`), and the refusal carries the overlapping jobs in `overlaps`.
- **Steps while the client is away.** A success step runs only when the job `succeeded`, and a failure step such as a rollback only when it `failed` or was cancelled. When a job finishes inside the attach window, the executor keeps the attach after its client disconnects and runs the steps, so a short command whose client lost the answer still completes them. Steps run only for an observer whose config matches the config that started the job (the executor that keeps the attach runs them under that config, so the gate matches), and any other config shows `N steps pending for config <name>`. The notice printed by the next command runs pending steps for up to 20 seconds after that command's own output, in an interactive text run only. Under `-o json`, `-q` or MCP it runs nothing and prints `steps pending: rdc job wait <id>` on stderr. While no observer has seen the job finish, the service keeps running, but the steps wait: DNS names, certificate sync and the URL listing after `repo up`, the backup schedules of a fork, migration or restore, and the base record that makes the next push a delta. `rdc job list` shows `steps pending` until they run.
- **Exceptions.** Interactive commands (`term connect`, `repo tunnel`, `vscode connect`, `repo exec -i` and `repo logs -f`), client-side transfers (`repo sync upload`, `download` and `status`, and `backup upload` and `download`), the `job` commands, `serve`, `vscode serve status` and `stop`, and commands that make no renet call, such as `cluster kubeconfig` and `machine access push`, do not run as jobs. The local OpenTofu legs of `machine provision` and `deprovision` run on the client as before. Every other machine-plane command is a job.
- **Retention.** A finished read-only job is kept for one hour and any other finished job for seven days. A job with a step nobody has claimed is kept for seven days whatever its class, and a running job is never collected. The spool holds at most 2000 finished jobs and 256 MiB, and the oldest finished jobs go first; the caps skip a job with an unclaimed step until its seven days are up. Collection runs when a job starts, at most once an hour. The job's systemd unit is stopped at the first status read or collection pass that sees the job finished.

## Related

- [Web Console](/en/docs/web-console), the browser client built on this model
- [Config Storage](/en/docs/config-storage), the encrypted store and its keys
- [Security Model](/en/docs/security-model), what the command service can and cannot see
