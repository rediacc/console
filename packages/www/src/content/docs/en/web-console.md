---
title: Web Console
description: Run the entire rdc CLI from the browser with forms, resource pickers, approvals and run history
category: Guides
tags:
  - cli
  - account
subcategory: cli-tools
order: 8
language: en
---

# Web Console

The web console is a browser UI over the entire `rdc` CLI. Every CLI command appears in the console with a form, validation, resource pickers, and a Run button. The console is generated from the CLI contract, so any command the CLI has, the console has too, and new commands show up automatically.

It lives in the web portal at `/account/console`.

## Availability

The web console is a paid feature. It is included in paid plans and hidden on the Community plan. Access is also role-gated, so an organization admin controls who sees it.

## How it relates to config storage

The console reads resources (machines, repositories and so on) from the encrypted config store, and decrypts them in the browser only.

- **While locked**, the full command catalog, every command's form and its parameters are open to browse.
- **To run commands and use pickers**, the config is unlocked first with an unlock key: a passkey with PRF or the recovery code (see [Config Storage](/en/docs/config-storage)).

The organization key stays inside one background worker of the browser and cannot be exported. One unlock serves every open tab, and a reload stays unlocked. Secrets appear masked, and one value at a time is revealed for 2 minutes. The config locks on request, on sign-out, or after the idle time the member chooses (5 minutes to 4 hours, default 30), capped by the organization.

## Resource pickers

Once unlocked, command forms replace free-text fields with pickers fed from the decrypted config: machines, repositories, datastores, storages, clusters, cloud providers, and backup strategies. Some pickers are resolved live instead, by running a command, for example containers on a machine or snapshots in a datastore.

Pickers filter dependently: picking a machine narrows the repository picker to that machine. For repository references, a ref builder composes the full `name:tag@machine` form from individual picks. Pickers are hints, not constraints, and a value typed by hand is accepted too.

## Running commands

The Run button sends the command to the command service, sealed end to end, together with only the secrets that command needs. The service runs it, streams the output back sealed, and forgets the secrets when the command ends. See [Proxy and Executor](/en/docs/proxy-and-executor) for how this works and which commands run this way.

Commands that only edit the config (for example creating a machine entry) do not run remotely at all. The console routes them to the built-in config editor, where the change is encrypted and pushed like any other config edit.

Each form also shows the equivalent CLI command line, so anything set up in the console can be copied straight into a terminal or a script.

## Approvals

A dangerous command, one that changes or deletes data on a machine or repository, needs an approval.

- **Safe mode (default).** The console shows the full command and asks for one tap of the approval key. The approval covers exactly that command, once.
- **Dangerously allow.** When the organization enables it, a member turns it on for 15 minutes to 8 hours. Dangerous commands then run without a tap, a banner shows the end time on every page, and it ends early when the config locks.
- **Always asks.** Grand repositories, whole-repository deletions and every command an AI proposes ask in every mode.

An approval key is any passkey; by default the unlock passkey also approves. See [Config Storage](/en/docs/config-storage#unlock-keys-and-approval-keys).

## Machines and host identity

The command service connects only to machines whose host identity is recorded. For a new machine, an admin records it once: the console scans the machine's host key and shows its fingerprint, and the admin confirms it. A machine whose host key changes is refused until an admin confirms the new one.

## Finding the way around

- **Resource pages**: machines, repositories, and jobs each have list and detail pages, with the relevant commands attached as actions.
- **Command palette**: Cmd-K (Ctrl-K) jumps to any command or resource by name.
- **Run history**: past runs are kept per session, to review output and re-run with the same parameters.

## Related

- [Config Storage](/en/docs/config-storage), setting up and unlocking the encrypted config store
- [Proxy and Executor](/en/docs/proxy-and-executor), the execution model behind the Run button
- [Security Model](/en/docs/security-model), approvals, the command service and what the browser protects
