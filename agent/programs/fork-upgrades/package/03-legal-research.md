# 03: Legal research for the standing approval (unattended, rehearsed image upgrades)

Date: 2026-12-07. This is product-planning research, not legal advice. Every point marked "lawyer" below needs qualified counsel before anyone relies on it.

## 0. Short answer

- **No statute requires a lawyer to sign off before a customer can enable a customer-configured, scheduled update feature.** None of the CRA, PLD, AI Act, GDPR, NIS2, DORA, the Estonian Law of Obligations Act (LOA), the BGB or the UCC makes prior legal review a condition. The LG2 gate (three-country review before any unattended mode) is Rediacc's own policy choice. It was designed for the AI unattended window, where an AI acts at run time and a decryption key (CEK) stays in memory for 8-24 h.
- **The standing approval is a different risk class.** No AI runs at apply time. A signed, scoped rule is executed deterministically after rehearsal, with rollback, inside a window the customer picked. That matches what AWS Patch Manager, Azure Update Manager, GKE maintenance windows, Renovate automerge and Ubuntu unattended-upgrades do. None of them asks for special consent beyond configuration plus the general terms.
- **The real legal exposure is the Terms, not this feature.** Since the cap was removed (Terms version 2026-12-03, effective 2027-01-02), section 19 relies on a blanket exclusion of indirect damages and "loss of data" with no ceiling behind it. For a product whose purpose is backup, forks and rollback, that exclusion is the part most likely to be struck down: LOA § 42(1) and § 44 in B2B, BGB § 307 for German parties. If it falls, liability is unlimited. A reasonable cap is the one question that most needs a lawyer.
- **Recommendation: Option D**, a customer-controlled maintenance policy for paid business organizations. Detail is in §3. Decouple it from the LG2 three-country gate. Ship it as early access under a short signed early-access addendum. Run a narrow, time-boxed counsel review in parallel covering (1) a reinstated B2B cap, (2) the feature acknowledgment text and (3) a DORA/NIS2 addendum. Move to general availability after that review.

## 1. Internal context read

- `/home/developer/console/agent/plans/PLAN-ai-security-fixes-mobile.md`:
  - Design C covers the unattended window and the machine key.
  - Design E covers the danger checkbox, `consent_records`, and `consent_texts` with `reviewed_ee/de/us` marks.
  - Design E5 is the cap removal.
  - LG1 has landed. LG2 is open: an operator-only step for lawyers.
  - Design E1 says no text may name a country, a legal requirement or an amount.
  - Data-loss steps are never pre-approved (`AI_HOLD_DATA_LOSS`). The standing approval should inherit that rule.
- `/home/developer/console/packages/www/src/i18n/translations/en.json`, `pages.termsOfService.sections`:
  - § 18 is the AS IS disclaimer. It disclaims that "ANY DATA WILL BE PRESERVED OR CAN BE RESTORED". There is a consumer carve-out.
  - § 19 excludes indirect, consequential and punitive damages and "LOSS OF ... DATA", with carve-outs for death or injury, fraud, intent or gross negligence, and non-excludable liability. **It has no total cap.**
  - § 10 makes "beta/preview" No-Charge Services AS IS.
  - § 12 makes the customer responsible for "every script, CI pipeline, AI agent and other automation".
  - § 20.1 is the customer indemnity for "automation run with your credentials or on your Machines".
  - § 25 sets Estonian law and the Harju County Court, with a consumer carve-out.
  - § 26 is US arbitration.
  - The DPA (`pages.dataProcessingAgreement`, § 13) makes DPA liability subject to the Terms' limitations. With no cap in the Terms, the DPA has no cap either.
- `.ci/config/legal-documents.json` lists Terms versions 2026-12-01 (effective 2026-12-31) and 2026-12-03 (effective 2027-01-02), both material.

## 2. Law by law

### 2.1 EU Cyber Resilience Act, Regulation (EU) 2024/2847

