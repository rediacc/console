---
title: "PCI DSS Compliance"
description: "How Rediacc's encryption, per-repository isolation and audit log map to PCI DSS requirements."
category: "Legal"
tags:
  - compliance
  - security
subcategory: frameworks
order: 6
language: en
---

PCI DSS v4.0.1 applies to any organization that stores, processes or transmits cardholder data. Reference: [PCI Security Standards Council](https://www.pcisecuritystandards.org/document_library/).

Rediacc is infrastructure tooling and is not a PCI-certified service. Its repository isolation and encryption can narrow the systems that hold cardholder data. Scoping, evidence and assessment remain the organization's work with its assessor.

## Requirements Mapping

| Requirement | Rediacc capability |
|-------------|--------------------|
| Req 1, network security controls | Each repository runs in its own Docker daemon and network, and containers of different repositories do not communicate. |
| Req 2, secure configurations | Rediaccfile lifecycle hooks make configuration reproducible. Encryption credentials are random. |
| Req 3, protect stored account data | Every repository is encrypted at rest with its own key. |
| Req 4, protect data in transit | Remote operations run over SSH, and backups transfer encrypted volumes. |
| Req 6, secure development | A fork gives a test environment without a connection to production. A fork still holds production data, so sanitize it or treat it as in scope. |
| Req 7, restrict access | Access to one repository does not grant access to another. SSH key authentication. |
| Req 8, identify and authenticate | SSH keys, scoped API tokens with IP binding, optional two-factor authentication. |
| Req 9, physical access | The customer controls the machines. Encrypted volumes are unreadable without the credentials. |
| Req 10, log and monitor | The audit log records authentication, API tokens, config store, licensing and machine operations, filterable by user, team, type and date, with JSON export. |
| Req 12.8, third-party providers | Rediacc does not process repository data, except hosted backups, which it stores encrypted, and what [the hosted command service](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) and the AI chat read when the organization uses them. |

## Network Segmentation

Isolation is the default for every repository, not a firewall rule set to maintain. A payment-processing repository has its own Docker daemon and network, separate from other applications on the same machine.

Whether this segmentation satisfies Req 1 for a given cardholder data environment is the assessor's decision. Host-level controls, the machine's own firewall and access to the machine are outside the repository boundary.

## Scope

Self-hosting can reduce scope in these ways:

- No cloud provider sits in the cardholder data flow through Rediacc.
- Encryption credentials are kept in the customer's config.
- The customer manages physical security.

Rediacc's account service handles account and licensing data, not repository contents. Keep cardholder data out of config store entries, repository names and tags.

## Related

- [Compliance overview](/en/docs/legal-overview)
- [Architecture](/en/docs/architecture)
- [Account Security](/en/docs/account-security)
