# rdc repo — Backup, Restore, Sync & Snapshots

For full command syntax and options, see [reference.md](reference.md).

Backup, restore, transfer, and sync repository images between machines and to the chunk store.

Two nouns are involved:
- `rdc repo push` / `rdc repo pull` / `rdc repo migrate` / `rdc repo sync`: move a repo's bytes.
- `rdc backup`: strategies, scheduling, and restore. `backup strategy {set,remove,list,show}`, `backup schedule`, `backup run`, `backup status`, `backup cancel`, `backup list`, `backup restore`, `backup retention {preview,set,clear}`, `backup snapshots delete`.

**Prerequisite**: Both source AND target machines must be registered, set up, and the CLI SSH key must be configured. See "Prerequisites for ops VMs" in [SKILL.md](SKILL.md) and [config.md](config.md).

## Backup commands

### Push to another machine
`rdc repo push <ref> --to <target>` copies the encrypted repo image directly to the target machine with the **same GUID**. This is a backup/migration, not a fork. The copy lands as a backup ARTIFACT, so it is booted on the target with `backup restore ... --up`; `repo push` itself has no `--up`.

**Important**: mounting is automatic. The retired `repo up --mount` flag is gone, and forks resolve the parent's credential on their own (no `--grand` flag on `repo up` any more).

### Pull from another machine

### List backups

### Copy or move to another machine

`--checkpoint` is not accepted in this version. The app starts from its disk. The label `rediacc.checkpoint=true` can stay in a compose file; it saves nothing now.

```bash
# Push a copy; the source keeps running.
rdc repo push <repo> --to <target>
rdc backup restore <repo>@<target> --as <repo> -m <target> --up

# Or move the repo outright: two-phase rsync, brief cutover, placement follows.
rdc repo migrate <repo> --to <target>
```

The app and its databases start fresh and recover from their disk (WAL, LDF, AOF). Connections do not survive, so clients have to connect again.

### Fork to another machine

```bash
# Fork, then push the fork to the target and deploy it there
rdc repo fork <parent> --tag <tag>
rdc repo push <parent>:<tag> --to <target>
rdc backup restore <parent>:<tag>@<target> --as <parent> -m <target> --up
```

### Stop and start again

```bash
rdc repo down <repo>    # Stops the app
rdc repo up <repo>      # Starts from the disk
```

### Host networking

- **Host networking is forced by renet**: `renet compose` overwrites all services to `network_mode: host` regardless of what the compose file says.
- **Per-repo Docker daemons** have `"experimental": true` in their generated daemon.json. There is no need to enable this by hand.

## Backup scheduling

### Configure backup strategy
The strategy name is a positional argument. Multiple destinations can be configured with different schedules:
```bash
rdc backup strategy set daily --destination hosted --cron "0 2 * * *" --enable
rdc backup strategy set weekly --destination hosted --cron "0 6 * * 0" --include shop --exclude shop:scratch --enable
```
A destination is a hosted-service chunk store (`kind: hosted-service`); `--include`/`--exclude` take repository names, where a bare name covers the whole fork family and `name:tag` one fork. `--retention <spec>` (for example `last=7,daily=7,weekly=4,monthly=6`; `none` removes it) sets the strategy's snapshot retention. Per-repository retention is set with `rdc backup retention set`.

### Show / list backup strategies
```bash
rdc backup strategy list
rdc backup strategy show daily
```

### Retention and snapshot deletion
```bash
rdc backup retention preview <repo-ref>           # what the next sweep would delete, and the space freed
rdc backup retention set <repo-ref> --keep-last 7 --keep-daily 7 --keep-weekly 4
rdc backup retention set <repo-ref> --stream <id> --keep-last 3   # one backup stream only
rdc backup retention clear <repo-ref>                          # keep every snapshot
rdc backup retention clear <repo-ref> --stream <id>               # keep every snapshot of one stream
rdc backup snapshots delete <repo-ref> <snapshot-id>              # data only that snapshot used is freed by the next GC
```
`retention set` replaces every knob rather than merging, so pass the whole policy. `retention set`, `retention clear` and `snapshots delete` are excluded from the MCP tools. `rdc repo delete <ref> --now --purge-backups` also deletes the repository's cloud backups, after the account's delay for deletions; a person only, never for a fork.

