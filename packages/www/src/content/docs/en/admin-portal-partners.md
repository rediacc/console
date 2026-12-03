---
title: Partner Administration
description: How root administrators manage partners, applications, deals, quotes, certificates, exams and evaluation licenses.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: en
---

# Partner Administration

These root-only pages under **/account/admin** run the partner program. The partner side is described in [Partner Portal](/en/docs/partner-portal).

## Partners and applications

| Page | Path | Use |
|---|---|---|
| Partners | `/account/admin/partners` | Roster of active partners with company, tier and join date. Filter by tier and status |
| Partner detail | `/account/admin/partners/:id` | **Update tier**, suspend and reactivate, approve the public directory listing, override evaluation limits, compliance checklist, members, certificates and deals |
| Applications | `/account/admin/partner-applications` | Queue of requests to join. **Review** shows details. **Approve** creates the partner organization and emails a sign-in link. **Reject** needs a reason the applicant sees |

The effective tier falls back to Registered when Silver or above lacks two valid certificates.

## Deals and quotes

| Page | Path | Use |
|---|---|---|
| Deals | `/account/admin/partner-deals` | Registered-deal queue. A domain registered by more than one partner is flagged as a conflict. **Approve** starts the 90-day protection window. **Reject** needs a reason. An issued quote shows its grant state with **Grant manually** where needed |
| Quotes | `/account/admin/partner-quotes` | Issued quotes across partners with customer, total contract value, margin and validity. Filter by partner and by whether the license was granted |
| Quote detail | `/account/admin/partner-quotes/:id` | Proposal summary, partner economics, linked deal and customer |

On the quote detail page, **Record payment and grant license** upgrades the customer's subscription to the quoted edition once payment has arrived. The grant cannot be undone, and an active evaluation license is superseded.

## Certification

| Page | Path | Use |
|---|---|---|
| Question bank | `/account/admin/question-bank` | Create and edit exam questions by track, topic and difficulty, with options, correct answer and explanation. **Deactivate** removes a question from new exams and keeps earlier attempts resolvable |
| Certificates | `/account/admin/certificates` | Certifications across partners, filterable by partner. **Revoke** takes a certificate away at once |
| Catalog versions | `/account/admin/catalog-versions` | Published offer-builder catalogs. **View** shows a version. Publish a new one by pasting its JSON, which is validated before saving |

## Evaluation oversight

The page at **/account/admin/evals** lists evaluation licenses issued by partners, with partner, customer, plan, issue and expiry dates. Filter by status and by licenses expiring within seven days. **Revoke** ends an evaluation, suspends the customer's trial subscription and frees one of the partner's evaluation slots.

## Related

- [Admin Portal](/en/docs/admin-portal)
- [Partner Portal](/en/docs/partner-portal)