Source: [EUR-Lex ELI](https://eur-lex.europa.eu/eli/reg/2024/2847/oj/eng). Annex I text was checked against the reproduction at [springlex](https://www.springlex.eu/en/packages/cra/cra-regulation/annex-1/).

- **Relevance: high for Rediacc's own software, low for customer images.**
- **Is Rediacc a manufacturer?** Yes, for the software it places on the EU market in the course of a commercial activity: the CLI, renet and the on-prem install. That software is a "product with digital elements". Under Art. 3(2), the cloud console is likely "remote data processing" belonging to that product if the product cannot perform a function without it. The Commission's CRA guidance explains how the definition applies ([C/2026/6013 on EUR-Lex](https://eur-lex.europa.eu/eli/C/2026/6013)). A pure standalone SaaS is generally out of scope.
- **Annex I Part I (2)(c):** security updates must be possible "including, where applicable, through automatic security updates ... enabled as a default setting, with a clear and easy-to-use opt-out mechanism, through the notification of available updates to users, and the option to temporarily postpone them".
- **Annex I Part II:**
  - (2) remediate without delay, and ship security updates separately from feature updates where feasible.
  - (7) distribute updates securely, "where applicable for security updates, in an automatic manner".
  - (8) disseminate without delay and free of charge, with advisory messages.
- **Customer images.** Third-party images are not Rediacc's product, so the CRA puts no duty on Rediacc to update a customer's workloads. Their manufacturers, or the customer as operator, own that. Rediacc's CRA duties attach to (a) its own components and (b) the integrity of the update mechanism it ships: Annex I Part I (2)(d), (f) and (k), meaning access control, integrity and limiting attack surfaces. The signed rule, image-digest pinning and machine-sealed secrets are evidence for these. The "default on with opt-out" rule therefore does not apply to the standing approval for customer images. Off by default is lawful. Under Art. 13(5) Rediacc must exercise due diligence on third-party components it integrates into its own product.
- **Where the CRA does push for automatic updates: Rediacc's own agent.** The "where applicable" qualifier gives B2B server software room, since professional environments run their own change control. A standing-approval mechanism that also covers Rediacc's own agent updates would be a good way to meet Part I (2)(c) by December 2027.
- **Dates (Art. 71):**
  - Art. 14 reporting (actively exploited vulnerabilities and severe incidents, sent to the CSIRT/ENISA platform) **has applied since 11 Sept 2026, so it applies now.**
  - Full application is 11 Dec 2027.
- **Lawyer:** whether the console is RDP for this product, and whether "where applicable" lets Rediacc ship its own agent updates as opt-in for business users. Settled by text: the Annex I wording and the dates.

### 2.2 New Product Liability Directive, (EU) 2024/2853

Sources: [EUR-Lex ELI](https://eur-lex.europa.eu/eli/dir/2024/2853/oj/eng), [EP legislative train](https://www.europarl.europa.eu/legislative-train/theme-a-europe-fit-for-the-digital-age/file-new-product-liability-directive).

- **Relevance: moderate for consumers and homelab users, low for B2B data.**
- Software is a "product" and Rediacc is its manufacturer.
- **Who can claim, and for what:** compensation goes to natural persons. Damage covers death or injury, property damage, and destruction or corruption of data "not used for professional purposes" (Art. 6(1)(c)). Property used exclusively for professional purposes is excluded. **A business customer's business data is outside the PLD.** Contract law governs it instead.
- **Defectiveness factors (Art. 7(2)):** these include cybersecurity requirements (Art. 7(2)(f)) and the product staying within the manufacturer's control after placing on the market, for example through updates.
- **Exemption carve-out (Art. 11(2)):** the "defect did not exist when placed on the market" defence is lost where the defect stems from software, including updates or upgrades, or from a lack of security updates needed to maintain safety, when these are within the manufacturer's control. Commentary: [euailaw summary](https://euailaw.com/product-liability-directive/article/11-exemption-from-liability/). The Directive imposes no duty to update. Customer images are not within Rediacc's control. Rediacc's own update and rollback mechanism is.
- **No contractual limitation (Art. 15):** liability towards the injured person cannot be limited or excluded by contract or national law. No consent text changes this, so do not draft one that implies otherwise.
- **Dates:** transposition by 9 Dec 2026. The Directive applies to products placed on the market after that date, which is two days from now, so every new Rediacc release after it is covered.
- **Lawyer:** the Estonian and German transposition texts and their status. Settled by text: Art. 15 and the data-damage scope.

### 2.3 EU AI Act, (EU) 2024/1689

Sources: [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng), [AI Act Service Desk Art. 50](https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-50).

- **Relevance: low.**
- **High-risk (Annex III point 2):** this covers AI used as a safety component in the management and operation of critical digital infrastructure. Rediacc's AI is not intended as such a component, and at apply time no AI runs. Even if a customer is a critical digital infrastructure operator, Art. 6(3) takes a system out of high-risk where it performs "a narrow procedural task" or "a preparatory task to an assessment" (Art. 6(3)(a) and (d)). Here the AI prepares and rehearses, and a human admin signs the rule.
- **If Rediacc ever markets the feature for critical infrastructure,** it should document the Art. 6(3) assessment (Art. 6(4)).
- **Timing:** the Digital Omnibus on AI, published July 2026, moved Annex III obligations to 2 Dec 2027 ([EPRS briefing](https://www.europarl.europa.eu/RegData/etudes/BRIE/2026/782651/EPRS_BRI%282026%29782651_EN.pdf)).
- **Transparency (Art. 50(1)):** people interacting with an AI system must be told so. The existing "Rediacc uses AI and can make mistakes." line and AI labelling in the chat cover this. The standing approval record should state that the change was AI-prepared and human-approved.
- Rediacc is a downstream provider or deployer of general-purpose AI models, not a GPAI provider.
- Settled by text. A lawyer is needed only for a critical-infrastructure marketing claim.

### 2.4 GDPR, (EU) 2016/679

Source: [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng).

- **Relevance: moderate. It helps the design.**
- Where Rediacc processes personal data for a customer, mainly through the console, it is a processor under Art. 28. **The signed standing approval is a "documented instruction" from the controller (Art. 28(3)(a)).** It is the cleanest GDPR framing for unattended changes.
- **Art. 32:** security, plus availability and resilience (1)(b), the ability to restore (1)(c), and regular testing (1)(d). Rehearsal and lossless rollback directly support Art. 32. Sealing secrets to the machine per job supports confidentiality.
- **Art. 33(2):** a failed upgrade that makes personal data unavailable, or corrupts it, can be a personal data breach (an availability breach). The processor must tell the controller without undue delay. Audit events and alerts must therefore reach the customer quickly.
- **Art. 22 does not apply.** It covers decisions about data subjects that produce legal or similarly significant effects. An image upgrade decides nothing about a person.
- Settled by text.

### 2.5 NIS2, (EU) 2022/2555, and Implementing Regulation (EU) 2024/2690

Sources: [NIS2 on EUR-Lex](https://eur-lex.europa.eu/eli/dir/2022/2555/oj/eng), [CIR 2024/2690](https://eur-lex.europa.eu/eli/reg_impl/2024/2690/oj/eng).

- **Relevance: commercial upside.**
- Customers that are essential or important entities must manage supply-chain security (Art. 21(2)(d)) and "acquisition, development and maintenance, including vulnerability handling" (Art. 21(2)(e)).
- For digital infrastructure and digital providers, the CIR Annex sets out section 6.4 change management, repairs and maintenance, and section 6.6 security patch management.
- **What makes the standing approval valuable to these customers:** a documented, pre-approved change scope; a maintenance window; a test result (the rehearsal); rollback; and an audit log.
- **Rediacc itself** is likely below the NIS2 size threshold. Art. 2(1) applies to medium-sized enterprises and larger, with exceptions. Lawyer: whether Rediacc is a "managed service provider" or "cloud computing service" if it grows.

### 2.6 DORA, (EU) 2022/2554

Source: [EUR-Lex](https://eur-lex.europa.eu/eli/reg/2022/2554/oj/eng).

- **Relevance: commercial upside, plus contract work for financial customers.**
- Financial entities need "documented policies, procedures and controls for ICT change management" (Art. 9(4)(e)).
- Rediacc is an "ICT third-party service provider" (Art. 3(19)). Its contracts with financial entities must contain the Art. 30(2) minimum terms: service description, locations, data protection, availability, incident assistance, cooperation with authorities, and termination. Where Rediacc supports critical or important functions, Art. 30(3) adds SLAs, notice and reporting, business contingency, testing participation, audit rights and exit.
- A DORA addendum is a standard enterprise sales artefact. The standing approval's audit trail is evidence for the customer's Art. 9 duties.
- Lawyer: draft the addendum once and reuse it.

### 2.7 Contract law and liability limits

**Estonia, Law of Obligations Act** ([Riigi Teataja, English](https://www.riigiteataja.ee/public-api/api/v1/en/akt/510092026001/blob-html)). This governs B2B contracts under Terms § 25.

- **§ 106(2):** agreements that preclude or restrict liability for intentional non-performance are void. So are agreements that allow performance "materially different from that which could be reasonably expected", or that "unreasonably exclude or restrict liability in some other manner".
- **§ 42(1):** a standard term is void if it causes unfair harm. Unfair harm is presumed if the term restricts rights arising from the nature of the contract so that achieving the contract's purpose is questionable.
- **§ 42(3)1):** in consumer contracts, excluding or restricting liability for death or health damage, or for intent or gross negligence, is unfair.
- **§ 44:** in B2B contracts, the § 42(3) terms are presumed unfair.
- **Consequence:** Rediacc's § 19 already carves out intent and gross negligence. The weak point is the blanket "loss of data" exclusion in a backup and rollback product. It can be read as hollowing out the contract's purpose (§ 42(1)) or as unreasonable (§ 106(2)). **With no cap, a struck-down exclusion leaves unlimited liability.**

**Germany, BGB §§ 305-310** ([official English translation](https://www.gesetze-im-internet.de/englisch_bgb/englisch_bgb.html)).

- **§ 309 No. 7:** excluding or limiting liability for (a) injury to life, limb or health caused by negligence, or (b) other damage caused by gross negligence is ineffective in standard terms.
- **§ 310(1):** § 309 does not apply directly to traders, but § 307(1)-(2) applies "insofar as this leads to the ineffectiveness" of the clauses listed in § 309, taking business customs into account.
- **§ 307(2) No. 2:** a term must not limit essential rights or duties so far that the contract's purpose is jeopardised. German case law calls these "cardinal obligations" (Kardinalpflichten). In German practice, a B2B cap limited to typical, foreseeable damage for simple negligence is the usual way to stay effective.
- **§ 276(3):** liability for intent cannot be excluded in advance.
- **When German law applies:** Terms § 25 chooses Estonian law. **German AGB control therefore matters mainly for German consumers,** under Rome I Art. 6(2) mandatory protections ([Rome I on EUR-Lex](https://eur-lex.europa.eu/eli/reg/2008/593/oj/eng)), and for any future German entity (the plan's 2026-12-01 note). For B2B customers in Germany, the Estonian LOA is the operative test. Lawyer: confirm this.

**United States.**

- **UCC § 2-316** ([Cornell LII](https://www.law.cornell.edu/ucc/2/2-316)): a merchantability disclaimer must mention merchantability and, in writing, be conspicuous. Terms § 18 does both, in capitals.
- **UCC § 2-719** ([LII](https://www.law.cornell.edu/ucc/2/2-719)): a limited remedy that "fail[s] of its essential purpose" falls away. Excluding consequential damages is allowed unless unconscionable.
- Whether Article 2 applies to SaaS or licensed software at all varies by state, which is a question for a lawyer.
- **Clickwrap:** *Berman v. Freedom Financial Network*, 30 F.4th 849 (9th Cir. 2022) ([opinion](https://www.govinfo.gov/content/pkg/USCOURTS-ca9-20-16900/pdf/USCOURTS-ca9-20-16900-0.pdf)) requires (1) reasonably conspicuous notice and (2) an act that unambiguously shows assent, with the user told explicitly that the act means agreement. The recorded checkbox-and-version design meets this if the text is shown next to the box and a link is not the only notice.
- **No cap in the US means full exposure to direct damages,** which can be large for downtime. The § 26 arbitration clause limits class exposure but not the size of any one claim.

**Flag: no cap at all.**

- It removes the usual fallback when an exclusion clause is struck down.
- It makes insurance (tech E&O/cyber) harder to price, since insurers ask about contractual caps.
- Enterprise and DORA customers usually expect to negotiate a cap anyway.
- It conflicts with the market norm: AWS, Azure, Google Cloud and GitHub all cap liability.

A reasonable cap does not weaken the carve-outs the law forces (intent, gross negligence, personal injury, PLD). The pre-existing 12-months-of-fees cap is a common anchor. A floor, or a higher "super-cap" for data-protection breaches, is common in enterprise deals. This needs a lawyer and an operator decision. The operator's ruling of 2026-12-01T14:40Z ("no amounts in text") would have to be revisited.

**Do not promise "lossless".** In Terms, docs or marketing, a statement like "lossless automatic rollback" can become an express warranty (UCC § 2-313) or a "reasonably expected" performance standard (LOA § 106(2)). It also contradicts Terms § 18(C). Describe the mechanism instead. Example: "returns the repo to the pre-upgrade snapshot; writes made after the snapshot are kept in a fork for review". Then make sure that is what actually happens.

### 2.8 Industry practice

| Product | Consent model | Legal cover |
|---|---|---|
| [AWS Systems Manager Patch Manager](https://docs.aws.amazon.com/systems-manager/latest/userguide/sysman-patch-scheduletasks.html) | Customer creates patch baselines, auto-approval delays and maintenance windows | AWS Customer Agreement (AS IS, capped) and shared-responsibility model. No feature-specific consent. |
| [Azure Update Manager](https://learn.microsoft.com/azure/update-manager/scheduled-patching) | Customer-managed schedules (maintenance configurations) | Microsoft product terms. No extra consent. |
| [GKE auto-upgrade](https://docs.cloud.google.com/kubernetes-engine/docs/concepts/maintenance-windows-and-exclusions) | On by default in release channels. Customer sets windows and exclusions. Google "reserves the right to override maintenance policies for critical security vulnerabilities" | Google Cloud terms. No extra consent. |
| [Dependabot auto-merge](https://docs.github.com/en/code-security/tutorials/secure-your-dependencies/automate-dependabot-with-actions) | Customer writes the workflow. Merge only after required checks pass | GitHub ToS. No extra consent. |
| [Renovate automerge](https://docs.renovatebot.com/configuration-options/#automerge) | Off by default. Customer config file opts in | OSS licence (AS IS) / Mend terms |
| [Ubuntu unattended-upgrades](https://documentation.ubuntu.com/server/how-to/software/automatic-updates) | **On by default** for security updates from the archive | OSS licences. No consent at all. |
| Watchtower | Customer runs the container. Repo [archived 2025-12-17](https://github.com/containrrr/watchtower) | Apache-2.0 AS IS |

**Pattern:** explicit customer configuration counts as consent, and the general terms (AS IS plus a cap) carry the liability allocation. No vendor uses a separate "danger" waiver for scheduled updates. GKE shows that a vendor can even override windows for critical security fixes. Rediacc should not copy that override: it updates customer images, not its own platform.

## 3. Options scored

Scores run from 1 to 5. Legal risk 5 means the lowest risk.

| Option | Revenue | Legal risk | Time to market | Trust | Notes |
|---|---|---|---|---|---|
| **A.** Off by default, own consent, lawyers now, nothing unattended before their answer | 2 | 4 | 1 | 4 | Safe, but the three-country review is open-ended (LG2 is still open) and covers a mostly irrelevant jurisdiction for B2B. It does not fix the cap problem unless the lawyers are asked to. Revenue waits. |
| **B.** As A, but ship if the lawyers call it scheduled maintenance, and ship anyway for repos with no secrets | 3 | 3 | 3 | 3 | The secrets split is the wrong axis. Liability follows downtime and data loss, not whether secrets exist. "Ship regardless" makes the gate look decorative, which hurts credibility if something goes wrong. |
| **C.** Treat it as a schedule under the general Terms, no review | 4 | 2 | 5 | 2 | Matches industry practice for the feature itself. But it combines with an uncapped Terms whose data-loss exclusion is vulnerable, and it contradicts Rediacc's own written rule (lawyer review before unattended modes), which a claimant could use. Consumers/free users get PLD exposure. |
| **D (recommended).** Customer-controlled maintenance policy for paid business orgs: early access under a signed addendum, narrow parallel counsel review, cap reinstated, GA after review | 5 | 4 | 4 | 5 | See below. |

**D in detail:**

1. Off by default. An org admin creates the policy explicitly (scope, image rule, minimum age, window, maximum downtime). Every run shows a preview and the next planned run. Notify before the window, with a one-click postpone or cancel, mirroring CRA Annex I (2)(c).
2. Available only to paid business organizations, with a "used for business purposes" representation. This keeps PLD data damage (Art. 6(1)(c)) and consumer mandatory law largely out. Free and personal tiers get the feature only in assisted mode, where a person clicks.
3. Data-loss steps are never covered (inherit `AI_HOLD_DATA_LOSS`). Rehearsal must pass. Rollback is automatic. Post-rollback writes are preserved.
4. A short **feature acknowledgment**, not a danger waiver, recorded through the existing `consent_records` (new kind `standing-approval`) with version and hash.
5. **Early-access addendum** signed by the org, not just clicked. It names the feature as early access, gives the customer a right to stop at any time, and can carry a negotiated cap. A term the customer could actually influence is not a standard term (LOA § 35(1); BGB § 305(1) third sentence), but LOA § 35(2) presumes that standard terms were not negotiated, so the negotiation has to be real and documented. Whether the negotiation is real is a question for a lawyer.
6. **Narrow counsel review, in parallel:**
   - Estonian counsel first (governing law).
   - US counsel on the cap, conspicuousness and the "lossless" wording.
   - German counsel only for consumer reach and the future German entity.
   - GA after it, or after a fixed time box, whichever the operator prefers.
7. Reinstate a B2B cap in the next Terms version, with the mandatory carve-outs.

**Why D wins:**
- It sells to NIS2 and DORA buyers on the enterprise tier: an audit trail, documented change management, patch SLAs.
- It ships within weeks rather than waiting on three-country review.
- It puts the legal effort where the exposure actually is: the cap, the data-loss exclusion and the marketing wording.

## 4. Artefacts for option D

**Consent / acknowledgment text elements**
1. What it does: "On the schedule you set, this machine applies updates that match this rule without anyone present."
2. Scope summary generated from the rule: repos, image rule, version line, minimum age, window, maximum downtime.
3. Plain risks: a service may stop or behave differently, rollback may not undo every effect outside the repo (external APIs, emails sent, schema migrations), and a matching update may still be faulty.
4. Safeguards: rehearsal, automatic rollback to the pre-upgrade snapshot, data-loss steps always asked, and alerts.
5. That the AI prepared and rehearsed the change, and that no AI runs at apply time.
6. Control: pause, edit or revoke at any time, and postpone a single run.
7. "The Rediacc Terms apply," with a link next to the box. The box starts unticked and is recorded with user, org, time, text version and hash.

Keep Design E1: no country, no legal promise, no amount in this text.

**Terms clauses (next material version)**
- A definition of "Maintenance Policy" and a statement that it is customer-configured automation under § 12. Extend § 20.1(c) explicitly to it.
- A B2B liability cap, with carve-outs for intent, gross negligence, personal injury, liability under product-liability law, and anything non-excludable.
- Narrow § 19's "loss of data" exclusion for business customers into a cap-limited regime rather than a blanket exclusion.
- Early-access wording that distinguishes paid early access from § 10 No-Charge Services.
- An express statement that customer images and their publishers are third parties (§ 16).

**DPA clauses**
- A standing approval is a documented instruction under Art. 28(3)(a). Its record (scope, signer, time) is retained for the life of the org plus the retention period.
- Breach notice under Art. 33(2) covers availability incidents caused by an unattended run.
- Art. 32 measures listed: rehearsal, rollback, per-job secret sealing, signed rules.
- § 13 liability points to the reinstated cap. Data-protection breaches can get a separate super-cap if commercially chosen.

**Enterprise addenda**
- DORA Art. 30(2)/(3) addendum: description, locations, incident assistance, audit, exit.
- NIS2 supply-chain annex mapping the feature to CIR 2024/2690 sections 6.4 and 6.6.

**Docs**
- An "Unattended maintenance policies" page covering: what runs, what never runs (data-loss steps), how rehearsal and rollback work and their limits, how to pause or revoke, the audit-log format, and how this helps customers' change-management duties. Write it without stating what the law requires.
- Replace "lossless" with a description of the mechanism.

**Audit evidence (per run, exportable)**
- Policy version, signer and hash; image digest before and after; rehearsal result and logs; window start and end; health checks.
- Rollback decision and result; downtime measured against the policy's maximum.
- Notifications sent; postpone or cancel events; consent record id.
- An append-only log, exportable as CSV/JSON for auditors.

**Rediacc's own CRA file:** vulnerability handling and Art. 14 reporting runbook (already in force), SBOM, a secure-update description, and the support period.

## 5. Which questions need a lawyer

| Needs a lawyer | Settled by the law's text |
|---|---|
| Cap amount and structure that survives LOA §§ 42/44/106 and US state law | PLD liability cannot be limited by contract towards injured persons (Art. 15) |
| Whether § 19's data-loss exclusion survives for a backup product (it likely needs narrowing) | PLD data damage covers only non-professional data (Art. 6(1)(c)); applies to products placed after 9 Dec 2026 |
| Whether an early-access addendum counts as individually negotiated | Intent can never be excluded (LOA § 106(2), BGB § 276(3)); B2B presumption under LOA § 44; BGB § 309 No. 7 reaches B2B via § 310(1)/§ 307 |
| Rome I reach of German law for German B2B vs consumer customers | GDPR Art. 22 does not apply; Art. 28(3)(a) documented instructions; Art. 33(2) processor notice |
| Whether UCC Art. 2 applies to the on-prem licence, and the "lossless" wording as a warranty | CRA Art. 14 reporting from 11 Sept 2026; full application 11 Dec 2027; Annex I (2)(c) wording |
| Whether the console is CRA remote data processing, and the "where applicable" scope for Rediacc's own agent updates | AI Act: no AI at apply time, and Art. 6(3)(d) preparatory task; Annex III moved to 2 Dec 2027; Art. 50(1) disclosure |
| DORA/NIS2 addendum wording; Rediacc's own NIS2 status if it grows | DORA Art. 9(4)(e) and Art. 30 contents; NIS2 Art. 21(2)(d)-(e) |
| Whether LG2's three-country gate can be narrowed to "Estonian first" for this feature | (Policy, not law: LG2 is Rediacc's own rule) |
