---
title: "What Compliance Actually Requires"
description: "How Rediacc's self-hosted architecture maps to major compliance frameworks, and where responsibility stays with the customer."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 0
language: en
---

Rediacc runs on the customer's own machines. Repository data stays on those machines during forks and deployments, and the customer is both controller and processor of it. Rediacc is the processor of what [the hosted command service](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) and the AI chat read, when the customer uses them. Hosted backups are stored encrypted, and the customer holds the keys. The pages in this section map Rediacc's technical capabilities to specific regulations, with links to the official text.

These pages describe how the architecture supports a requirement. None of them is legal advice or a certification. Policies, procedures, training and third-party audits remain the customer's work.

## Frameworks

| Framework | Scope | Page |
|-----------|-------|------|
| GDPR | EU data protection | [GDPR](/en/docs/legal-gdpr) |
| SOC 2 | Trust service criteria | [SOC 2](/en/docs/legal-soc2) |
| HIPAA | US health information | [HIPAA](/en/docs/legal-hipaa) |
| CCPA | California privacy rights | [CCPA](/en/docs/legal-ccpa) |
| ISO 27001 | Information security controls | [ISO 27001](/en/docs/legal-iso27001) |
| PCI DSS | Payment card data | [PCI DSS](/en/docs/legal-pci-dss) |
| NIS2 and DORA | EU cybersecurity and financial resilience | [NIS2 and DORA](/en/docs/legal-nis2-dora) |
| Data residency laws | PIPL, LGPD, KVKK, PIPA and others | [Data Sovereignty](/en/docs/legal-data-sovereignty) |

## Shared Foundations

Every framework page maps back to the same capabilities.

- **Encryption at rest.** Every repository is encrypted at rest with its own key. Repository credentials are kept in the customer's config.
- **Isolation.** Each repository runs in its own Docker daemon with its own network, so containers of different repositories do not communicate.
- **Local forks.** `rdc repo fork` makes a copy on the same machine in seconds, with no network transfer.
- **Encrypted backup.** `rdc repo push` and `rdc repo pull` move encrypted volumes over SSH. See [Backup Destinations](/en/docs/backup-destinations).
- **Audit log.** Authentication, API tokens, config store operations, licensing and CLI machine operations are recorded. Org admins read them on the portal activity page; an export is provided on request through support.
- **Optional config store.** Configs are encrypted on the client before upload, and the server holds only ciphertext. See [Config Storage](/en/docs/config-storage).
- **Incident evidence.** Paid plans add incident clocks. Per-repository network flow records are planned and not available yet on the accounts that Rediacc hosts. See [Incident Response](/en/docs/incident-response).

## What Is Not Covered

The account service (portal, licensing, audit log, config store) is operated by Rediacc at Cloudflare, a US company, and processes account data such as member emails and audit events. The chosen region decides where that data lives: see [Data Regions](/en/docs/data-regions).

## Terms Acceptance

The Terms of Service page at **/account/terms** records that a member accepted the current Terms of Service. It appears when a new version takes effect. An account that has already accepted sees the accepted version with a **Continue** control.

- **Accept and continue** saves the acceptance of the current version and returns to the requested page.
- **Review** opens the published Terms of Service and Privacy Policy, from the update notice and from the Legal card in the account settings. The card also lists every published version and the date of the member's acceptance.

## Related

- [Architecture](/en/docs/architecture)
- [Repositories](/en/docs/repositories)
- [Account Security](/en/docs/account-security)
