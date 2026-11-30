---
title: Admin Portal
description: What each page of the Rediacc admin portal is for, from the dashboard and subscriptions to partners, quotes and the question bank.
category: Guides
tags:
  - account
subcategory: account
order: 16
language: en
---

# Admin Portal

The admin portal is the root-only part of the web portal, under **/account/admin**. It is for the operator of an account server: Rediacc itself for the hosted service, or the root of an on-premise deployment, which serves the same pages. Customers and partners never see it.

Each section below is one page, with what it is for and its main actions. Delegation certificates, on-premise certificates, security incidents, config storage administration and the version policy have their own documentation: see [License Chain](/en/docs/license-chain), [On-Premise](/en/docs/on-premise), [Security Incident Response](/en/docs/security-incident-response), [Config Storage](/en/docs/config-storage) and [Release Channels](/en/docs/release-channels).

## Admin Dashboard

The dashboard at **/account/admin** gives the state of the installation at a glance: total customers, subscriptions and machines, design partners, subscriptions by plan and by status, and the most recent machine activations. It is the first stop when checking that the service is healthy.

## Activity

The activity page at **/account/admin/activity** is the installation-wide event log. Filters narrow it by category, type, customer ID and subscription ID. Each row shows the customer, subscription, actor and source, and **View details** opens the full event. It is for answering who did what, and when.

## Subscriptions

The subscriptions page at **/account/admin/subscriptions** lists every subscription with its customer, organization, plan, status, machine count and expiry. Search by email or ID, and filter by plan and status. **View** opens a subscription, **Create New** starts a manual one, and a subscription can be deleted from the list.

## Create Subscription

The form at **/account/admin/subscriptions/new** issues a subscription by hand, for deals closed outside the self-service checkout. It takes the customer email or ID, a type (subscription, trial or perpetual), the maximum activations and an optional expiry.

## Subscription Detail

The page at **/account/admin/subscriptions/:id** shows one subscription: plan information, features and resource limits, the monthly repo license issuance counters and the activated machines with their last check-in. **Edit** changes the limits and **Delete** removes the subscription.

## Customer Detail

The page at **/account/admin/customers/:id** shows a customer's registration details, role and subscriptions. It also covers two support actions. **Unlock Account** clears a login lockout, and the console audit setting makes a customer's audit history visible from a chosen date regardless of plan.

## AI Credits

The page at **/account/admin/ai-credits** controls the Rediacc AI service. The global switch pauses or resumes the AI for every organization. Per organization, the page shows the balance, **Block AI** and **Unblock AI** control access, and **Grant credits** adds a lot with an amount, a payment reference and an expiry in months. A lot can be refunded.

## Invoices

The page at **/account/admin/invoices** archives the invoices of all customers. Totals show the invoice count, paid invoices and revenue. Search by invoice number, filter by status (paid, open, void or uncollectible), and **Regenerate PDF** rebuilds an invoice document.

## Contact Overview

The page at **/account/admin/contact** counts contact-form submissions: the total, the last seven days and a breakdown by subject. It is the summary above the list of submissions.

## Contact Submissions

The page at **/account/admin/contact/submissions** lists each message from the website contact form, with name, subject, source and language. Filters cover status (new, read, replied, archived) and subject, and a submission can be marked with its status or deleted.

## Feedback Overview

The page at **/account/admin/feedback** summarizes the reports sent by the `rdc feedback` command: the number of distinct fingerprints and total occurrences, with a link to the reports.

## Feedback Reports

The page at **/account/admin/feedback/reports** lists reports grouped by fingerprint, with the command, the error, occurrences, reporters, organizations, versions, and first and last seen. The status of a group is changed here, and a fixed group records the version that fixed it.

## Newsletter

The page at **/account/admin/newsletter** reports newsletter growth: subscribers by source, the conversion rate and lead magnet downloads.

## Newsletter Subscribers

The page at **/account/admin/newsletter/subscribers** lists subscribers with source, language and status (pending, confirmed or unsubscribed). Filter by status or source, and delete a subscriber.

## Lead Magnets

The page at **/account/admin/newsletter/lead-magnets** lists downloads of the gated resources on the website, with the magnet and the date.

## Root API Tokens

The page at **/account/admin/root-tokens** mints root-scoped tokens that let an agent act as root from one bound IP, behind a TOTP session. A token has a name and an expiry in days. The secret is shown once at creation, and a limit on live tokens means one must be revoked before another is minted. The table shows the bound IP, last use and expiry, and **Revoke** ends a token.

## Partners

The page at **/account/admin/partners** is the roster of active partners with company, tier and join date, filterable by tier and status. Opening a row leads to the partner detail.

## Partner Detail

The page at **/account/admin/partners/:id** manages one partner. **Update tier** grants a tier, and the effective tier falls back to Registered when Silver or above lacks two valid certificates. The page also holds suspend and reactivate, listing approval for the public directory, overrides for evaluation license limits, the compliance checklist, members, certificates (with revoke) and deals.

## Partner Applications

The page at **/account/admin/partner-applications** is the queue of applications to join the program. **Review** shows the applicant's details. **Approve** creates the partner organization and emails the applicant a sign-in link, and **Reject** requires a reason that the applicant sees.

## Partner Deals

The page at **/account/admin/partner-deals** is the registered-deal queue. A domain registered by more than one partner is flagged as a conflict. **Approve** starts the 90-day protection window, **Reject** requires a reason, and an issued quote shows its grant state with **Grant manually** where needed.

## Partner Quotes

The page at **/account/admin/partner-quotes** lists issued quotes across all partners with customer, total contract value, margin and validity, filterable by partner and by whether the license was granted.

## Partner Quote Detail

The page at **/account/admin/partner-quotes/:id** shows the proposal summary, the partner economics, the linked deal and the customer. **Record payment and grant license** upgrades the customer's subscription to the quoted edition once payment has arrived. The grant cannot be undone, and an active evaluation license is superseded.

## Question Bank

The page at **/account/admin/question-bank** manages the certification exam questions by track, topic and difficulty. Questions are created and edited with their options, correct answer and explanation. **Deactivate** removes a question from new exams without deleting it, so earlier attempts still resolve.

## Partner Certificates

The page at **/account/admin/certificates** lists certifications held across all partners, filterable by partner. **Revoke** takes a certificate away from its holder at once.

## Catalog Versions

The page at **/account/admin/catalog-versions** lists the published offer-builder catalogs. **View** shows a version's contents, and a new catalog is published by pasting its JSON, which is validated before it is saved.

## Evaluation Oversight

The page at **/account/admin/evals** oversees evaluation licenses issued by partners, with partner, customer, plan, issue and expiry dates. Filters cover status and licenses expiring within seven days. **Revoke** ends an evaluation, suspends the customer's trial subscription and frees one of the partner's evaluation slots.

## Name Change Requests

The page at **/account/admin/name-changes** reviews display-name changes that members request. **Approve** updates the name at once, and **Reject** requires a note explaining why.
