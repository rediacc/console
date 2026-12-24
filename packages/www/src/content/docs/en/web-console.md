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

The web console is a browser UI over the `rdc` CLI at `/account/console`. It is generated from the CLI contract, so every command has a form, validation, resource pickers and a Run button, and new commands appear automatically.

The console is a paid feature, hidden on the Free plan, and role-gated so an organization admin controls who sees it.

## Unlock the config

The console reads machines, repositories and other resources from the encrypted [config store](/en/docs/config-storage) and decrypts them in the browser only.

- **Locked**, the command catalog and every form can be browsed.
- **Unlocked**, commands run and pickers fill from the config. Unlock with a PRF passkey or the recovery code.

One unlock serves every open tab, and a reload stays unlocked. Secrets appear masked, and one value at a time is revealed for 2 minutes. The config locks on request, on sign-out, or after the idle time the member chooses (5 minutes to 4 hours, default 30), capped by the organization. When a team holds several configs, the console opens the team's default. See [Configs per team](/en/docs/config-storage#configs-per-team).

## Run a command

1. Find the command in the catalog or with the command palette (Cmd-K or Ctrl-K).
2. Fill the form. Pickers list machines, repositories, datastores, storages, clusters, cloud providers and backup strategies, and a value typed by hand is accepted too.
3. Click **Run**. The command and only the secrets it needs travel to the command service encrypted, and the output streams back.
4. Copy the equivalent CLI command line shown on the form into a terminal or script.

Pickers filter dependently: choosing a machine narrows the repository picker to it, and a ref builder composes `name:tag@machine`. Some pickers run a command live, for example containers on a machine.

Commands that only edit the config, such as creating a machine entry, do not run remotely. The console sends them to its config editor, where the change is encrypted and pushed like any config edit. See [Proxy & Executor](/en/docs/proxy-and-executor) for which commands run remotely.

## Approvals

A dangerous command changes or deletes data on a machine or repository and needs an approval.

- **Safe mode (default).** The console shows the full command and asks for one tap of the approval key, valid for that command once.
- **Dangerously allow.** When the organization enables it, a member turns it on for 15 minutes to 8 hours. A banner shows the end time, and it ends early when the config locks.
- **Not covered.** Grand repositories and whole-repository deletions ask while Dangerously allow is on too, and Dangerously allow does not cover commands that an AI proposes.

By default the unlock passkey also approves. See [Unlock keys and approval keys](/en/docs/config-storage#unlock-keys-and-approval-keys).

## Add a machine

The command service connects only to machines with a recorded host identity. For a new machine, an admin confirms the fingerprint the console shows once. A changed host key is refused until an admin confirms the new one.

## Navigate

- **Resource pages** list machines, repositories and jobs, with commands attached as actions.
- **Run history** keeps past runs per session, to review output and re-run with the same parameters.

## Related

- [Config Storage](/en/docs/config-storage)
- [Proxy & Executor](/en/docs/proxy-and-executor)
- [Security Model](/en/docs/security-model)
