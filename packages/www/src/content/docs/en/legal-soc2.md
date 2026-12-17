---
title: "SOC 2 Compliance"
description: "How Rediacc's audit log, change workflow and access controls support SOC 2 Trust Services Criteria evidence."
category: "Legal"
tags:
  - compliance
subcategory: frameworks
order: 2
language: en
---

SOC 2 is an attestation framework from the AICPA. An auditor tests whether an organization's controls work against five Trust Services Criteria: security, availability, processing integrity, confidentiality and privacy. Reference: [AICPA SOC 2](https://www.aicpa-cima.com/topic/audit-assurance/audit-and-assurance-greater-than-soc-2).

Rediacc does not hold a SOC 2 report for the self-hosted tooling and cannot make an organization compliant. It supplies technical controls and evidence that an auditor can sample.

## Criteria Mapping

| Criteria | Rediacc capability |
|----------|--------------------|
| Security (CC6) | Per-repository encryption at rest, SSH key access to machines, one Docker daemon and network per repository. Credentials stay in the operator's local config. |
| Availability (A1) | Encrypted backups with `rdc repo push` and `rdc repo pull`, and forks for rollback. See [Backup Destinations](/en/docs/backup-destinations). |
| Processing integrity (PI1) | Rediaccfile `up` and `down` hooks make deployments repeatable. `rdc repo admin validate` checks repository integrity. |
| Confidentiality (C1) | Per-repository encryption and isolation. The config store is encrypted on the client, and the server holds only ciphertext. |
| Privacy (P1-P8) | Repository data stays on the customer's machines. Encryption credentials stay with the customer. |

## Audit Trail

The audit log records:

- **Authentication.** Login, logout, password changes, two-factor changes and session revocation.
- **Authorization.** API token creation and revocation, role changes and team membership.
- **Configuration.** Config store push and pull, member management and access failures.
- **Licensing.** Licence issuance and subscription changes.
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

## Related

- [Compliance overview](/en/docs/legal-overview)
- [Security Model](/en/docs/security-model)
- [Repositories](/en/docs/repositories)
