---
title: "Article 21(2)(d) is a Vendor Question. Self-Hosting Shortens the Answer."
description: "NIS2 Article 21(2)(d) puts every vendor in the data path on the supplier register. When backups and copies run on the customer's own servers and the key stays with the customer, the register gets shorter and the hard questions get easier."
author: Rediacc
publishedDate: 2026-05-09
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - supply-chain
  - self-hosted
  - sovereignty
  - compliance
featured: false
language: en
audience: "CISOs and procurement leads at NIS2 essential or important entities renewing backup, DR or data-processing contracts."
readerProblem: "Every SaaS vendor in the data path adds four supplier-register entries the buyer must assess, monitor and be able to replace."
benefit: "Backup, restore and production copies that run on the customer's own servers, with the encryption key held by the customer, so the software vendor is a licence entry and not a data processor."
proofSource:
  - packages/www/src/content/docs/en/architecture.md
  - packages/www/src/content/docs/en/architecture-config.md
  - packages/www/src/content/docs/en/config-storage.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/docs/en/legal-data-sovereignty.md
  - packages/www/src/content/docs/en/ai-agents-safety-audit.md
---

> **TL;DR.** NIS2 Article 21(2)(d) makes the vendors in the data path a board-level question, and most backup arrangements put four of them on the supplier register at once. When the data plane runs on the customer's own servers and the customer holds the key, the software vendor drops out of the data path and the register shrinks.
>
> - **Who it is for:** CISOs and procurement leads renegotiating backup, DR or data-processing agreements.
> - **The problem:** a SaaS backup vendor brings its application, its cloud, its key custody and its sub-processors onto the register, and the buyer can negotiate only one contract.
> - **The outcome:** the vendor relationship becomes a software licence. The server provider stays on the register, as it already was.
> - **One number:** in the illustrative register below, the backup section goes from one critical vendor with four sub-processors to one critical IaaS entry and one non-critical licence.

## The problem

In 2020 Blackbaud, a SaaS provider for non-profits and schools, had its backup environment breached. More than 13,000 customer organisations were notified after the fact. The settlements that followed included $49.5 million to state attorneys general and a $3 million SEC fine for misleading disclosures. Each of those customers had a Data Processing Agreement, many had read the SOC 2 report, and many had the vendor on a risk register with a tier and an owner. None of that stopped the cascade, because the data sat on the vendor's side of the boundary.

### What 21(2)(d) asks

The directive asks entities to take measures that include "(d) supply chain security, including security-related aspects concerning the relationships between each entity and its direct suppliers or service providers".

Two points matter for a buyer. First, the duty sits with the entity, not the vendor: a vendor's ISO 27001 or SOC 2 is an input to the risk assessment, not a replacement for it. Second, the expected practice is broader than the contract. Commission Implementing Regulation (EU) 2024/2690 describes a register of ICT suppliers, classified by criticality, assessed for risk to operations and data, and reassessed on a set cadence, including the suppliers' own suppliers. In practice every vendor with logical access to production data must be listed, scored, monitored and replaceable. "Replaceable" is where most arrangements break.

### The four layers behind one SaaS contract

When a SaaS backup product writes one record, four layers touch it:

1. **The vendor application.** The code that ingests and routes the data, run and patched by the vendor.
2. **The vendor cloud.** The hyperscaler region or data centre it runs in, often under a sub-processor agreement.
3. **The vendor key custody.** The keys that protect data at rest. Usually held by the vendor; "customer-managed keys" often still live in a cloud KMS the vendor's IAM can call.
4. **The vendor sub-processors.** CDN, observability, billing and support tools that may carry the data or metadata about it.

Each layer is a register entry with its own incident history. Renewing the SaaS contract renews all four, and only the first one is negotiable. Modern SaaS backup products have improved key separation and offer customer-supplied keys (BYOK) at higher tiers, but the four-layer shape is the same: a breach at any layer reaches every customer at once, because every customer's data is on the same side of the boundary.

## What changes

With Rediacc, the data plane runs on servers the customer controls. The command-line tool runs on the operator's workstation and reaches the customer's own machines over SSH; the component on the customer's server does the work there. The operator never signs in to Rediacc infrastructure to back up, restore or copy a repository. The architecture is described in [Architecture](/en/docs/architecture).

For the register, three things follow:

- **No Rediacc cloud in the data path.** Backups go to a second machine the customer controls, or to Rediacc-hosted backup storage that receives only encrypted data.
- **The key stays with the customer.** Each repository's encryption credential is kept in the operator's config and, with the command-line tool used as described here, never sent to Rediacc in readable form ([Config file](/en/docs/architecture-config)). There is no key escrow, which also means Rediacc cannot recover a lost credential.
- **The config store cannot read the config.** When the config is synced through the account server, it is encrypted on the client and the server stores data it cannot open ([Config storage](/en/docs/config-storage)).

