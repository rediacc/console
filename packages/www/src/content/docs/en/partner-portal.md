---
title: Partner Portal
description: The reseller partner pages, the referral program, the sales agent area, earnings and the leaderboard.
category: Guides
tags:
  - account
subcategory: account
order: 15
language: en
proofs:
  - id: join-steps
    ref: private/account/web/src/pages/join/parts.tsx#STEPS
    hash: 'a94f6ee5aedc'
  - id: join-page
    ref: private/account/web/src/pages/join/Join.tsx#Join
    hash: '1e14e813c2d1'
  - id: join-sign
    ref: private/account/web/src/pages/join/SignStep.tsx#SignStep
    hash: '3b795395eb59'
  - id: referral-home
    ref: private/account/web/src/pages/referral/ReferralHome.tsx#ReferralHome
    hash: '01c84c10cd58'
  - id: partner-questions
    ref: private/account/web/src/pages/referral/Questions.tsx#PartnerQuestions
    hash: '721fceefeaed'
  - id: code-entry
    ref: private/account/src/services/referral.service.ts#ReferralService.enter
    hash: '4dbeff51e9d6'
  - id: earnings-page
    ref: private/account/web/src/pages/earnings/Earnings.tsx#Earnings
    hash: '04f22682b41e'
  - id: statement-view
    ref: private/account/web/src/pages/earnings/StatementView.tsx#StatementView
    hash: 'ecf29143980f'
  - id: own-invoices
    ref: private/account/web/src/pages/earnings/OwnInvoices.tsx#OwnInvoicesCard
    hash: 'c1430b5483a7'
  - id: tax-card
    ref: private/account/web/src/pages/earnings/TaxDetailsCard.tsx#TaxDetailsCard
    hash: 'c6fcac7e6abd'
  - id: tax-save
    ref: private/account/src/services/partner-statement.service.ts#PartnerStatementService.saveTaxDetails
    hash: 'd922afee620a'
  - id: calculator-page
    ref: private/account/web/src/pages/calculator/Calculator.tsx#Calculator
    hash: '2cb8aff01968'
  - id: calculator-top-fee
    ref: private/account/src/services/partner-calculator.service.ts#referralFeeSettings
    hash: '33e6e3dbf169'
  - id: agent-home
    ref: private/account/web/src/pages/agent/AgentHome.tsx#AgentHome
    hash: 'cb86ab87edc5'
  - id: agent-active
    ref: private/account/web/src/pages/agent/ActiveHome.tsx#ActiveHome
    hash: '8311f1e6c564'
  - id: agent-claim
    ref: private/account/src/services/customer-claim.service.ts#CustomerClaimService.tell
    hash: 'c40a4bc01fc2'
  - id: interview-page
    ref: private/account/web/src/pages/interview/Interview.tsx#Interview
    hash: 'a41932e988b6'
  - id: interview-delete
    ref: private/account/src/services/interview/retention.service.ts#InterviewRetentionService.deleteOwn
    hash: '5342c5d53f04'
  - id: notice-card
    ref: private/account/web/src/pages/referral/EndAgreement.tsx#EndAgreement
    hash: 'b6f998e7313e'
  - id: close-blockers
    ref: private/account/src/services/account-lifecycle/lifecycle.service.ts#CLOSE_BLOCKERS
    hash: '8c3dbc6651f7'
  - id: close-account
    ref: private/account/src/services/account-lifecycle/lifecycle.service.ts#AccountLifecycleService.close
    hash: '6665d0132f25'
  - id: leaderboard-page
    ref: private/account/web/src/pages/leaderboard/Leaderboard.tsx#Leaderboard
    hash: 'e499c06d8b26'
  - id: leaderboard-view
    ref: private/account/src/services/leaderboard.service.ts#LeaderboardService.view
    hash: '252746248ef4'
  - id: partner-chat
    ref: private/account/web/src/pages/partner-chat/PartnerChat.tsx#PartnerChat
    hash: 'bb3b8c6d6957'
  - id: refer-page
    ref: private/account/web/src/pages/refer/Refer.tsx#Refer
    hash: '4b915b8c719c'
---

# Partner Portal

The partner portal is the part of the web portal for members of the Rediacc partner program, under **/account/partner**. It covers joining the program, getting certified, managing customers and test licenses, and registering deals and building offers. A person who belongs to both the program and a regular account picks one at sign-in and can switch from the sidebar. An account outside the program sees a notice that partner access is needed. Customers, deals and offers are described in [Partner customers, deals and offers](/en/docs/partner-portal-customers).

