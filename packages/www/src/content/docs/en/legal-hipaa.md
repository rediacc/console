---
title: "HIPAA Compliance"
description: "How Rediacc's encryption and isolation architecture maps to HIPAA safeguard requirements for protecting health information."
category: "Legal"
tags:
  - compliance
  - security
subcategory: regulations
order: 3
language: en
---

The Health Insurance Portability and Accountability Act (HIPAA) sets US standards for safeguarding protected health information (PHI) held by covered entities and their business associates. Full text: [Public Law 104-191](https://www.govinfo.gov/content/pkg/PLAW-104publ191/html/PLAW-104publ191.htm).

Rediacc supplies technical safeguards. HIPAA compliance also needs policies, risk analysis, training and agreements that no software provides.

## Technical Safeguards

| Requirement | Reference | Rediacc capability |
|-------------|-----------|--------------------|
| Access control | 45 CFR 164.312(a) | SSH key authentication, scoped API tokens with IP binding, isolation between repositories. |
| Audit controls | 45 CFR 164.312(b) | The audit log covers authentication, API tokens, config store, licensing and machine operations, with per-user and per-team review and JSON export. |
| Integrity | 45 CFR 164.312(c) | Forks keep a copy of the original data before a change. `rdc repo admin validate` checks the encrypted repository, its file system and its configuration. |
| Encryption | 45 CFR 164.312(a)(2)(iv) | Every repository is encrypted at rest with its own key. The config store is encrypted on the client. |
| Transmission security | 45 CFR 164.312(e) | Remote operations run over SSH, and backups transfer encrypted volumes. |

## Administrative and Physical Safeguards

| Requirement | Rediacc capability |
|-------------|--------------------|
| Workforce access | Scoped API tokens and team-based access, with tokens revoked on team removal. |
| Security incidents | The audit log records who did what for the operations it covers. Flow records for paid plans, which show volume and destination and not content, are planned and not available yet on the accounts that Rediacc hosts. No HIPAA-specific report is generated. |
| Contingency planning | Encrypted multi-destination backup with `rdc repo push` and `rdc repo pull`, and forks for recovery. |
| Facility and device security | The customer controls the machines. An unmounted repository is an encrypted volume unreadable without the credentials. |

## Business Associate Agreements

Rediacc software runs on the customer's infrastructure. Repository data does not pass through Rediacc's systems, except hosted backups, which are encrypted with keys the customer holds, and what [the hosted command service](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) and the AI chat read when the customer uses them. Rediacc itself offers no BAA. Rediacc AI must not be used with health data. A BAA is typically needed with the infrastructure provider, such as a cloud or colocation host.

The optional config store syncs client-encrypted configs through Rediacc's account server, which cannot decrypt them. Whether Rediacc's account service needs a BAA depends on what the organization stores in it. Keep PHI out of config entries, repository names and tags, and confirm the position with counsel.

## Development Copies

A fork of a PHI repository contains PHI. Rediaccfile `up()` hooks can run the organization's own scripts after a fork to remove PHI and tokens. Rediacc does not de-identify data itself, so verify the result before developers use the copy.

## Related

- [Compliance overview](/en/docs/legal-overview)
- [Config Storage](/en/docs/config-storage)
- [Security Model](/en/docs/security-model)
