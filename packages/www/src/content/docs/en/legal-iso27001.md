---
title: "ISO 27001 Compliance"
description: "How Rediacc maps to ISO 27001 Annex A controls for asset management, cryptography, backup, logging and network security."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 5
language: en
proofs:
  - id: settings-controls
    ref: packages/shared/src/policy/security-levels.ts#SECURITY_SETTINGS
    hash: '405956a8ac3c'
---

ISO/IEC 27001:2022 is the international standard for information security management systems (ISMS). Reference: [ISO/IEC 27001:2022](https://www.iso.org/standard/27001).

Rediacc is one component of the technical controls in an ISMS. It does not cover every control, and it does not certify an organization. The table maps the controls it supports.

## Annex A Mapping

The 2022 edition groups Annex A into organizational, people, physical and technological controls. The labels below name the control topic.

| Control topic | Rediacc capability |
|---------------|--------------------|
| Asset inventory | Each repository has a unique GUID. `rdc machine status <machine> --repositories` lists repositories on a machine. |
| Cryptography | Every repository is encrypted at rest with its own key. Remote operations run over SSH. The config store is encrypted on the client. |
| Access control | SSH keys, API tokens with IP binding and team scoping, optional two-factor authentication. |
| Backup | `rdc repo push` and `rdc repo pull` to encrypted destinations. `rdc repo admin validate` checks integrity. See [Backup Destinations](/en/docs/backup-destinations). |
| Logging and monitoring | The audit log records authentication, API tokens, config store, licensing and machine operations. `rdc machine status` shows machine health. |
| Network security | One Docker daemon and network per repository, so repositories do not communicate. |
| Secure development | Forks give test environments with production parity. A fork still holds production data unless sanitized. |

## Asset Management

Every repository is a discrete asset:

- It has a GUID assigned at creation.
- `rdc machine status <machine> --repositories` shows repositories per machine.
- Fork relationships record where a cloned environment came from.

## Change Management

The fork workflow fits a change process:

1. **Fork.** `rdc repo fork` copies the production repository.
2. **Test.** Apply and validate the change on the fork.
3. **Promote.** `rdc repo promote` swaps the fork into production.
4. **Audit.** The audit log records each operation with a timestamp and the acting identity.

The audit log shows what was done, not whether the change was approved. Approval stays in the organization's own process.

## Monitoring

- Audit log export supports periodic security reviews.
- `rdc machine status <machine> --system` shows machine health.
- `rdc repo admin validate` verifies repository integrity after an unexpected shutdown or a backup.

## Organization Security Settings
<!-- proof: settings-controls -->

Owners and admins set these controls for the whole organization on the Org security page of the portal. The compliance export on that page lists each setting with its current value, its value at each security level and the Annex A controls below, so an auditor can sample the export against this table. See [Organization Security](/en/docs/organization-security).

| Setting | Export key | Annex A controls |
|---|---|---|
| Require two-factor | `identity.twoFactorRequired` | A.5.17, A.8.5 |
| Two-factor grace (days) | `identity.twoFactorGraceDays` | A.8.5 |
| Session idle timeout (minutes) | `session.idleMinutes` | A.8.5 |
| Session lifetime (hours) | `session.absoluteHours` | A.8.5 |
| API token maximum (days) | `token.apiMaxDays` | A.5.17, A.8.5 |
| API tokens must expire | `token.apiExpiryRequired` | A.5.18 |
| Agent grant maximum (days) | `token.agentGrantMaxDays` | A.5.18, A.8.2 |
| Connected AIs may not ask to delete originals | `token.agentDeletesForbidden` | A.5.18, A.8.2 |
| Unattended window maximum (hours) | `console.unattendedMaxHours` | A.8.2 |
| Mandatory security mails | `notice.mandatorySecurityMails` | A.8.15 |
| Invite domains | `membership.inviteDomains` | A.5.16 |
| Store idle lock maximum (minutes) | `config.maxIdleLockMinutes` | A.8.5 |
| Approval window maximum (minutes) | `config.approvalWindowMaxMinutes` | A.8.2, A.8.5 |
| Dangerously allow | `config.dangerousAllow` | A.8.2 |
| Reinvite after key change | `config.reinviteAfterKeyChange` | A.5.18 |
| Step-up minimum | `config.stepupMinimum` | A.5.17, A.8.5 |
| AI modes disabled | `console.aiModesDisabled` | A.8.2 |
| SSH pass horizon (days) | `config.sshPassHorizonDays` | A.5.18, A.8.5 |
| Repository takeover by another organization | `repository.takeover` | A.5.15, A.5.18 |
| Most open start of a copy of an app | `exposure.copiesStart` | A.5.15 |
| Close every app by itself on a critical hole | `exposure.autoClose` | A.8.16 |
| Most open state of an app (not offered yet) | `exposure.appState` | A.5.15 |
| Require passkey to unlock | `config.requirePasskey` | A.8.5 |
| Separate approval key | `config.requireSeparateApprovalKey` | A.8.2 |
| Team isolation | `config.teamIsolation` | A.5.15 |
| Security contact | `notice.securityContact` | A.5.24 |

## Related

- [Compliance overview](/en/docs/legal-overview)
- [Architecture](/en/docs/architecture)
- [Repositories](/en/docs/repositories)
