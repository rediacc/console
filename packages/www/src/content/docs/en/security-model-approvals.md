---
title: "Security Model: Approvals, Key Change and Recovery"
description: "Why some commands ask for a tap on the passkey, how to allow them for up to 8 hours, what a key change does, and what is recoverable."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: en
proofs:
  - id: passkey-rule
    ref: packages/shared/src/auth/approval.ts#runNeedsApproval
    hash: '7e2c7a0cb5bb'
---

# Security model: approvals, key change and recovery

This page covers the passkeys that unlock and approve, the approval modes for dangerous commands, the key change and recovery. The wider model is in [Security model](/en/docs/security-model).

## Passkey roles

| Role | Passkey | Purpose |
|---|---|---|
| Unlock key | A passkey with PRF: a security key, a phone, iCloud Keychain, Google Password Manager, 1Password | Opens the config |
| Approval key | Any passkey, Bitwarden included | Signs approvals; never opens the config |

One passkey does both by default when it can unlock. A member or the organization can require a separate approval key. Each member keeps the recovery code. A separate approval key on another device is recommended.

## Approvals

- **Safe mode (default).** One tap per dangerous command. Each approval signs exactly that command and is valid once.
- **Dangerously allow.** The organization enables it (off by default). A member turns it on for 15 minutes to 8 hours. In that time dangerous commands run without a tap, apart from the exceptions below. A banner shows while it is on, and it ends when the config locks.
- **Not covered.** Grand repositories and whole-repository deletions ask while Dangerously allow is on too, and Dangerously allow does not cover commands that an AI proposes. The AI asks the member before some steps, and other steps can run without a question.
- **Scheduled routines.** Security checks, backups and health checks apply only the fix types an admin pre-approved, on the approved machines and repositories. Anything else waits for a person.

## Which commands ask for a passkey
<!-- proof: passkey-rule -->

In the web console, these commands ask for a passkey. Every other command runs without one. A preview (`--dry-run`, or a command that previews until `--apply` is given) changes nothing and needs no passkey.

| Area | Commands |
|---|---|
| Repositories | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| Backups | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| Machines | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| Clusters and datastores | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| Config and vault | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| Other | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

Some commands ask in certain cases only:

- **On an original repository, not on a copy:** `repo merge` and `repo pull`.
- **With an option that buys a machine:** `repo push --provision` and `repo migrate --provision`.
- **With an option that discards data:** `ops up --discard-snapshots` and `ops up --discard-disks`.
- **With an option that lets a machine command do more:** `machine repair --with-backup`, `machine repair --window-override` and `machine restart-services --include-docker`.
- **With a password for the first sign-in to a machine:** `machine add --password`.

The list says how a command is confirmed, and not that every command can run in the web console.

### rdc in a terminal

An organization can have `rdc` ask for a passkey in a terminal too. The switch is **Ask for a passkey in the terminal** on the Org security page. Organizations created since version 5.0.0 start with it on, and older ones start with it off. An owner or admin turns it on after confirming their identity, and off with a passkey.

While the switch is on:

- `rdc` asks on the same commands as the web console, and also when a command shows a secret (`--reveal`) or links a config with a machine secret (`vault enable --machine-secret`).
- `rdc` prints a link and a match code. Open the link in a browser or on a phone, compare the code and confirm with a passkey. Then the command goes on.
- Only a config from the vault asks. A config that is just a file on a computer never does.
- A script, a schedule and a computer linked with a machine secret cannot run these commands, because nobody is there to answer. `rdc` stops at once with an error. The one way for them is to turn the switch off for the whole organization.
- A person without a passkey gets an error at once. They add a passkey on the Vault page and run the command again. Somebody who is the only owner and has no passkey does the same first, also to turn the switch off.

The switch guards against mistakes. It does not stop somebody who has a stolen device: `rdc` before version 5.0.0 does not ask, and a changed one can leave the question out. Protect devices with disk encryption and a screen lock, and remove a lost device at once.

## Key change

Changing the organization key has four effects:

1. Every current member whose code the admin compared receives the new key.
2. Every config and its history are re-keyed.
3. The server's own secret is replaced.
4. Removed members receive nothing.

People compare two codes over a call or in person: the admin types the code of each member, and each member types the vault code before the new key is used. The server lists neither code. An organization can instead re-invite every member after a key change.

## What is recoverable

![Unlock and recovery paths](/img/security-unlock-recovery.svg)

| Situation | Recovery |
|---|---|
| Lost unlock key, separate approval key at hand | Unlock with the recovery kit, remove the lost key with the approval key, then add a new unlock key |
| Lost unlock key, no approval key | Unlock with the recovery kit and report the key as lost in the portal, on the page of the vault keys. It can be removed after 3 to 7 days, then add a new unlock key |
| Lost kit | Regenerate it from a working unlock key; the old printout stops working |
| Everything lost | An owner or admin re-adds the member |
| Last key holder loses everything | Unrecoverable, which is why the recovery kit and a second key holder are asked for |
| Member removed | Their keys and tokens go at once |

The server refuses an unlock key deletion, member removal or member leave that would leave fewer than two key holders and no recovery code.

## Related

- [Security model](/en/docs/security-model)
- [Security advisories](/en/docs/security-advisories#approvals)
- [AI agent safety](/en/docs/ai-agents-safety)
