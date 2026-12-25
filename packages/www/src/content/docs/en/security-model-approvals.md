---
title: "Security Model: Approvals, Key Change and Recovery"
description: "The passkey roles, how dangerous commands are approved, what happens when the organization key changes, and what is recoverable."
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: en
---

# Security model: approvals, key change and recovery

This page covers the passkeys that unlock and approve, the approval modes for dangerous commands, the key change and recovery. The wider model is in [Security model](/en/docs/security-model).

## Passkey roles

| Role | Passkey | Purpose |
|---|---|---|
| Unlock key | A passkey with PRF: a security key, a phone, iCloud Keychain, Google Password Manager, 1Password | Opens the config |
| Approval key | Any passkey, Bitwarden included | Signs approvals; never opens the config |

One passkey does both by default when it can unlock. A member or the organization can require a separate approval key. Each member keeps the recovery code and a second unlock key.

## Approvals

- **Safe mode (default).** One tap per dangerous command. Each approval signs exactly that command and is valid once.
- **Dangerously allow.** The organization enables it (off by default). A member turns it on for 15 minutes to 8 hours, a banner shows while it is on, and it ends when the config locks.
- **Not covered.** Grand repositories and whole-repository deletions ask while Dangerously allow is on too, and Dangerously allow does not cover commands that an AI proposes. The AI asks the member before some steps, and other steps can run without a question.
- **Scheduled routines.** Security checks, backups and health checks apply only the fix types an admin pre-approved, on the approved machines and repositories. Anything else waits for a person.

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
| Lost device | Unlock with the second unlock key, then add a replacement |
| Lost unlock keys | Unlock with the recovery kit, then enroll a new unlock key |
| Lost kit | Regenerate it from a working unlock key; the old printout stops working |
| Everything lost | An owner or admin re-adds the member |
| Last key holder loses everything | Unrecoverable, which is why a second unlock key and a second key holder are asked for |
| Member removed | Their keys and tokens go at once |

The server refuses an unlock key deletion, member removal or member leave that would leave fewer than two key holders and no recovery code.

## Related

- [Security model](/en/docs/security-model)
- [Security advisories](/en/docs/security-advisories#approvals)
- [AI agent safety](/en/docs/ai-agents-safety)
