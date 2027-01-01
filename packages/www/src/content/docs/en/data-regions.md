---
title: "Data Regions"
description: "Where account data is stored, what is guaranteed per region, and how regional data residency works."
category: "Concepts"
tags:
  - compliance
  - account
subcategory: platform
order: 3
language: en
proofs:
  - id: telemetry-endpoint
    ref: private/account/src/routes/telemetry.ts#telemetryRoute
    hash: '70f36dcc4f36'
---

# Data Regions

An account is created in one data region, and its data is kept in the storage of that region. The choice is permanent: an account cannot move to another region, and no migration path exists. The region should follow where the data must reside legally, not where servers are today.

## Regions

| Region | Domain | Location |
|---|---|---|
| Europe (EU) | `eu.rediacc.cloud` | European Union |
| United States (US) | `us.rediacc.cloud` | Eastern North America |
| Asia Pacific | `asia.rediacc.cloud` | Asia Pacific |

The location is a Cloudflare region, not a data-center city, and Cloudflare, a US company, does not promise a city.

The product runs on the `rediacc.cloud` domains. Documentation and the marketing site live on `www.rediacc.com`, whose region picker suggests a region from the visitor's location at sign-up, and forwards to the account's region at login after a short, cancellable countdown. Companies with their own deployment use the picker's "Enterprise customer?" option. Only the email's domain is sent to find the region, and the address only pre-fills the sign-in page.

## What stays in the region

- **Account data:** email, name, organization, team memberships, machine names and the audit log. It is readable at Cloudflare.
- **Billing and subscription records:** plan, activations and license issuances.
- **Encrypted configuration blobs:** encrypted on the client, unreadable by the server.
- **Hosted backups:** encrypted before upload with keys the customer holds.
- **Transactional email:** password resets, magic links and notifications, sent from a regional endpoint. Asia Pacific uses the EU endpoint.

## What is global

- **CLI release artifacts:** public binaries on a global CDN.
- **Marketing site and documentation:** served worldwide from edge locations.

## Infrastructure per region
<!-- proof: telemetry-endpoint -->

| Component | EU | US | Asia Pacific |
|---|---|---|---|
| Database | Eastern Europe hint | Eastern North America hint | Asia Pacific hint |
| Config, backup and audit storage | EU jurisdiction (guaranteed) | No jurisdiction (best effort) | No jurisdiction (best effort) |
| Email | Frankfurt | Virginia | Frankfurt |

In the EU region, the storage for configs, backups and the audit log is held to a guaranteed jurisdiction, which Cloudflare enforces as a hard restriction. Database placement and US and Asia Pacific storage use location hints, which are best effort. Cloudflare does not guarantee they run in the hinted region.

Cloudflare stays a US company under US law. Every plan with an account can also run the account service on its own server: see [On-Premise Installation](/en/docs/on-premise).

Each region has its own database and storage, and there are no queries across regions. Three data flows cross them. Email for Asia Pacific leaves from the EU endpoint. Telemetry from every region goes to one endpoint in the EU. If an organization has accepted the text on Rediacc AI, its chats go through the worldwide network of Cloudflare to Anthropic. Anthropic can process them in the United States, Europe, Asia and Australia, and stores data in the United States. The [Data Processing Agreement](/en/data-processing-agreement) has the details.

## Encryption of configuration

Configuration blobs are encrypted on the client before upload, so the server holds only ciphertext. One organization key encrypts every config, and each member opens it with a passkey or recovery code. The server never holds that key. See [Config Storage](/en/docs/config-storage).

## For compliance review

- A user account exists in exactly one region.
- Each region has its own database and storage bucket.
- Rediacc stores the organization key only in sealed form and cannot open it. The hosted command service receives the keys of the config parts that it opens ([which parts, and for how long](/en/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)).

## Related

- [GDPR Compliance](/en/docs/legal-gdpr)
- [Data Sovereignty](/en/docs/legal-data-sovereignty)
- [Config Storage](/en/docs/config-storage)
- [Account Management](/en/docs/account-management)
