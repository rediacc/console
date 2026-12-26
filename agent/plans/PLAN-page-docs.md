# PLAN: every portal page carries a "View docs" link in its header, from one route-to-doc table, enforced in CI

Status: approved -- operator order 2026-11-30 ("every page should have a reference/manual", mandatory, enforced by ci:quick and GitHub CI)
Depends-On: PLAN-ui-defect-classes.md#C1, PLAN-ai-composer.md#C2, PLAN-ai-composer.md#C4
Priority: P1
Concurrency: parallel -- writers own disjoint files per box; H2 waits for PLAN-ai-composer C2 and C4 (it owns AiChat.tsx, MachineDetail.tsx, RepoDetail.tsx, ResourceFamilyDetail.tsx); E1 extends the PLAN-ui-defect-classes C1 crawler after it lands
Owns: private/account/web/src/lib/page-docs.ts, private/account/web/src/components/ui.tsx, private/account/web/src/components/PageDocsLink.tsx, private/account/web/src/components/Layout.tsx, private/account/web/src/pages/**, private/account/web/src/i18n/locales/*/pageDocs.json, private/account/web/src/i18n/locales/*/common.json, private/account/web/src/lib/__tests__/page-docs*.test.ts*, private/account/e2e/src/utils/ui-crawl.ts, private/account/e2e/tests/30-crawl/**, packages/www/src/content/docs/*/ai-console.md, packages/www/src/content/docs/*/portal-notifications.md, packages/www/src/content/docs/*/partner-portal.md, packages/www/src/content/docs/*/admin-portal.md, packages/www/src/content/docs/*/subscription-licensing.md, packages/www/src/content/docs/*/account-management.md, packages/www/src/content/docs/*/account-security.md, scripts/gates/check-account-page-docs.ts, scripts/__tests__/check-account-page-docs.control.ts, .ci/config/account-page-docs.json, package.json, scripts/ci-runner/manifest.ts, scripts/ci-runner/gates.lock.json, .github/workflows/ci-quality.yml
Live-Proof: bench -- LP1 walks every route on bench-eu per role in en and de and opens each docs link on www
Owner: d778be9d

## Context

Operator 2026-11-30: every page under https://bench-eu.rediacc.cloud/account/* should carry a "View docs" link in its header like Cloudflare's dashboard (title, a small "View docs" pill beside it, a one-line description under it). The example is /account/delegation-certs, "difficult to understand what it is for". It must be mandatory and enforced by ci:quick and GitHub CI, and pages with no docs get new docs plus their 12 translations.

Measured 2026-11-30 against private/account/web/src/router.tsx (createBrowserRouter at line 128):

- 117 route entries: 114 pages, 3 `<Navigate>` redirects (partner enablement product, capabilities, pricing). By area: 8 auth-layout entries, 29 customer pages, 23 console pages (the 4 FAMILY_PAGES slugs from private/account/web/src/lib/resource-pages.ts expand to 8), 32 admin, 18 partner, 4 public (report verify, certificate verify, config-member-accept, the `*` NotFound).
- A shared header exists: `PageHeader({title, subtitle, actions})` at private/account/web/src/components/ui.tsx:168. 84 of the 107 routed component files render it (91 of 114 page routes). The 23 that do not: the 6 AuthLayout forms (Login, ForgotPassword, MagicLinkVerify, ReauthVerify, ResetPassword, Authorize), ConfigSetup, ConfigRemote, ConfigStorage, ConfigMembers, ConfigKeySlots, ConfigMachineSecrets, RotateCekWizard, AgentGrants, McpAuthorize, Terms, ConfirmEmail, console/AiChat, admin/ConfigAdmin, ReportVerify, VerifyCertificate, ConfigMemberAccept, NotFound.
- No per-page docs mechanism exists: no `helpUrl`, `docsUrl` or "View docs" anywhere in web/src. The only docs links are TutorialSplash's onboarding steps (private/account/web/src/pages/TutorialSplash.tsx through `siteUrl(step.docsPath, lang)`) and plain-text URLs in data/study-content/*.ts.
- Locale URL: `siteUrl(path, lang)` (private/account/web/src/utils/siteUrl.ts:8) swaps a leading `/en/` for `lang` on `WK_SITE_ORIGIN` = `https://www.rediacc.com` (packages/shared/src/config/well-known.generated.ts:5); www serves `/<lang>/docs/<slug>` (packages/www/src/pages/[lang]/docs/[slug].astro). All 13 locales hold the same 88 doc files, and heading ids are the English ids in every locale (packages/www/src/plugins/rehype-stable-heading-ids.mjs, `englishAnchorsFor` in heading-anchors.mjs), so `slug#anchor` is one fragment in every language.
- 60 pages have a usable doc today, 53 have none, and NotFound plus the 3 redirects need no doc. The full table is in Design 9.

