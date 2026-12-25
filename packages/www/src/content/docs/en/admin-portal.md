---
title: Admin Portal
description: What the root-only pages of the Rediacc admin portal are for, from the dashboard and subscriptions to customers, AI credits and invoices.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: en
proofs:
  - id: overdue-invoices
    ref: private/account/web/src/pages/admin/OverdueInvoices.tsx#OverdueInvoices
    hash: '7912eb4791fc'
  - id: acceptance-proof-card
    ref: private/account/web/src/pages/admin/ProofOfAcceptance.tsx#ProofOfAcceptance
    hash: '7fc10d827e62'
  - id: acceptance-proof-route
    ref: private/account/src/routes/acceptance-proof.ts#rootAcceptanceProofRoute
    hash: '70e19e5b41c0'
  - id: payer-fields
    ref: private/account/web/src/pages/admin/PayerFields.tsx#PayerFields
    hash: '2a2ee84d2305'
  - id: refund-dialog
    ref: private/account/web/src/pages/admin/RefundDialog.tsx#RefundDialog
    hash: '7d328280d95f'
  - id: refund-account
    ref: private/account/web/src/pages/admin/RefundAccount.tsx#RefundAccount
    hash: '4e2561dbbf94'
  - id: payer-rules
    ref: private/account/src/services/payer-account.service.ts#PayerAccountService
    hash: '6b84113effc1'
  - id: countries-card
    ref: private/account/web/src/pages/admin/SellingCountries.tsx#SellingCountries
    hash: 'da7bd4b976c7'
  - id: countries-exclude
    ref: private/account/web/src/pages/admin/ExcludeCountry.tsx#ExcludeDialog
    hash: '04d98c4b8052'
  - id: countries-write
    ref: private/account/src/services/customer-countries.service.ts#CustomerCountriesService.exclude
    hash: '3e0c5efd844f'
  - id: countries-history
    ref: private/account/src/services/customer-countries.service.ts#CustomerCountriesService.history
    hash: '31a062bee8a3'
---

# Admin Portal

The admin portal is the root-only part of the web portal, under **/account/admin**. It is for the operator of an account server: Rediacc for the hosted service, or the root of an on-premise deployment, which serves the same pages. Customers and partners never see it. This page covers installation, subscription and customer administration. Partner administration and the contact, feedback and newsletter pages have their own pages.

## Installation and subscriptions

| Page | Path | Use |
|---|---|---|
| Dashboard | `/account/admin` | Customers, subscriptions and machines, subscriptions by plan and status, and the latest machine activations. The first stop to check service health |
| Activity | `/account/admin/activity` | Installation-wide event log. Filter by category, type, customer ID and subscription ID, and open **View details** for an event |
| Subscriptions | `/account/admin/subscriptions` | Every subscription with customer, plan, status, machine count and expiry. Search, filter, **View**, **Create New** and delete |
| New subscription | `/account/admin/subscriptions/new` | Issue a subscription by hand: customer email or ID, type (subscription or perpetual), maximum activations and optional expiry |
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
<!-- proof: overdue-invoices, acceptance-proof-card, acceptance-proof-route, payer-fields, refund-dialog, refund-account, payer-rules -->

The page at **/account/admin/invoices** archives the invoices of all customers, with the invoice count, paid invoices and revenue. Search by invoice number, filter by status (paid, open, void or uncollectible) and use **Regenerate PDF** to rebuild a document. The row of an open invoice records a payment that has arrived at the bank, in full or in part, with the day and the bank reference. The row of an invoice also records a refund, after the money was sent at the bank, with the amount, the day and the reason. If a partner introduced the customer, the fee follows by itself. The reason decides whether a sales agent keeps the commission.

The page at **/account/admin/contract-notices** lists cancellations and withdrawals. Each one counts from the time it arrived. Match it to an account and carry it out, or answer the customer in writing. After a withdrawal the page shows how much money goes back and by which day: send it at the bank, then record the refund on the invoice with the reason "Withdrawal". A declaration that came by letter or email is entered on the same page.

The card **Proof of acceptance** on the same page finds what was accepted under an email address: the versions of the Terms of Service, the emails about new terms, and the consents to unattended modes, each with its day. It also works after the account was deleted, because a deleted account can only be found by its address. Each search needs a fresh identity check, and the activity log notes who searched, without the address.

Each refund makes a credit note, which goes to the customer by email. A payment that was called back makes none, because the price is still owed. The card **Sales to EU businesses** lists the sales for which the customer owes the VAT, by VAT number, with the day the list is due and a CSV file. Below it stand the credit notes and the cancelled invoices of the period.

The card **Service credits** records a managed recovery with its times, its cause and any exception, and works out the credit. A person confirms it. A credit first settles overdue invoices, then lowers the next invoices by at most half each, and is never paid in money. The agreed time of each recovery level is switched off until our own timed test of that level is entered there.

The **Overdue** list shows what is still open, the days overdue and the last reminder, with **Record a payment** beside each invoice.

A payment can carry the name of the payer. If it was not the customer, a short reason is asked, and the payment counts at once. Money goes back only to the account it came from: the refund form shows it and asks for a confirmation, and another account needs a reason. For a private person the name and at least the last four digits of the account are required, or a short reason why the bank shows none. If an invoice was paid from several accounts, no more goes back to an account than came from it.

## Countries
<!-- proof: countries-card, countries-exclude, countries-write, countries-history -->

The page **Countries** at **/account/admin/countries** lists every country and area with the free plan, paid plans for companies and for private people, and whether partners there may join. Search by name, or show only closed places, places that are not open yet, or waiting orders. **Details** shows everything about one place and holds its actions.

**Exclude a country** closes everything, the paid plans, or the paid plans for private people. Choose up to three reasons that visitors read, and add a note that only root users see. Before saving, the form shows the public words and how many waiting orders, open offers and running contracts are concerned. It counts at once for new orders, offers and accounts. Running contracts are not touched. **Open again** brings back what was there before.

**History** shows who changed a row, when, and from what to what. Each change can be undone. A place that the law closes opens only with a typed reason. Every change needs a fresh identity check. Each order keeps the state of its country on the day of the order.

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
