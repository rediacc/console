---
title: Partner Portal
description: What each page of the Rediacc partner portal is for, from the dashboard and study program to customers, deals and offers.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: en
---

# Partner Portal

The partner portal is the part of the web portal for members of the Rediacc partner program, under **/account/partner**. It covers four jobs: joining the program, getting certified, managing customers and their evaluation licenses, and registering deals and building offers. A person who belongs to both the program and a regular account picks one at sign-in and can switch from the sidebar. An account outside the program sees a notice that partner access is needed.

Each section below is one page, with what it is for and its main actions.

## Accept Partner Invitation

The page at **/account/partner/invite/accept** completes an invitation to join a partner organization. The link in the invitation email carries a token, and opening it joins the program and continues to the portal. A link without its token, or one that expired or was already used, shows an explanation, and a partner administrator can send a new invitation.

## Partner Dashboard

The dashboard at **/account/partner** summarizes the partner's standing: tier progress with the next tier's requirements, a warning when certificates expire within 30 days, recent deals, earned achievements and the current drill streak. It is the starting point for deciding what to do next, such as renewing a certificate to keep a tier.

## Partner Team

The team page at **/account/partner/team** lists the members of the partner organization and its pending invitations. Partner admins can use **Invite member** (by work email), **Remove** a member and **Cancel** an invitation. Other members see the list only.

## Public Profile

The profile page at **/account/partner/profile** controls the company's listing in the public Find a partner directory. Listing is opt-in. The fields are display name, description, logo URL, countries served, languages and services, and **Save listing** stores them. An administrator approves each listing, and changing any of the public fields sends it back for approval. Only a partner admin can edit.

## Study Program

The study page at **/account/partner/study** lists the sales, technical and clustering tracks, each a sequence of modules. It is the path to certification: a track's modules are completed first, and then **Take the exam** becomes the next step. Each module shows its progress, and a track with no published modules says so.

## Study Module

A module page at **/account/partner/study/:track/:moduleId** holds the lesson content and its interactive activities. **Mark complete** unlocks after every activity has been tried, and Previous and Next move through the track.

## Daily Drill

The drill at **/account/partner/drill** is five quick questions a day that keep product knowledge fresh. There is no timer and a wrong answer costs nothing. Each answer shows an explanation, and the summary shows the score and the current and longest streaks. Once the day's drill is done, the page asks for a return tomorrow.

## Certification Exam

The exam page at **/account/partner/exam/:track** runs one track's exam: 20 questions in 30 minutes, with 17 correct needed to pass. **Start exam** begins the timer and **Submit exam** scores it. The result view shows the score and recommends modules to revisit after a miss. A pass issues a certificate.

## Certificates

The certificates page at **/account/partner/certificates** lists earned certificates with number, holder, track, issue and expiry dates and status. **Download PDF** saves the certificate and **Copy verification link** gives a link that anyone can open on the verification page. Renewal dates drive the tier warnings on the dashboard.

## Verify a Certificate

The public page at **/account/verify** checks a certificate number, and a link of the form **/account/verify/:certificateNumber** opens the result directly. It needs no sign-in and shows the holder, track, program, status, issue date and expiry date, or states that the number was not found. It is for a customer who wants proof that a partner is certified.

## Sales Enablement

The enablement index at **/account/partner/enablement** collects talking points and guides for pitching and selling Rediacc: what Rediacc is, an elevator pitch, core capabilities, a first-meeting guide, objection handling, competitive positioning, a solution selector, product versus services and a pricing explainer.

## Enablement Page

A guide at **/account/partner/enablement/:slug** shows one of those topics in full, with a link back to the index. An unknown slug shows a page-not-found notice.

## Customers

The customers page at **/account/partner/customers** lists the organizations the partner manages, with search by company or contact. **Add customer** takes the company, a contact name and an optional contact email. Adding a customer sends no email: the contact receives a sign-in link when the first offer is issued. A customer belongs to one partner only, and a missing contact email can be added once from the list.

## Customer Detail

The page at **/account/partner/customers/:id** shows one customer's contact details and evaluation licenses. **Send login link** emails the customer a sign-in link. **Issue eval license** creates an evaluation license for a chosen number of days, up to a maximum, with one active license per customer and a limit on concurrent ones. Each license can be downloaded, emailed to the customer again, or revoked, which ends the customer's access. The customer sees these in the Trials tab described in [Subscription & Licensing](/en/docs/subscription-licensing).

## Deals

The deals page at **/account/partner/deals** lists registered deals with number, customer, value, status and protection window, filterable by status and searchable by customer or number. Registering a deal protects the partner's margin on an opportunity for a 90-day window once the deal is approved.

## Register a Deal

The form at **/account/partner/deals/new** submits an opportunity for approval. It takes an existing or new customer (company and domain), the value and currency, an expected close date at least a set number of days out, and a description. Renewals cannot be registered as new deals.

## Deal Detail

The page at **/account/partner/deals/:id** shows a deal's description, status timeline, protection window and linked offers. While the deal is approved and inside its protection window, the registered-deal discount applies to offers linked to it. **Mark won** and **Mark lost** record the outcome, and only while the protection window is still open.

## Offers

The offers page at **/account/partner/offers** lists customer proposals with their quote number, status and last update. **New offer** takes an offer name and a customer. Each row can be opened, duplicated, archived once issued, or deleted while still a draft.

## Offer Builder

The builder at **/account/partner/offers/:id** configures an offer one section at a time: setup, capacity, features, training, support, migration, recovery, security, unlocks and discount. The address `/account/partner/offers/:id/:section` opens a specific section. Edits save automatically, and a registered deal can be linked in the discount section. **Issue quote** freezes a snapshot, assigns a quote number and makes the offer read-only.

## Offer Proposal

The proposal at **/account/partner/offers/:id/proposal** is the customer-facing rendering of an offer. **Download PDF** produces the document to send, and **Back to builder** returns to the builder.
