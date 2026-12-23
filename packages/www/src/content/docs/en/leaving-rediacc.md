---
title: "Leaving Rediacc"
description: "Take each application, its data, its keys and its configuration out, and run it with ordinary Docker."
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: en
proofs:
  - id: config-sensitive
    ref: packages/cli/src/commands/config/field.ts#printFieldValue
    hash: 'e6dea7e30063'
  - id: image-download
    ref: packages/cli/src/services/backup-image/transfer.ts#runDownload
    hash: '0fd1def422dd'
  - id: machine-copy-name
    ref: packages/cli/src/services/backup-image/machine-image-files.ts#pathsAt
    hash: '6f537ef45197'
  - id: store-copy-name
    ref: packages/cli/src/services/backup-image/store-image-files.ts#storeImageName
    hash: '8d628daa137c'
  - id: standard-disk
    ref: packages/cli/src/services/backup-image/store-image-files.ts#assertImageOrAbsent
    hash: '930e8b4778ab'
  - id: secret-delivery
    ref: packages/shared/src/config-schema/secrets-schema.ts#SecretEntrySchema
    hash: 'f06092d12ebc'
  - id: drop-window
    ref: private/account/src/services/backup-retention-on-drop.service.ts#DROP_RETENTION_DAYS
    hash: '601fdea2ef92'
  - id: close-window
    ref: private/account/src/services/account-lifecycle/lifecycle.service.ts#RESTORE_WINDOW_DAYS
    hash: '96b6484137cc'
  - id: renewal-window
    ref: private/account/src/services/subscription.service.ts#SOFT_LANDING_DAYS
    hash: '4899378199fc'
---

# Leaving Rediacc

These steps move an application to a Linux server that does not run Rediacc. Applications keep running on their machines in the meantime. Do steps 1 and 2 before the paid plan ends. They cover Docker repositories on the default local storage, not Kubernetes repositories or Ceph. Snapshots in a bucket of your own can only be read with an open Rediacc account, so download them first.

- The new server needs Docker with Compose and `cryptsetup`. Connect the drive there, or copy the image with `rsync --sparse`.
- The drive needs room for the image, which can reach the full size of the repository. The new server needs room for the unpacked files too.
- The commands use the tag `latest` and the config `rediacc`. Another tag replaces `latest` in the pointers and file names. For another config, add `--config <name>`; its file is `<name>.json`.

## 1. Save the config and the keys

<!-- proof: config-sensitive -->

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` fetches the newest config and keeps it on this device. Skip it if the config was never in [config storage](/en/docs/config-storage).
2. Copy `~/.config/rediacc/rediacc.json` to a safe place. It holds the SSH keys, the credential of every repository and the stored secrets in plain text.
3. The other two commands print one repository's credential, which opens its disk, and its secrets. Store both in a password manager. They need an interactive terminal.
4. With a master password, the secrets in the file stay encrypted, and the commands above ask for the password. `rdc config master-password remove` turns the file into plain text.

## 2. Copy the application and its data

<!-- proof: image-download, machine-copy-name, store-copy-name -->

The application is stopped only while its image is copied.

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

Start the application again with `rdc repo up my-app`, the last command above. The copy is `server-1/my-app.latest.<time>.img` on the drive, and changes made after it are not in it. For the final move, run the first two commands once more and leave the application stopped. Each run writes a file of its own. With `--update` it sends only the differences, and the new copy replaces the older one.

For older states, download hosted backups as well. `rdc backup manifests` lists the ids:

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

Each snapshot gets a file of its own, `my-app.latest.<snapshot>.img`, so one folder can hold them all. The token and the options are on [Backup Download](/en/docs/backup-download).

## 3. Open the copy without Rediacc

<!-- proof: standard-disk -->

The image is a standard encrypted Linux disk. On any Linux server with `cryptsetup`, open the newest file and enter the credential from step 1:

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` keeps the file owners, which databases need. An image fetched with `--store` lies directly in the folder named with `--to`, without the machine's folder.

## 4. Start it with ordinary Docker

<!-- proof: secret-delivery -->

Change the compose file first:

1. Add `ports:` for each service that must be reachable. Rediacc's proxy did this before.
2. Replace the variables Rediacc sets, such as `SERVICE_IP`, `DB_IP` and other `<SERVICE>_IP` names, and `REDIACC_*`. Use the service name to connect and `0.0.0.0` to listen.
3. Replace each `REDIACC_SECRET_<KEY>` variable and, under `secrets:`, each file path that Rediacc provides with the application's own `.env` or secret file.
4. Move named volumes. Their data is in `.rediacc/docker/data/volumes/<volume>/_data`.
5. Run by hand what `up()` in the Rediaccfile does before it starts the containers.

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

Read the output of `docker compose config` before the start. It warns about each variable that is not set. Compose starts anyway and uses an empty value, for a forgotten secret too.

Service names keep working between the containers. Then point the domain to the new server, with a reverse proxy of your choice for HTTPS.

## What happens after the plan ends

<!-- proof: drop-window, close-window, renewal-window -->

| What | After the end |
|---|---|
| Running applications | Keep running and can be restarted. See [What each operation needs](/en/docs/subscription-licensing-operations) |
| License renewals | Continue for 30 days for machines over the limit of the Free plan |
| Hosted backups | No new ones. Restore and download work for 30 days, then the backups are deleted. Reminders arrive by email |
| Backups in a bucket of your own | The files stay in the bucket, but only an open Rediacc account can read them. Download them as in step 2, with `--from <store-id>` |
| Closed account | The owner can restore it for 30 days. After that the account and its data are deleted, config storage included |