### Deploy backup schedule to machine (systemd timer)
```bash
rdc backup schedule -m <machine>
```

### Run, watch, and restore
```bash
rdc backup run daily -m <machine>         # run a strategy now
rdc backup status daily -m <machine>
rdc backup list <artifact-ref> -m <machine>
rdc backup restore <repo>@<place> --as <new-name> -m <machine> --up
```

A backup becomes a copy with its mailers, schedules and workers held back, or the app itself. Without a person at a terminal: a copy while the app is still on its machine, the app itself when it is gone. When the machine of the app does not answer, an agent is refused: add `--lineage fork` for a copy, or let a person run it. `--lineage original` is for a person or a script, never for an agent.

## File sync (rsync-based file transfer)

File transfer between local machine and remote repositories. See [sync.md](sync.md) for full details on file sync options and behavior.

## Fork vs Push — when to use which

| Goal | Command | Result |
|------|---------|--------|
| **Independent copy** on another machine | `repo fork <ref> --tag <tag>`, `repo push <ref>:<tag> --to <m>`, then `backup restore ... --up` | New GUID, new networkId, new IPs |
| **Migrate/backup** same repo to another machine | `repo push <ref> --to <m>`, then `backup restore ... --up` | Same GUID, same identity |
| **Move** a repo to another machine | `repo migrate <ref> --to <m>` | Same GUID, placement follows |
| **Test copy** on same machine | `repo fork <ref> --tag <tag>` then `repo up <ref>:<tag>` | New GUID, shares encryption cred |

### Cross-machine fork (independent copy)

The fork uses the name:tag model — `<parent>:<tag>` (e.g., `my-app:staging`). It's an independent repo with its own GUID and networkId. Both parent and fork can run simultaneously on different machines.

```bash
# 1. Fork (creates new identity; runs where the parent lives, the machine is derived)
rdc repo fork <parent> --tag <tag>

# 2. Push the fork to target and deploy it there
rdc repo push <parent>:<tag> --to <target-machine>
rdc backup restore <parent>:<tag>@<target-machine> --as <parent> -m <target-machine> --up
```

**Note**: The CLI automatically resolves the parent repo's LUKS credential for forks. This is handled internally because forks inherit the parent's encryption key.

### Simple migration (same identity)
```bash
# Push and deploy on the target in one command
rdc repo push <repo> --to <target-machine>
rdc backup restore <repo>@<target-machine> --as <repo> -m <target-machine> --up
```

## Delta transfer for repo push

`repo push --to` uses rsync delta transfer. When a previous backup already exists on the target:
- **First push**: Full transfer (entire LUKS image, e.g., 2.15GB).
- **Subsequent pushes**: Only changed blocks are sent. A 2.15GB repo with small changes transfers ~1.8MB (speedup 985x).
- Renet logs: `"Pre-seeded temp from existing backup (delta transfer enabled)"` confirms delta mode.
- The speedup ratio is shown in rsync output: `total size is 2.15G  speedup is 985.81`.

This makes incremental backups and frequent pushes very fast after the initial full transfer.

## Snapshots

There is no `repo snapshot` command. Point-in-time copies come from two places:

- **Datastore snapshots** (whole pool): `rdc datastore snapshot create <datastore> --snapshot <label>` and `rdc datastore snapshot list <datastore>`. A snapshot costs nothing at rest and is what a datastore fork clones from.
- **Per-repo point-in-time copies**: `rdc repo fork <ref> --tag <tag>` (CoW, near-instant), or the branching verbs `rdc repo commit` / `branch` / `checkout` / `log` / `merge` for an immutable commit history.

## Prune — cleanup orphaned resources

Two prune commands remove resources no longer referenced by any config file.

### Storage prune (orphaned backups in cloud/external storage)
Multi-config safe: scans all config files in `~/.config/rediacc/` before deciding a backup is orphaned. Recently archived repos within the grace period are protected.

### Machine prune (datastore + orphaned repo images)
Phase 1: clean stale mounts, locks, snapshots. Phase 2 (with `--orphaned-repos`): also delete repo images not in any config.

### Grace period configuration

Set a default grace period in config so `--grace-days` is not required each time. `config set` takes the key and value positionally:

```bash
rdc config set pruneGraceDays 14
```

Precedence: `--grace-days` flag > `pruneGraceDays` in config > 7-day default.