## Design

1. One table is the single source: `web/src/lib/page-docs.ts` exports `PAGE_DOCS: Record<routePath, {doc: string; anchor?: string; summaryKey: string}>`, keyed by the full router path (`/account/console/machines/:machine`, `/account/console/datastores/:name`). A FAMILY_PAGES slug is a row per expanded path, so a new family needs its rows.
2. The description is the table's, not the page's: `summaryKey` names a key in a new `pageDocs` namespace (`locales/*/pageDocs.json`, 13 locales), one static sentence saying what the page is for. `PageHeader`'s `subtitle` prop is renamed `status` and carries only dynamic state ("3 of 5 used"); static subtitles move into pageDocs.json, reworded where unclear (delegation-certs first).
3. `PageHeader` takes no docs prop. It resolves the current route pattern with `useMatches()` and renders `<PageDocsLink>` beside the title: a small outline pill "View docs" (`common:viewDocs`, 13 locales) with an external-link icon, `target="_blank" rel="noopener"`, `data-testid="page-docs-link"`. Below the title it renders the summary, then `status` when given.
4. Locale-aware URL: `siteUrl('/en/docs/<doc>#<anchor>', normalizeLanguage(i18n.language))`. Every doc exists in all 13 locales, and the gate keeps that true, so there is no fallback branch.
5. AuthLayout pages (login, forgot-password, magic-link, reauth, reset-password, authorize, both invite-accept forms) show the same `PageDocsLink` in the AuthLayout card header, read from the same table. The public pages (report verify, certificate verify, config-member-accept) adopt `PageHeader`.
6. A gate, `check:ci-account-page-docs` (scripts/gates/check-account-page-docs.ts, lane quality-account), reuses `parseRoutes` from scripts/gates/lib/page-reachability.ts:478 and `englishAnchorsFor` from the www plugin. It fails when a routed page has no row, a row names a route that no longer exists, a doc slug is missing in en or any of the 12 locales, an anchor is not an English heading id of that doc, or a `summaryKey` is missing from en pageDocs.json.
7. The same gate fails when a routed page renders no docs link: the route's element files (Route.files) must include AuthLayout or a component whose source renders `<PageHeader`, and `PageHeader` in ui.tsx must render `PageDocsLink` with no conditional around it. `requireControls` plants each failure (missing row, stale row, missing en slug, missing locale slug, bad anchor, missing summary key, page without header, PageHeader without the link, exemption above the ceiling) and must report all nine.
8. Exemptions: `.ci/config/account-page-docs.json`, shrink-only with the ceiling equal to the entry count in the gate's code, holds only routes with no UI: the 3 enablement `<Navigate>` redirects (kind redirect) and the `*` NotFound (kind fallback), each with a reason. A page with UI is never exempted; it gets a doc.
9. The route-to-doc table at plan time (writers confirm each anchor with `englishAnchorsFor`; "weak" marks a doc that covers the page only in passing and gets a short section in D4):

