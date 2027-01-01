# PLAN: funnel metrics -- the account server counts each signup cohort through verification, activation, free Professional, upgrade, payment, coupon and partner steps from its own tables, with no analytics script on the portal.

Status: approved -- drafted 2026-12-02 to supersede PLAN-portal-analytics.md; approved ASKED:2026-12-02T11:15Z.
Owner: d778be9d.
First-Seen: 2026-12-02.
Depends-On: no-dep -- FM1-FM4 and FM6-FM7 build on landed code only; FM5 waited on box dependencies (PLAN-pricing-billing-upgrade.md BU2 and BU3, PLAN-pricing-free-professional.md FP1, PLAN-pricing-coupons.md CP2, PLAN-pricing-public-calculator.md PC3) and is ticked
Priority: P2 -- the free Professional tier and coupon campaigns exist to raise registrations, and without a baseline counted before they open no change in registrations can be attributed to them.
Concurrency: parallel -- private/account/src/db/schema.ts and drizzle/meta/_journal.json are shared with every pricing plan (other tables only), packages/www/src/i18n/translations/en.json with PLAN-pricing-free-professional.md (other legal keys); block_plan_concurrency serializes writers on the overlap.
Owns: private/account/src/db/schema.ts, private/account/drizzle/**, private/account/src/db/shard-router.ts, private/account/src/db/scope-registry.ts, private/account/src/services/funnel.service.ts, private/account/src/routes/root.ts, private/account/src/routes/auth*.ts, private/account/src/services/auth*.ts, private/account/tests/integration/funnel*.test.ts, private/account/web/src/pages/Login.tsx, private/account/web/src/api/endpoints.ts, private/account/web/src/pages/admin/**, private/account/web/src/i18n/locales/**, packages/www/src/i18n/translations/**, packages/www/src/i18n/.translation-hashes.json
Live-Proof: bench -- the route, the stamp and the signup source run on the account worker; the receipt is taken on the eu bench after deploy_bench.

## Rulings

- R1 (ASKED:2026-12-02T11:15Z): "New server-side plan" -- PLAN-portal-analytics.md is superseded; no analytics script on the portal origin, the shared CSP and Trusted Types policy do not change, Plausible stays on www.
- R2 (ASKED:2026-12-02T11:15Z): "Store on the user, disclose" -- signup source (utm source, medium, campaign) is stored on the new user row and disclosed in the privacy policy.
- R3 (ASKED:2026-12-02T11:15Z): "Disclose in the policy" -- the www tracker sessionStorage keys `__pa_utm`, `__pa_referrer` and `__pa_last_solution` are listed in the cookie policy, English first then the locales, wording to the lawyer review with the consent texts.
- R4 (ASKED:2026-12-02T11:15Z): "Promote now, P2" -- FM1-FM3 land before free Professional and coupons open, as the baseline.

## Ask

The operator asked to re-analyze product analytics after Stripe checkout was removed. PLAN-portal-analytics.md measured `trial_start` and `purchase` on a Stripe return page that no longer exists, through a Plausible script the portal's shared CSP and Trusted Types refuse. This plan measures the funnel the pricing redesign creates, on the server, from the account database, and leaves Plausible on www as the top-of-funnel source.

## Context (checked 2026-12-02 against the tree)

1. Accounts, the default org and the COMMUNITY subscription are created when a magic link is requested for a new email (private/account/src/services/auth.service.ts:685-768), and no event is logged then.
2. Refresh tokens are deleted on logout, revoke and expiry (private/account/src/services/session.service.ts:234-241, private/account/src/services/retention-sweep.service.ts:68-72), so token history cannot mark a first sign-in.
3. event_log keeps unpaid-org rows 90 days (private/account/src/services/event-log.service.ts:32-35), and `auth.login.magic_link` rows carry the email (private/account/src/routes/auth.ts:477-483).
4. The portal CSP is one policy for the shared and company Workers, the Hono app and on-prem nginx (packages/shared/src/security/csp.ts:1-8, :43, :48), and it admits no analytics origin (workers/account/src/security-headers.ts:3).
5. The cookie policy covers the marketing site only (packages/www/src/i18n/translations/en.json:1827); the www tracker's sessionStorage keys `__pa_utm`, `__pa_referrer` and `__pa_last_solution` (packages/www/public/scripts/tracker.js:153-201) are not disclosed in it.
6. www already forwards utm_* params to the portal host (packages/www/src/utils/marketing-host.ts:62-76) and fires `account_link_click` and `region_selected` (packages/www/src/layouts/BaseLayout.astro:467-468, packages/www/src/components/RegionPickerModal.tsx:153).
7. `authApi.register` in private/account/web/src/api/endpoints.ts:393-396 has no caller in web/src.

## Design

1. **Server-side only.** No analytics script, beacon or attribution storage is added to the portal origin, and CONSOLE_CSP does not change. Plausible stays on www unchanged.
2. **Cohort funnel.** `funnel.service.ts` counts, for users created in a window `[from, to)` with role customer, how many reached each step by now. The steps are account_created (users.created_at), email_verified (users.first_sign_in_at), activated (a subscription_activations row on the user's subscription), teammate_joined (a non-owner membership in the user's default org), free_professional (an active org_eligibility row), upgraded (an upgrade_requests row), invoice_paid (a paid manual invoice), reverted_unpaid (the dunning revert of BU4), coupon_redeemed (a campaign_redemptions row) and partner_sourced (a partner_customers.customer_org_id link or a partner-routed public quote).
3. **Side counters.** Per window, not per cohort: accountless free licences issued (`free_license.issued`), partner eval licences issued (the only trial path left) and public quotes stored.
4. **Step registry.** Each step is one entry with an id, a query and the plan box that creates its table. A step whose table does not exist yet is absent from the response rather than reported as zero.
5. **First sign-in.** `users.first_sign_in_at`, nullable, is set by `openSession` with `WHERE first_sign_in_at IS NULL`, so every login path stamps it once. The migration backfills created_at for users with a refresh token or an `auth.login.*` event, and the response states the backfill cutoff.
6. **Signup source.** `magicLinkRequestSchema` gains optional `utm_source`, `utm_medium` and `utm_campaign`, each lowercased, limited to `[a-z0-9._-]` and 64 characters, and dropped otherwise. Login.tsx forwards them from its URL. They are stored as `users.signup_source` only when the request creates the user; an existing user's row is never rewritten. Coupon attribution is campaign_redemptions and is not duplicated here.
7. **Output shape.** `GET /admin/funnel?from&to` (root session or root API token) returns integers per step, broken down by signup_source.campaign and coupon campaign code only. It returns no user, org or subscription id, email, name or address, enforced by the `responds()` DTO.
8. **Config confidentiality.** funnel.service.ts reads no config, config-store, config-version or blob table and imports no config service; a unit test reads the module's imports and fails on any.
9. **Per region.** Each region answers for its own D1. The admin Overview shows the funnel of the region it is served from.
10. **Legal text.** The privacy policy names signup source and first sign-in time under account data, and the cookie policy lists the tracker's three sessionStorage keys with their purpose and duration. Both are English first, then the locale pipeline.
11. **Cleanup.** The unused web `authApi.register` client is deleted; `POST /auth/register` stays for the CLI and tests.

## Boxes

- [x] FM1 [writer] Migration and schema for `users.first_sign_in_at` and `users.signup_source` with the Design 5 backfill, the `openSession` stamp and the Design 6 schema and insert; integration tests, controls first: a second login leaves the stamp unchanged, a logout then login leaves it unchanged, an existing user's request never writes signup_source, and a value with a disallowed character is dropped. Accept: `cd private/account && npx tsc --noEmit && npx vitest run tests/integration/funnel.test.ts` rc 0.
    (ticked) 2026-12-02T12:41:23Z by d778be9d: writer TICK done: landed private/account@68ec71a3; commit:a80e381394de private/account/drizzle/0167_users_funnel_fields.sql:1
- [x] FM2 [writer] funnel.service.ts with the Design 2-4 steps that exist on the tree (account_created, email_verified, activated, teammate_joined and the side counters), the Design 7 route and DTO, and the Design 8 import test; tests seed two cohorts and assert exact step counts and that the response holds no id or email. Accept: `cd private/account && npx vitest run tests/integration/funnel.test.ts tests/integration/dto-conformance.test.ts tests/integration/admin-root-token-coverage.test.ts` rc 0.
    (ticked) 2026-12-02T12:41:24Z by d778be9d: writer TICK done: landed private/account@68ec71a3; commit:a80e381394de private/account/drizzle/0167_users_funnel_fields.sql:1
- [x] FM3 [writer] Login.tsx forwards the three utm params on the magic-link request, with a test landing on the login path with `?utm_source=hn&utm_campaign=launch` and asserting the request body; endpoints.ts drops `register`. Accept: `cd private/account && npm run typecheck:web` rc 0 and `cd private/account/web && npx vitest run src/pages/__tests__` rc 0.
    (ticked) 2026-12-02T12:41:25Z by d778be9d: writer TICK done: landed private/account@21b92268; commit:a80e381394de private/account/web/src/api/endpoints.ts:1
- [x] FM4 [writer] Admin Overview funnel card with a window picker, step counts and the two breakdowns, English then the 12 locales by a sonnet writer per docs/i18n/CONVENTIONS.md. Accept: `cd private/account/web && npx vitest run src/pages/admin/__tests__/funnel-card.test.tsx` rc 0 and `npm run check:ci-i18n-completeness` rc 0.
    (ticked) 2026-12-02T12:41:26Z by d778be9d: writer TICK done: landed private/account@91ebc097; commit:a80e381394de private/account/web/src/api/endpoints.ts:1
- [x] FM5 [writer] Register free_professional, upgraded, invoice_paid, reverted_unpaid, coupon_redeemed and partner_sourced, each after its source box lands, with one seeded test per step. Depends on: PLAN-pricing-free-professional.md#FP1, PLAN-pricing-billing-upgrade.md#BU2, #BU3, #BU4, PLAN-pricing-coupons.md#CP2, PLAN-pricing-public-calculator.md#PC3. Accept: `cd private/account && npx vitest run tests/integration/funnel.test.ts` rc 0.
    (ticked) 2026-12-04T08:46:12Z by d778be9d: present: private/account 958907c7 (Plan-Box FM5) registers six funnel steps at private/account/src/services/funnel.service.ts:257; landed via console commit b7cef24996; cd private/account && npx vitest run tests/integration/funnel.test.ts --maxWorkers=2 rc=0, 18 passed
- [x] FM6 [writer] Design 10 legal text in en.json, then the locale pipeline for the stale keys. Accept: `npm run check:i18n` rc 0.
  (corrected 2026-12-23, the gate or line has moved) check:i18n now at check:ci-i18n-completeness
  (corrected 2026-12-18, plan citation repair) the gate named above is retired.
    (ticked) 2026-12-02T12:41:28Z by d778be9d: writer TICK done: landed 67ac9f8675f7; commit:67ac9f8675f7 packages/www/src/i18n/translations/.naturalized-hashes.json:1
- [x] FM7 [lead] Mark PLAN-portal-analytics.md `Status: superseded` with a `Ruling:` line quoting the operator's answer, and add a dated correction line to PLAN-www-funnel-truthfulness.md O1 naming `account_link_click` and `region_selected` as the www goals in place of `checkout_start`, `trial_start` and `purchase`; then regenerate. Accept: `npm run check:ci-plan-boxes -- --update` rc 0 and `npm run check:ci-plan-record` rc 0.
    (ticked) 2026-12-19T13:49:39Z by d778be9d: agent/plans/_done/PLAN-portal-analytics.md carries `Status: superseded` (line 3) and `Ruling: #75653e7f` (line 4), the worklist row that records the operator answer 'New server-side plan' ASKED:2026-12-02T11:16Z; agent/plans/PLAN-www-funnel-truthfulness.md O1 carries the correction line dated 2026-12-18 at line 71 naming `account_link_click` and `region_selected` in place of `checkout_start`, `trial_start` and `purchase`; check:ci-plan-boxes rc 0 and check_plan_record.py --rendered-only rc 0.
- [x] LP-bench [live] Deploy the branch's account worker to the eu bench (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`) after FM1-FM4 land. Accept: live-proof bench account-smoke.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:12:08Z by d778be9d: tick-proven: live-proof lp-d6cf56ec1968 bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d
- [x] FM-L1 [live] eu bench: a fresh email requests a magic link from `/account/login?utm_source=fmtest&utm_campaign=fm` and signs in; `GET /admin/funnel` with a root API token then shows account_created and email_verified each one higher than before, campaign `fm` in the breakdown, and no id or email in the body. Accept: the before and after transcripts recorded under `## Outcome`.
    (ticked) 2026-12-22T18:06:08Z by d778be9d: bench eu 2026-12-22: account_created 53 to 54, email_verified 17 to 18, campaign fm listed, no id or email; funnel.py rc=0, numbers under Outcome

## Risks

- Cohort counts on a few users identify individuals to anyone who sees them; the route is root-only, and root already sees every customer.
- The backfill marks older users verified at their creation time, so email_verified before the cutoff is an approximation; the response names the cutoff.
- Signup source depends on the region-picker URL reaching Login.tsx with its query intact; FM3's test and FM-L1 both check it.
- The www-to-portal join is a ratio between two systems (Plausible region_selected against server account_created per day), not a per-visitor path.

## Outcome

### FM-L1, bench eu, 2026-12-22

`GET /admin/funnel` with a root API token, before and after a fresh magic-link sign-in from `/account/login?utm_source=fmtest&utm_campaign=fm`: `account_created` 53 then 54, `email_verified` 17 then 18, campaign `fm` in the breakdown, and no `@` and no uuid-like string in the body. The token was revoked afterwards (200, 13:12:14Z).