The referral program and the sales agent role have their own pages under **/account/partner-program**, described from [Join the referral program](#join-the-referral-program) on. These pages appear when the program is open.

## Join the program

1. Open the link in the invitation email. It leads to **/account/partner/invite/accept**.
2. The link joins the partner organization and continues to the portal.

A link without its token, one that expired or one already used shows an explanation. A partner administrator can send a new invitation. This invitation belongs to the reseller program. The referral program is joined inside the portal.

## Dashboard, team and profile

| Page | Path | Use |
|---|---|---|
| Dashboard | `/account/partner` | Tier progress with the next tier's requirements, a warning when certificates expire within 30 days, recent deals, achievements and the drill streak |
| Team | `/account/partner/team` | Members and pending invitations. Partner admins can **Invite member** by work email, **Remove** a member and **Cancel** an invitation. Other members see the list only |
| Public profile | `/account/partner/profile` | The listing in the public Find a partner directory. Listing is opt-in. Fields are display name, description, logo URL, countries, languages and services. **Save listing** stores them |
| Agreement | `/account/partner/agreement` | The reseller agreement in English and German, to read, sign and download. The page appears once Rediacc has opened it. Only the owner or an admin of the organization can sign, and nothing stops without a signature |

An administrator approves each listing, and changing any public field sends it back for approval. Only a partner admin can edit.

## Get certified

1. Open **/account/partner/study**. Three tracks (sales, technical and clustering) are sequences of modules.
2. Open a module. Its lesson holds interactive activities, and **Mark complete** unlocks after every activity has been tried.
3. When the modules of a track are done, **Take the exam** becomes the next step.
4. Open **/account/partner/exam/:track** and select **Start exam**. The exam has 20 questions in 30 minutes. **Submit exam** scores it.
5. A score of 10 or more passes and issues a standard certificate. A score of 17 or more issues the Pro certificate. After a miss, the result view recommends modules to revisit.

The daily drill at **/account/partner/drill** is five questions a day with no timer. A wrong answer costs nothing, each answer shows an explanation and the summary shows the current and longest streaks.

## Certificates

The page at **/account/partner/certificates** lists certificates with number, holder, track, dates and status. **Download PDF** saves one, and **Copy verification link** gives a link anyone can open. Renewal dates drive the dashboard warnings.

The public page at **/account/verify** checks a certificate number, and **/account/verify/:certificateNumber** opens the result directly. No sign-in is needed. It shows the holder, track, program, status and dates, or states that the number was not found.

## Sales enablement

The index at **/account/partner/enablement** collects talking points and guides: what Rediacc is, an elevator pitch, core capabilities, a first-meeting guide, objection handling, competitive positioning, a solution selector, product versus services and a pricing explainer. Each topic opens at **/account/partner/enablement/:slug**.

## Join the referral program
<!-- proof: join-steps, join-page, join-sign -->

When the program is open, an organization can become a referral partner at **/account/partner-program/join**. Only an owner or admin of the organization can apply. The page leads through five steps:

1. **Country**: where the business is registered and from which country the work as a partner is mainly done, and the kind of business, self-employed or company. Both countries must be open. The page says when one is not, and nothing is stored then. Some countries ask for a confirmation or a register number. The page shows what applies there, and the answers become part of the agreement.
2. **Company**: name, website, and a VAT number or a registration number.
3. `What you earn`: the fee table, the bonus, the limit and the rules on one page, with the amounts in force.
4. **Rules**: five short questions that can be tried as often as needed.
5. **Agreement**: name, job title and a confirmation of the right to sign. The portal can ask for an identity check first.

The agreement has an English and a German text, and a switch shows one or the other. Both are signed together, and one PDF holds both. The English text counts. Where the German text is better for the partner, the partner may rely on it. Beside the signature is one question that is not part of the agreement: whether the [leaderboard](#leaderboard-and-leaving-it) may show a name. Nothing is chosen in advance, and signing works with Yes and with No.

An application can wait, for example for a review by a person, for a free partner place or for a VAT check. The page names the reason and the next step. A declined application shows what the reviewer wrote and when a new application is possible. After signing, a welcome page shows the personal link and code and offers the signed agreement. A partner whose agreement ended can join again from the home page. The checks run again, and when Rediacc ended the earlier agreement, or its history needs a look, a person decides first.

## Referral home and link
<!-- proof: referral-home, partner-questions, code-entry -->

The page at **/account/partner-program** is the home of a referral partner. It shows the personal link and code with copy buttons, and a ready message that says openly that the sender is paid. A partner says this wherever the link or code is shared, and sends no cold emails and makes no cold calls. Only an owner or admin of the organization sees this page. Fees, notice and payout rules come from the signed agreement version, so new amounts reach a partner only through a new signature. A banner asks for that signature, and signed copies can be downloaded here.

A business counts when it signs up through the link, or enters the code on its subscription page. The code is accepted within the period the portal shows there, counted from the first sign-up of that company, and only before its first payment. A company counts as one customer, even with several accounts, for example with the same owner, business email domain or VAT number. When two partners introduce one company, the earlier introduction counts. The customer sees a notice that names the partner. The list of introductions shows a status and the fee so far, without private details of the customer.

| Status | Meaning |
|---|---|
| Signed up | The customer has an account. Nothing is earned yet |
| Bought | An order exists. The fee follows the payment |
| Paying | The customer pays in parts, and the fee grows with each payment |
| Paid | The customer has paid |
| Not counted | No fee. The row gives the reason, for example that another partner came first |

A paused or ended partner account keeps its list, and the page says what that means for the link.

Some introductions cannot bring a fee, because the partner also has a duty to the customer. Before the first payment the page therefore asks a few questions, for example whether the partner decides about the purchase for a customer or advises it for pay. A yes is no accusation. A person looks at it and talks with the partner. The answers can be given again when something changes. Once a year the page also asks whether most of the business income comes from Rediacc. No fee is lost because of that answer.

## Earnings and statements
<!-- proof: earnings-page, statement-view, own-invoices -->

The page at **/account/partner-program/earnings** shows what is earned, what goes on the next statement, what is carried over and what is paid, with the date of the next statement. There is one statement for each month, and the money comes at the latest on the last day of the next month. Each statement can be viewed or downloaded as a PDF, and a correction is listed with its reason.

Fees are worked out in US dollars and paid in euros. The statement uses the last rate of the European Central Bank before its day. After that, the amount in euros does not change.

For a referral partner, an amount below the smallest payout named on the page is carried over and is not lost. It is paid at least once a year, with the statement for December, or with the next statement when the partner asks for it on the page. A sales agent has no smallest amount.

When a customer gets money back, the fee of a referral partner can be lower. For one customer it is never more than a fixed share of the money that Rediacc keeps. The agreement names this share, and a small refund often changes nothing. The statement shows what was received, given back and kept, and the most the fee can then be. The commission of a sales agent is lower only when the reason for the refund did not lie with Rediacc.

Each statement is also the invoice, unless the partner chooses on the Earnings page to send own invoices. From the next statement on, the partner then sends an invoice as a PDF to contact@rediacc.com and enters its number on the statement page. The payment waits for that number.

**Something is wrong** on a statement sends a short message to a person, until the date shown there, also after the payment. It does not stop the payment of the amount on the statement. Only the part asked about waits for the answer.

**Object to the invoice** is something else, and a wrong amount does not need it. The law lets a partner object to the statement as an invoice. The document then stops being an invoice at once, and the page cannot take this back. The amount is still paid. The partner writes an own invoice and enters its number on the statement page.

## Tax and payout details
<!-- proof: tax-card, tax-save -->

A card on the Earnings page holds the legal name, address and country, a VAT ID or tax number, whether VAT is charged, the account holder, the IBAN and an optional BIC. A payout needs these details to be complete. Saving asks for an identity check. Afterwards only the last four characters of the tax number and IBAN are shown, and a field left empty keeps the stored value. Every change of the bank account or its holder also sends an email to the owners and admins of the organization.

The bank account must be in the partner's own name or in the name of its company. An account in another name is looked at by a person at Rediacc first, and the partner gets an email. The money stays the partner's. The first payment to a new account waits at least two and at most seven days, and Rediacc calls the partner before it goes. This protects the partner's money.

## Calculator
<!-- proof: calculator-page, calculator-top-fee -->

The page at **/account/partner-program/calculator** shows what an order pays. It takes the plan, the number of licenses, monthly or yearly billing and an optional discount. The result gives the price for the first year, the fee and the most that the order can pay. A referral partner also sees the bonus steps. A partner with both roles chooses which one to show. Resellers price their own offers in the offer builder. A signed partner sees the amounts of the signed agreement version. A large order from an introduced customer is sold by Rediacc directly and pays the highest fee, unless a reseller registered that customer first.

## Sales agents
<!-- proof: agent-home, agent-active, agent-claim -->

Sales agents join by invitation. The page at **/account/partner-program/agent** shows the current step:

1. **Apply** with the number of employees and where it can be seen, the way in (a referral partner whose customers have paid, or an established company), the two countries with their questions, the company details, a few questions on experience and references. Agents are companies with at least 3 employees. A smaller business sees the way to the referral program, and nothing is stored. A person reads each application.
2. Take the [interview](#agent-interview).
3. Accept the invitation before the date shown, by reading and signing the contract. Rediacc then signs too, and the PDF can be downloaded. The two languages and the question about the name work as in the [referral program](#join-the-referral-program).

An active agent finds a card with a personal link and code, earnings, links to the statements and the calculator, the customers, the material to read before talking to customers and the contract. Signed copies can be downloaded. Once a year a short declaration confirms that the work is still independent. A new version of the contract is shown for reading and signing.

Sometimes a customer comes through the work of an agent, but without the link or code, or others took part too. The agent can report this customer on the same page, also after the contract has ended. It asks for the name, the email address of the account, the day of the first contact and what the agent did. The agent tells the contact at the customer before sending the report. A person decides and gives the reason. When another partner has the customer, the agent can get a share.

## Agent interview
<!-- proof: interview-page, interview-delete -->

The page at **/account/partner-program/interview** is for an invited candidate, and the agent page links to it. A welcome page explains what happens, and a consent text comes before any question. The answers can be spoken or written. Both ways use the same questions and count the same.

In the talk, an AI speaks with the candidate, not a person. A microphone test comes first, and the talk can be stopped at any time and continued in writing. A written draft is saved while it is typed, and sent answers cannot be changed.

A person reads the answers and decides. There is no score. The answers are kept as text until the date shown on the page, and the sound is not kept. The same page downloads or deletes them. If the application is not yet decided, it goes back to a person, who can invite the candidate to a new interview. After a talk, the candidate can read the written text and say what is wrong in it, until the decision.

## Giving notice
<!-- proof: notice-card, close-blockers, close-account -->

Either side can end a signed agreement. An owner or admin gives notice in the portal with **Give notice**, on the referral home or the agent page. The portal shows the end date first and can ask for an identity check. Notice by letter or email counts too, and a person at Rediacc records it. Until the end date everything goes on as before. The notice period and the rules for the time after the end are in the agreement, which stays available as a PDF. A sales agent who gives notice may lose a payment at the end of the contract, so that section is worth reading first.

After the end, link and code count no new customers, the list of introductions stays visible and earned fees stay. Coming back is possible later, and sometimes a person decides first.

An account cannot be closed while it holds an agreement, is owed money or can still earn a fee from an introduced customer. After the end of a referral agreement, the owner can wait for those fees, or give them up and close the account at once. Giving them up cannot be undone. The commission of a sales agent cannot be given up, so that account stays open until no more commission can come.

## Leaderboard and leaving it
<!-- proof: leaderboard-page, leaderboard-view -->

The page at **/account/partner-program/leaderboard** shows personal progress and badges. When enough partners take part, it adds a comparison, then shared milestones, and later the first ten partners, each with a range of customers. A name shows only if the partner said yes. All others show as "Partner". This list starts only after advance notice with a preview. The page never shows money or who the customers are.

The question about the name comes at signing. The partner chooses the name to show, and it can differ from the business name. The answer can be changed on this page at any time with one click, and it changes nothing about the agreement or the pay. A person at Rediacc can take a name back, for example when it belongs to another business. The page then shows the reason, and the partner can choose another name.

**Leave the leaderboard** removes a partner from what others see, at once and at any time. The contract and the fees stay the same, and **Come back** joins again.

## Partner chat
<!-- proof: partner-chat -->

On the page at **/account/partner-program/chat**, an AI answers questions about the product and the partner program from the public documentation and the sales guides, with links to its sources. It can be wrong, so the linked pages are worth checking. Questions work best in English. Customer names and secrets do not belong in the chat, and the page states how the text is handled. The chat is for active partners.

## Refer and earn
<!-- proof: refer-page -->

The page at **/account/refer** is for business customers. An active partner shares the partner link instead. It is described in [Subscription & Licensing](/en/docs/subscription-licensing#refer-and-earn).

## Related

- [Partner customers, deals and offers](/en/docs/partner-portal-customers)
- [Partner administration](/en/docs/admin-portal-partners)
- [Subscription & Licensing](/en/docs/subscription-licensing)
