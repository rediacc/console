---
title: Config Storage Enrollment and Sync
description: "Connect the CLI to config storage, also on a server without a browser (with a machine secret), read offline and restore versions."
category: Guides
tags:
  - account
  - cli
subcategory: account
order: 8.2
language: en
proofs:
  - id: seal-commands
    ref: packages/cli/src/commands/config-seal.ts#registerSealCommands
    hash: dd0ead1ca0a1
---

# Enrollment and sync

`rdc vault enable` connects the active CLI config to the encrypted store. Once connected, the config syncs on every command, reads work offline and old versions can be restored.

## Connect the CLI

1. Sign in with `rdc auth login`.
2. Run `rdc vault enable`. The CLI prints a link and a **pairing code** such as `7KQ2-M9XD-P4RT`.
3. Open the link in a browser signed in to the same account and type the pairing code from the terminal.
4. Unlock with an unlock key.
5. The CLI stores its device key in the OS keyring and reports success.

The request expires after 10 minutes, and Ctrl+C cancels it. The CLI and the browser never talk directly, so this works on a server with no browser, in WSL with the browser on Windows, or with a phone. A link that was swapped fails the pairing-code comparison and nothing is released.

When the store is empty, enabling seeds it from the local config and pulls it back to prove the round trip. When the server copy is still empty, as after the first setup in the portal, the CLI offers to upload the local config into it. When the store already has content, enable reconciles against it and aborts on a genuine divergence unless `--force` is passed. `--config-id <id>` attaches to an existing config.

## Headless machines

A server or CI runner with no browser enrolls with a machine secret.

1. Mint the secret on the **Machine secrets** page while the store is unlocked. The `RM1-` secret is shown once with its id and is scoped to the team selected in the portal.
2. Create an API token with the `config:enroll` scope for the same team. A token of another team cannot enroll the secret.
3. Enroll:

```bash
export REDIACC_MACHINE_SECRET=RM1-XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX
rdc vault enable --machine-secret <id>
```

The secret comes from `REDIACC_MACHINE_SECRET`, else standard input, else a hidden prompt, and is never a command-line argument. A machine secret acts as the member who minted it. Revoking it stops new enrollments and its tokens.

## Offline reads and writes

- **Reads work offline** from an encrypted cache, with a staleness warning naming the cached version and time.
- **Writes require the server** and fail closed. A command that succeeded means the change is on the server.
- **Concurrent edits** from two machines are merged by pull, replay and push, so a simultaneous edit elsewhere is not overwritten.
- **A local config** with no `remote` block works fully offline.

## Sealed local cache
<!-- proof: seal-commands -->

A remote-enabled config is sealed on disk by default. Every secret in the cache file is stored as ciphertext under a random key kept in the OS keyring (Secret Service, Keychain, DPAPI or the Linux kernel keyring). Public fields such as machine and repository names stay readable, so listing them needs no key.

- **Sealing happens on the next write.** An existing remote config is sealed the next time it is saved, a cache refresh included, and its `.bak` copy is overwritten with the sealed bytes. A local config is not sealed this way.
- **Optional master password.** `rdc config master-password set` adds a password on top of the keyring key, and `change` and `remove` manage it. The password is read from a prompt or from `--password-file`, never from a value flag.
- **Opt out.** `rdc config seal off` keeps a config unsealed, `rdc config seal on` seals it again, and `rdc config seal status` shows the state.
- **If the keyring key is lost**, for example after a reboot that empties the Linux kernel keyring, the CLI pulls the config from the store again, seals it under a new key and prints one notice. Offline, listing still works and a secret read asks for `rdc vault refresh`. The stored API token cannot be read after a key loss, so run `rdc auth login`.
- **`REDIACC_SECRET_STORE=file` disables sealing.** The key would rest in plaintext beside the config, so writes continue unsealed with a notice, and `rdc config seal on` fails.
- **Disabling the store** with `rdc vault disable` or `--local` unseals the config and removes the keyring entry.

## What syncs

Everything in a config syncs, except these device-local fields: `schemaVersion`, `version`, `remote`, `encryption`, `renetPath`, `credentials.masterPasswordVerifier`, `account.accountServer` and `account.e2ePublicKey`.

## Versions and restore

The server keeps the last 50 versions of each config.

```bash
rdc vault versions
rdc vault restore <version>
```

A restore publishes the old content as a new version on top of the current one, and every device receives it on its next pull. `rdc vault status` shows the connection and `rdc vault disable` disconnects.

## Related

- [Config Storage](/en/docs/config-storage)
- [Keys and recovery](/en/docs/config-storage-keys)
- [Configuration structure](/en/docs/architecture-config)
