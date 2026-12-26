---
title: Partner Customers, Deals and Offers
description: How partners manage customers and test licenses, register deals and build customer offers.
category: Guides
tags:
  - account
subcategory: account
order: 15.1
language: en
proofs:
  - id: test-license-rule
    ref: private/account/src/services/eval-license.service.ts#EvalLicenseService.issue
    hash: 'e8bb77b9b94d'
  - id: included-rule
    ref: private/account/src/pricing/included-services.ts#includedServices
    hash: '41970ed82e4e'
  - id: included-list
    ref: private/account/src/pricing/included-services.ts#dealListValue
    hash: '04314c0161eb'
  - id: who-delivers
    ref: private/account/web/src/pages/partner/offer/sections/WhoDelivers.tsx#WhoDelivers
    hash: '0fb92d4a8065'
  - id: own-deliveries
    ref: private/account/web/src/pages/partner/Deliveries.tsx#Deliveries
    hash: 'd64649fd8403'
  - id: delivery-days
    ref: private/account/src/services/service-delivery.service.ts#DELIVERY_DAYS
    hash: '2b8a90755ed5'
---

# Partner Customers, Deals and Offers

These pages under **/account/partner** cover the commercial work of a partner: customers, test licenses, registered deals and offers.

## Customers

The page at **/account/partner/customers** lists the organizations the partner manages, searchable by company or contact. A typed address creates no account and sends no email. The customer connects by accepting a link:

1. Select **Add customer** and enter the company, a contact name and optionally a contact email. The email is only a note.
2. Copy the link that the portal shows and send it to the customer. It works once, until the date shown.
3. The customer opens the link, signs in with their own account and accepts. Only the owner of their organization can accept.

The customer then shows as accepted instead of waiting. While a customer waits, **Create a new link** stops the older links, and the contact email can be noted or corrected. A customer belongs to one partner only.

### Undo a wrong acceptance

If the wrong account accepted, a partner admin opens the customer page and selects **Wrong account?**. The customer waits again, old links stop working and a new link can be sent. The portal refuses this while the customer has an active test license (revoke it first), an issued offer (archive it first) or a running paid license (contact support). Support also handles a customer who was connected before customer links existed.

## Test licenses
<!-- proof: test-license-rule -->

The customer page at **/account/partner/customers/:id** shows contact details and test licenses. The actions below need an accepted customer.

- **Send login link** emails the customer a sign-in link.
- **Issue test license** is for a customer who is seriously considering Enterprise. It runs for a chosen number of days, up to a maximum. There is one test license per customer; one that was issued by mistake can be revoked within 24 hours and issued again. The partner has a limit on how many run at the same time.
- Each license can be downloaded, emailed again or revoked. Revoking ends the customer's access.

Customers see their test license in the Test licenses tab described in [Subscription & Licensing](/en/docs/subscription-licensing).

## Deals

Registering a deal protects the partner's margin on an opportunity for 90 days once the deal is approved. Only one approved registration can hold a customer during that time, and the customer is identified by the company domain. A second registration can still be submitted. The portal then says that an approved one exists, and the second one cannot be approved while the first holds.

1. Open **/account/partner/deals/new**.
2. Choose an existing customer or enter a new one (company and domain).
3. Enter the value and currency, an expected close date that is far enough out, and a description. Renewals cannot be registered as new deals.
4. Submit for approval.

The list at **/account/partner/deals** shows number, customer, value, status and protection window, filterable by status. A deal page at **/account/partner/deals/:id** shows the description, status timeline, protection window and linked offers. While the deal is approved and inside its window, the registered-deal discount applies to linked offers. **Mark won** and **Mark lost** work only while the window is open.

## Offers

The page at **/account/partner/offers** lists customer proposals with quote number, status and last update. **New offer** takes a name and a customer. A row can be opened, duplicated, archived once issued, or deleted while a draft.

The builder at **/account/partner/offers/:id** has the sections **Setup**, **Capacity** and **Feature cuts**, one for each service (training, support, migration, recovery and security), **Included services** and **Discount**, and `/account/partner/offers/:id/:section` opens one. Edits save automatically, and a registered deal is linked in the **Discount** section. **Issue quote** freezes a snapshot, assigns a quote number and makes the offer read-only.

The proposal at **/account/partner/offers/:id/proposal** is the customer-facing view. **Download PDF** produces the document to send.

## Included services
<!-- proof: included-rule, included-list, who-delivers, own-deliveries, delivery-days -->

A large deal brings further services at no charge: a security package, more seats in public group training and, for the largest deals, 24/7 support. The **Included services** section of the builder shows which ones the deal has and what is missing for the next one. Services by the Rediacc team start on the date that the signed contract names.

- They come by themselves. The proposal names each one with its list value and says who provides it.
- The threshold counts the list value of the deal for the whole term. A partner's own discount does not change it.
- Rediacc pays for them and delivers them. The partner pays nothing for them and earns nothing on them.
- A larger package that contains an included one costs only the difference. The partner buys that difference at its usual purchase price.

A partner with a valid certificate can deliver a security package or training seats for Rediacc, for a fixed fee:

1. Issue the quote, open the **Included services** section and select **Ask to deliver it**. Both sides agree for each order. Rediacc can also ask a partner. That request shows on the **Offers** page.
2. Once both sides have agreed, the proposal names the partner on behalf of Rediacc. The partner delivers within 90 days after the order.
3. After the customer has confirmed the delivery, the partner sends its invoice and enters the number on the **Offers** page. Rediacc pays within 30 days.

## Related

- [Partner Portal](/en/docs/partner-portal)
- [Partner administration](/en/docs/admin-portal-partners)
