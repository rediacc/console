---
title: "Security Model: Console, Machines and Browser"
description: "How the command service, machine passes and the browser protect secrets, and what no design can stop."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.2
language: en
proofs:
  - id: command-parts
    ref: packages/shared/src/config-slices/slice-map.ts#SLICE_OVERRIDES
    hash: 'f2fe47bef27c'
  - id: base-parts
    ref: packages/shared/src/config-slices/slice-map.ts#BASE_MACHINE
    hash: '7913253fecd7'
  - id: whole-families
    ref: packages/shared/src/config-slices/slice-map.ts#RESOURCE_SECTIONS
    hash: '5781c76465b7'
  - id: chat-parts
    ref: private/account/web/src/lib/config-session/run-slicer.ts#createRunSlicer
    hash: '04f93023be82'
---

# Security model: console, machines and browser

This page covers what protects a command run from the web console, how people reach machines, and what the browser guards. The wider model is in [Security model](/en/docs/security-model).

## The command service

The command service runs commands for the [web console](/en/docs/web-console) ([Proxy & Executor](/en/docs/proxy-and-executor)).

- The browser verifies the service's signed key, pinned in the web app and the CLI, before sealing anything to it.
- What the browser seals is bound to the session, the organization and the target.
- Sessions end after 30 minutes idle and 8 hours at most.
- Every command and its output travel sealed between the browser and the command service, so the account server between them carries only ciphertext.
- [The next section](#what-the-hosted-command-service-opens-and-for-how-long) says what the hosted command service opens.
- A machine without a recorded host identity is refused until an admin records it once: scan, then confirm.

## What the hosted command service opens, and for how long

<!-- proof: command-parts, base-parts, whole-families, chat-parts -->

A config is stored encrypted, in separate parts. The browser or `rdc` gives the hosted command service the keys of the parts that a piece of work opens, sealed to that service. The service opens these parts in its working memory. While they are open, they are readable inside the service. The hosted command service never receives the organization key.

<!-- This table names everything that is sent to the hosted command service. A change of what is sent changes this table in the same step, in every language. -->

| Work | What the service opens | Until when |
|---|---|---|
| Command on a machine or repository | That machine or repository and what it depends on, with the credentials and secrets of the repositories among them. Always also the base parts: the account entry, the defaults, the SSH key of the config, the infrastructure settings and the state part (network ids, and it can hold certificate data) and the list of copies that rdc has left on machines | The command has ended, and so has any job whose progress it follows |
| Command that names no machine or repository, such as `repo list` over all machines | All machines, all repositories with their secrets, datastores, clusters, backup plans, cloud provider tokens and the base parts. Not the Cloudflare DNS token and not the keys of AI providers | The same |
| Command on the config itself, such as `config show` or `config set` | The whole config, the keys of all AI providers included. A few of these commands open less. `backup store key set` and `backup store key remove` open only the key of the store that they name | The same |
| AI chat | The whole config that the chat runs on: SSH keys, credentials and secrets of all repositories, cloud provider tokens and the Cloudflare DNS token. The record of deleted repositories stays in the browser. So do the keys that can delete in the customer's own backup stores. Of the keys of AI providers, only the one in use, and none with a model that Rediacc provides | The answer has ended, and every job and background task that it started has ended |
| Test, model list and speech input of an AI provider | Only this provider: its key, address and settings | The answer has ended |
| Scheduled run, unattended window or machine key | The approved machines and repositories and the base parts. No cloud provider tokens and no keys of AI providers | The run has ended. A running task can go on after a window if the person who opened the window chooses this, but never after the approval has expired |
| AI connected over remote MCP | The machines and repositories of the grant with their secrets (all of them, if the grant sets no limit) and the base parts. No cloud provider tokens and no keys of AI providers | The grant has ended, a newer version has replaced it, or the service has gone to sleep. The parts stay open between calls |
| Self-hosted command service, or `rdc` without `--proxy` | The hosted command service is not used and opens nothing. Rediacc receives no readable keys or secrets of the config | Does not apply |

- Some commands open more than the machine, datastore or cluster that they name, because they check it against the rest of the config:
  - All repositories with their secrets: `machine prune`, `machine converge`, `machine deprovision`, `datastore delete`, `config reconcile`, `cluster destroy`, `repo gc`, `repo admin fsck`, `repo undelete`, `repo deleted list`, `repo up --all`, `repo down --all`
  - Deleted repositories that are still kept: `machine prune`, `repo deleted list`, `repo delete --purge-backups`, and `repo undelete`, which brings one of them back
  - All machines: `cluster create`, `cluster scale`, `cluster destroy`
  - All datastores: `datastore delete`, `config reconcile`, `cluster destroy`
  - The Cloudflare DNS token: `cluster create`, `cluster destroy`, `machine infra push`
- The service also receives keys that open the policy of the config and of the organization, and one that checks which step was approved. None of them opens another part of the config.
- The service holds no key that could save a config. It returns each change, and the browser or `rdc` checks and saves it. A change over remote MCP waits, sealed, until a person approves it in the browser.
- A repository created through the hosted command service gets its key there; the service returns it sealed and stores no copy.
- An AI chat that waits for an approval holds nothing, unless a job that it started is still running. A background task that waits holds the config until it ends.
- The chat of a team does not open the shared organization config, except the one AI provider that the chat uses from it.
- After the time in the table, nothing uses the opened parts any more. The memory is not overwritten at that moment.
- Some commands write one SSH key into a temporary file while they connect, and delete the file afterwards.
- No container serves two organizations.
- The approval of a scheduled run lies sealed on the account server until it expires.
- With `--proxy`, `rdc` works through the command service that it is pointed at, hosted or self-hosted.

This section is about the config. The [Privacy Policy](/en/privacy-policy) says which chats, command results and activity reports Rediacc processes.

## Machine access

People reach machines with short-lived machine passes: SSH certificates valid for about 8 hours, issued under an authority that admins hold. A removed member loses machine access when the pass expires, or at once through the emergency cut-off.

## In the browser

- The organization key stays inside one background worker and cannot be exported.
- Pages show secrets masked and reveal one value at a time, for 2 minutes.
- A strict content security policy allows scripts from the web app's own origin only.

## What no design can stop

- Developer tools on a person's own unlocked browser.
- A script running in the page while it is unlocked.
- A malicious web app served by an untrusted server.
- Browser extensions with access to the page.

## Related

- [Security model](/en/docs/security-model)
- [Web console](/en/docs/web-console)
- [Proxy & Executor](/en/docs/proxy-and-executor)
