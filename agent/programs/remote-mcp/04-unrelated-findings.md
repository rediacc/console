# remote-mcp: unrelated findings

Defects and stale statements the program's writers met outside their own files (D7). Each row names the evidence and where it was seen; a later plan owns the fix. Rows below were read from the program's commit bodies and from the DO7 writer's own gate runs on 2026-12-03.

## Verified gone in program files

- `packages/cli/src/services/serve/sessions.ts`: `grep -c "org:team"` prints 0.
- "24h sliding expiration" in `packages/shared/src/config-schema/`: no match anywhere under `packages/*/src`.

## Findings

| # | Where | Evidence | Seen by |
|---|---|---|---|
| 1 | `packages/cli/src/services/ai/__tests__/provider.test.ts` reads `ANTHROPIC_API_KEY` | `PYTHONPATH=.ci python3 -m rediacc_ci.quality.env_registry` rc=1 on that variable | commit 4ee9cb8ea5 |
| 2 | `packages/shared/src/audit/__tests__/console-events.test.ts:85` and `packages/shared/src/forensics/__tests__/batch.test.ts:393` | `npx tsc --noEmit -p tsconfig.test.json` rc=1: TS2322 and TS2783, present before the change | commit a9605f4525 |
| 3 | `.ci/scripts/quality/check_bws_map.py` | `npm run -s check:ci-secret-supply` reports one stale evidence token there | commit 8ce7981337 |
| 4 | `packages/www/src/content/docs/<12 locales>/account-management.md` and `subscription-licensing.md` | `npm run -s check:ci-docs-structure-parity` rc=1: 6 headings vs English 7 (account-management), and a table-row gap (subscription-licensing); `validate-translation-freshness.js` lists both as stale in all 12 locales | DO7 run, 2026-12-03 |
| 5 | `packages/www/src/i18n/translations/*.json` pricing, privacy-policy and terms-of-service keys | `npm run -s check:i18n` rc=1: 7 changed and 8 new English keys (pages.pricing.*, pages.privacyPolicy.*, pages.termsOfService.*) without translations | DO7 run, 2026-12-03 |
| 6 | `packages/cli/src/i18n/locales` | `npm run -s check:i18n` rc=1: 6 changed and 15 new English keys (commands.vault.*, commands.config.field.*, commands.repo.secret.currentOption) without translations | DO7 run, 2026-12-03 |
| 7 | `private/account/web` locales and account-emails | `npm run -s check:i18n` rc=1: 135 new keys, 10 removed keys and 3 changed keys in account-web, 39 new keys in account-emails | DO7 run, 2026-12-03 |
| 8 | `packages/www/src/content/blog/<12 locales>/i-tested-rediacc-against-the-pocketos-incident.mdx` | `validate-translation-freshness.js`: sourceHash does not match the English source in all 12 locales (a link moved to `/en/docs/repositories-secrets`) | DO7 run, 2026-12-03 |

Items 4 to 8 are the reason `npm run -s check:i18n` stays red after the docs pages of this program are translated: they belong to other plans' surfaces.
