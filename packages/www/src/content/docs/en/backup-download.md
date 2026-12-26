---
title: "Backup Download"
description: "Copy a repository's encrypted image to a local directory or an external drive, keep one file per snapshot, or rebuild it from the backup store with no machine."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: en
---

# Backup Download

`rdc backup download` keeps a copy of a repository's encrypted image on a local directory or an external drive. The copy is the same ciphertext that sits on the machine, and the disk key that opens it stays in the config, so [config storage](/en/docs/config-storage) enrollment is the way to keep it safe. Without the disk key the image cannot be opened.

## Download from a machine

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. Mount the drive. `--to` must be an existing, writable directory and is never created.
2. Run the command. Each run snapshots the repository temporarily, sends differences with rsync and compares a sha256 with the machine's snapshot.
3. Find the image at `<machine>/<name>.<tag>.<time>.img`, with a `.state.json` file beside it.

Every run writes a file of its own, so earlier copies stay. To save transfer and space, add `--update`: the run then turns the newest earlier copy into the new snapshot by rsync delta, and the target needs room for one copy, not two. The older copy no longer exists afterwards, and the output names both snapshots. `--update <file>` picks another copy. Free space is checked first.

Useful flags: `--all -m <machine>` copies every grand repository on the machine (`--include-forks` adds forks), `--bwlimit <rate>` caps bandwidth (`100Mbps`, `12.5M`), `--checkpoint` freezes the repository first (the memory image is put back only when nothing has run on the disk since), `--retries <n>` sets retries after a network failure (default 3), `--skip-verify` skips the sha256 comparison and `--skip-space-check` warns instead of refusing when free space may be short.

### Interrupted runs

The state file records `status`, which stays `incomplete` (not usable) until a run is verified. After an interruption, run the same command again. Only the differences are sent, and it exits 0 once the status is `complete`.

### Requirements and drives

The transfer needs rsync 3.1.3 or newer locally, with no SFTP fallback. On macOS run `brew install rsync`, because the bundled openrsync cannot run it. On Windows, install MSYS2 with rsync, or use the desktop app. FAT32 cannot hold a file over 4 GiB, and the run is refused. exFAT without sparse-file support stores the full apparent size.

## Download from the backup store

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` rebuilds the image from the chunk store with no machine involved. It takes exactly one repository name and none of the machine-download flags above, because the store fetch verifies every chunk and resumes by itself.

- **Token.** `REDIACC_TOKEN` needs the `backup:read` and `backup:restore` scopes. A CLI login never carries `backup:restore`, so create the token on the portal's API Tokens page, on a team, as an organization owner or admin.
- **Snapshot.** The newest of the named repository is fetched. A fork has snapshots of its own, so name it as `name:tag`. `--at <time|snapshot>` picks another, and `--from <storeId>` reads one named [store](/en/docs/backup-destinations).
- **Script.** When backups of the repository come from two machines and `rdc` cannot tell which is meant, a script is refused. Name the machine once, as `mail@<machine>`, and the same command works every night. For a machine that is not in the config, the refusal prints a code to use instead of its name.
- **Resume.** An interrupted fetch keeps the partial copy, and the same command continues.

The image is written to `<dir>/<name>.<tag>.<snapshot>.img`. `<snapshot>` is the snapshot's UTC time and short id, so every snapshot keeps its own file and one download never changes another. Outside Linux it stays encrypted and cannot be opened locally, so send it to a Linux machine with `rdc backup upload`.

To save transfer and space, `--update <file>` turns an older image in the same directory into the snapshot fetched. The older image no longer exists afterwards, and the output names both snapshots.

## Upload a copy back

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` sends a downloaded image to a machine and registers it as a new repository. The transfer resumes after an interruption, and the machine checks the sha256 and confirms the image is a valid encrypted repository before placing it. The state file beside the image supplies the disk key, or `--from-repo <name>` names the repository that does when the file is lost. Other flags: `--as <name>` names the repository, `--datastore <name>` picks the datastore, `--up` starts it, `--bwlimit` and `--retries` match download, and `--skip-verify` skips the sha256 comparison.

An uploaded image is the customer's own data coming back. Its first license never waits for the number of machines, even when the repository starts days later or from another computer with the same config. If the account does not know the repository the image was copied from, the license counts as new work, and `rdc` says so before the transfer. An older `rdc` that changes the config before that first license drops the origin, and the license then counts as new work: update every `rdc` that uses the config first.

## Stale transfer snapshots

A transfer killed hard can leave its snapshot behind. `rdc machine prune <machine>` removes it (`--dry-run` lists first).

## Related

- [Backup & Restore](/en/docs/backup-restore)
- [Machine-to-machine copies](/en/docs/backup-restore-machine-copy)
- [Pruning](/en/docs/pruning)
