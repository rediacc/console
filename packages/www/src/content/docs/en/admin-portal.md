---
title: Admin Portal
description: What the root-only pages of the Rediacc admin portal are for, from the dashboard and subscriptions to customers, AI credits and invoices.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: en
---

# Admin Portal

The admin portal is the root-only part of the web portal, under **/account/admin**. It is for the operator of an account server: Rediacc for the hosted service, or the root of an on-premise deployment, which serves the same pages. Customers and partners never see it. This page covers installation, subscription and customer administration. Partner administration and the contact, feedback and newsletter pages have their own pages.

## Installation and subscriptions

| Page | Path | Use |
|---|---|---|
| Dashboard | `/account/admin` | Customers, subscriptions and machines, subscriptions by plan and status, and the latest machine activations. The first stop to check service health |
| Activity | `/account/admin/activity` | Installation-wide event log. Filter by category, type, customer ID and subscription ID, and open **View details** for an event |
| Subscriptions | `/account/admin/subscriptions` | Every subscription with customer, plan, status, machine count and expiry. Search, filter, **View**, **Create New** and delete |
| New subscription | `/account/admin/subscriptions/new` | Issue a subscription by hand for a deal closed outside checkout: customer email or ID, type (subscription, trial or perpetual), maximum activations and optional expiry |
| Subscription detail | `/account/admin/subscriptions/:id` | Plan, features, resource limits, monthly issuance counters and activated machines with last check-in. **Edit** changes limits, **Delete** removes the subscription |

## Customers and support

The customer page at **/account/admin/customers/:id** shows registration details, role and subscriptions. **Unlock Account** clears a login lockout. The console audit setting makes a customer's audit history visible from a chosen date regardless of plan.

The page at **/account/admin/name-changes** reviews display-name requests from members. **Approve** applies the name at once. **Reject** requires a note that the member sees.

## AI credits

The page at **/account/admin/ai-credits** controls the Rediacc AI service.

1. Use the global switch to pause or resume the AI for every organization.
2. Per organization, read the balance and use **Block AI** or **Unblock AI**.
3. Select **Grant credits** to add a lot with an amount, a payment reference and an expiry in months. A lot can be refunded.

## Invoices

The page at **/account/admin/invoices** archives the invoices of all customers, with the invoice count, paid invoices and revenue. Search by invoice number, filter by status (paid, open, void or uncollectible) and use **Regenerate PDF** to rebuild a document.

## Root API tokens

The page at **/account/admin/root-tokens** mints root-scoped tokens for an agent that acts as root from one bound IP, behind a TOTP session.

1. Enter a name and an expiry in days, then create the token.
2. Copy the secret. It is shown once.
3. Revoke an unused token before minting another if the limit on live tokens is reached.

The table shows the bound IP, last use and expiry, and **Revoke** ends a token.

## Related

- [Partner administration](/en/docs/admin-portal-partners)
- [Contact, feedback and newsletter administration](/en/docs/admin-portal-inbox)
- [License Chain & Delegation](/en/docs/license-chain)
- [On-Premise Installation](/en/docs/on-premise)
- [Security Incident Response](/en/docs/security-incident-response)
- [Config Storage](/en/docs/config-storage)
