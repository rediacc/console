---
title: Config Storage
description: Client-side encrypted config sync with unlock keys, approval keys and a recovery kit
category: Guides
tags:
  - account
  - security
subcategory: account
order: 8
language: en
---

# Config Storage

Config storage keeps an organization's CLI configs in sync across devices and team members. One organization key encrypts every team's configs on the device, and the server stores only ciphertext. The server never holds the organization key, so it never decrypts a config. The [Security](#security) section states exactly what that protects against and what it does not.

## How the keys fit together

- **Organization key.** One key per organization opens every config. Each member holds their own sealed copy of it.
- **Personal key pair.** Each member has a personal key pair. The organization key is sealed to its public half, and the member's unlock keys open its private half.
- **Unlock keys.** A passkey that supports PRF, or the recovery code. Any one of a member's unlock keys opens the config.
- **Approval keys.** Any passkey. An approval key signs approvals for dangerous commands and never opens the config.

## Unlock keys and approval keys

| Role | Which passkeys | What it does |
|------|----------------|--------------|
| **Unlock key** | A passkey that can produce a PRF secret: a YubiKey or other FIDO2 security key, a phone over QR, iCloud Keychain, Google Password Manager, 1Password | Opens the config |
| **Approval key** | Any passkey, Bitwarden included | Approves dangerous actions with a signature |
| **Recovery code** | A generated `RC1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX` code in a printed or downloaded kit | Opens the config when no passkey is at hand |

By default one passkey does both jobs when it can unlock. A member can require a separate approval key for themselves, and an organization can require one for everyone, so an unlocked laptop alone never approves a dangerous command.

Every member keeps the recovery code and adds a second unlock key, such as a security key beside a phone, so losing one device is not a lockout. Unlock keys are added and removed on the Config Storage page without re-encrypting anything. An organization that wants hardware-only unlock enables the **require passkey** policy, which allows only passkeys and recovery codes.

Unlocking is per device: a new device unlocks once, and after that daily CLI operations work without a passkey tap or a recovery code.

## Prerequisites

- **Two-factor authentication** enabled on the account
- An **unlock key**: a passkey provider with PRF support on the device, or a phone over QR
- **Browser**: Chrome 133+, Edge 133+, Firefox 130+, or Safari 17+

## Setup

1. Open **Config Storage** in the sidebar, then click **Set Up Config Storage**.
2. The requirements checklist verifies the browser, 2FA and session status.
3. Register an unlock key, then click **Create config store**. The browser creates the organization key and the personal key pair, and seals both before anything reaches the server.
4. Save the **recovery kit**. Setup does not complete without it.
5. Add a second unlock key, and an approval key if the organization requires a separate one.

### Phone over QR

A desktop without a local PRF authenticator can use a phone: the browser shows a QR code, the phone approves the passkey request over WebAuthn hybrid, and the PRF result unlocks as a local passkey would. If a PRF result does not open the key, the page asks to enroll the passkey again instead of reporting a decryption error. Hybrid PRF needs iOS 18.4+ or a current Android.

### Recovery kit

Every member receives a recovery kit at enrollment: the store name, the account email, the creation date, the code in groups, a QR of the code and recovery steps. A save check asks for the last 4 characters of the code, or a scan of its QR, before enrollment continues. An unlock with the recovery code notifies every member of the store, and the member then keeps the code or replaces it.

### Safety net

The server refuses to delete an unlock key, remove a member or accept a member leaving when that would leave the store with fewer than two key holders and no recovery code. Machine secrets and agent grants do not count as key holders. If the last key holder loses every unlock key and the kit, the store cannot be recovered.

## PRF provider compatibility

| Provider | Unlock key (PRF) | Approval key | Platforms |
|----------|:----------------:|:------------:|-----------|
| YubiKey / FIDO2 security keys | ✅ | ✅ | Windows 11, macOS, Linux |
| iCloud Keychain | ✅ | ✅ | macOS 15+, iOS 18+ |
| Google Password Manager | ✅ | ✅ | Android |
| 1Password | ✅ | ✅ | Android, iOS |
| Dashlane | ✅ | ✅ | Cross-platform |
| Bitwarden extension | ❌ | ✅ | Cross-platform |
| Windows Hello | ❌ | ✅ | Windows |

## Approvals

A dangerous command is one that changes or deletes data on a machine or repository.

- **Safe mode (default).** Each dangerous command asks for one tap of the approval key. The approval covers exactly that command, once: a changed parameter or a second run asks again.
- **Dangerously allow.** Off by default; an organization owner or admin turns it on for the organization. A member then switches it on for 15 minutes to 8 hours with one approval. A banner stays on every page until it ends, and it ends early when the config locks.
- **Always asks.** Changes to grand repositories, whole-repository deletions and every command an AI proposes ask for an approval in every mode.
- **Scheduled routines.** Security and CVE checks, backups and health checks run on their own only for the fix types an admin approved for them, on the machines and repositories approved for them. Anything else waits for a person.

## Members

Members are managed on **Config Storage → Members**.

- **Add a member.** The new member creates a personal key pair in the browser. An admin's unlocked browser seals the organization key to it.
- **Verification code.** The members page shows a short verification code for each member, and the member sees the same code on their own key page. Comparing the two confirms that the key the server handed out is the member's own.
- **Remove a member.** The member's keys and tokens are deleted at once (2FA and re-authentication required). They receive nothing after the next key change.

Configs in the store are scoped per team, and that scoping is **server-side access control, not cryptographic isolation**: one organization key encrypts every team's configs, and the server enforces which teams a member may read.

## Key change

Changing the organization key (on the Config Storage page, or with `rdc vault rotate-key`):

- Seals the new key to every current member automatically. Members keep their unlock keys and their recovery code and need no new invitation.
- Re-keys every config, its history and its policy, and replaces the server's own secret.
- Gives removed members nothing.
- Ends machine secrets and agent grants, which are issued again.

An organization can choose **re-invite after a key change** instead: the new key goes to the admin only, and every other member joins again through an invitation.

## Headless CLI enrollment

A machine with no browser (a server, a CI runner, a self-hosted command service) enrolls with a machine secret:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

Requirements:

- A **machine secret** minted on the Machine secrets page while the store is unlocked. The `RM1-` secret is shown once with its id, and it is scoped to the organization, a team or one config.
- An **API token with the `config:enroll` scope**.

The secret comes from `REDIACC_MACHINE_SECRET`, else from standard input, else from a hidden prompt; it is never a command-line argument. A machine secret acts as the member who minted it, and revoking it on the Machine secrets page stops new enrollments and its tokens.

## How the keys reach the CLI

`rdc vault enable` hands a device key to the CLI through the account server. The CLI and the browser never talk to each other, so it works the same on a server with no browser, in WSL with the browser on Windows, or with a phone.

1. Sign in the CLI with `rdc auth login`. The server ties the request to that account.
2. The CLI prints a link and a **pairing code** such as `7KQ2-M9XD-P4RT`. The link keeps its secrets after the `#`, which browsers never send to a server.
3. Open the link in a browser signed in as the same account, and type the pairing code from the terminal.
4. Unlock with an unlock key. The browser seals a device key to the CLI, and the server relays a blob it cannot read.
5. The CLI stores the device key in the OS keyring and reports success.

The request expires after 10 minutes, and **Ctrl+C** in the CLI cancels it. The pairing code is derived from the key inside the link, so a swapped link fails the comparison and nothing is released.

## Enabling and offline reads

`rdc vault enable` connects the active config to the store. When the store is empty, enabling seeds it from the local config and pulls it back to prove the round trip. When the store already has content, enable reconciles against it and aborts on a genuine divergence unless `--force` is passed.

Once enabled, the config keeps an encrypted read cache:

- **Reads work offline**, with a staleness warning on stderr naming the cached version and time.
- **Writes require the server and fail closed.** If a write command succeeded, the change is on the server.
- **Concurrent edits** from two machines resolve by pull, replay and push, so a simultaneous edit elsewhere is not overwritten.
- **A local config** (one with no `remote` block) works fully offline.

## What syncs

Everything in a config syncs, including every repository's network ID, except these device-local fields: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, and the login fields `account.accountServer` and `account.e2ePublicKey`.

## Versions and restore

The server keeps the last 50 versions of each config.

```bash
rdc vault versions
rdc vault restore <version>
```

A restore publishes the old content as a new version on top of the current one, and every device gets it on its next pull.

## In the browser

- The organization key stays inside one background worker of the browser and cannot be exported. One unlock serves every open tab.
- Pages show secrets masked. One value is revealed at a time, for 2 minutes.
- The config locks on request, on sign-out, or after the idle time the member chooses (5 minutes to 4 hours, default 30), capped by the organization's maximum. A lock also ends command sessions and Dangerously allow.

## Security

**What is protected.** Stored configs are confidential against a compromise of the server's storage and code: the server holds no organization key, no unlock secret and no private key. Every config is bound to its store, team and version, so the server cannot swap or alter one undetected.

**What no design can stop.** Developer tools on a person's own unlocked browser, a script running in the page while it is unlocked, a malicious web app served by an untrusted server, and browser extensions with access to the page.

| The server can | The server cannot |
|---|---|
| See config ids, teams, version numbers, timestamps, blob sizes, field counts and types, and client IP addresses | See machine, repository or storage names (they are blinded) or any config value |
| Refuse, delay or delete configs and their history | Serve one config's content as another's, or edit it, without the device detecting it |
| Serve an old version to a device that never saw a newer one | Serve the CLI a version older than one it already saw |

Other safeguards:

- **Deletion needs knowledge.** Removing a committed value requires proving the value was known, so an agent with partial access cannot silently drop fields.
- **Rotating tokens.** Every request rotates the config token; a token is bound to the IP address of its first use and expires after 7 days.
- **Revocation.** Removing a member deletes their keys and tokens at once; what they already pulled stays on their device, and the next key change keeps a key they kept from opening later versions.

## Troubleshooting

| Error | Cause | Fix |
|-------|-------|-----|
| PRF not supported | The passkey cannot produce a PRF secret | Use it as an approval key; unlock with a PRF provider or a phone over QR |
| X25519 not supported | Browser version too old | Update to Chrome 133+, Edge 133+, Firefox 130+, or Safari 17+ |
| Already configured | A store exists for the organization | Manage it at /account/config-storage |
| Token expired | No activity for 7 days, or the machine changed networks | Renewed through the login; without one, run `rdc auth login` or `rdc vault enable` |
| Config came back at an older version | The server returned an older copy than this device already saw | Retry, and report it if it persists |
| Cannot remove last member | It would lock the store permanently | Add another member first |
| Approval refused | The command changed after the approval, or the approval was already used | Run the command again and approve it |

## Related

- [Security Model](/en/docs/security-model), who can see what, key scope, approvals and recovery
- [Web Console](/en/docs/web-console), unlocking in the browser and running commands
- [Proxy & Executor](/en/docs/proxy-and-executor), how the command service runs a command
