---
title: "Machine-to-Machine Copies"
description: "Push a repository to another machine, pull it back, list what a push left, and migrate a repository between machines."
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.3
language: en
proofs:
  - id: put-aside
    ref: packages/cli/src/services/repo/put-aside.ts#putAsideSentence
    hash: 69ffa4048e31
  - id: fork-elsewhere
    ref: packages/cli/src/commands/repo-fork-elsewhere.ts#finish
    hash: 1ae6b3b2b83d
---

# Machine-to-Machine Copies

`rdc repo push` and `rdc repo pull` copy an encrypted repository between two machines already in the config, over SSH. The copy itself involves no account server and no cloud storage. Both commands need a valid repository license, and a Free license is enough ([What each operation needs](/en/docs/subscription-licensing-operations)). For point-in-time history, use [snapshots](/en/docs/backup-restore-snapshots) instead.

Each command acts on one repository, addressed by ref (`name`, `name:tag` or `name@machine`). There is no all-repositories form.

## A fork on another machine

<!-- proof: fork-elsewhere -->

```bash
rdc repo fork my-app --tag staging --to server-1 --up
```

This makes a temporary fork, sends it to `server-1`, removes the temporary fork from the first machine and starts the copy there. The config records it as `my-app-server-1:staging`. Without `--up`, the copy is not started.

- The original keeps running and is not changed.
- All data of the app goes along, stored passwords included. Its resource limits go along too.
- After a break, run the same command again. It goes on from there.

If `server-1` has no domain, the copy has no public address. To give it one:

```bash
rdc machine infra set server-1 --base-domain example.com
rdc machine infra push server-1
rdc repo up my-app-server-1:staging
```

## Push

```bash
rdc repo push my-app --to server-1
```

The image is copied with the same GUID, so this is a backup or migration, not a fork. For an independent copy, [make a fork on the other machine](#a-fork-on-another-machine). The first push carries the whole image. Later pushes send only changed blocks against a retained base image, with no flags. The copy lands as a backup artifact, not a running repository. Turn it into one with:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Option | Effect |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destination. A storage name is refused |
| `--provision <provider>` | Create the target through a cloud provider if missing |
| `--checkpoint` | Not accepted in this version. The app starts from its disk |
| `--force` | Override an existing backup |
| `--bwlimit <limit>` | Transfer cap, such as `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Choose the base image or block-delta strategy explicitly |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Unmount the repository if it is mounted. Pull refuses to replace a repository that is in use, a directory-based one included.
2. Run the pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` and `--strategy` match push.
3. Pass `--up` to mount and deploy in the same command, or run `rdc repo up` afterwards.

## When the copy at the destination may be newer

<!-- proof: put-aside -->

A push or a pull replaces the copy at its destination only when that copy is an earlier state of what is sent. Every ordinary refresh is one, and nothing is asked.

| The copy at the destination | What happens |
|-----------------------------|--------------|
| Is what an earlier transfer from here left there | Replaced |
| Was used there since, or something else was put in its place | The transfer is refused before anything is sent, with `--force` too |
| Nothing proves which one is older | Put aside, and the transfer goes on |

The result of the transfer names a copy that was put aside, with its size and last write. It stays until a person deletes it. `rdc machine health` reports it, and it reports refused transfers as well, with exit code 1 until somebody decides. On the machine that holds the copy, this shows each one with the commands that bring it back or delete it:

```bash
sudo renet repository put-aside --list
```

The first transfer after an update can put a copy aside once, because no earlier one left a record. One copy is kept for each repository. When a second one is in doubt, the transfer is refused.

Starting a standby counts as using it, and the next push to it is refused. To try a standby, fork the copy there and start the fork.

A write counts by its time. rdc does not see one that gives a file in a directory-based repository its exact old time back, as `rsync --inplace -t` or a VeraCrypt container can.

A pull does not check the free space first. It needs up to the size of the repository on the machine that pulls. When the disk fills up, the pull fails, what it fetched is removed, and the copy there stays as it was.

The rdc that starts the transfer decides this, so every computer and every job that pushes needs a current rdc.

## See what a push left

```bash
rdc repo list --machine server-1
```

The copy appears under its own name. A second row with a raw GUID is the retained base that makes the next push incremental. `rdc backup list --machine <machine>` reads only the `hot/` and `cold/` folders of scheduled runs, so it does not show a pushed copy.

## Migrate

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migration transfers in two phases, a bulk copy while the repository runs and a brief stop for the delta. It moves the repository: nothing runs on the old machine afterwards. Its disk is kept there for at least 7 days, or with `--keep-source` until a person deletes it. See [the old disk](/en/docs/repositories-migrate#the-old-disk). Push leaves the source untouched.

| Option | Effect |
|--------|--------|
| `--provision <provider>` | Create the target through a provider such as `hetzner` or `linode` |
| `--checkpoint` | Not accepted in this version. The app starts from its disk |
| `--skip-dns` | Skip updating DNS records |
| `--bwlimit`, `--delta-base`, `--strategy` | As for push |

## Related

- [Backup & Restore](/en/docs/backup-restore)
- [Backup Download](/en/docs/backup-download)
- [Repositories](/en/docs/repositories)
