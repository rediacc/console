---
title: Partner Administration
description: How root administrators manage partners, applications, deals, quotes, certificates, exams and test licenses.
category: Guides
tags:
  - account
subcategory: account
order: 16.1
language: en
proofs:
  - id: test-license-oversight
    ref: private/account/web/src/pages/admin/EvalOversight.tsx#EvalOversight
    hash: 'afc67f295cea'
  - id: quote-deliveries
    ref: private/account/web/src/pages/admin/QuoteDeliveries.tsx#QuoteDeliveries
    hash: '98e2e0a795c1'
  - id: waiting-deliveries
    ref: private/account/web/src/pages/admin/QuoteDeliveries.tsx#WaitingDeliveries
    hash: '1a182758c3b5'
  - id: program-tabs
    ref: private/account/web/src/pages/admin/partner-program/admin-context.ts#ADMIN_TABS
    hash: 'b46a253effd0'
  - id: program-page
    ref: private/account/web/src/pages/admin/partner-program/AdminPartnerProgram.tsx#AdminPartnerProgram
    hash: '48f8b84cf5e3'
  - id: today-tab
    ref: private/account/web/src/pages/admin/partner-program/Today.tsx#Today
    hash: 'cb2f098fceea'
  - id: case-kinds
    ref: private/account/src/types/partner-program.ts#REVIEW_CASE_KINDS
    hash: '1a775dadbebc'
  - id: partners-tab
    ref: private/account/web/src/pages/admin/partner-program/Partners.tsx#Partners
    hash: 'd6289c2a6ed3'
  - id: agents-tab
    ref: private/account/web/src/pages/admin/partner-program/Agents.tsx#Agents
    hash: 'b3981814f59a'
  - id: money-tab
    ref: private/account/web/src/pages/admin/partner-program/Money.tsx#Money
    hash: '157c0a171c58'
  - id: pay-dialog
    ref: private/account/web/src/pages/admin/partner-program/PayDialog.tsx#PayDialog
    hash: '55c77070bf27'
  - id: refer-link
    ref: private/account/web/src/pages/admin/partner-program/ReferLink.tsx#ReferLink
    hash: '020d59ad829d'
  - id: account-check
    ref: private/account/src/services/partner-account-check.service.ts#PartnerAccountCheckService
    hash: '63c499a23d03'
  - id: settings-tab
    ref: private/account/web/src/pages/admin/partner-program/Settings.tsx#Settings
    hash: 'f7fcb53d6f18'
  - id: countries-card
    ref: private/account/web/src/pages/admin/partner-program/Countries.tsx#Countries
    hash: '818b82a7ffde'
  - id: switch-keys
    ref: private/account/web/src/types/partner-program.ts#PROGRAM_SWITCH_KEYS
    hash: '30f6964ceb8a'
  - id: switches-tab
    ref: private/account/web/src/pages/admin/partner-program/Switches.tsx#Switches
    hash: '62248c61c511'
  - id: agreements-tab
    ref: private/account/web/src/pages/admin/partner-program/Agreements.tsx#Agreements
    hash: 'b44cdc186437'
  - id: interview-list
    ref: private/account/web/src/pages/admin/interviews/AdminInterviews.tsx#AdminInterviews
    hash: 'cff895ecf279'
  - id: interview-detail
    ref: private/account/web/src/pages/admin/interviews/InterviewDetail.tsx#InterviewDetail
    hash: 'a6109aac9aa9'
---

# Partner Administration

These root-only pages under **/account/admin** run the partner program. The partner side is described in [Partner Portal](/en/docs/partner-portal).

## Partners and applications

| Page | Path | Use |
|---|---|---|
| Partners | `/account/admin/partners` | Roster of active partners with company, tier and join date. Filter by tier and status |
| Partner detail | `/account/admin/partners/:id` | **Update tier**, suspend and reactivate, approve the public directory listing, override test license limits, compliance checklist, members, certificates and deals |
| Applications | `/account/admin/partner-applications` | Queue of requests to join. **Review** shows details. **Approve** creates the partner organization and emails a sign-in link. **Reject** needs a reason the applicant sees |

The effective tier falls back to Registered when Silver or above lacks two valid certificates.

A partner reaches a higher tier with its paid orders of the last 12 months and with valid certificates. The list and the partner page show who has reached a tier and who is below the amount of its tier. A person decides. A tier above what was reached needs a reason, and a lower tier starts only after the notice in the reseller agreement. The partner gets an email, and it keeps the tier if it reaches the amount again before that day.

## Deals and quotes

