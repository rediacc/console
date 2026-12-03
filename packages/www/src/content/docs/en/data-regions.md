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
---

# Data Regions

An account is created in one data region, and all of its data stays there. The choice is permanent: an account cannot move to another region, and no migration path exists. The region should follow where the data must reside legally, not where servers are today.

## Regions

| Region | Domain | Location |
|---|---|---|
| Europe (EU) | `eu.rediacc.cloud` | European Union |
| United States (US) | `us.rediacc.cloud` | Eastern North America |
| Asia Pacific | `asia.rediacc.cloud` | Asia Pacific |

The location is a Cloudflare region, not a data-center city, and Cloudflare does not promise a city.

The product runs on the `rediacc.cloud` domains. Documentation and the marketing site live on `www.rediacc.com`, whose region picker suggests a region from the visitor's location at sign-up, and forwards to the account's region at login after a short, cancellable countdown. Companies with their own deployment use the picker's "Enterprise customer?" option. Only the email's domain is sent to find the region, and the address only pre-fills the sign-in page.

## What stays in the region

- **Account data:** email, name, organization and team memberships.
- **Billing and subscription records:** plan, activations and license issuances.
- **Encrypted configuration blobs:** encrypted on the client, unreadable by the server.
- **Transactional email:** password resets, magic links and notifications, sent from a regional endpoint. Asia Pacific uses the EU endpoint.

## What is global

- **CLI release artifacts:** public binaries on a global CDN.
- **Marketing site and documentation:** served worldwide from edge locations.
- **Payments:** handled by Stripe under its own data processing agreement.

## Infrastructure per region

| Component | EU | US | Asia Pacific |
|---|---|---|---|
| Database | Eastern Europe hint | Eastern North America hint | Asia Pacific hint |
| Config storage | EU jurisdiction (guaranteed) | No jurisdiction (best effort) | No jurisdiction (best effort) |
| Email | Frankfurt | Virginia | Frankfurt |

Only EU config storage is held to a guaranteed jurisdiction, which Cloudflare enforces as a hard restriction. Database placement and US and Asia Pacific storage use location hints, which are best effort. Cloudflare does not guarantee they run in the hinted region.

Each region runs independent infrastructure. There are no cross-region queries or data flows.

## Encryption of configuration

Configuration blobs are encrypted on the client before upload, so the server holds only ciphertext. One organization key encrypts every config, and each member opens it with a passkey or recovery code. The server never holds that key. See [Config Storage](/en/docs/config-storage).

## For compliance review

- A user account exists in exactly one region.
- Each region has its own database and storage bucket.
- Stripe webhook events reach all regional workers, but only the region that owns the customer record processes them.
- Encryption keys for configuration never leave the client device.

## Related

- [GDPR Compliance](/en/docs/legal-gdpr)
- [Data Sovereignty](/en/docs/legal-data-sovereignty)
- [Config Storage](/en/docs/config-storage)
- [Account Management](/en/docs/account-management)
