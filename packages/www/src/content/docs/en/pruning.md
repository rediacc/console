---
title: "Pruning"
description: "Remove orphaned datastore artifacts, unknown repository images and local-config leftovers to reclaim disk space and keep state coherent."
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: en
---

# Pruning

Pruning removes state that no longer matches a live resource. Two commands cover two scopes, and either runs without the other. Both apply changes by default, so run `--dry-run` first. A dry run writes nothing, on the machine or in the config.

| Command | Cleans |
|---|---|
| `rdc machine prune <machine>` | Datastore artifacts on the machine, and optionally orphaned or unknown repository images |
| `rdc config prune` | Leftovers in the local config: certificate cache, expired archives, dangling references |

Snapshots in the chunk store are not pruned here. The server prunes them under a [retention policy](/en/docs/backup-restore-retention). To reclaim space inside live repositories, use [`rdc repo trim`](/en/docs/repositories-storage#reclaim-space-with-trim).

## Machine prune

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

The base run cleans what deleted repositories leave behind: empty mount directories, stale lock files, snapshots from killed backup runs, orphan VS Code sandboxes, orphan firewall chains and orphan SSH `authorized_keys` entries of repositories no longer active. Some categories expose others, so a second run catches the cascade. A clean datastore ends the dry run with `No orphaned resources found. Datastore is clean.`

### Delete repository images

Two opt-in flags also delete repository images. Both check first: a repository mounted or running on the machine is reported and skipped, and `--force-delete-mounted` overrides that.

- `--orphaned-repos` is coarse. It deletes every image that no config file in `~/.config/rediacc/` names, forks made by other tools included.
- `--prune-unknown` is surgical, and the choice for routine cleanup. It deletes only images that are in none of those config files and carry no fork mark in the machine's state mirror.

An image a config names is never deleted, and neither is the image a configured fork descends from. To remove such a parent, delete its forks first: the run names them. The image of a deleted repository goes only on the machine where it was deleted. On another machine it stays, whatever `--force` or `--grace-days` say, and the run names the command that deletes it there: `rdc repo admin orphan delete <guid>@<machine>`. The same holds when the archived entry does not say where the repository was deleted. `--force` only ends the grace period of archived images. It skips no question. Of a config stored on the account server, both the server's copy and the local file are read, so a local edit that is not uploaded yet counts too. A config that cannot be read refuses the run, with `--force` too, and the command exits non-zero.

Right before each delete the machine and every config are read again. An image that was mounted, restored or registered meanwhile is skipped, and the run says why. When a config can no longer be read partway, the run stops, reports what it deleted and what it left, in JSON too, and exits 1.

In the web console, and through `rdc serve`, a run reads one config only. It lists the images that config archived itself and deletes none. Run the command with `rdc` on a computer to delete them.

### Delete unknown images with `--prune-unknown`

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

Repositories created before the state mirror existed and not remounted since show as `unknown` in `rdc repo list -m`, whatever they are. Review the dry run before deleting.

Starting a fork with `rdc repo up` records that it is a fork, and `--prune-unknown` never deletes a recorded fork. Only a repository that a config names can be started this way. An original repository is protected only by a config that this computer can read. When an image on the list belongs to a config on another computer, do not run the command here without `--dry-run`: the run can delete that image.

The run lists the GUID, size and age of each image and the configs it read. Configs on other computers are not among them, so an image one of those uses can be on the list.

### Remove what pushes have kept

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

A push to another machine keeps a copy of the image on both machines, so that the next push sends only the difference. `--push-bases` lists these copies and removes nothing else. Only a copy that is certainly one is removed: the machine or a config has a record of the push. A copy that somebody has opened as an app stays, and so does everything the run is not sure about. It lists the room first and asks. The next push of these apps sends the whole image once. An AI and a run in the web console only get the list. A deleted repository takes its copies with it on both machines, and says which ones a machine has kept. `--push-bases` removes those later.

## Config prune

`rdc config prune` works only on the local config file, with no SSH. It cleans three buckets:

1. **Certificate cache entries** whose repository, machine or GUID is no longer in the config.
2. **Expired archived repositories**, deleted more than 90 days ago, when another entry of the config has the same disk key. An entry that holds the only copy of a disk key stays, however old it is, and the command names it. Younger entries are reported with days remaining.
3. **Dangling references**: a machine bound to a strategy that no longer exists, and strategy filters naming a repository that no longer exists. A repository in the `--include` list of a backup strategy is taken out only when it was deleted, or after a question, because an app that was renamed would lose its backup. When its new name is certain, the list follows it. The last name of a list always stays, since an empty list means all originals.

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| Flag | Effect |
|------|--------|
| `--purge-archived` | Delete every archived repository with its disk key, regardless of age. Backups of these repositories can then no longer be opened. The command lists each one, marks the only copies of a key, and asks a person to type the number. Agents are refused |
| `--orphan-repos` | Move repository entries placed on no machine into the archive. Each keeps its disk key and its deploy secrets. An AI does this only with a person's approval. Run `rdc config reconcile` first |
| `--gone-machine-repos` | Archive entries placed on a machine no longer in the config. Selects only this bucket |

Active resources, credentials, the account block and known hosts are never touched.

## Safety

- **Several configs.** Both flags read every config file on the computer, so a repository in `production.json` survives a prune against `staging.json`. A stale config loses that protection.
- **Archived entries.** A repository removed with `--archive-config` can be restored with `rdc repo admin archive restore <guid>`. After 90 days both prune commands delete the entry, unless it holds the only copy of its disk key. Such an entry goes only when a person purges it with `rdc repo admin archive purge <guid>`.
- **Grace period for images.** Both flags leave the image of an archived repository on the machine where it was deleted for 7 days, unless `--force` is given. `--grace-days` wins over `defaults.pruneGraceDays`, which wins over 7. Set the default with `rdc config field set --pointer /defaults/pruneGraceDays --new 14`. It does not shorten the 90 days. When the clocks of the computer and the machine differ, the earlier one counts.
- **Whole machines and datastores.** `rdc machine deprovision` and `rdc datastore delete` are refused while an image inside is not named by the current config, while a deleted app is still kept there, or when the images cannot be listed. `--force` does not change that. A machine that is gone or no longer answers leaves the config with `rdc machine remove`, which destroys nothing.

## Related

- [Retention and storage](/en/docs/backup-restore-retention)
- [Repositories](/en/docs/repositories)
- [Backup Download](/en/docs/backup-download)
