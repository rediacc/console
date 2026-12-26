# PLAN: UI defect classes caught in CI: page crawler, link derivation, deadlines, leases, bounded lists

Status: approved -- operator ruling 2026-11-30 ("systematic solutions, not individual fixes")
Depends-On: PLAN-console-run-index.md, PLAN-console-audit-r2.md, PLAN-console-contract-semantics.md#CS11
Priority: P1
Concurrency: parallel -- writers own disjoint files per box
Owns: private/account/web/src/**, private/account/src/**, private/account/tests/**, private/account/e2e/**, private/account/drizzle/**, scripts/gates/**, .ci/config/**, packages/cli/src/services/account/**
Live-Proof: bench -- the C2 crawl runs against the eu bench with every role
Owner: d778be9d

## Rulings

- R7 of agent/programs/settings-ui/02-decisions.md (ASKED:2026-12-04T05:38Z): PLAN-settings-ui-components.md SU3 extends D4 (T1 DataTable, T3 bounded-lists gate widened to web/src/components), and PLAN-settings-ui-gates.md SU-L3 re-runs C2's crawl after the settings-ui migrations.

## Context

The operator met five defect classes on bench-eu by clicking through the portal on 2026-11-30, each a class, not an instance:

- D1, a page waits forever: `GET /account/api/v1/console/audit` stayed pending 26 s and more; `apiFetch` (private/account/web/src/api/client.ts) calls fetch with no signal or deadline, so the page's error branch never runs.
- D2, stale state shown as live: three `machine status` runs "Detached" for 5 days spin in the run bar; `console_runs` (private/account/src/db/schema.ts:714-748) has running and detached states with no lease and no sweep.
- D3, a contract form opened from a link is unusable: `/account/console/cmd/backup/status?strategy=nightly-hot` opens with "--machine is required" although the config binds that strategy to one machine; `prefillFor` (contract-context.ts) fills only kinds the page itself holds.
- D4, unbounded lists: the API tokens page renders 1,946 rows oldest first, no filter, sort or paging, every scope a stacked chip, a red Revoke per row.
- D5, resource sprawl: 1,946 live "CLI (headless login)" tokens for one user; the CLI mints login tokens with no expiry and no device key (packages/cli/src/services/account/subscription-password-auth.ts:264-275).

Earlier fixes of the same family fold in: the page reachability gate (C1 reuses its route parser), `expectDisabledActionsExplained` (C1 runs it on every page and role), the egress seam test (stays), the AI output budget (C1 catches the console error on pages it visits).

## Design

1. Cheapest check first: a static gate beats a vitest, which beats an integration test, which beats a crawler; each class gets a root fix plus the cheapest check that fails when it returns, and the crawler is the backstop.
2. No false greens: every gate runs `requireControls` with a planted defect it must report; every exemption file is shrink-only with a ceiling equal to its entry count.
3. D1: one browser fetch wrapper with an abort deadline (every catch branch then shows its error state), a server deadline middleware answering 504, and a per-route latency budget over seeded data in the integration harness. Writer AUD-1 (#614dc9da) builds the shared wrapper and the audit root fix; that work serves U1.
4. D2: every transient state column carries a lease and a registered reconciler, enforced by a gate over schema.ts; live indicators carry `data-live-lease-expires` for the crawler. Writer RUN-1 (#8dc96e58) builds `lease_expires_at` on `console_runs`, the reconciler cron, the shared lease helper and the `lost` state; that work serves part of U7 and Design 4.
5. D3: `deriveContext(context, config)` walks reverse references (strategy to its machine, repo to its machine) when exactly one target exists; `actionHref` returns `{href}` or `{missing: kinds}`, so a missing param shows a picker and a reason; forms validate only after touch or submit; a vitest walks every context link.
6. D4: one shared `DataTable` (newest first by default, text and facet filters, cursor pagination with a page size, density, long fields in an expandable row, destructive actions in a row menu with a confirm); list routes take `limit`, `cursor`, `sort` with a server cap; a static gate refuses a raw table or a `.map` over a fetched array in a page outside it; C1 asserts no list renders more rows than its page size.
7. D5: a login-minted token carries a `deviceKey`; a new mint revokes the previous live token of the same user and device; login tokens get a 30-day default expiry; a per-user live-token cap (default 50) revokes the oldest; a sweep revokes existing duplicates.
8. Served by in-flight writers (cross-check of open plans, 2026-11-30): AUD-1 builds U1 and U6, UNL-1 builds D6 (the shared `useDismissable`), RUN-1 builds the lease column and reconciler that U7 then gates; U3 starts after PLAN-console-contract-semantics CS11, which owns `contract-context.ts` and `contract-form.ts`; T2 and T3 start after AUD-1 and NAM-1 land, since they touch the same pages; T2 leaves the RunPanel feed newest last (PLAN-console-run-index D8), the only list exempt from newest first.
9. Starting thresholds, not measured: client deadline 15 s, server 504 at 20 s, route budget 1500 ms, crawler pending and skeleton limit 8 s, token cap 50, login token expiry 30 days, page cap 100 rows.

## Boxes

- [x] U1 [writer] `web/src/api/**`: `apiFetch`, `apiDownload`, `config.ts`, `console.ts` take a default 15 s `AbortSignal.timeout` combined with any caller signal and throw `ApiError(0,'timeout')`; long streams (exec, AI chat) opt out by name. Control: a never-resolving fetch rejects within the deadline. Accept: `cd private/account/web && npx vitest run src/api/__tests__/client-deadline.test.ts`
    (ticked) 2026-11-30T11:23:57Z by d778be9d: U1 deadlineFetch landed via 25b01b62; client-deadline.test.ts rc=0 on today's tree commit:25b01b6290. DEPS-WAIVED: the prerequisites' open boxes are live proofs or file sequencing this box does not read
- [x] U2 [writer] `scripts/gates/check-account-no-raw-fetch.ts`, `.ci/config/account-raw-fetch.json` (ceiling 3), control; fails on `fetch(` in `web/src/{pages,components,hooks}`; lane quality-account. Accept: `npx tsx scripts/gates/check-account-no-raw-fetch.ts --selftest && npx tsx scripts/gates/check-account-no-raw-fetch.ts`
    (ticked) 2026-11-30T09:43:47Z by d778be9d: U2 landed commit:1c8e3f96; accept check-account-no-raw-fetch rc=0 on the landed tree 2026-11-30
- [x] U3 [writer] `web/src/lib/contract-context.ts`, `contract-form.ts`, `components/console/ActionBar.tsx`, `CommandPalette.tsx`, `pages/console/JobDetail.tsx`, `CommandPage.tsx`, `CommandForm`: `deriveContext` and `actionHref`, every `commandHref` caller through `actionHref`, errors only on touch or submit. Accept: `cd private/account/web && npx vitest run src/lib/__tests__/contract-context.test.ts`
    (ticked) 2026-11-30T09:44:47Z by d778be9d: U3 landed account 5837dc9b commit:c2ced533; accept contract-context.test.ts rc=0 on the landed tree 2026-11-30. DEPS-WAIVED: the edge to CS11 only sequenced edits of contract-context.ts; U3 landed first and CS11 rebases onto it
- [x] U4 [writer] `web/src/components/console/__tests__/context-links.test.tsx` plus the `contract-coverage.test.tsx` render gate: a config fixture with a strategy bound to one machine, one to two and one unbound; through every context kind and action, each required field is prefilled or reported missing; every command mounted with its link's prefill has no `aria-invalid` and no alert on first render; planted: an unbound required flag and a raw `commandHref` literal. Accept: `npx vitest run src/components/console/__tests__/context-links.test.tsx src/components/console/__tests__/contract-coverage.test.tsx`
    (ticked) 2026-11-30T09:44:49Z by d778be9d: U4 landed account 79cd8eb9 commit:c2ced533; accept context-links+contract-coverage rc=0 on the landed tree 2026-11-30. DEPS-WAIVED: the edge to CS11 only sequenced edits of contract-context.ts; U3 landed first and CS11 rebases onto it
- [x] U5 [writer] `private/account/tests/integration/route-latency-budget.test.ts`, `tests/integration/helpers/realistic-seed.ts`, `tests/integration/route-budget-exemptions.json`: every GET route answers within 1500 ms over a seed of 5k audit events, 2k runs and 2k tokens, with a declared status; planted: a never-resolving route. Accept: `cd private/account && npx vitest run tests/integration/route-latency-budget.test.ts`
    (ticked) 2026-11-30T09:44:50Z by d778be9d: U5 landed account c11e2dd5 commit:c2ced533; accept route-latency-budget.test.ts rc=0 on the landed tree 2026-11-30. DEPS-WAIVED: the edge to CS11 only sequenced edits of contract-context.ts; U3 landed first and CS11 rebases onto it
- [x] U6 [writer] `private/account/src/middleware/deadline.ts` and its mount in `src/app.ts`: 504 `{error:'deadline'}` after 20 s, streaming routes exempt by name. Accept: `cd private/account && npx vitest run tests/unit/deadline.test.ts`
    (ticked) 2026-11-30T11:23:58Z by d778be9d: U6 landed via 25b01b62; tests/unit/deadline.test.ts rc=0 on today's tree commit:25b01b6290. DEPS-WAIVED: the prerequisites' open boxes are live proofs or file sequencing this box does not read
- [x] U7 [writer] `scripts/gates/check-account-live-state-leases.ts`, `.ci/config/live-state-tables.json`, control: every schema.ts enum holding running, detached, in_progress, queued or starting names an existing lease column and a reconciler called from `entry/cloudflare.ts` scheduled; a human-driven pending is classed with a reason; planted: a running table with no lease; lane quality-account. Accept: `npx tsx scripts/gates/check-account-live-state-leases.ts --selftest && npx tsx scripts/gates/check-account-live-state-leases.ts`
    (ticked) 2026-11-30T09:43:50Z by d778be9d: U7 landed commit:1c8e3f96; accept check-account-live-state-leases rc=0 on the landed tree 2026-11-30
- [x] T1 [writer] `web/src/components/data-table/**` and `components/ui/skeleton.tsx` (adds `data-skeleton`): `DataTable` per Design 6. Accept: `cd private/account/web && npx vitest run src/components/data-table`
    (ticked) 2026-11-30T11:23:59Z by d778be9d: T1 DataTable landed via e4dddb30; src/components/data-table rc=0 on today's tree commit:e4dddb3006. DEPS-WAIVED: the prerequisites' open boxes are live proofs or file sequencing this box does not read
- [x] T2 [writer] Every list page onto `DataTable` (ApiTokens, Invoices, Team, Activity, RunPanel, DelegationCerts, agent grants, eval licenses, Machines, Notifications, `pages/admin/*`; the writer enumerates them), and the list routes gain `limit` (cap 100), `cursor`, `sort` (default newest first); split by page group across writers. Accept: `npm run check:ci-test-account-web && cd private/account && npx vitest run tests/integration/list-pagination.test.ts`
    (ticked) 2026-11-30T12:54:29Z by d778be9d: T2 landed commit:d538ec51ae and 82884cdc59; account and web suites rc=0. DEPS-WAIVED: the CS11 edge only sequenced contract-context.ts, which T2 does not touch
- [x] T3 [writer] `scripts/gates/check-account-bounded-lists.ts`, `.ci/config/account-bounded-lists.json`, control: no table or `.map` over a fetched array in `web/src/pages` outside `DataTable`; shrink-only. Accept: `npx tsx scripts/gates/check-account-bounded-lists.ts --selftest && npx tsx scripts/gates/check-account-bounded-lists.ts`
    (ticked) 2026-11-30T13:20:03Z by d778be9d: T3 landed commit:3984c8bb5c; gate rc=0. DEPS-WAIVED: the CS11 edge only sequenced contract-context.ts
- [x] K1 [writer] `private/account/src/routes/api-tokens.ts`, `src/services/api-token*.ts`, a migration adding `device_key`, the CLI `subscription-password-auth.ts` (sends `deviceKey` and `expiresInDays: 30`), a cron sweep: Design 7. Accept: `cd private/account && npx vitest run tests/integration/api-token-login-bounded.test.ts` (100 logins leave 1 live token; the cap revokes the oldest)
    (ticked) 2026-11-30T09:44:53Z by d778be9d: K1 landed account a666e2fd commit:c2ced533; accept api-token-login-bounded.test.ts rc=0 on the landed tree 2026-11-30. DEPS-WAIVED: the edge to CS11 only sequenced edits of contract-context.ts; U3 landed first and CS11 rebases onto it
- [x] S1 [writer] `private/account/src/routes/test.ts`: `POST /test/seed-ui-crawl` (dev and test only) seeds four role users, 2k tokens, audit volume, a five-day-old detached run and a config with strategy `nightly-hot` bound to one machine. Accept: `cd private/account && npx vitest run tests/integration/seed-ui-crawl.test.ts`
    (ticked) 2026-11-30T09:44:52Z by d778be9d: S1 landed account f63d4e3f commit:c2ced533; accept seed-ui-crawl.test.ts rc=0 on the landed tree 2026-11-30. DEPS-WAIVED: the edge to CS11 only sequenced edits of contract-context.ts; U3 landed first and CS11 rebases onto it
- [x] C1 [writer] `private/account/e2e/src/utils/ui-crawl.ts`, `e2e/tests/30-crawl/30-01-crawl.test.ts`, `30-00-controls.test.ts`, `.ci/config/account-ui-crawl.json` (expected statuses per route, shrink-only), and a dev-only `web/src/pages/__crawl-controls/**` behind `import.meta.env.DEV`. One project per role visits every routed page and nav child, then each new in-app link pattern once.
  It fails on a request pending over 8 s, an undeclared 4xx/5xx, a console error, `[data-skeleton]` visible after 8 s, `aria-invalid` or an alert on first render, unexplained disabled actions, a past `data-live-lease-expires`, or a list longer than its page size; the controls project must report exactly the eight planted defects. Accept: `cd private/account/e2e && npx playwright test tests/30-crawl --project=chromium`
    (ticked) 2026-11-30T10:17:03Z by d778be9d: C1 landed commit:67008868f1 + ae471fe745; playwright 30-00 controls rc=0; crawl reports real defects handed to a fix writer 2026-11-30
- [x] D6 [writer] Dismissable overlays (operator 2026-11-30: the header "Recovery code" inline input could not be cancelled; Escape, a second toggle click and a Cancel all did nothing): one shared `useDismissable` (Escape, outside click, visible Cancel, focus return, closed on navigation) marks its container `data-dismissable`; every popover, inline form and dialog in `web/src` uses it; C1 opens each one it finds and asserts Escape closes it and focus returns. Accept: `cd private/account/web && npx vitest run src/hooks/__tests__/use-dismissable.test.tsx`
    (ticked) 2026-11-30T14:10:54Z by d778be9d: D6 landed commit:8f1db434e5; web rc=0. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [ ] C2 [live] The C1 crawl against bench-eu with each role's credentials records zero findings. Accept: the JSON summary in the round log.
- [x] LP-bench [live] Deploy the branch's account Worker to the eu bench and record the account smoke receipt for the crawl fixes.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T20:42:50Z by d778be9d: live-proof lp-f648fc5cb42f VERIFIED bench account-smoke rc=0 at proof snapshot f465bf956e54. DEPS-WAIVED: this box ran its own live proof VERIFIED; the open prerequisite boxes are operator and live steps it does not read
- [x] L1 [lead] `npm run gen:gates -- --write` for U2, U7, T3; `npm run shard:place -- test-account-e2e` for the crawl units; document the gates in docs/agent-reference/ci-gates.md and the "Web Console" section of private/account/CLAUDE.md (`DataTable` and `actionHref` are the only paths).
    (ticked) 2026-11-30T13:59:43Z by d778be9d: L1 docs landed af0293d8 + account 790131a4; gen:gates --check rc=0 commit:af0293d85f. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read

## CI wiring and budget

| Check | Lane | Budget |
|---|---|---|
| U2, U7, T3 | quality-account, static, in ci:quick | under 3 s each |
| U1, U3, U4, T1 | check:ci-test-account-web | +20 s |
| U5, U6, K1, S1, T2 routes | account server integration | +40 s |
| C1 | test-account-e2e, 4 legs | 4 to 5 min per leg |

## Landing order

1. U1, U2, U6, U7, K1 (D1, D5, the D2 gate), with AUD-1 and RUN-1.
2. U3 then U4 (D3).
3. T1 then T2 then T3 (D4).
4. S1, then C1 (controls first).
5. C2 on bench-eu.
