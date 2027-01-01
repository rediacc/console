# PLAN: Stripe removal -- delete the dormant Stripe checkout, plan-change and webhook code that BILLING_STRIPE keeps off
Status: active -- removal is the executed DEFAULT of #c3383490 (2026-11-23, operator away; clean-break rule); SR2 landed as account 2c9d41a in gitlink 0f119d6430, leftovers tracked as #55882829
Depends-On: no-dep -- PLAN-stripe-disable.md is done (closed 2026-12-18), so it no longer holds this plan; removal follows the default-off switch and its portal copy
Priority: P3 -- nothing runs this code today: BILLING_STRIPE defaults off (SD1) and every plan's selfServe is false (SD4)
Concurrency: parallel -- account and web files only
Owns: agent/plans/PLAN-stripe-removal.md, private/account/src/**, private/account/tests/**, private/account/web/src/**, packages/shared/src/subscription/**
Live-Proof: bench -- the account Worker deployed to bench answers 404 on every removed Stripe route and still serves the operator plan change
Owner: d778be9d (adopted from ace763dd 2026-11-24)
First-Seen: 2026-11-23

## Ask

Decide between keeping the dormant Stripe path behind BILLING_STRIPE (the parked default) and deleting it. This draft lists what deletion would touch so the choice is concrete.

## Context (read 2026-11-23 against the tree)

1. The billing service (checkout and plan-change paths, since deleted by this removal) refused checkout and plan change for every plan because `getPlanMetadata(plan).selfServe` is false (SD4, 68e1565f6b).
2. `private/account/src/middleware/require-stripe.ts` (SD1) answers 410 BILLING_DISABLED on `/portal/checkout`, `/portal/billing`, `/portal/subscription/change` and every `/admin/stripe/*` route; `routes/webhook.ts` 404s with the flag off.
3. `private/account/src/routes/portal.ts:231,310` report `billing.selfServe` from the flag; the web (SD2) hides checkout and the admin Stripe routes when it is false.
4. `getStripe` throws on an empty key, and every Stripe secret reads empty with the flag off.

## Design (only if removal is chosen)

- Delete the checkout, plan-change, billing-portal and Stripe webhook routes, `utils/stripe.ts`, `middleware/stripe.ts`, the admin Stripe routes and their web pages, and the Stripe secrets in env.ts; no BILLING_STRIPE flag remains.
- Keep subscription plans, quotas and the admin `PUT /admin/subscriptions/:id` plan change (operator-driven, not Stripe).
- Delete the Stripe-dependent tests (terms-stripe, the stripe-disabled control group) and the tax-rate startup load.

## Boxes

- [x] SR1 [operator] Choose removal over the parked DEFAULT (#c3383490). Accept: the operator's answer quoted here.
    (corrected ASKED:2026-12-19T14:01Z) The operator chose the option "Yes, removal stands", whose stated consequence was that the Stripe checkout, plan-change and webhook code stays removed and card payments would return only as a fresh integration.
    (ticked) 2026-12-19T14:01:51Z by d778be9d: operator answer ASKED:2026-12-19T14:01Z quoted at agent/plans/PLAN-stripe-removal.md:31: "Yes, removal stands"
- [x] SR2 [writer] Delete the code listed in Design. Accept: `cd private/account && npx tsc --noEmit && npx vitest run` rc 0, `cd private/account/web && npx tsc --noEmit` rc 0, `grep -rni "stripe" private/account/src --include=*.ts` lists only historical comments.
    (ticked) 2026-12-25T10:23:04Z by d778be9d: landed commit:14a9607624; check:ci-account-server and check:types rc=0 in the full run over 2700fb48f7 (2026-12-25)
- [x] LP-bench [live] Deploy the account Worker to bench and confirm the removed routes answer 404 and the admin plan change still works.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T20:11:43Z by d778be9d: tick-proven: live-proof lp-2b3ebc5383d0 bench account-smoke rc=0 v=6b037e6c-eec3-4bfc-a4a0-b974b7fcd00b
- [ ] SR3 [live] Deploy an account Worker that no longer reads or writes the invoice Stripe columns to every target (eu, us, asia, bench and each company ring) before those columns are dropped, so the old Worker never runs against the dropped columns and a one-release rollback stays safe. Accept: each target's deploy record names a release that contains the landed lease d778be9d-1770 code commit; `PYTHONPATH=.ci python3 -m rediacc_ci.deploy.migration_guard check private/account/drizzle` lists the held drop as READY (the command reads the applied directory it is given and its held sibling).
    Decision (lead, 2026-12-20, Fable consultant ae03953dc291a744f, under PLAN-d1-scaling.md Context 23: "the drop ships one release after the code that stops writing and reading"): the operator's "Delete both" (ASKED:2026-12-20T06:00Z) stands; the column drop of migration 0232 waits in `drizzle-held/` behind this step, and the data clean-up of the terms method and refund reason ships at once.
- [ ] SR4 [lead] Release the held Stripe column drop once SR3 is ticked: move it from `private/account/drizzle-held/` into `private/account/drizzle/` under the next free migration number with its journal entry, and land it. Accept: `PYTHONPATH=.ci python3 -m rediacc_ci.deploy.migration_guard scan private/account/drizzle` rc 0 and the drop's own migration test under `private/account/tests/integration/` (`cd private/account && npx vitest run tests/integration/migration-<n>-*.test.ts`) rc 0.

## Outcome
