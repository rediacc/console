---
title: Proxy & Executor
description: How browser and thin-client commands run through a command service that proves its identity before anything is sent to it
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: en
proofs:
  - id: config-write-unavailable
    ref: packages/cli/src/services/core/config-write-errors.ts#ConfigWriteUnavailableError
    hash: 7534b062fdb6
  - id: audit-unavailable
    ref: packages/cli/src/services/serve/audit.ts#AUDIT_UNAVAILABLE
    hash: aacbf094ec50
  - id: config-write-failure-code
    ref: packages/cli/src/services/core/config-write-errors.ts#configWriteFailureCode
    hash: c401500f0be1
  - id: proxy-passkey-run
    ref: packages/cli/src/services/executor/proxy-approval.ts#runWithApproval
    hash: '80d26dbc81d8'
---

# Proxy & Executor

By default, `rdc` runs on the operator's machine with its config and SSH keys and connects to servers directly. The proxy model splits this in two: a thin client and a **command service** (the executor) that runs the work. The [web console](/en/docs/web-console)'s Run button and the CLI's `--proxy` flag are both thin clients and speak the same protocol.

## Command intent

A thin client sends the command's identifier (its path in the CLI contract, for example `repo up`) and its parameters. The command service resolves the command in the same contract and runs it over its own SSH connection. Output streams back to the client.

The command service is the CLI started as a server with `rdc serve`, in one of two placements:

- **`--mode daemon`** runs on a host the organization controls and enrolls like any CLI (see [Enrollment and sync](/en/docs/config-storage-sync)). SSH never leaves the organization's network, and no Rediacc system sees a secret. It needs `REDIACC_TOKEN` set to an account token with the `proxy:exec` and `audit:write` scopes, made by an owner or admin, and it listens on `127.0.0.1` unless `--host` says otherwise. A non-loopback address is refused unless `--tls-cert` and `--tls-key` are given, in which case the daemon serves HTTPS, so bearer tokens never cross a network in the clear.
- **`--mode container`** runs in a container that Rediacc hosts in each region, with a separate one for each organization. It stores no config key. It opens parts of the config in its working memory while it works: [what it opens, and for how long](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).

## Hosted sessions

The hosted command service never receives the organization key.

1. **Proven identity.** The service signs its session offer, and the browser or CLI checks the signature against keys built into the client. A rewritten offer fails the check and nothing is sent to it.
2. **Bound session.** Material sent for one session, organization and target does not open in another.
3. **Keys for parts of the config.** For each command the client sends the command, its approval and the keys of the config parts that the service opens for it. The service holds these parts until the command has ended. The AI chat, scheduled runs and remote MCP have [their own rules](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long).
4. **Sealed output.** Output returns encrypted, so the account server and the edge carry only ciphertext.
5. **Limits.** A session ends after 30 minutes idle, after 8 hours at most, and when the config locks in the browser.

A session belongs to one grant and one team. A user in two teams gets two sessions with two configs, and one team's config is never served to the other. A grant lasts 30 minutes from its last use. When the executor no longer knows a session (`EXECUTOR_SESSION_UNKNOWN`, for example after a restart), the CLI opens a new one and repeats the command once.

Dangerous commands carry an approval signed by the member's approval key for exactly that command, and the service runs each approval once. Unattended work, such as scheduled routines and agent grants, receives the machines and repositories approved for it, with the SSH key, the settings and the state part of the config.

## Config changes

<!-- proof: config-write-unavailable, audit-unavailable, config-write-failure-code -->

A command that adds a repository to the config, such as `repo create` or `repo fork`, saves the change to the config store before it touches a machine. `repo delete` works on the machine first and changes the config afterwards. If that change cannot be saved, the entry stays, and a second `rdc repo delete` without `--proxy` settles it. The hosted service holds no key that could save a config. It returns the change, and the browser or `rdc` checks and saves it, within what the member's team may change. A concurrent change from another device is merged and retried. A change over remote MCP waits, sealed, until a person approves it in the browser. When a new repository cannot be saved, the command stops before any machine work and reports `CONFIG_WRITE_UNAVAILABLE` or `CONFIG_WRITE_FAILED`, so no volume or fork exists without a config entry. A timeout or lost stream never removes a repository entry whose job may still be running. A mutating command also fails with `AUDIT_UNAVAILABLE` when its audit event cannot be delivered.

## What can run through a proxy

Each command in the contract carries a `proxyCapable` flag, and the command service enforces it regardless of what the client sends.

| Command kind | Proxy-capable |
|---|:---:|
| Machine-plane, non-interactive (deploy, backup, status, logs) | Yes |
| Config-plane, marked for remote use in the contract (such as `config show`, `config set`, `machine add`) | Yes |
| Config-plane, not marked (such as `config edit`; the web console sends these to its config editor) | No |
| Interactive (terminals, VS Code sessions) | No, there is no TTY |
| Client-side transfers such as `rdc repo sync` | No, the executor has no access to the client's files |

The web console reads the same flag to decide whether a command gets a Run button.

## Passkey approval with `--proxy`

<!-- proof: proxy-passkey-run -->

Where a command needs a passkey, such as a change to an original app, `rdc --proxy` prints the link of the approve page, a QR code and a match code, and waits. The page shows the same match code; compare both before confirming. The approval counts for exactly this command, which then runs once. A command that asks a question ends with nothing changed. A yes starts a new run with an approval of its own. Some commands cannot be approved this way and are refused, among them those that name no server, such as commands on a cluster or a datastore, and `rdc repo migrate`. An AI agent or a script without a terminal is not asked.

## Known machines and access

The command service refuses a machine with no recorded host identity (`SSH_HOST_KEY_UNPINNED`). Record it once with `rdc machine scan-keys <machine>`, or confirm the fingerprint in the web console. Machine passes, source-address restrictions and their errors are on [Access and machine passes](/en/docs/proxy-and-executor-access).

## Jobs

Every machine-plane command runs as a job on the machine, so a dropped connection never stops the work. Short jobs return their result in the same request, and longer ones return a job id to poll or wait on. See [Jobs, tickets and polling](/en/docs/proxy-and-executor-jobs).

## Related

- [Web Console](/en/docs/web-console)
- [Config Storage](/en/docs/config-storage)
- [Security Model](/en/docs/security-model)