| Page | Path | Use |
|---|---|---|
| Deals | `/account/admin/partner-deals` | Registered-deal queue. A domain registered by more than one partner is flagged as a conflict. **Approve** starts the 90-day protection window. **Reject** needs a reason. An issued quote shows its grant state with **Grant manually** where needed. Approval is refused while another registration holds the customer. |
| Quotes | `/account/admin/partner-quotes` | Issued quotes across partners with validity and state. The price for the customer and the margin of the partner are never shown. The customer shows only with a registered deal. Filter by partner and by whether the license was granted |
| Quote detail | `/account/admin/partner-quotes/:id` | What the partner orders and what it pays Rediacc, linked deal and customer. Without a registered deal the name of the customer opens only after a reason, which is recorded |

On the quote detail page, **Record payment and grant license** upgrades the customer's subscription to the quoted edition once payment has arrived. The grant cannot be undone, and an active test license is superseded.

## Included services
<!-- proof: quote-deliveries, waiting-deliveries -->

The quote page at `/account/admin/partner-quotes/:id` lists the included services of the quote. Rediacc delivers them, or agrees with a certified partner for a fixed fee:

1. Answer the request of a partner, or pick a partner and select **Ask this partner**. The other side has to agree.
2. When the customer has confirmed the delivery in text form, select **Customer confirmed** and record the day and where the confirmation is.
3. When the partner's invoice is paid at the bank, select **Invoice paid** and record the day and the bank reference. The portal sends no money.

**Take back** ends the agreement when a partner does not deliver. Rediacc then delivers the service or asks another partner. Requests, invoices to pay and late deliveries stand at the top of `/account/admin/partner-quotes`.

## Certification

| Page | Path | Use |
|---|---|---|
| Question bank | `/account/admin/question-bank` | Create and edit exam questions by track, topic and difficulty, with options, correct answer and explanation. **Deactivate** removes a question from new exams and keeps earlier attempts resolvable |
| Certificates | `/account/admin/certificates` | Certifications across partners, filterable by partner. **Revoke** takes a certificate away at once |
| Catalog versions | `/account/admin/catalog-versions` | Published offer-builder catalogs. **View** shows a version. Publish a new one by pasting its JSON, which is validated before saving |

## Test license oversight
<!-- proof: test-license-oversight -->

The page at **/account/admin/evals** lists test licenses issued by partners, with partner, customer, plan, issue and expiry dates. Filter by status and by licenses expiring within seven days. **Revoke** ends a test license, suspends the customer's subscription and frees one of the partner's places for test licenses.

## Partner program operation
<!-- proof: program-tabs, program-page -->

The page at **/account/admin/partner-program** runs the referral program and the sales agent role. It has tabs for today's cases, partners, agents, money, settings, switches and agreements. Every part is off until the operator turns it on, and a tab says which switch it needs.

## Today's list
<!-- proof: today-tab, case-kinds -->

The **Today** tab lists the cases that wait for a person. Each decision needs a reason, and the partner may read it when the answer is no. A declined applicant can be allowed to apply again.

| Case | Decision |
|---|---|
| Wants to join | Approve or decline a company |
| First payment | A look at every partner before the first payout |
| Agent candidate | Invite to the interview or decline |
| Yearly agent answers | Accept the answers or record that they are not accepted |
| Suspend a partner | Suspend or keep active |
| Payout on hold | Release it or keep it on hold |
| Question about a statement | The partner is right, or the statement is. The amount on the statement is paid on time either way |
| Objection to an invoice | Record who was right. The document is no longer an invoice, the partner sends its own, and the amount is still paid |
| VAT not clear, or an EU small-business number | Settle the missing fact, or check the number |
| Balance below zero | Ask the partner for the money, or take it from later fees |
| Reward for a referral | Give it or not, when both accounts signed up from one internet address |
| Agent shows a customer | Count the customer for the agent or not. When another partner has the customer, ask both first and choose the share |
| A pause ends soon | End the pause, or let it go on for now |
| Conflict of interest | Talk to the partner, then allow the fee or hold the money |
| Lives mainly from Rediacc | Record whether the agreement still fits. The partner loses no fee |
| Payment or refund of a partner's customer | Record whether something is wrong. Nothing else happens by itself |
| Duty of a country | Record it as done or not solved. No payment waits for it |
| Move or changed facts | Take over the new countries and answers, or leave the old ones. Nothing ends by itself |
| Whose bank account is it? | Allow payments to the account, or ask for another one. No money goes there before the decision |

## Program partners and agents
<!-- proof: partners-tab, agents-tab -->

