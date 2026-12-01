# Live round 2026-12-01 (bench-eu runner)

## PLAN-ui-defect-classes C2: live crawl after the account and proxy redeploy (account head 13004a7271fc, deployed 06:22Z, proxy 06:26Z)

Command: `PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile bench-login-eu -- bash -c 'cd private/account/e2e && CRAWL_ORIGIN=https://bench-eu.rediacc.cloud npx playwright test -c tests/30-crawl/playwright.crawl-live.config.ts'` rc=1 (findings in the admin crawl). Customer 0 and partner 0 findings; admin 15 findings on four routes, so C2 stays open.

```json
{
 "report": "test-results/crawl-bench-20261201T062645Z.json",
 "origin": "https://bench-eu.rediacc.cloud",
 "at": "2026-12-01T06:37:19.130Z",
 "session": {
  "unlocked": true,
  "consolePagesLocked": []
 },
 "totals": {
  "visits": 254,
  "findings": 15,
  "byClass": {
   "http-error": 4,
   "stuck-loader": 10,
   "missing-docs-link": 1
  }
 },
 "visitsByRole": {
  "customer": 211,
  "admin": 30,
  "partner": 13
 },
 "findingsByRole": {
  "customer": 0,
  "admin": 15,
  "partner": 0
 },
 "findings": [
  {
   "role": "admin",
   "cls": "http-error",
   "url": "/account/admin/delegation-certs",
   "evidence": "GET /account/api/v1/configs/b58c2f1a-9d34-4e6b-8f21-6c0d94a7c0f1 answered 500"
  },
  {
   "role": "admin",
   "cls": "http-error",
   "url": "/account/admin/ai-credits",
   "evidence": "GET /account/api/v1/admin/ai-credits/reconcile answered 403"
  },
  {
   "role": "admin",
   "cls": "http-error",
   "url": "/account/admin/security-incidents",
   "evidence": "GET /account/api/v1/admin/security-incidents answered 403"
  },
  {
   "role": "admin",
   "cls": "http-error",
   "url": "/account/admin/partner-quotes",
   "evidence": "GET /account/api/v1/configs answered 500"
  },
  {
   "role": "admin",
   "cls": "stuck-loader",
   "url": "/account/admin/ai-credits",
   "evidence": "visible 8000 ms after load: <div>"
  },
  {
   "role": "admin",
   "cls": "stuck-loader",
   "url": "/account/admin/ai-credits",
   "evidence": "visible 8000 ms after load: <div>"
  },
  {
   "role": "admin",
   "cls": "stuck-loader",
   "url": "/account/admin/ai-credits",
   "evidence": "visible 8000 ms after load: <div>"
  },
  {
   "role": "admin",
   "cls": "stuck-loader",
   "url": "/account/admin/ai-credits",
   "evidence": "visible 8000 ms after load: <div>"
  },
  {
   "role": "admin",
   "cls": "stuck-loader",
   "url": "/account/admin/security-incidents",
   "evidence": "visible 8000 ms after load: [data-testid=data-table-grid] IncidentsTitleStatusAware atOpen"
  },
  {
   "role": "admin",
   "cls": "stuck-loader",
   "url": "/account/admin/security-incidents",
   "evidence": "visible 8000 ms after load: <div>"
  },
  {
   "role": "admin",
   "cls": "stuck-loader",
   "url": "/account/admin/security-incidents",
   "evidence": "visible 8000 ms after load: <div>"
  },
  {
   "role": "admin",
   "cls": "stuck-loader",
   "url": "/account/admin/security-incidents",
   "evidence": "visible 8000 ms after load: <div>"
  },
  {
   "role": "admin",
   "cls": "stuck-loader",
   "url": "/account/admin/security-incidents",
   "evidence": "visible 8000 ms after load: <div>"
  },
  {
   "role": "admin",
   "cls": "stuck-loader",
   "url": "/account/admin/security-incidents",
   "evidence": "visible 8000 ms after load: <div>"
  },
  {
   "role": "admin",
   "cls": "missing-docs-link",
   "url": "/account/admin/ai-credits",
   "evidence": "0 page-docs-link elements, expected exactly one"
  }
 ]
}
```

## Other boxes this round

- PLAN-cli-vocabulary 7f2be113 LP-bench: `worklist.py --live-proof d778be9d agent/plans/PLAN-cli-vocabulary.md 7f2be113 --write --tick` rc=0, receipt VERIFIED lp-934a5f8be4b4, box ticked.
- PLAN-console-form-layout 9c1a7e85: browser probe rc=0 (.ci/cache/pause/d778be9d/lp/form-layout-probe.json, form-layout-list-rule.json, screenshots form-layout-*.png). The UI clauses hold at 1366px and Pixel 7 width. The live_proof record is refused by the VM ladder.
- PLAN-console-dock-prompt 980d9633: browser probe rc=0 (dock-prompt-probe.json, dock-*.png). Every clause holds except the reply, which answers AI_PROFILE_UNRESOLVED in the Agent bench org. The live_proof record is refused by the VM ladder.
- PLAN-ai-composer 47ed2510 and PLAN-ai-context-feedback b890cc02: blocked. `bench_ai_provider smoke --region eu` passes on the eu-bench CLI config's store, but the Agent bench org store, which the browser unlocks, has no AI profile, so every chat turn answers AI_PROFILE_UNRESOLVED.
- account-smoke boxes 002c7f42 and 8a3dcaef: `--live-proof` dry run rc=1, NOT_VERIFIED ladder: no VM receipt admits the head tree (backup-check receipt stale-gitlink for private/renet). The backup drill rerun ended rc=1 (423 of 427 assertions passed).
- PLAN-page-docs dacb49c1 LP1: waits on a www release. www.rediacc.com answers 404 for portal-notifications, partner-portal and admin-portal in en and de, /en/docs/ai-console answers 301 to /en/docs/web-console, and commit 867582c249 is not on origin/main.
