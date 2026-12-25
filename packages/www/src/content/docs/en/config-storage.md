---
title: Config Storage
description: Encrypted CLI config sync across devices and team members, with unlock keys, approvals and configs per team
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: en
proofs:
  - id: config-change-toast
    ref: private/account/web/src/components/config/ConfigChangeToasts.tsx#toastConfigChanged
    hash: bb3d55b0d2db
  - id: config-isolation
    ref: private/account/src/services/config-isolation.service.ts#ConfigIsolationService
    hash: 760bf0e4471f
---

# Config Storage

Config storage keeps an organization's CLI configs in sync across devices and team members. Configs are encrypted on the device before upload, so the server stores only ciphertext and never holds a key that opens one. The [Security](/en/docs/config-storage-security) page states what that protects against and what it does not.

## How it works

- **Organization key.** By default, one key encrypts every team's configs. Each member holds a sealed copy.
- **Ways to unlock.** An unlock key, which is a passkey that opens the vault, or the recovery code. Either one opens the config.
- **Approval keys.** Any passkey. It signs dangerous commands and never opens the config.

Unlocking is per device. After one unlock, daily CLI work needs no passkey tap.

## Set up

Prerequisites: two-factor authentication on the account, a passkey provider with PRF support (or a phone over QR), and Chrome 133+, Edge 133+, Firefox 130+ or Safari 17+.

1. Open **Vault** in the portal settings and click **Set up the vault**.
2. Register an unlock key and click **Create config store**.
3. Save the **recovery kit**. Setup does not complete without it.
4. Add a second unlock key, so losing one device is not a lockout.
5. Connect the CLI:

```bash
rdc vault enable
```

The command prints a link and a pairing code. Open the link in a browser signed in to the same account, confirm the code and unlock. Details are in [Enrollment and sync](/en/docs/config-storage-sync).

## Unlock keys and approval keys

By default one passkey does both jobs when it can unlock. A member or the whole organization can require a separate approval key. Passkey compatibility and the recovery kit are on [Keys and recovery](/en/docs/config-storage-keys).

## Approvals

A dangerous command changes or deletes data on a machine or repository.

- **Safe mode (default).** Each dangerous command asks for one tap of the approval key, valid for that command once.
- **Dangerously allow.** Off by default. An owner or admin enables it for the organization, then a member switches it on for 15 minutes to 8 hours. A banner shows until it ends.
- **Not covered.** Grand repositories and whole-repository deletions ask while Dangerously allow is on too, and Dangerously allow does not cover commands that an AI proposes. The AI asks the member before some steps, and other steps can run without a question.

## Configs per team

An organization setting decides how many configs a team may hold. An owner or admin changes it on the Vault page after confirming their identity.

| Setting | Behaviour |
|---|---|
| **One** (default) | Each team holds a single config. |
| **Several** | A team may hold more than one. |

- Organizations that already held several configs for a team start on **Several**. Switching back to **One** is refused while any team holds more than one.
- A team's first config is its **default**, and the console opens it. Deleting the default promotes the team's oldest remaining config.
- Under **One**, `rdc vault enable` on a team that already has a config offers to attach to it. Without a terminal it exits with an error naming the config id. Re-run with `--config-id <id>` to attach.

## Naming configs

A config can carry a name, such as `prod-eu`. The name is encrypted in the browser or CLI before upload, so the server stores only ciphertext and never reads it. Names are unique within a team, compared without regard to case or extra spaces, and run 1 to 64 characters. A config with no name shows its short id.

```bash
rdc vault enable --name prod-eu
```

- **Existing name.** The CLI attaches to the config of that name in the team, with no prompt.
- **New name.** The CLI creates a config with that name.
- **Taken name.** The command exits and names the existing config id. Pick another name, or pass `--config-id <id>` to attach.
- **Default.** Without `--name`, the local config's name is used.

In the portal, **Name it** labels an unnamed config and a rename changes it. A key change re-encrypts every name.

## Changes from other members
<!-- proof: config-change-toast -->

When another member pushes, the portal learns of the new version within five minutes, or at once on focus, and every reader sees who wrote it.

- **Toast.** An unlocked portal loads the newer version by itself and shows a toast such as `v43 by <name>, 2 min ago: machines/x changed`, with the first two changed paths and a count of the rest.
- **Locked.** A locked portal loads nothing and shows `Config changed (v43 by <name>). Unlock to load.`, once per version.
- **Editor merge.** The Config editor never overwrites unsaved changes. It shows a banner that a newer version exists and merges on save: edits to different fields combine, and a field changed on both sides is listed so each row can keep the edit or take the other version. Saving stays disabled until every row is chosen and the result passes the schema check.
- **CLI.** `rdc vault status` shows the cached version and the server's version, with who wrote it and when. Offline it prints `serverVersion: unknown`. A push that still conflicts after three attempts names the server version and author and points to `rdc vault refresh`.

## Team isolation
<!-- proof: config-isolation -->

Moving to one vault per team is not available in this version.

An organization owner can give each team its own config store and key. The owner confirms with a passkey, then keeps the page open while the browser moves every saved version of each team's configs under that team's new key. A recovery kit is shown once at the end and opens every new store. Anyone who held the organization key before the change keeps it, so what they already captured stays readable; isolation protects what is written afterwards.

## Not yet available

Choosing a different default config from the portal is not available yet. Until team isolation is turned on, configs of all teams share one organization key, and team scoping is server-side access control rather than cryptographic isolation.

## Related

- [Keys and recovery](/en/docs/config-storage-keys), passkeys, recovery kit, members and key change
- [Enrollment and sync](/en/docs/config-storage-sync), headless enrollment, offline reads, versions
- [Security](/en/docs/config-storage-security), protection, limits and troubleshooting
- [Security Model](/en/docs/security-model), who can see what
- [Web Console](/en/docs/web-console), unlocking in the browser
