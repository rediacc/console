---
title: "GDPR Compliance"
description: "How Rediacc's self-hosted architecture maps to GDPR requirements for data protection and privacy."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 1
language: en
---

The General Data Protection Regulation (GDPR) governs how personal data of individuals in the EU is collected, processed and stored. Full text: [Regulation (EU) 2016/679](https://gdpr-info.eu/).

Rediacc is self-hosted, so repository data stays on the customer's machines and the customer decides what it holds. This page maps the relevant articles to product behaviour. Legal responsibility stays with the controller.

## Article Mapping

| Article | Requirement | Rediacc capability |
|---------|-------------|--------------------|
| [Art. 5](https://gdpr-info.eu/art-5-gdpr/), principles | Minimization, integrity, confidentiality | Forks are made on the same machine without network transfer. Each repository is encrypted at rest with its own key. |
| [Art. 17](https://gdpr-info.eu/art-17-gdpr/), erasure | Delete personal data on request | `rdc repo delete` stops an app, and its machine removes the disk after at least 7 days, or at once when a person adds `--now`. See Erasure below. |
| [Art. 25](https://gdpr-info.eu/art-25-gdpr/), by design | Privacy by default | Encryption is always on. Repositories are isolated from each other. The config store is encrypted on the client. |
| [Art. 28](https://gdpr-info.eu/art-28-gdpr/), processor | Third-party processing | Forks and clones stay on the customer's machines. Backups go to destinations the customer chooses; Rediacc's hosted store runs at Cloudflare, a US company, and receives them encrypted. Rediacc is the processor of what the hosted command service and the AI chat read. |
| [Art. 30](https://gdpr-info.eu/art-30-gdpr/), records | Processing records | The audit log covers authentication, API tokens, config store operations, licensing and machine operations, with JSON export from the portal activity page. |
| [Art. 32](https://gdpr-info.eu/art-32-gdpr/), security | Appropriate technical measures | Encryption at rest, per-repository isolation, SSH-only machine access, scoped API tokens and optional two-factor authentication. |
| [Art. 33](https://gdpr-info.eu/art-33-gdpr/), breach notification | 72-hour notification | Incident clocks count 72 hours from awareness, and staged reports map their fields to Art. 33(3). |

## Erasure

A request usually concerns one person. Delete the records of that person in the app itself. Copies made earlier still contain them: forks, backups and the disks listed below.

`rdc repo delete` stops an app, and its machine keeps the encrypted volume for at least 7 days, so that a mistake can be undone. To erase an app without this wait, a person runs `rdc repo delete <repo>@<machine> --now` at a terminal. The same command ends the wait of an app that is already deleted. The volume of a fork is removed at once.

These outlive the volume unless handled:

- **Cloud backups** expire some time after the delete, if a person approved that. After a delete without that approval, for example by a script or an AI, they stay until a person deletes them with `rdc backup purge`. A person adds `--now --purge-backups` to have them deleted sooner: the deletion starts when the account's [delay for deletions](/en/docs/backup-restore-retention#delayed-destruction) ends, after 7 days by default. With a delay of 0 it starts at once.
- **Config entries.** The config entry of a deleted app or fork stays, with the disk key that opens its backups, until it is purged, for example with `rdc repo admin archive purge <name>`. After `--now`, the command shows how to erase the key as well.
- **Old disks after a move.** `rdc repo migrate` leaves the old disk on the old machine for at least 7 days, and with `--keep-source` until a person deletes it. `rdc repo deleted list` shows every disk that is kept, with the earliest time of its removal.
- **Copies that were put aside.** A copy that a push or a pull [put aside](/en/docs/backup-restore-machine-copy#when-the-copy-at-the-destination-may-be-newer) stays until a person deletes it.

Copies on other machines, backups at other destinations and exports remain the customer's to remove.

## Breach Notification

On paid plans, Incident Response starts the 24-hour and 72-hour clocks when an incident is declared. The month for the final report counts from the notification. Network flow records for chosen repositories are planned and not available yet on the accounts that Rediacc hosts. They show volume and destination, not content. Whether a breach is notifiable, and what is filed, stays the controller's judgement. See [Incident Reports](/en/docs/incident-reports).

## Non-Production Copies

A fork of production carries production data. The Rediaccfile `up()` hook can run sanitization scripts after a fork, such as removing personal data from databases and tokens from sessions, so development copies hold structure without identities. Rediacc does not run such scripts automatically; they are the customer's own.

## Controller and Processor

For repository data, the customer is controller and processor. For what [the hosted command service](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) and the AI chat read from repositories, Rediacc is the processor. If the organization has accepted the text on Rediacc AI, Anthropic Ireland, Limited answers the chat as a subprocessor of Rediacc, and Cloudflare, Inc. passes it on. Rediacc operates the account service, which processes account data such as member emails, licensing records and audit events, and holds configs and hosted backups that are encrypted with keys the customer holds. The service runs at Cloudflare, a US company, unless the customer runs it on its own server. The region choice is permanent: see [Data Regions](/en/docs/data-regions).

## Related

- [Compliance overview](/en/docs/legal-overview)
- [Data Sovereignty](/en/docs/legal-data-sovereignty)
- [Config Storage](/en/docs/config-storage)
