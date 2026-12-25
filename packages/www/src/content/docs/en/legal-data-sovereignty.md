---
title: "Data Sovereignty"
description: "How Rediacc's self-hosted architecture supports data residency and sovereignty requirements across global jurisdictions."
category: "Legal"
tags:
  - compliance
subcategory: foundations
order: 7
language: en
---

Many countries require personal data to be stored and processed inside national borders, or restrict transfers abroad. Repository data in Rediacc stays on machines the customer chooses, so placing those machines in the required jurisdiction keeps that data there. Forks are made on the same machine, and backups go to Rediacc's hosted store or to destinations the customer configures.

This page lists the laws involved. Whether a given deployment satisfies a law depends on where the machines and backup destinations are, which the customer decides.

## What Self-Hosting Changes

| Property | Hosted SaaS | Self-hosted Rediacc |
|----------|-------------|---------------------|
| Repository data location | Provider's data centers | The customer's machines |
| Cross-border transfer for repository data | Depends on provider | None for the running data, except what [the hosted command service](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) and the AI chat read. With Rediacc AI, chats go to Anthropic, which can process them in the United States, Europe, Asia and Australia, and stores data in the United States. Backups go to the account region or to the destination the customer picks |
| Encryption credentials | Often provider-managed | Kept in the customer's config |
| Staging copies | May leave the customer's control | Same-machine fork |

## What Is Not Local

The Rediacc account service (portal, licensing, audit log, optional config store) is hosted by Rediacc in the region chosen at sign-up. It holds account data, encrypted config blobs and, where Rediacc-hosted backup storage is used, encrypted backups. It cannot read the repository data in them. [The hosted command service](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) and the AI chat are different: they process commands, their output and what they read in readable form while they work. See [Data Regions](/en/docs/data-regions) for where each data type lives and which placements are guaranteed or best effort.

The service runs at Cloudflare, a US company, unless the customer runs it on its own server. In the EU region, configs, hosted backups and audit files are stored in the EU. Configs and backups are encrypted with keys the customer holds; account data is readable at Cloudflare. Every plan with an account can run the account service on its own server instead: see [On-Premise Installation](/en/docs/on-premise). Such a server needs a certificate that Rediacc signs. Once the certificate has lapsed, machines accept no new or renewed licenses from this server. Copying and moving repositories also waits until it is renewed. Running applications continue.

## Jurisdictions

Each entry names the law and the kind of rule that self-hosting addresses. Check the current text before relying on it.

| Jurisdiction | Law | Relevant rule |
|--------------|-----|---------------|
| European Union | [GDPR](https://gdpr-info.eu/) | Transfers outside the EU/EEA need a transfer mechanism. See [GDPR Compliance](/en/docs/legal-gdpr). |
| China | [PIPL](http://www.npc.gov.cn/npc/c30834/202108/a8c4e3672c74491a80b53a172bb753fe.shtml) | Cross-border transfers can require a security assessment. |
| Brazil | [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) | Security measures and restricted international transfers. |
| India | [DPDP Act, 2023](https://www.meity.gov.in/content/digital-personal-data-protection-act-2023) | The government can restrict transfers to countries that it names. |
| Turkiye | [KVKK](https://kvkk.gov.tr/en/) | International transfers are restricted. |
| South Korea | [PIPA](https://www.pipc.go.kr/eng/index.do) | Encryption of personal data in storage and transmission. |
| Japan | [APPI](https://www.ppc.go.jp/en/legal/) | Transfers need adequate protection at the recipient. |
| Australia | [Privacy Act 1988](https://www.legislation.gov.au/C2004A03712/latest/text) | APP 8 on overseas disclosure and APP 11 on security. |
| United Arab Emirates | [Federal Decree-Law 45/2021](https://u.ae/en/about-the-uae/digital-uae/data/data-protection-laws) | Security measures and restricted transfers. |
| Saudi Arabia | [PDPL](https://sdaia.gov.sa/en/SDAIA/about/Documents/Personal%20Data%20English%20V2.pdf) | Transfer restrictions and localization expectations. |
| Singapore | [PDPA](https://sso.agc.gov.sg/Act/PDPA2012) | Reasonable security and transfer limits. |
| Russia | [Federal Law 242-FZ](https://pd.rkn.gov.ru/) | Personal data of Russian citizens stored on servers in Russia. |

For laws that require encryption or security measures, per-repository encryption at rest and per-repository isolation are the technical measures Rediacc provides.

## Keeping Data In-Jurisdiction

1. Run the machines in the required country or region.
2. Point backup destinations at storage in the same jurisdiction. See [Backup Destinations](/en/docs/backup-destinations).
3. Choose the account region that matches the legal requirement. The choice is permanent.

## Related

- [Compliance overview](/en/docs/legal-overview)
- [Data Regions](/en/docs/data-regions)
- [GDPR Compliance](/en/docs/legal-gdpr)
