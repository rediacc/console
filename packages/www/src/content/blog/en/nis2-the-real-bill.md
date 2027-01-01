---
title: "What Buyers Told Us in the First NIS2 Audit Cycle"
description: "Mid-market NIS2 entities often pay for five overlapping tools and still cannot show patch or recovery tests on current production. A map of which line items one self-hosted control plane can replace, and which stay on the budget."
author: Rediacc
publishedDate: 2026-05-09
updatedDate: 2026-12-17
category: guide
tags:
  - nis2
  - buyer-guide
  - compliance
  - cost
  - mid-market
featured: false
language: en
audience: "CFOs, CISOs and buyers at mid-market NIS2 entities renewing backup, DR, test-data or compliance contracts."
readerProblem: "The compliance budget pays for five overlapping tools, three contracts and two audit logs, and the gaps an auditor asks about are still open."
benefit: "Backup, DR, production copies for testing and restore in one self-hosted product, with fewer register entries, and a plain list of what stays on the budget."
proofSource:
  - packages/www/src/content/docs/en/backup-restore.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
  - packages/www/src/content/docs/en/cross-backup.md
  - packages/www/src/content/docs/en/legal-nis2-dora.md
  - packages/www/src/content/blog/en/i-tested-rediacc-against-the-pocketos-incident.mdx
---

> **TL;DR.** Mid-market NIS2 entities often pay for five security and data tools that overlap, and still cannot show an auditor a patch or recovery test on current production. Replacing the data-plane part of that stack with one self-hosted product removes up to four line items and their register entries, while the GRC, certification, training, pen test and SOC costs stay.
>
> - **Who it is for:** CFOs, CISOs and buyers renegotiating backup, DR, test-data or compliance contracts.
> - **The problem:** backup, DR, test data, pen testing and GRC are bought separately, overlap, and leave the same gaps open.
> - **The outcome:** one product for backup, DR, production copies and restore, one register entry for it, and a plain list of what stays on the budget.
> - **One number:** a 128 GB production repository was copied in 7.2 seconds end to end in [our PocketOS test](/en/blog/i-tested-rediacc-against-the-pocketos-incident), which is what makes weekly tests on real data affordable.

## The problem

In December 2025 BSI in Germany issued 47 formal notices to entities it considered in scope for NIS2 but unregistered, and ANSSI in France and ACN in Italy started similar exercises. The first wave of mid-market entities went into their first NIS2 audit cycle with a security stack that was bought before NIS2 was on anyone's slides.

### The macro number

Frontier Economics' 2024 study for the European Commission put the direct annual cost of NIS2 compliance across the EU at EUR 31.2 billion, spread over roughly 160,000 entities. Per organisation that lands in the EUR 150,000 to 250,000 range, with sector and size driving the spread. Roughly 35 to 45 percent goes on tooling; personnel, training, certification and audit take most of the rest. No tooling vendor reduces the personnel and certification share, so a pitch promising to halve NIS2 costs is usually doing the maths on the tooling line only.

### The five-tool stack

A typical mid-market stack has five categories. Typical annual ranges for the mid-market:

1. **Backup.** EUR 15,000 to 60,000. Usually the oldest line item.
2. **DR site or DR-as-a-service.** EUR 8,000 to 35,000. Rarely tested; the runbook is more hope than habit.
3. **Test data or masking.** EUR 25,000 to 90,000 for licensed tools. Many teams skip it and rely on staging instead.
4. **Pen testing.** EUR 15,000 to 80,000, autonomous or human-led. Most teams test once or twice a year.
5. **GRC platform.** EUR 12,000 to 60,000, for the supplier register, control attestation and evidence collection.

The five contracts rarely talk to each other. Audit logs are separate, exit plans are written separately, and vendor reviews are done by different people.

### Where it overlaps, and where it leaves gaps

Backup overlaps with DR (most backup vendors sell DR) and with test data (instant-mount features cover part of the test-data need). Pen testing and autonomous testing are sold as both alternatives and complements. GRC integrates with everything, at varying depth, which raises the question of which evidence is canonical.

The gaps matter more, because the gaps are what NIS2 surfaces:

- **Patch validation on real production data.** Backup tools test on a recovered backup; masking tools lose the configuration; pen tests usually target staging.
- **Continuous effectiveness evidence.** Article 21(2)(f) expects more than an annual test, and none of the five categories produces weekly evidence by default (see [continuous effectiveness](/en/blog/nis2-effectiveness-without-theatre)).
- **Register sprawl.** Each vendor brings its own DPA, sub-processors and exit plan (see the [supply chain post](/en/blog/nis2-supply-chain-self-hosted)).
- **Article 23 reporting.** The 24 hour, 72 hour and one month reports need a SIEM, a SOC and a person who knows how to file.

