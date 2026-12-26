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
---

# Machine-to-Machine Copies

`rdc repo push` and `rdc repo pull` copy an encrypted repository between two machines already in the config, over SSH. The copy itself involves no account server and no cloud storage. Both commands need a valid repository license, and a Free license is enough ([What each operation needs](/en/docs/subscription-licensing-operations)). For point-in-time history, use [snapshots](/en/docs/backup-restore-snapshots) instead.

Each command acts on one repository, addressed by ref (`name`, `name:tag` or `name@machine`). There is no all-repositories form.

## Push

```bash
rdc repo push my-app --to server-1
```

The image is copied with the same GUID, so this is a backup or migration, not a fork. For an independent copy, run `rdc repo fork` first and push the fork. The first push carries the whole image. Later pushes send only changed blocks against a retained base image, with no flags. The copy lands as a backup artifact, not a running repository. Turn it into one with:

```bash
rdc backup restore my-app@server-1 --as my-app --machine server-1 --up
```

| Option | Effect |
|--------|--------|
| `--to <remote>`, `--to-machine <machine>` | Destination. A storage name is refused |
| `--provision <provider>` | Create the target through a cloud provider if missing |
| `--checkpoint` | Create a CRIU checkpoint first, for containers labelled `rediacc.checkpoint=true`. The memory image is put back only when nothing has run on the disk since; otherwise the app starts from its disk, and rdc says so |
| `--force` | Override an existing backup |
| `--bwlimit <limit>` | Transfer cap, such as `10M` |
| `--delta-base <guid>`, `--strategy <auto\|physical\|shared>` | Choose the base image or block-delta strategy explicitly |

## Pull

```bash
rdc repo pull my-app --from server-1 --up
```

1. Unmount the repository if it is mounted. Pull refuses to overwrite a mounted repository, except directory-based ones.
2. Run the pull. `--from-machine`, `--force`, `--bwlimit`, `--delta-base` and `--strategy` match push.
3. Pass `--up` to mount and deploy in the same command, or run `rdc repo up` afterwards.

## See what a push left

```bash
rdc repo list --machine server-1
```

The copy appears under its own name. A second row with a raw GUID is the retained base that makes the next push incremental. `rdc backup list --machine <machine>` reads only the `hot/` and `cold/` folders of scheduled runs, so it does not show a pushed copy.

## Migrate

```bash
rdc repo migrate my-app@server-1 --to server-2
```

Migration transfers in two phases, a bulk copy while the repository runs and a brief stop for the delta. It moves the repository, so the source images are deleted afterwards. Pass `--keep-source` to retain them. Push leaves the source untouched.

| Option | Effect |
|--------|--------|
| `--provision <provider>` | Create the target through a provider such as `hetzner` or `linode` |
| `--checkpoint` | Not accepted for now. The app starts fresh from its disk on the target |
| `--skip-dns` | Skip updating DNS records |
| `--bwlimit`, `--delta-base`, `--strategy` | As for push |

## Related

- [Backup & Restore](/en/docs/backup-restore)
- [Backup Download](/en/docs/backup-download)
- [Repositories](/en/docs/repositories)
