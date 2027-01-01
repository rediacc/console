---
title: "CCPA Compliance"
description: "How Rediacc's self-hosted model addresses California Consumer Privacy Act requirements for consumer data protection."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 4
language: en
---

The California Consumer Privacy Act (CCPA) is a state law that gives California consumers rights over their personal information, including the right to know what data is collected, the right to delete it, and the right to opt out of its sale.

Reference: [California Attorney General, CCPA](https://oag.ca.gov/privacy/ccpa)

## Consumer Rights Mapping

CCPA focuses on consumer rights related to personal information. Rediacc is a self-hosted tool deployed on your infrastructure, not a third-party service that collects or sells consumer data. The table below maps CCPA rights to how Rediacc supports your organization's compliance.

| CCPA Right | Requirement | Rediacc Capability |
|-----------|-------------|-------------------|
| Right to know (1798.100) | Disclose categories and purposes of data collected | Audit logs track all data operations. Self-hosted: your organization retains full visibility into what data exists in each repository. |
| Right to delete (1798.105) | Delete consumer's personal information on request | `rdc repo delete` stops an app and removes its encrypted volume after at least 7 days. To erase it without this wait, a person adds `--now` at a terminal. A deleted fork is removed at once. [Erasure](/en/docs/legal-gdpr#erasure) names the copies that stay until they are handled. |
| Right to opt-out (1798.120) | Do not sell or share personal information | Repository data stays on the customer's servers. Rediacc receives it only as encrypted backups, if the customer uses its hosted backup storage, and as what the hosted command service and the AI chat read, if the customer uses them. Rediacc does not sell personal information. The config store is encrypted on the client, so its server cannot read it. |
| Data security (1798.150) | Implement reasonable security measures | Per-repository AES-256 encryption at rest, network isolation, SSH-only access, isolated Docker daemons, audit logging. The config store is encrypted on the client. |

## Service Provider Status

Rediacc has no access to the consumer data in the customer's repositories, except what [the hosted command service](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) and the AI chat read when the customer uses them. The customer's IT team operates Rediacc on the customer's own infrastructure. Rediacc the company does receive account data, license data and telemetry, as the [Privacy Policy](/en/privacy-policy) says, and encrypted configs and backups if the customer uses its hosted storage. The implications:

- Without the hosted command service and the AI chat, Rediacc does not process the repository data on the customer's machines
- For the hosted services, such as config and backup storage, the hosted command service and the AI chat, the [Data Processing Agreement](/en/data-processing-agreement) applies
- Your CCPA obligations are between your organization and your consumers

## Data Inventory

Each Rediacc repository is a discrete, encrypted unit of data with a unique GUID. You can inventory exactly what data exists where:

- `rdc machine status <machine> --repositories` lists all repositories on a machine with size and mount status
- Each repository is isolated at the filesystem, network, and container level
- Fork relationships are tracked, so you can identify all copies of a dataset

CCPA requires data mapping. Rediacc's repository model provides it: one GUID per dataset, enumerable per machine, with fork lineage tracked.