The **Partners** tab lists partners with role, status, agreement version, introductions and fees not yet paid, and shows the limit on active partners. A row offers **Suspend**, **End the suspension**, **End the agreement** and **A customer forgot the code**. A suspended partner's link counts no new customers, and money already earned is still paid. Ending a suspension can credit the sign-ups made during the pause. An agreement ends after the notice time, also for a notice that arrived by letter or email, or at once for a serious reason. A forgotten code is credited from the day of the sign-up, so ask the customer first who brought them. A suspension has a longest time, and a case on the **Today** tab asks before it is over.

The **Agents** tab shows applications and their answers. A card shows what was checked: with 10 employees or more and nothing open, one click is left; with 3 to 9, the open points come first. A person decides every time. **Invite** sends the invitation only when the reserve covers what may be due when the contract ends.

## Money and reserve
<!-- proof: money-tab, pay-dialog, refer-link, account-check -->

The **Money** tab records payments and sends none. The money is transferred at the bank first, then **Mark as paid** records the date and the bank reference. The bank account can be shown there, and each look is logged. A changed account is checked with the partner on a phone number or address known before. **Recorded by mistake** takes back a record only when the money did not leave the bank, and not once a later statement is out. **Correct an amount** and **Count a customer of another region for a partner** put a line on the partner's next statement. The tab also lists paid invoices that still miss a fact for the fee, and the rewards for inviting a friend, which can be taken back. The reserve for agents shows what is held, needed and free, and an entry is recorded after the money has moved. With the ID of one customer, the tab also shows that customer's referral link. It can be switched off after a breach of the terms, and on again. A decided case can be marked as in dispute, and it is then kept until the mark is gone.

The amount in euros is the one on the statement, at its rate of the European Central Bank. The rate is read every day, and a missing one can be entered by hand. **Hold** keeps a payout back, and the partner reads the reason. The tab also shows money that partners were asked to pay back, and the fees to partners abroad for the VAT return. A refund to a customer is recorded on the [invoices page](/en/docs/admin-portal#invoices), and the fee follows by itself.

Payouts go only to an account in the partner's own name or in the name of its company. If the holder is none of the known names, the payouts wait for a decision on the case **Whose bank account is it?** in the **Today** tab. An earlier account that was paid before can still be used. The same account at two partners opens a case too, and neither partner is told about the other. The first payment to a new account waits up to seven days, at the latest until the day it is due, but always at least two days after the change, and needs a call to the partner that is written down in the tab. Until then the new account is not shown.

## Program settings
<!-- proof: settings-tab, countries-card -->

The **Settings** tab first loads version 1 from the written terms. The countries whose rules were read are open in it, each with its conditions. Each later change is a new version that starts at once or on a later date, and the history keeps the older ones. Amounts already earned do not change. A country is opened after its rules have been read in the official text, with the date, the reader, the link and who can join. A partner keeps the settings carried by the agreement version it signed. New amounts or notice times reach partners only through a new agreement, and the **Agreements** tab warns while the settings and the published text differ.

## Switches
<!-- proof: switch-keys, switches-tab -->

Turning a part on first lists what must be in place. Turning it off works at once and deletes nothing. The leaderboard can also be paused here. A history on the same tab shows who turned which part on or off. While the leaderboard is on, the tab also lists the names that partners agreed to show. **Take back** removes a name at once, for example one that belongs to another business. The partner reads the reason, shows as "Partner" and can choose another name.

| Switch | What it opens |
|---|---|
| Joining | Applications for referral partners |
| Signing | Signatures on agreements |
| Sales agents | Agent applications, invitations and contracts |
| Reseller agreement | The agreement that resellers read and sign in the portal |
| Calculators | The pay calculator |
| Recording earnings | Fees recorded when customers pay |
| Payouts | Statements and payouts |
| Invite a friend | Refer and earn for customers |
| Interviews | Agent interviews |
| Leaderboard | The partner comparison |
| Partner chat | The AI chat for partners |

## Agreements
<!-- proof: agreements-tab -->

The **Agreements** tab adds a text as a draft, and publishes it after it has been read. A published text never changes, and a new version can require partners to sign again. Referral agreements are signed for Rediacc automatically. Agent agreements are signed by hand after the agent. Signed files can be downloaded, and a copy from an outside signature service can be stored. A draft takes the amounts and times of a settings version into its annex. Each version has an English and a German text with the same numbered sections, and the signed PDF holds both. The English text counts, and a partner may rely on the German text where it is better for the partner.

## Agent interviews
<!-- proof: interview-list, interview-detail -->

The page at **/account/admin/partner-program/interviews** lists interviews with candidate, date, talk or written, and state. A detail view shows the answers under each question with quotes, the unanswered questions and the whole talk. An AI only sorts the words and gives no score. A person approves or declines with a reason that the candidate sees.

## Related

- [Admin Portal](/en/docs/admin-portal)
- [Partner Portal](/en/docs/partner-portal)
