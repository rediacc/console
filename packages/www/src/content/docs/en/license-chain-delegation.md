---
title: "Delegation Certificates"
description: "Validity rules, the one-active-certificate limit and the portal workflow for delegation certificates on on-premise installs."
category: "Guides"
tags:
  - account
  - security
subcategory: account
order: 8.1
language: en
---

# Delegation Certificates

A delegation certificate authorizes an on-premise install to sign licenses with its own key, within the limits of the subscription. Organizations whose machines reach the Rediacc account server do not need one. The portal page at **/account/delegation-certs** is visible to every customer, and only the validity limits differ by plan.

## What a certificate carries

The certificate names the subscription and bakes in its plan limits: machines, repository size and monthly issuances. It also sets a cap on total issuances, the on-premise server's public key, the chain starting point and the validity window. Rediacc signs it, so it cannot be edited.

## Validity

| Plan | Default validity | Ceiling |
|---|---|---|
| Community | 15 days | 30 days |
| Professional | 60 days | 120 days |
| Business | 90 days | 180 days |
| Enterprise | 120 days | 365 days |

The default applies when no length is requested, and the ceiling is the longest that can be requested. Support can set a custom value on a subscription, which replaces both the default and the ceiling, within 1 to 365 days. Every certificate is also capped at the subscription end date plus a 3-day grace, so monthly subscriptions get certificates aligned to the billing cycle.

The create dialog previews the effective length and states why it was shortened: the plan ceiling, a subscription override or the subscription end.

Auto-renewing installs renew when about a third of the validity remains, never later than the configured threshold.

## One active certificate

A subscription has at most one active certificate. Each install enforces its quotas against its own local ledger, so several certificates would multiply the quota with no way to reconcile it. Environments such as production, staging and disaster recovery need one subscription each.

Creating a second certificate shows a dialog with two choices:

- **Renew (recommended).** Extends the existing chain. Licenses already issued keep working.
- **Revoke and Create New.** Starts a new chain. Licenses issued under the old certificate stop verifying once its validity ends. Use only after moving to a new install with a different key, or after a compromised key.

Creation is limited to 10 attempts per rolling 24 hours per subscription, failed attempts included. The portal shows when to retry.

## Who can do what

| Action | Owner | Admin | Member |
|---|---|---|---|
| List, view, download | Yes | Yes | Yes |
| Create, revoke, mint auto-renew token, process an air-gapped renewal | Yes | Yes | No |

## Enable auto-renewal

1. Open **/account/delegation-certs** and select **Get auto-renew token**.
2. Copy the `UPSTREAM_URL` and `UPSTREAM_API_KEY` values into the on-premise `.env`.

The token is renewal-only, never expires and cannot read or change anything else. It can be minted only on this page. Environment settings are in [On-Premise Installation](/en/docs/on-premise).

## Related

- [License Chain & Delegation](/en/docs/license-chain)
- [Air-gapped renewal and audit](/en/docs/license-chain-air-gapped)
- [On-Premise Installation](/en/docs/on-premise)
