---
title: Partner Customers, Deals and Offers
description: How partners manage customers and evaluation licenses, register deals and build customer offers.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: en
---

# Partner Customers, Deals and Offers

These pages under **/account/partner** cover the commercial work of a partner: customers, evaluations, registered deals and offers.

## Customers

The page at **/account/partner/customers** lists the organizations the partner manages, searchable by company or contact.

1. Select **Add customer** and enter the company, a contact name and optionally a contact email.
2. Adding sends no email. The contact receives a sign-in link when the first offer is issued.
3. A missing contact email can be added once from the list.

A customer belongs to one partner only.

## Evaluation licenses

The customer page at **/account/partner/customers/:id** shows contact details and evaluation licenses.

- **Send login link** emails the customer a sign-in link.
- **Issue eval license** creates an evaluation for a chosen number of days, up to a maximum. Each customer has one active license, and the partner has a limit on concurrent ones.
- Each license can be downloaded, emailed again or revoked. Revoking ends the customer's access.

Customers see evaluations in the Trials tab described in [Subscription & Licensing](/en/docs/subscription-licensing).

## Deals

Registering a deal protects the partner's margin on an opportunity for 90 days once the deal is approved.

1. Open **/account/partner/deals/new**.
2. Choose an existing customer or enter a new one (company and domain).
3. Enter the value and currency, an expected close date that is far enough out, and a description. Renewals cannot be registered as new deals.
4. Submit for approval.

The list at **/account/partner/deals** shows number, customer, value, status and protection window, filterable by status. A deal page at **/account/partner/deals/:id** shows the description, status timeline, protection window and linked offers. While the deal is approved and inside its window, the registered-deal discount applies to linked offers. **Mark won** and **Mark lost** work only while the window is open.

## Offers

The page at **/account/partner/offers** lists customer proposals with quote number, status and last update. **New offer** takes a name and a customer. A row can be opened, duplicated, archived once issued, or deleted while a draft.

The builder at **/account/partner/offers/:id** has sections for setup, capacity, features, training, support, migration, recovery, security, unlocks and discount, and `/account/partner/offers/:id/:section` opens one. Edits save automatically, and a registered deal is linked in the discount section. **Issue quote** freezes a snapshot, assigns a quote number and makes the offer read-only.

The proposal at **/account/partner/offers/:id/proposal** is the customer-facing view. **Download PDF** produces the document to send.

## Related

- [Partner Portal](/en/docs/partner-portal)
- [Partner administration](/en/docs/admin-portal-partners)
