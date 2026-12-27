---
title: "SOC 2 Compliance"
description: "How Rediacc's audit log, change workflow and access controls support SOC 2 Trust Services Criteria evidence."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: en
proofs:
  - id: settings-controls
    ref: packages/shared/src/policy/security-levels.ts#SECURITY_SETTINGS
    hash: '405956a8ac3c'
---

SOC 2 is an attestation framework from the AICPA. An auditor tests whether an organization's controls work against five Trust Services Criteria: security, availability, processing integrity, confidentiality and privacy. Reference: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc does not hold a SOC 2 report for the self-hosted tooling and cannot make an organization compliant. It supplies technical controls and evidence that an auditor can sample.

## Criteria Mapping

| Criteria | Rediacc capability |
|----------|--------------------|
| Security (CC6) | Per-repository encryption at rest, SSH key access to machines, one Docker daemon and network per repository. Credentials are kept in the customer's config. |
| Availability (A1) | Encrypted backups with `rdc repo push` and `rdc repo pull`, and forks for rollback. See [Backup Destinations](/en/docs/backup-destinations). |
| Processing integrity (PI1) | Rediaccfile `up` and `down` hooks make deployments repeatable. `rdc repo admin validate` checks repository integrity. |
| Confidentiality (C1) | Per-repository encryption and isolation. The config store is encrypted on the client, and the server holds only ciphertext. |
| Privacy (P1-P8) | Repository data stays on the customer's machines, except hosted backups, which are encrypted, and what [the hosted command service](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) and the AI chat read. Encryption credentials are kept in the customer's config. |

## Audit Trail

The audit log records:

- **Authentication.** Login, logout, password changes, two-factor changes and session revocation.
- **Authorization.** API token creation and revocation, role changes and team membership.
- **Configuration.** Config store push and pull, member management and access failures.
- **Licensing.** License issuance and subscription changes.
- **Machine operations.** Repository create, start, stop and delete, fork, backup push and pull, file sync and terminal sessions.

Org admins filter by type and date on the portal activity page and export JSON for their own tools. See [Account Security](/en/docs/account-security).

## Change Management

A fork gives a reviewable change path from production state.

1. Fork the production repository with `rdc repo fork`.
2. Apply and test the change on the fork.
3. Promote the fork with `rdc repo promote`.

The machine operations are recorded in the audit log with a timestamp and the acting identity. Approval and review steps are the organization's own process, since the log shows what was done and not whether it was approved.

## Access Control

- **Machines.** SSH key authentication.
- **API tokens.** Scoped permissions and optional IP binding. Tokens are revoked when a member leaves the team.
- **Repositories.** Access to one repository does not grant access to another on the same machine.
- **Config store.** Rotating tokens and immediate member revocation. See [Config Storage](/en/docs/config-storage).

## Organization Security Settings
<!-- proof: settings-controls -->

Owners and admins set these controls for the whole organization on the Org security page of the portal. The compliance export on that page lists each setting with its current value, its value at each security level and the criteria below, so an auditor can sample the export against this table. See [Organization Security](/en/docs/organization-security).

| Setting | Export key | SOC 2 criteria |
|---|---|---|
| Require two-factor | `identity.twoFactorRequired` | CC6.1, CC6.2 |
| Two-factor grace (days) | `identity.twoFactorGraceDays` | CC6.1 |
| Session idle timeout (minutes) | `session.idleMinutes` | CC6.1 |
| Session lifetime (hours) | `session.absoluteHours` | CC6.1 |
| API token maximum (days) | `token.apiMaxDays` | CC6.1, CC6.2 |
| API tokens must expire | `token.apiExpiryRequired` | CC6.1, CC6.2 |
| Agent grant maximum (days) | `token.agentGrantMaxDays` | CC6.1, CC6.3 |
| Connected AIs may not ask to delete originals | `token.agentDeletesForbidden` | CC6.1, CC6.3 |
| Unattended window maximum (hours) | `console.unattendedMaxHours` | CC6.3, CC8.1 |
| Mandatory security mails | `notice.mandatorySecurityMails` | CC7.2 |
| Invite domains | `membership.inviteDomains` | CC6.2 |
| Store idle lock maximum (minutes) | `config.maxIdleLockMinutes` | CC6.1 |
| Approval window maximum (minutes) | `config.approvalWindowMaxMinutes` | CC6.1, CC6.3 |
| Dangerously allow | `config.dangerousAllow` | CC6.3, CC8.1 |
| Reinvite after key change | `config.reinviteAfterKeyChange` | CC6.2, CC6.3 |
| Step-up minimum | `config.stepupMinimum` | CC6.1 |
| AI modes disabled | `console.aiModesDisabled` | CC6.3, CC8.1 |
| SSH pass horizon (days) | `config.sshPassHorizonDays` | CC6.1, CC6.2 |
| Repository takeover by another organization | `repository.takeover` | CC6.2, CC6.3 |
| Most open start of a copy of an app | `exposure.copiesStart` | CC6.1, CC6.6 |
| Close every app by itself on a critical hole | `exposure.autoClose` | CC6.6, CC7.3 |
| Most open state of an app (not offered yet) | `exposure.appState` | CC6.6 |
| Require passkey to unlock | `config.requirePasskey` | CC6.1 |
| Separate approval key | `config.requireSeparateApprovalKey` | CC6.1, CC6.3 |
| Team isolation | `config.teamIsolation` | CC6.1, CC6.3 |
| Security contact | `notice.securityContact` | CC7.3 |

## Related

- [Compliance overview](/en/docs/legal-overview)
- [Security Model](/en/docs/security-model)
- [Repositories](/en/docs/repositories)