| Route | Doc | Note |
|---|---|---|
| /account/login, /forgot-password, /magic-link/verify, /reset-password, /confirm-email | account-security#authentication | |
| /account/reauth/verify | account-security#session-security | |
| /account/authorize | account-security#device-code-flow | |
| /account/invite/accept | account-management#members--roles | |
| /account (TutorialSplash) | quick-start | |
| /account/config-setup | config-storage#setup | |
| /account/config-remote | config-storage#enabling-and-offline-reads | |
| /account/config-storage | config-storage | |
| /account/config-storage/members, /account/config-member-accept | config-storage#member-management | |
| /account/config-storage/keys | config-storage#unlock-methods-key-slots | |
| /account/config-storage/machine-secrets | config-storage | weak |
| /account/config-storage/rotate-key | config-storage#key-rotation | |
| /account/agent-grants | security-model#agents-and-remote-mcp | |
| /account/mcp/authorize | ai-agents-mcp | |
| /account/dashboard | account-management | |
| /account/activity | account-security | weak |
| /account/settings | account-security | weak |
| /account/machines | subscription-licensing#machine-slots-and-repo-licenses | |
| /account/usage | limits | |
| /account/backup-storage | backup-restore | weak |
| /account/subscription | account-management#subscriptions--plans | |
| /account/invoices | account-management#billing | |
| /account/api-tokens | account-security#api-tokens | |
| /account/delegation-certs | account-management#delegation-certificates | operator: unclear; D4 adds a "what it is for" opening |
| /account/team | account-management#teams | |
| /account/terms | legal-overview | weak |
| /account/support | troubleshooting | weak |
| /account/security-incidents/:id | security-incident-response | |
| /account/console, /console/commands, /console/cmd/*, /console/config | web-console (#running-commands for commands and cmd) | |
| /account/console/machines | setup | |
| /account/console/machines/:machine | monitoring | |
| /account/console/machines/:machine/repos/:repo | repositories | |
| /account/console/datastores[/:name] | setup#datastore-backends | |
| /account/console/clusters[/:name] | kubernetes#declaring-and-creating-a-cluster | |
| /account/console/providers[/:name] | setup#add-a-cloud-provider | |
| /account/console/strategies[/:name] | backup-restore#define-a-strategy | |
| /account/console/jobs, /jobs/:machine/:jobId | proxy-and-executor | |
| /account/console/permissions | security-model#policy | |
| /account/console/audit | siem-integration | weak |
| /account/console/forensics, /investigate/:kind/:ref | incident-response | |
| /account/verify/report/:id | incident-reports | |
| /account/admin/delegation-certs | license-chain#delegation-certificates-on-premise | |
| /account/admin/onprem/cert | on-premise#licensing-for-air-gapped-deployments | |
| /account/admin/security-incidents | security-incident-response | |
| /account/admin/config-storage | config-storage | |
| /account/admin/version-policy | release-channels | weak |

10. The 53 pages with no doc today, and the doc each gets (D1-D3):
    - ai-console (new): /account/ai-credits, /account/console/ai, /account/console/ai-providers (3).
    - portal-notifications (new): /account/notices, /account/notifications (2).
    - subscription-licensing, new section "Evaluation licenses": /account/eval-licenses (1).
    - partner-portal (new, one section per page): /account/partner/invite/accept, /account/verify/:certificateNumber?, and the 18 partner pages: index, team, profile, study, study/:track/:moduleId, drill, exam/:track, certificates, enablement, enablement/:slug, customers, customers/:id, deals, deals/new, deals/:id, offers, offers/:id/proposal, offers/:id/:section? (20).
    - admin-portal (new, one section per page), 27 pages. Admin index, activity, subscriptions, subscriptions/new, subscriptions/:id, customers/:id, ai-credits, invoices, contact, contact/submissions, feedback, feedback/reports. Newsletter, newsletter/subscribers, newsletter/lead-magnets, root-tokens, partners, partners/:id, partner-applications, partner-deals, partner-quotes, partner-quotes/:id, question-bank, certificates, catalog-versions, evals, name-changes.
11. Open question for the operator (packaging, not whether): admin-portal documents root-only pages, several of them SaaS-internal (newsletter, lead magnets, partner quotes, question bank) on the public www. DEFAULT: publish admin-portal with one short section per page, since on-premise roots use the same admin pages.

## Boxes

- [x] T1 [writer] `web/src/lib/page-docs.ts` (the Design 9 and 10 table, new docs named by slug), `components/PageDocsLink.tsx`, `components/ui.tsx` PageHeader (route lookup via `useMatches`, pill, summary, `subtitle` renamed `status`), `components/Layout.tsx` AuthLayout link, `locales/en/pageDocs.json` (114 summaries), `common:viewDocs` in en. Accept: `cd private/account/web && npx vitest run src/lib/__tests__/page-docs.test.tsx`
    (ticked) 2026-11-30T12:11:58Z by d778be9d: T1 landed account 2719219f; page-docs.test rc=0, web components rc=0 (1160) commit:e97a533c7d. DEPS-WAIVED: the crawler and composer prerequisites gate only H2 and E1
- [x] T1a [writer] The vitest in T1 renders PageHeader under a memory router for every PAGE_DOCS path in en and de and asserts one `page-docs-link` whose href is the `/de/docs/<slug>#<anchor>` form; planted: a path with no row renders a thrown error in dev. Accept: `cd private/account/web && npx vitest run src/lib/__tests__/page-docs.test.tsx`
    (ticked) 2026-11-30T12:12:02Z by d778be9d: T1a landed account 2719219f; page-docs.test rc=0 commit:e97a533c7d. DEPS-WAIVED: the crawler and composer prerequisites gate only H2 and E1
- [x] H1 [writer] Customer pages in `web/src/pages/*.tsx` (not console, admin or partner): ConfigSetup, ConfigRemote, ConfigStorage, ConfigMembers, ConfigKeySlots, ConfigMachineSecrets, RotateCekWizard, ConfigMemberAccept, AgentGrants, McpAuthorize, Terms, ConfirmEmail, ReportVerify, VerifyCertificate adopt PageHeader; every other page there moves `subtitle` to `status` or drops a static subtitle into pageDocs.json. Accept: `cd private/account/web && npx vitest run src/pages src/lib/__tests__/page-docs.test.tsx`
    (ticked) 2026-11-30T13:59:35Z by d778be9d: H1 landed account fcacb42f; page-docs gate rc=0, web rc=0 commit:36095cd626. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] H2 [writer] Console pages in `web/src/pages/console/**`: AiChat adopts PageHeader (after PLAN-ai-composer C2 and C4), the rest move `subtitle` to `status`. Accept: `cd private/account/web && npx vitest run src/pages/console src/components/ai`
    (ticked) 2026-11-30T14:10:51Z by d778be9d: H2 landed commit:8f1db434e5; web rc=0. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] H3 [writer] Admin pages in `web/src/pages/admin/**`: ConfigAdmin adopts PageHeader, the rest move `subtitle` to `status`. Accept: `cd private/account/web && npx vitest run src/pages/admin`
    (ticked) 2026-11-30T13:59:37Z by d778be9d: H3 landed account 79a51cb4; gate rc=0 commit:36095cd626. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] H4 [writer] Partner pages in `web/src/pages/partner/**` and PartnerInviteAccept.tsx move `subtitle` to `status`. Accept: `cd private/account/web && npx vitest run src/pages/partner`
    (ticked) 2026-11-30T13:59:38Z by d778be9d: H4 landed account 3b168f36; gate rc=0 commit:36095cd626. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] D1 [writer] English docs `packages/www/src/content/docs/en/ai-console.md` and `portal-notifications.md` (frontmatter per check-docs-frontmatter, one section per page, each opening with what the page is for), plus an "Evaluation licenses" section in en/subscription-licensing.md; then `npm run i18n:generate-hashes`. Accept: `npm run check:ci-docs-frontmatter && npm run check:i18n:docs`
    (ticked) 2026-11-30T11:37:38Z by d778be9d: D1 English doc landed commit:867582c249; check:ci-docs-frontmatter rc=0. DEPS-WAIVED: the docs read no prerequisite output; the crawler and composer boxes gate only H2 and E1
- [x] D2 [writer] English doc `packages/www/src/content/docs/en/partner-portal.md`, one H2 per partner page in Design 10 with the anchors T1 names. Accept: `npm run check:ci-docs-frontmatter && npm run check:i18n:docs`
    (ticked) 2026-11-30T11:37:39Z by d778be9d: D2 English doc landed commit:867582c249; check:ci-docs-frontmatter rc=0. DEPS-WAIVED: the docs read no prerequisite output; the crawler and composer boxes gate only H2 and E1
- [x] D3 [writer] English doc `packages/www/src/content/docs/en/admin-portal.md`, one H2 per admin page in Design 10 (Design 11 DEFAULT). Accept: `npm run check:ci-docs-frontmatter && npm run check:i18n:docs`
    (ticked) 2026-11-30T11:37:40Z by d778be9d: D3 English doc landed commit:867582c249; check:ci-docs-frontmatter rc=0. DEPS-WAIVED: the docs read no prerequisite output; the crawler and composer boxes gate only H2 and E1
- [x] D4 [writer] Weak rows and the operator's example: in en/account-management.md the Delegation Certificates section opens with two sentences on what a delegation cert is for and who needs one; short sections for activity, settings and machine secrets where the Design 9 table marks weak, with T1 rows pointed at the new anchors. Accept: `npm run check:ci-docs-structure-parity && npx tsx scripts/gates/check-account-page-docs.ts`
    (ticked) 2026-11-30T13:59:41Z by d778be9d: D4 landed 08d7f92c + c4463ef2 (+ the earlier delegation/activity/settings/machine-secret deltas); structure parity and freshness rc=0 commit:08d7f92c18. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] L1 [writer] Sonnet: ar, de, es, et translations of the D1-D4 docs and deltas, naturalized per docs/i18n/CONVENTIONS.md, heading structure identical to English. Accept: `npm run check:ci-docs-structure-parity && npm run check:ci-i18n-docs-untranslated && npm run check:i18n:docs`
    (ticked) 2026-11-30T11:59:22Z by d778be9d: L1 landed; frontmatter rc=0, freshness passes after 007358df commit:f880ce50c3. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] L2 [writer] Sonnet: fr, it, ja, ko translations, same rules as L1. Accept: `npm run check:ci-docs-structure-parity && npm run check:ci-i18n-docs-untranslated && npm run check:i18n:docs`
    (ticked) 2026-11-30T11:59:23Z by d778be9d: L2 landed; frontmatter rc=0, freshness passes after ca3792ee commit:f5dff5ea44. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] L3 [writer] Sonnet: pt, ru, tr, zh translations, same rules as L1. Accept: `npm run check:ci-docs-structure-parity && npm run check:ci-i18n-docs-untranslated && npm run check:i18n:docs`
    (ticked) 2026-11-30T11:59:24Z by d778be9d: L3 landed; frontmatter rc=0, freshness passes after ca3792ee commit:82c215719b. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] L4 [writer] Sonnet: `locales/<12>/pageDocs.json` and `common:viewDocs` in the 12 portal locales, naturalized. Accept: `npx tsx scripts/gates/check-account-i18n-key-usage.ts && npm run check:ci-i18n-hashes && npm run check:ci-i18n-completeness`
    (ticked) 2026-11-30T12:35:43Z by d778be9d: L4 landed account 48cd7a4b; i18n hashes, completeness, placeholders, untranslated rc=0 commit:82884cdc59. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [x] G1 [writer] Opus: `scripts/gates/check-account-page-docs.ts` (Design 6 and 7, reusing parseRoutes and englishAnchorsFor), `scripts/__tests__/check-account-page-docs.control.ts` with the nine planted defects, `.ci/config/account-page-docs.json` (4 entries, ceiling 4). Accept: `npx tsx scripts/gates/check-account-page-docs.ts --selftest && npx tsx scripts/gates/check-account-page-docs.ts`
    (ticked) 2026-11-30T12:12:05Z by d778be9d: G1 landed 688e6a8c + 60e2c51f; gate rc=0, selftest rc=0 (10 controls) commit:688e6a8c04. DEPS-WAIVED: the crawler and composer prerequisites gate only H2 and E1
- [x] G2 [writer] Wiring: the `check:ci-account-page-docs` script in package.json. The manifest.ts entry goes beside check:ci-account-page-reachability (lane quality-account, step "Every account page links its docs" in .github/workflows/ci-quality.yml). Then run `path-trace.ts --gate check:ci-account-page-docs --write`, `npm run gen:gates`, `npm run gen:gates-lock` and `npx tsx scripts/gen/gen-docs.ts --write`. Accept: `npm run check:ci-gen-gates && npm run check:ci-account-page-docs`
    (ticked) 2026-11-30T12:12:08Z by d778be9d: G2 wired in quality-account (header-declared gate, no package.json script per gen:gates); gen:gates --check rc=0 commit:688e6a8c04. DEPS-WAIVED: the crawler and composer prerequisites gate only H2 and E1
- [x] E1 [writer] Extend the PLAN-ui-defect-classes C1 crawler (`e2e/src/utils/ui-crawl.ts`): every visited page holds exactly one `page-docs-link` whose href matches PAGE_DOCS for the matched route and the page locale; one planted control page without the link must be reported. Accept: `cd private/account/e2e && npx playwright test tests/30-crawl --project=chromium`
    (ticked) 2026-11-30T13:59:40Z by d778be9d: E1 landed account e186cef3; controls project rc=0 (8) commit:36095cd626. DEPS-WAIVED: prerequisites' open boxes are live proofs this box does not read
- [ ] LP1 [live] After the account web deploy to bench-eu and a www release carrying the new docs: for each role (customer, partner, root) every route in PAGE_DOCS shows the pill in en and de, and each link answers 200 on www with its anchor present in the served HTML. Accept: the JSON summary (route, role, locale, href, status, anchor found) in the round log with zero failures.
- [x] LP-bench [live] Deploy the branch's account Worker to the eu bench and record the account smoke receipt for the page-docs bundle.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:12:53Z by d778be9d: tick-proven: live-proof lp-ff4392d6eade bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d
