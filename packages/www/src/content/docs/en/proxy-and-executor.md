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

By default, `rdc` runs on the operator's machine with its config and SSH keys and connects to servers directly. The proxy model splits this in two: a thin client and a **command service** (the executor) that runs the work. The [web console](/en/docs/web-console)'s Run button and the CLI's `--proxy` flag are both thin clients and speak the same protocol.

## Command intent

A thin client sends the command's identifier (its path in the CLI contract, for example `repo up`) and its parameters. The command service resolves the command in the same contract and runs it over its own SSH connection. Output streams back to the client.

The command service is the CLI started as a server with `rdc serve`, in one of two placements:

- **`--mode daemon`** runs on a host the organization controls and enrolls like any CLI (see [Enrollment and sync](/en/docs/config-storage-sync)). SSH never leaves the organization's network, and no Rediacc system sees a secret.
- **`--mode container`** runs in an organization-keyed container hosted per region. It holds no config key and receives only what each command needs.

## Hosted sessions

The hosted command service never receives the organization key.

1. **Proven identity.** The service signs its session offer, and the browser or CLI checks the signature against keys built into the client. A rewritten offer fails the check and nothing is sent to it.
2. **Bound session.** Material sent for one session, organization and target does not open in another.
3. **Per-command material.** For each command the client sends the command, its approval and only the secrets it needs, such as the target machine's address and SSH key. The service drops them when the command ends.
4. **Sealed output.** Output returns encrypted, so the account server and the edge carry only ciphertext.
5. **Limits.** A session ends after 30 minutes idle, after 8 hours at most, and when the config locks in the browser.

Dangerous commands carry an approval signed by the member's approval key for exactly that command, and the service runs each approval once. Unattended work, such as scheduled routines and agent grants, receives only the machines and repositories approved for it. Host-local runtime data in a config never reaches the service.

## What can run through a proxy

Each command in the contract carries a `proxyCapable` flag, and the command service enforces it regardless of what the client sends.

| Command kind | Proxy-capable |
|---|:---:|
| Machine-plane, non-interactive (deploy, backup, status, logs) | Yes |
| Config-plane (the web console routes these to its config editor) | No |
| Interactive (terminals, VS Code sessions) | No, there is no TTY |
| Client-side transfers such as `rdc repo sync` | No, the executor has no access to the client's files |

The web console reads the same flag to decide whether a command gets a Run button.

## Known machines and access

The command service refuses a machine with no recorded host identity (`SSH_HOST_KEY_UNPINNED`). Record it once with `rdc machine scan-keys <machine>`, or confirm the fingerprint in the web console. Machine passes, source-address restrictions and their errors are on [Access and machine passes](/en/docs/proxy-and-executor-access).

## Jobs

Every machine-plane command runs as a job on the machine, so a dropped connection never stops the work. Short jobs return their result in the same request, and longer ones return a job id to poll or wait on. See [Jobs, tickets and polling](/en/docs/proxy-and-executor-jobs).

## Related

- [Web Console](/en/docs/web-console)
- [Config Storage](/en/docs/config-storage)
- [Security Model](/en/docs/security-model)
