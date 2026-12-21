# PLAN: the pricing page sorts plans by who is buying, shows both prices on every paid card, and a monthly subscriber can switch to yearly in the portal

Status: approved -- operator decisions of 2026-12-21 after a Fable UX review for revenue, relayed by the landing-page-video-pipeline session (cyber), which works this plan in lease d778be9d-1776; the lead (d778be9d) filed it on that relay and holds no ASKED minute of its own
Depends-On: no-dep -- builds on the shipped pricing model (PLAN-pricing-plan-model.md, moved) and the billing upgrade path (PLAN-pricing-billing-upgrade.md, all boxes ticked); the open live box PLAN-pricing-public-calculator.md PC-L1 runs after this plan's www phase, since it reads the same page
Priority: P1 -- the pricing page is the revenue page; the monthly/annual toggle hides team plans and yearly savings behind one switch
Concurrency: parallel -- rides lease d778be9d-1776 beside the hero, dev-video and video-start work; phase 1 (www) and phase 2 (account) touch disjoint files
Owns: agent/plans/PLAN-pricing-audience-tabs.md, packages/www/src/pages/[lang]/pricing.astro, packages/www/src/components/pricing/**, packages/www/src/components/BillingToggle.astro, packages/www/src/pages/[lang]/disaster-recovery.astro, packages/www/src/scripts/anchor-links.ts, packages/www/src/components/pricing-plans.ts, packages/www/src/styles/pricing-page.css, packages/www/src/config/solution-templates/**, packages/www/src/components/solution-pages/**, scripts/gates/check-pricing-consistency.ts, packages/www/src/i18n/translations/*.json, packages/www/src/i18n/translations/.translation-hashes.json, packages/www/src/i18n/translations/.naturalized-hashes.json, packages/www/src/i18n/client/**, private/account/src/services/upgrade.service.ts, private/account/src/routes/billing.ts, private/account/src/services/invoice.service.ts, private/account/web/src/pages/Subscription.tsx, private/account/web/src/locales/**, private/account/src/**/__tests__/**, private/account/web/src/**/__tests__/**
Live-Proof: bench -- the www surface and the account Worker; the tabs, links and the monthly-to-yearly switch are checked on the bench-deployed site and portal (boxes PT-L1, PT-L2)
Owner: d778be9d
Updated: 2026-12-21
First-Seen: 2026-12-21

## Context

The pricing page leads with a Monthly/Annual toggle. The operator's decisions of 2026-12-21 replace it with audience tabs, put both prices on every paid card, point team, sector and persona pages at the team tab, and let a monthly Professional or Business subscriber move to yearly in the portal.

## Rulings

- R1 Audience tabs replace the Monthly/Annual toggle. "For you" (default): No account, Free account, Professional with "Free if you qualify" and Apply. "For teams and companies": Professional with a small free-if-qualify line, Business highlighted "Best for growing teams", Enterprise "Build your quote" leading to "Get a partner offer" (partner first, no Enterprise price, no partner discounts shown). The page's closing CTA keeps "Talk to sales". <!-- style-ok -->
- R2 Tab sub-lines: "Free plans and Professional, 1 user to 25", and a teams sub-line naming SSO and machines. No "yearly invoices" claim: the true wording is "invoiced yearly in advance"; no yearly renewal invoices are added.
- R3 Nudges: "Buying for a company? ... See team plans" under the individual plans; "More than 25 users or 5 machines? See Business" in the Professional card; "Working alone or just looking? See the free plans" on the teams tab. A hero line per tab.
- R4 Both prices in each paid card, e.g. "$53/mo, or $550/yr (save 13%)"; the comparison table is filtered per tab.
- R5 Tabs are a role=tablist with #you and #teams hashes and a remembered choice; both panels are in the HTML, so a page without JavaScript shows both. Mobile: a sticky switch; the teams order is Business, Professional, Enterprise. <!-- style-ok -->
- R6 Team, sector and persona pages link to /pricing#teams.
- R7 A customer (the organization owner only) switches an active MONTHLY Professional or Business subscription to YEARLY in the portal: an invoice for the year with a credit for the unused part of the current month, in the same invoice series with the same seller details; the period becomes 12 months from the switch. Yearly to monthly stays a support request. UPGRADE_NO_CHANGE no longer refuses a monthly-to-annual term change.

## Boxes

### Phase 1: the pricing page and its links (www)

Wire: none -- the page ships in the site build; no flag switches it on

- [ ] PT1 [writer] Audience tabs (R1, R2, R3, R5): the tablist with #you and #teams, the remembered choice, both panels in the HTML, the per-tab hero line, sub-lines and nudges, the sticky mobile switch and the teams order; BillingToggle.astro retired from the page. Files: pricing.astro, PricingPlanTable.astro, PlanCell.astro, pricing-page.css, pricing-plans.ts, the en.json keys. Accept: the pricing vitest files and `npm run check:ci-source-rules` with no finding in these files, rc 0; a test that both panels render without JavaScript and that #teams selects the teams tab. <!-- style-ok -->
- [ ] PT2 [writer] Both prices on every paid card and the per-tab comparison table (R4): "$53/mo, or $550/yr (save 13%)" from the plan model, never hard-coded; the table filtered by tab. Files: plan-table.ts and its split modules, PlanCell.astro. Accept: plan-table tests and pricing-numeric-parity.test.ts rc 0, with the yearly saving computed from the model.
- [ ] PT3 [writer] Dependants of the old toggle: PricingVatToggle reads the tab instead of the toggle, and its "or $X/yr" notes move to catalog keys; disaster-recovery.astro's BillingToggle and its stale "Save 15%" comment; the pay-less "See yearly prices" card and the ?billing=annual handling in anchor-links.ts; the price calculator defaults to 1 year instead of monthly; free-professional-apply.ts and tests; check-pricing-consistency.ts updated for the tabs and the 13% saving. Accept: free-professional-apply.test.ts, pricing-numeric-parity.test.ts, `npx tsx scripts/gates/check-pricing-consistency.ts` and the www vitest suite rc 0.
- [ ] PT4 [writer] Links (R6): team, sector and persona pages link to /pricing#teams. Files: the solution-template configs and solution-page components that hold the pricing links. Accept: a test or gate run listing every pricing link on those pages pointing at #teams, rc 0.
- [ ] PT5 [writer] The 12 locales for every new or changed key of PT1 to PT4, naturalized per docs/i18n/CONVENTIONS.md (one i18n owner). Accept: check:ci-i18n-completeness, check:ci-i18n-hashes, check:ci-i18n-naturalization and check:ci-i18n-locale-only rc 0.
- [ ] PT-L1 [live] bench: the deployed pricing page shows the "For you" tab by default, #teams opens the teams tab, both prices on each paid card, the nudges and partner path work, and a page with JavaScript off shows both panels; a sector page's pricing link lands on #teams. Accept: the checks recorded here with the bench deploy and their dates. <!-- style-ok -->

### Phase 2: monthly to yearly in the portal (account)

Wire: none -- the switch is live on the account Worker deploy; no flag switches it on

- [ ] PT6 [writer] The monthly-to-yearly switch (R7) in upgrade.service.ts and the billing route: owner only; an invoice for the year with a credit for the unused part of the current month, same invoice series and seller details; the period becomes 12 months from the switch; UPGRADE_NO_CHANGE no longer refuses a monthly-to-annual term change; yearly to monthly stays refused with a support message. Accept: account api tests for the owner-only rule, the credit amount at three points in the month, the invoice series and seller fields, the new 12-month period, and the refused yearly-to-monthly case, rc 0; `npm run ci -- --only check:ci-account-server` rc 0.
- [ ] PT7 [writer] The portal control in Subscription.tsx (owner only), showing the yearly price, the credit and the new period before confirming; 12 portal locales. Accept: the Subscription page tests rc 0 and the account web i18n checks rc 0.
- [ ] PT-L2 [live] bench: an owner of a test organization on a monthly Professional subscription switches to yearly; the invoice shows the year, the credit and the same series; a non-owner cannot see or use the switch; yearly to monthly shows the support path. Accept: the run recorded here with the bench deploy and the invoice number.
