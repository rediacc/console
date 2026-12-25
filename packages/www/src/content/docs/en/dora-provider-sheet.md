---
title: "DORA Provider Information Sheet"
description: "Provider details a financial entity copies into its DORA register of information: legal identity, services, data locations, subcontractors, notice periods and governing law."
category: "Legal"
tags:
  - compliance
subcategory: regulations
order: 9
language: en
proofs:
  - id: provider-entity
    ref: packages/shared/src/legal/entity.generated.ts#LEGAL_ENTITY
    hash: '1f0c447f4e96'
  - id: region-hosts
    ref: packages/shared/src/config/well-known.generated.ts#WK_ACCOUNT_DEFAULT_ORIGIN
    hash: '9af9211a78a7'
  - id: dpa-subprocessors
    ref: packages/www/src/i18n/translations/en.json#pages.dataProcessingAgreement.sections.subprocessors
    hash: 'e667314531a2'
  - id: terms-governing-law
    ref: packages/www/src/i18n/translations/en.json#pages.termsOfService.sections.governingLaw
    hash: '698dea544986'
  - id: stage-deadlines
    ref: private/account/src/types/security-incident.ts#stageDeadlines
    hash: 'bcf23e08be75'
---

This sheet lists what a financial entity under [Regulation (EU) 2022/2554](https://eur-lex.europa.eu/eli/reg/2022/2554/oj) usually copies into its register of information about an ICT third-party service provider (Implementing Regulation (EU) 2024/2956, templates B_02.02, B_05.01 and B_05.02). It states what Rediacc provides today. Items that are planned and not shipped are marked as planned. Classification of the service, the criticality assessment and the register itself stay with the financial entity. For the regulatory mapping, see [NIS2 and DORA](/en/docs/legal-nis2-dora).

## Provider identity

<!-- proof: provider-entity -->

| Field | Value |
|---|---|
| Legal name | {{legalName}} |
| Country of registration | Estonia |
| Register | {{registerName}} |
| Registry code | {{registryCode}} |
| EUID | To be confirmed against the Estonian business register extract; supplied on request |
| VAT number | {{vatNumber}} |
| Registered address | {{addressLine1}}, {{addressLine2}}, Tallinn, Harju maakond, 10115, Estonia |
| LEI | None held |

## Services and data locations

<!-- proof: region-hosts -->

### Services and register types

| Service | What it is | Register service type |
|---|---|---|
| Hosted account service | The account portal and API at `<region>.rediacc.cloud`: sign-in, organizations, subscriptions, license issuance, encrypted configuration storage, hosted backup storage, incident records, the hosted command service and the AI Assistant. | S19, hosted service |
| On-premise software | The `rdc` CLI and the Rediacc agent on the server, run by the financial entity on its own machines. Repository data stays on those machines. | S13 (software license) with S03 (ICT project management and support) where support is bought |

Which rows apply depends on what the financial entity uses. The register types are a suggested mapping. The entity makes the final choice under its own register rules.

### On-premise option

Repositories, their Docker daemons and their data run on machines the financial entity operates, and `rdc` reaches them over SSH. Rediacc processes running repository data only where the entity uses [the hosted command service](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long) or the AI Assistant. Hosted backups, when used, are stored by Rediacc encrypted with keys the customer holds. Use of the hosted account service remains optional for license, configuration and backup features. See [Architecture](/en/docs/architecture) and [Data Sovereignty](/en/docs/legal-data-sovereignty).

### Data locations

An account lives in one region and stays there. The region is chosen at sign-up and cannot be changed afterward.

| Region | Domain | Location | Placement guarantee |
|---|---|---|---|
| Europe | `eu.rediacc.cloud` | European Union | Configuration, hosted backup and audit file storage under the EU jurisdiction, enforced by Cloudflare. Database placement is a location hint. |
| United States | `us.rediacc.cloud` | Eastern North America | Location hints, best effort |
| Asia Pacific | `asia.rediacc.cloud` | Asia Pacific | Location hints, best effort |

Locations are Cloudflare regions, not named data centers. Transactional email for the Asia Pacific region leaves from the EU endpoint. Details are in [Data Regions](/en/docs/data-regions).

## Subcontractors and notice periods

<!-- proof: dpa-subprocessors -->

### Subcontractors

The list matches section 7 of the [Data Processing Agreement](/en/data-processing-agreement). All entries are direct subcontractors of Rediacc (rank 1 in the chain). The Data Processing Agreement names no deeper rank.

| Subcontractor | Country | Rank | Function |
|---|---|---|---|
| Cloudflare, Inc. | United States; global network | 1 | Hosting of the account portal and API (Workers), the account database (D1), backup storage hosted by Rediacc and object storage (R2), content delivery, DNS, bot protection on forms (Turnstile), the containers of the hosted command service and the AI Assistant, and the storage of activity reports (Analytics Engine). Only if the customer has accepted the text on Rediacc AI: passing the chat on to Anthropic (AI Gateway), and the log of these calls, without questions and answers |
| Amazon Web Services, Inc. (Amazon Simple Email Service) | The AWS region that serves the account region | 1 | Delivery of transactional email such as sign-in links, notices and invoices |
| Hostinger | European Union (virtual servers) | 1 | Telemetry and observability endpoint that receives telemetry data and service logs |
| Anthropic Ireland, Limited | Ireland; processing in the United States, Europe, Asia and Australia, storage in the United States; for safety checks, support and security incidents also in other countries where Anthropic or its group works | 1 | Only if the customer has accepted the text on Rediacc AI: answering the chat with an AI model |

A model provider that a customer connects to the AI Assistant or to its own AI agent is not a subcontractor, because the customer chooses it and has the contract with it. The providers of Rediacc AI are subcontractors, because Rediacc chooses them and has the contract with them.

### Notice periods

| Event | Period |
|---|---|
| Adding or replacing a subcontractor | At least 30 days before the change, by updating the Data Processing Agreement and notifying the account email. A reasonable objection within that period can lead to termination of the affected services with a refund of prepaid fees. For Rediacc AI, an owner or administrator authorizes the two companies named in its text by accepting it, and they can work from that moment. |
| Material change to the Terms of Service | At least 30 days before it takes effect |
| Price change | At least 30 days (monthly) or 60 days (annual) before the billing period in which it applies |
| Cure of a material breach before termination | 30 days after a notice in text form |
| Account data export after termination | Within 30 days, then deletion from active systems |
| Security incident at Rediacc | Early warning within 24 hours and notification within 72 hours, both counted from Rediacc's awareness, and a final report within one month of the notification. See [Security Incident Response](/en/docs/security-incident-response). |

A best-effort first notice within 4 hours of Rediacc's awareness for organizations on a DORA profile is planned and not shipped. It stays a best effort, not a guarantee, until a named backup and a second page route exist. Until it ships, the 24-hour early warning applies to every organization.

## Governing law

<!-- proof: terms-governing-law -->

The Terms of Service are governed by the laws of the Republic of Estonia. Subject to the dispute provisions of the Terms, the Harju County Court (Harju Maakohus) in Tallinn has exclusive jurisdiction. The arbitration section applies only to customers whose principal place of business is in the United States.

## Incident notices and contact

<!-- proof: stage-deadlines -->

### Incident contact

| Purpose | Contact |
|---|---|
| Security incidents and vulnerability reports | [security@rediacc.com](mailto:security@rediacc.com) |
| Contract, data protection and subcontractor questions | [contact@rediacc.com](mailto:contact@rediacc.com) |

Incident notices from Rediacc reach the owners, admins and the security contact of an affected organization in the portal and by email. A separate DORA contact address per organization is planned and not shipped.

### Planned and not shipped

- A best-effort first notice within 4 hours of awareness for organizations on a DORA profile.
- A DORA contact address per organization as an incident notice recipient.
- DORA incident report drafts in the Commission templates, for the financial entity's own reporting.
- Rediacc's identification block (legal name, registry code, EUID, LEI when held) printed on each incident notice.

### What stays with the financial entity

- The register of information and its criticality assessment.
- Classification of incidents and the choice of what to file with the competent authority.
- Contract terms beyond this sheet, the testing program and management body information.