## What changes

Rediacc covers the data-plane categories with one product that runs on the customer's own servers:

- **Backup.** Scheduled snapshots, hot or cold, to a second machine or to Rediacc-hosted storage that receives only encrypted data. Only changed data is uploaded after the first run, and retention is set per repository ([Backup & Restore](/en/docs/backup-restore)).
- **DR.** The same backups restore on any machine with a supported Linux that SSH reaches, and `rdc repo migrate orders --to spare` moves a repository between machines. The DR site can be another rented server or an on-premise rack, with no DR vendor cloud in the data path ([Cross Backup Strategy](/en/docs/cross-backup)).
- **Production copies for testing.** A fork is a full copy of a repository (data, configs, containers) made in seconds and isolated from the original ([Risk-Free Upgrades](/en/docs/risk-free-upgrades)).
- **Restore that is proven.** `rdc backup verify orders --restore-test` restores a snapshot under a throwaway name and compares it, so the evidence is a restore that worked, not a file that uploaded ([Verify and Repair Backups](/en/docs/backup-restore-verify)).

That is four categories (backup, DR, test data, instant restore) in one licence, one set of upgrade decisions and one register entry.

## What it looks like

An illustrative scenario. The company and all figures are made up to show the shape of the change, not measured results: a 250-employee manufacturer classified as an important entity, production on 4 to 6 servers, a security team of three.

**Before:**

- Backup licence, EUR 24,000 a year
- DR-as-a-service from the same vendor, EUR 12,000 a year
- A home-grown dump-and-copy script for test data, free to license but half a day of an engineer's time every two weeks
- Annual pen test, EUR 22,000
- GRC platform, EUR 18,000 a year

**After:**

- One Rediacc subscription for the self-hosted workloads (plans are on the [pricing page](/en/pricing))
- The existing IaaS servers for primary and secondary, already on the budget
- The pen test and the GRC platform stay as they were
- The test-data script is retired, and the engineer's fortnightly half-day goes to a weekly drill on a fresh production copy

In this scenario the data-plane section of the supplier register drops from five entries to two (the software licence and the IaaS provider), and the recovery story moves from one annual test to weekly restores marked `proven`. Every contract set is different; the exercise is worth running against real contracts before any decision.

## Proof

- **Copy speed:** 7.2 seconds end to end for a 128 GB production repository ([PocketOS test](/en/blog/i-tested-rediacc-against-the-pocketos-incident)). Hardware and layout change the figure.
- **Restore evidence:** the `proven` state is set only by a check that opened real content with the passphrase ([Verify and Repair Backups](/en/docs/backup-restore-verify)).
- **Coverage per article:** the public mapping of what Rediacc does for each NIS2 and DORA article is in [NIS2 and DORA](/en/docs/legal-nis2-dora).

## Limits

The right column is longer than the left. That is the honest shape of what NIS2 costs.

| Removed by Rediacc | Still on the budget, line by line |
|---|---|
| Backup vendor licence | GRC platform for the supplier register, control attestation, evidence collection and SOC 2 or ISO 27001 audit support |
| DR-site contract or DR-as-a-service | Certification audits (ISO 27001, SOC 2, BSI C5); Rediacc itself is not certified yet |
| Test-data or masking licence | Personnel training and awareness (Article 21(2)(g)) |
| Instant-recovery licence at the backup vendor | Company-wide MFA; Rediacc offers authenticator-app 2FA for its own portal, not a corporate MFA platform |
| | Pen testing; Rediacc gives the target environment, not the testing |
| | SIEM and SOC for Article 23; on paid plans Rediacc adds an incident timeline (flow records and signed staged report drafts are planned), not the operational reporting layer |
| | The IaaS provider; Rediacc runs on infrastructure, not instead of it |
| | The people who run the programme |

Masking is also not replaced where a team needs anonymised data for developers outside the production trust boundary: a fork is a copy of production, with production's data. A buyer who concludes that Rediacc replaces the GRC platform will disappoint the auditor; the two do different jobs.

## Next step

List last year's three biggest security and infrastructure line items, map them onto the five categories above, and check which of the data-plane ones [Backup & Restore](/en/docs/backup-restore) and [Cross Backup Strategy](/en/docs/cross-backup) would cover. The commercial terms are in [Subscription & Licensing](/en/docs/subscription-licensing).