For self-hosted operators, the relationship with Rediacc is a software licence, not a data processing agreement. A SaaS vendor can offer customer-managed keys; it cannot offer "we are not in the data path".

## What it looks like

An illustrative register row, written to show the shape of the change. The company, vendor and figures are made up: a 280-employee manufacturer classified as an important entity.

| Field | Before: SaaS backup |
|---|---|
| Vendor | Acme Backup SaaS |
| Tier | Critical |
| Data processed | Production database, customer PII, financial records |
| Sub-processors | AWS (eu-central-1), Datadog, Stripe, Zendesk |
| Key custody | Vendor-managed (customer-supplied keys not on the current tier) |
| Exit plan | "Data export in CSV within 30 days of termination" |

| Field | After: self-hosted on an IaaS provider |
|---|---|
| Vendors | (1) [Rediacc](/en/legal-information), software licence; (2) the IaaS provider |
| Tier | (1) Non-critical, no data plane; (2) Critical, data plane under customer control |
| Data processed | (1) None; (2) Encrypted volumes, keys held by the customer |
| Sub-processors | (1) None for self-hosted use; (2) as listed in the IaaS provider's DPA |
| Key custody | Customer |
| Exit plan | `rdc repo pull orders --from-machine backup-1` from the second machine, or `rdc backup restore orders@server-1 -m server-1 --as orders-restored` from a stored snapshot |

The critical entry moves to the IaaS provider, a relationship most teams already assess and already have a DPA for. The software vendor becomes a licence entry.

## Proof

- **Data path:** the workstation, the customer's server and the customer's backup target are the only places repository data travels in a self-hosted setup ([Architecture](/en/docs/architecture)).
- **Key custody:** repository credentials live in the operator's config; the synced config store holds only client-encrypted data ([Config storage](/en/docs/config-storage)).
- **Per-article mapping:** what Rediacc covers and does not cover for each NIS2 and DORA article is public in [NIS2 and DORA](/en/docs/legal-nis2-dora).

## Limits

Self-hosting changes the supplier list; it does not delete it.

- **Other suppliers remain.** The hardware or IaaS provider, the hypervisor, the operating system, the container registry and every base image are still register entries.
- **No certifications yet.** Rediacc does not hold ISO 27001, SOC 2 or BSI C5 today. The data-path argument narrows what those certifications would cover, but it does not replace them for a buyer who gates on certificates.
- **GRC stays with the team.** Rediacc keeps a hash-chained local log of config changes, refusals and reveals made through `rdc`, which `rdc config audit verify` checks ([Audit log](/en/docs/ai-agents-safety-audit)). It does not provide a supplier register, a control framework or evidence collection; those still come from a GRC platform.
- **The hosted options are a choice.** Teams that opt in to Rediacc-hosted backup storage or the hosted console add Rediacc as a service provider for that part. Hosted backups stay encrypted. The hosted console [opens parts of the config](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) and handles commands and their results in readable form while it works.
- **A lost credential is lost.** Without escrow, the customer owns credential backup.

### Six questions for any "NIS2-ready" vendor

1. **Where is the key for our data at rest?** "In our HSM" or "in a KMS we can call" puts the vendor in the key chain.
2. **Who at the vendor could technically read our data, ignoring the contract?** Not who is allowed to; who could, with the audit log off.
3. **Is restoration tested on a real production copy, or on synthetic data?** The latter tests file integrity, not recovery (see [continuous effectiveness](/en/blog/nis2-effectiveness-without-theatre)).
4. **Does the audit trail say whether a human or an AI agent acted?** Agent activity is growing fast, and a log that cannot tell them apart will read as a gap.
5. **Which sub-processors have logical access, including metadata?** Billing, observability and support tools usually see metadata, which can leak structure even when the payload is encrypted.
6. **What happens to the data path if the vendor is acquired by a non-EU buyer?** A residency claim today is not a promise for three years from now.

A vendor that answers four of six and names the other two openly is more credible than one that answers all six with confidence.

## Next step

Draw the current backup vendor's four layers and run the six questions against it, then compare with the per-article map in [NIS2 and DORA](/en/docs/legal-nis2-dora). Data residency is covered in [Data Sovereignty](/en/docs/legal-data-sovereignty), and the cost side is in [the real bill](/en/blog/nis2-the-real-bill).
