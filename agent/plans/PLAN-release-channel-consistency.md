# PLAN: release channel consistency -- edge is the public service and stable the enterprise and self-hosted line, named by audience on every surface; Docker `:latest` and the GitHub Latest badge follow edge; the deploy skill admits `release:local --channel stable` behind RELEASE_ASKED; one `stable` ENVIRONMENT value; a drift gate keeps it so

Status: approved -- ASKED:2026-12-03T10:45Z (operator /ask on agent/d778be9d/release-channels-review.md, recorded in agent/d778be9d/ux-rulings.md "Release channels": one consistency plan now; the ids stay `edge` and `stable`, described by audience; Docker `:latest` and the GitHub "Latest" badge move to edge; `release:local --channel stable` is allowed behind RELEASE_ASKED).
Owner: d778be9d.
First-Seen: 2026-12-03.
Updated: 2026-12-03.
Priority: P1 -- the www release-channels page in 12 locales still says stable is the default, the docs promise edge accounts doubled limits, an Edge badge and no paid plans (all removed), the installation page and the agent release doc name stable as Docker `:latest` and GitHub Latest while the edge release already pushes `:latest`, and the deploy skill refuses a stable path the code admits.
Depends-On: no-dep -- every box builds on code already in the tree; the 12-locale docs translation wave owed by /docs-sync (.ci/config/docs-sync-state.json `owed`) and PLAN-page-docs.md touch the same www pages, which `Concurrency:` orders, not a box dependency.
Concurrency: parallel -- phases are file-disjoint and run in the order `Depends on` names; the www locale twins (L1, L2) ride or follow the /docs-sync translation wave and never run beside it on the same page; K2 edits the shared gate wiring (package.json, scripts/ci-runner/gates.lock.json, .github/workflows/ci-quality.yml, .ci/config/gate-costs.json, docs/agent-reference/ci-gates.md) and runs alone on those files; E1 edits private/account/src files other plans share (app.ts, services/auth.service.ts, services/org.service.ts) and lands after any open box of another live plan on the same file.
Owns: agent/plans/PLAN-release-channel-consistency.md, packages/www/src/content/docs/*/release-channels.md, packages/www/src/content/docs/*/installation.md, packages/www/src/content/docs/*/subscription-licensing.md, packages/www/src/content/docs/*/account-management.md, packages/www/src/content/docs/*/on-premise.md, packages/www/src/content/docs/*/account-security.md, packages/www/src/content/docs/*/tools.md, private/account/web/src/i18n/locales/*/subscription.json, private/account/web/src/i18n/locales/.translation-hashes.json, packages/cli/src/i18n/locales/*/cli.json, packages/cli/src/commands/__tests__/update.test.ts, packages/shared/src/cli-contract/data/contract.generated.ts, docs/agent-reference/release-process.md, docs/agent-reference/ci-gates.md, .claude/skills/deploy/SKILL.md, CLAUDE.md, .github/workflows/cd-release-stable.yml, .github/workflows/cd-release-edge.yml, .github/workflows/ci-quality.yml, .ci/rediacc_ci/release/local.py, .ci/rediacc_ci/release/create_github_release.py, .ci/rediacc_ci/release/mark_production.py, .ci/rediacc_ci/deploy/promote_r2_to_stable.py, .ci/rediacc_ci/deploy/deploy_www.py, .ci/rediacc_ci/tests/test_release_local.py, .ci/rediacc_ci/tests/test_release_create_github_release.py, .ci/rediacc_ci/tests/test_release_mark_production.py, .ci/rediacc_ci/tests/test_deploy_promote_r2_to_stable_backfill.py, .ci/rediacc_ci/quality/release_channel_claims.py, .ci/config/release-channel-claims.json, .ci/rediacc_ci/tests/gates/test_gate_release_channel_claims.py, package.json, scripts/ci-runner/gates.lock.json, .ci/config/gate-costs.json, private/account/src/types/env.ts, private/account/src/app.ts, private/account/src/middleware/tracing.ts, private/account/src/services/otel.ts, private/account/src/services/auth.service.ts, private/account/src/services/org.service.ts, private/account/src/services/partner-application.service.ts, private/account/src/services/partner-customer.service.ts, private/account/src/routes/portal.ts, private/account/web/src/api/types.ts, private/account/tests/integration/edge-environment.test.ts, private/account/tests/integration/cli-upgrade-channel.test.ts, workers/proxy/src/index.ts, workers/proxy/src/__tests__/index.test.ts
Live-Proof: bench -- the account surface (the ENVIRONMENT collapse and server-info's updateChannel), the www docs, the CLI help text and the proxy's telemetry default all admit bench; renet and the CLI remote paths are not changed.

## Rulings

- R1 (ASKED:2026-12-03T10:45Z): one consistency plan now, covering docs, the 12 locales, portal copy, CLI text, agent docs and skills, the drift gate and the `ENVIRONMENT` collapse (the review's decision 4).
- R2 (same answer): the channel ids stay `edge` and `stable` (no R2 path or tag rename, PLAN-enterprise-isolation ruling 12), and every surface describes them by audience. edge is the public service: the shared Workers on `<region>.rediacc.cloud` (eu, us, asia), www and bench, and the default of the install scripts and the CLI, with no soak and with paid plans. stable is the enterprise and self-hosted line: company Workers released through rings, on-premise servers, and any CLI pointed at them, behind a 7-day soak and promoted by hand.
- R3 (same answer): Docker `:latest` and the GitHub Release "Latest" badge follow edge. A self-hosted user who wants the enterprise line pins `:stable`; the release note and the docs say so.
- R4 (same answer): `release:local --channel stable` is allowed behind `RELEASE_ASKED`, as the 2026-11-27 ruling (`2b1ab46ec7`) and `local.py` already do; the deploy skill is corrected to match.
- Reused sentence for every surface: "edge is the public service, stable is the enterprise line; both are the same product."

## Context (checked 2026-12-03 against the tree)

1. The CLI default is edge (`UPDATE_DEFAULTS.CHANNEL: 'edge'`, packages/shared/src/config/defaults.ts:710); install.sh resolves `REDIACC_CHANNEL`, then the stored `account.updateChannel`, then `edge` (packages/www/public/install.sh:23-47, `write_install_config` default at :202); install.ps1 does the same (packages/www/public/install.ps1:31, :42, :82).
2. The account server maps `production` and `stable` to the stable channel and everything else to edge (`cliUpdateChannel`, private/account/src/app.ts:172-180), served as `updateChannel` by server-info (private/account/src/app.ts:343, :359-362). `ENVIRONMENT` is `z.enum(['edge','production','stable','bench','preview'])` with default `'production'` (private/account/src/types/env.ts:445-448) and the `Environment` type at private/account/src/types/env.ts:676; no D1 table stores the value. 22 `'production'` literals outside NODE_ENV checks sit in private/account/src and web/src, among them private/account/src/middleware/tracing.ts:73, private/account/src/services/otel.ts:45, private/account/src/services/auth.service.ts:182 and :797, private/account/src/services/org.service.ts:415, private/account/src/services/partner-application.service.ts:159, private/account/src/services/partner-customer.service.ts:67 and :122. The portal types `environment?: 'edge' | 'production' | 'onpremise'` (private/account/web/src/api/types.ts:479), while private/account/src/routes/portal.ts:240-261 answers `Environment | 'onpremise'`.
3. The shared Workers carry `ENVIRONMENT = "edge"` (.ci/rediacc_ci/deploy/proxy_configs.py:44-45, :257), company Workers `"stable"` (:78, :325), bench `"bench"` (:217). `CHANNEL_TOKENS` (:98) is a foreign-name guard, not a channel vocabulary, and keeps `production` so a stray name still reds. The proxy's own telemetry fallback is `DEFAULT_ENVIRONMENT = 'production'` (workers/proxy/src/index.ts:93).
4. Docker `:latest` ALREADY follows edge in code: the edge release retags renet, rdc and server from `:edge` to `:<V>` with `--push-latest` (.github/workflows/cd-release-edge.yml:396-400, .ci/rediacc_ci/release/local.py:755-770), and no stable path pushes `:latest`. `--skip-if-exists` returns before the `:latest` push when `:<V>` already matches (.ci/rediacc_ci/docker/retag_image.py:244-250), so a retry leaves `:latest` where it was. The docs disagree: packages/www/src/content/docs/en/installation.md:93 reads "`:stable` (also `:latest`)", and docs/agent-reference/release-process.md:89 reads "Latest is stable".
5. The soak promotion retags only renet and rdc to `:stable` (.github/workflows/cd-release-stable.yml:212-224 loops `renet rdc`; .ci/rediacc_ci/release/local.py:77-78 `STABLE_IMAGES = ("renet", "rdc")`, :1254-1257), while the `publish_stable` hotfix lane also retags `server` (.ci/rediacc_ci/deploy/promote_docker_to_stable_hotfix.py:43-46, :76). `ghcr.io/rediacc/server:stable` therefore moves only on a hotfix, which breaks R3's "pin `:stable`" for on-premise. `rdc server install` defaults to `${WK_IMAGE_REGISTRY}/server:latest` (packages/cli/src/services/server/common.ts:22; packages/www/src/content/docs/en/on-premise.md:50).
6. The GitHub Latest badge follows stable: an edge Release is created with `--latest=false` (.ci/rediacc_ci/release/create_github_release.py:339-340), and only `mark_production` moves Latest (`gh release edit <V> --latest`, .ci/rediacc_ci/release/mark_production.py:368), called by .github/workflows/cd-release-stable.yml:324 and .ci/rediacc_ci/release/local.py:1269. Three readers treat Latest as "the stable version": `create_github_release.release_state` and `start_tag` (:115-160, the `stable` field of the body and of `cli/v<V>/release-notes.json`, :189), `mark_production.backfill` (:191-230) and `promote_r2_to_stable.latest_release_version` (.ci/rediacc_ci/deploy/promote_r2_to_stable.py:646-653, cross-check at :719-724).
7. `release:local --channel stable` exists and asks: the module docstring (.ci/rediacc_ci/release/local.py:1-10), `STABLE_ASK_REFUSAL` (:69-73), the refusal before anything is read, dry run included (:2784-2789), and `stable_main` (:2855-2884). The deploy skill says it "is refused outright" (.claude/skills/r-deploy/SKILL.md:46-50), and docs/agent-reference/release-process.md:3 says stable "is CI/CD only" while :106 and :111 name the local path.
8. The rings: bench, then the fast tier (the shared release, with no soak), then the company rings wait `SOAK_DAYS` (7) after the fast tier took the version (.ci/rediacc_ci/release/rings.py:3, :260-277). docs/agent-reference/release-process.md:115 calls it "the fast tier (the shared release, with the 7-day soak)", which reads as a soak on the public Workers.
9. English www: packages/www/src/content/docs/en/release-channels.md:24 already names edge the default, but :20 rates Stable "Production and paid workloads" and Edge "Early access and evaluation", :24 says "Production and paid workloads select Stable", and :29 says a release "is promoted to Stable" after 7 days as if automatic, while promotion is by hand since 2026-11-16. packages/www/src/content/docs/en/subscription-licensing.md:63 promises edge doubled limits and no paid plans; packages/www/src/content/docs/en/account-management.md:27 promises an Edge badge in the sidebar (no such badge exists: the only `'Edge'` strings in private/account/web/src are browser names). packages/www/src/content/docs/en/installation.md:37-81 shows every package route on `stable` and :106 says stable "receives a release after seven days".
10. The 12 locale twins are older than the English pages: packages/www/src/content/docs/de/release-channels.md:16 reads "Stable ist der Standard"; the locale on-premise.md twins (de:185-188 and 11 others) document `ENVIRONMENT=production` as the default and `ENVIRONMENT=edge` with "2X Community" limits, which the English page no longer carries; the locale account-security.md and tools.md twins carry 2 to 3 channel mentions each against 0 in English.
11. Portal copy: `subscription.edgeChannelNotice` ("Paid plans are only available on the stable channel") sits in 13 locale files plus `.translation-hashes.json` (:5153) and no ts or tsx file reads it.
12. CLI text: `commands.update.channelDescription` reads "Set release channel (stable or edge)" and `invalidChannel` "Use stable or edge." (packages/cli/src/i18n/locales/en/cli.json:2720, :2722), while the channel is a free-form R2 segment with `pr-N` legal (packages/cli/src/commands/update.ts:374) and `invalidChannel` fires only on an empty value (:38-39).
13. The memory note `project_tiers_naming_design.md` (2026-11-05: `www.rediacc.com` fast tier, `enterprise.rediacc.com`, `*.rediacc.com` region hosts) is superseded by the `.cloud` product domain and per-company `<company>.rediacc.cloud` (PLAN-product-domain-rename, PLAN-enterprise-isolation ruling 12).

## Design

### D1. The audience model, one paragraph everywhere

Every surface that explains channels uses the R2 model and the reused sentence. Defaults are stated per route, never as one global "default": the install scripts and `rdc update` with no server use edge; a CLI whose config names a server takes that server's `updateChannel` (company Workers and on-premise answer stable); the package repos, npm and Docker examples name their channel explicitly, edge first, with "replace `edge` with `stable` for the enterprise line". Promotion to stable is described as by hand after the 7-day soak, or at once for a critical hotfix. The words "evaluation", "early access", "beta", "doubled limits", "Edge badge" and "paid plans only on stable" leave every page.

### D2. Docker `:latest` and the server image

`:latest` already moves with each edge release (Context 4), so the work is truth in the docs plus two code fixes. First, the soak promotion retags `server` to `:stable` beside renet and rdc, in cd-release-stable.yml and in `STABLE_IMAGES` (with `--image-path` for the server path, as the edge rows do). Second, a retry whose `:<V>` already matches skips the `:latest` push, so the edge step list (local.py and cd-release-edge.yml) gains one explicit `:latest` row per image after the retags, run only when the version is the newest `v*` tag (the same test D3 uses). `rdc server install` keeps `server:latest` as its default (R3, Open ruling 3), and on-premise.md names `--image ghcr.io/rediacc/server:stable` for the enterprise line.

### D3. The GitHub Latest badge follows edge

`create_github_release` passes `--latest` when the version is the newest `v*` tag, and `--latest=false` when it completes an older version's Release (a retry or an orphan), so a late retry never takes the badge from a newer version.
The `stable` field of the body and of `release-notes.json` reads the version `cli/stable/manifest.json` names on the public releases origin, the read local.py already makes for `cli/edge/manifest.json` (:1907), so it no longer depends on the badge.
`mark_production` keeps the moving `production` tag and drops `gh release edit --latest`; its docstring states that Latest is edge and `production` is the stable marker. Both backfill cross-checks (`mark_production.backfill`, `promote_r2_to_stable.latest_release_version`) compare their newest row with the version the `production` tag points at.
The first edge release after the landing moves the badge by itself, with no manual edit. The commit that lands D3 carries a `Release-Note:` trailer naming the change for users: Docker `:latest` and the GitHub Latest release follow the edge channel, and the enterprise line pins `:stable`.

### D4. Agent docs and the skill

release-process.md gains the audience table (the review's section 1: CLI binary, shared Workers, company Workers per channel) in *Release channels*, line 3 names both stable paths (the dispatch and the asked local entry), :89 becomes "Latest is edge" per D3, and :115 reads "the fast tier (the shared release, no soak), then the company rings, which wait 7 days after the fast tier took the version" per rings.py. The deploy skill's stable paragraph states both paths behind `RELEASE_ASKED` with the local command line from .ci/rediacc_ci/release/local.py:4, and keeps the dispatch line. CLAUDE.md *Release Channels* gains one sentence: a company or on-premise server answers `updateChannel: stable`, so a CLI pointed at it follows stable, and no shared Worker runs stable.

### D5. The drift gate

`ci-release-channel-claims` (`.ci/rediacc_ci/quality/release_channel_claims.py`, rules in `.ci/config/release-channel-claims.json`) judges three kinds of rule, each with `must_match` and `must_not_match` examples run on every pass so a pattern edited into vacuity or over-reach reds first (the retired-terms shape):

- Phrase rules over the English surfaces: packages/www/src/content/docs/en/**, packages/www/src/i18n/translations/en.json, docs/**/*.md, CLAUDE.md, .claude/skills/**, .claude/commands/**, .claude/agents/**, private/account/web/src/i18n/locales/en/*.json, packages/cli/src/i18n/locales/en/cli.json, and the comments of packages/www/public/install.{sh,ps1} and .ci/rediacc_ci/release/*.py. A line fails when it names stable as the public default (`stable is the default`, `defaults? to stable` outside a server-info context), rates edge as evaluation, beta or early access, promises edge doubled or 2x limits, an Edge badge or paid plans only on stable, says "Latest is stable" or "`:stable` (also `:latest`)", or says `release:local --channel stable` is refused.
- Code facts: `UPDATE_DEFAULTS.CHANNEL` is `'edge'`; install.sh and install.ps1 default to `edge`; every `--push-latest` in local.py and cd-release-edge.yml sits on an edge row; no stable row pushes `:latest`; `create_github_release` passes `--latest` for the newest version; `mark_production` never runs `release edit --latest`; `edgeChannelNotice` is absent from every portal locale; `cliUpdateChannel` maps `edge` and `bench` to edge and `stable` to stable.
- Locale twins: every locale twin of a guarded www page (release-channels, installation, subscription-licensing, account-management, on-premise) carries the current English `sourceHash`, so a stale twin holding the old claim fails whatever its language.

Controls: each rule plants its violation into a temporary copy of the real file and must red; the clean tree is green; a corpus of zero files is CANNOT RUN (exit 77), never green. agent/** is out of scope, since plans and reviews quote the old claims as history. No suppression marker exists.

### D6. One stable ENVIRONMENT value

`ENVIRONMENT` becomes `z.enum(['edge','stable','bench','preview'])` with default `'stable'`, so a self-hosted server with no value is on the stable line as today. `cliUpdateChannel` maps `stable` to stable, `preview` to its pr-N, the rest to edge. A value of `production` is refused at env parse with a message naming `stable` (clean break, Open ruling 2). The `'production'` defaults in the service signatures and the telemetry fallbacks (private/account/src/middleware/tracing.ts:73, private/account/src/services/otel.ts:45, workers/proxy/src/index.ts:93) become `'stable'`; the portal type at private/account/web/src/api/types.ts:479 becomes `Environment | 'onpremise'` from the server's union. The CLI's own telemetry `deployment.environment` (packages/shared/src/config/defaults.ts:119) names a telemetry environment, not a channel, and stays out of scope.

## Boxes

### Phase 1: English www docs

- [ ] D1 [writer] Rewrite packages/www/src/content/docs/en/release-channels.md per D1: the compare table by audience (edge "the public service: eu, us, asia, www and bench; paid plans; no soak", stable "the enterprise and self-hosted line: company Workers through rings, on-premise servers; 7-day soak"), the defaults per route including server-info, promotion by hand after the soak or at once for a critical hotfix, and the reused sentence; "evaluation" and "Production and paid workloads select Stable" removed. Accept: `npm run check:ci-prose-style` rc 0 and `npm run check:ci-i18n-www-content-accuracy` rc 0.
  Needs: none
- [ ] D2 [writer] packages/www/src/content/docs/en/installation.md per D1 and D2: each package route names its channel with edge first and "replace `edge` with `stable` for the enterprise line", the Docker tags line reads `:edge` (also `:latest`), `:stable` for the enterprise line and `:<version>` for an immutable pin, and :106 says stable takes a release by hand after 7 days on edge. Accept: `npm run check:ci-prose-style` rc 0 and `npm run check:ci-i18n-www-docs-cli-usage` rc 0.
  Needs: none
- [ ] D3 [writer] English residue per D1 and D2: subscription-licensing.md:44 (doubled limits and no paid plans removed), account-management.md:20 (the Edge badge sentence removed), packages/www/src/content/docs/en/on-premise.md:50 (`:latest` follows edge; `--image ghcr.io/rediacc/server:stable` for the enterprise line; a server with no `ENVIRONMENT` answers stable to its CLIs). Accept: `npm run check:ci-prose-style` rc 0 and `npm run check:ci-i18n-www-content-accuracy` rc 0.
    (corrected 2026-12-20, d778be9d) subscription-licensing.md:44 now at packages/www/src/content/docs/en/subscription-licensing.md:63
    (corrected 2026-12-20, d778be9d) account-management.md:20 now at packages/www/src/content/docs/en/account-management.md:27
  Needs: none

### Phase 2: the 12 locales

- [ ] L1 [writer] Locales ar, de, es, et, fr and it: re-translate the delta of the five English pages D1-D3 changed through the naturalization pipeline (sonnet), and bring each twin of on-premise.md, account-security.md and tools.md to the English structure, dropping the `ENVIRONMENT=production` default, the "2X Community" edge limits and the stale channel bullets; hashes locked with `npm run i18n:generate-hashes`. Rides the /docs-sync translation wave when that wave holds these pages. Accept: `npm run check:ci-i18n-www-translation-freshness` rc 0 and `npm run check:ci-docs-structure-parity` rc 0 and `npm run check:ci-i18n-naturalization` rc 0.
  Depends on: D1, D2, D3.
  Needs: none
- [ ] L2 [writer] Locales ja, ko, pt, ru, tr and zh: the same work as L1 for the other six locales, through the same pipeline and hash lock. Accept: `npm run check:ci-i18n-www-translation-freshness` rc 0 and `npm run check:ci-docs-structure-parity` rc 0 and `npm run check:ci-i18n-naturalization` rc 0.
  Depends on: D1, D2, D3.
  Needs: none

### Phase 3: portal copy

- [ ] P1 [writer] Remove `subscription.edgeChannelNotice` from the 13 locale files under private/account/web/src/i18n/locales/*/subscription.json and from `.translation-hashes.json`, submodule commit first, gitlink by the lead. Accept: `! grep -rq edgeChannelNotice private/account/web/src` rc 0 and `npm run check:ci-i18n-account-key-usage` rc 0 and `npm run check:ci-dead-translation-keys` rc 0.
  Needs: none

### Phase 4: CLI text

- [ ] C1 [writer] `commands.update.channelDescription` reads "Set the release channel: edge (the public service), stable (the enterprise line) or pr-N" and `invalidChannel` reads "The channel name is empty. Use edge, stable or pr-N." in packages/cli/src/i18n/locales/en/cli.json, then the 12 locales through the pipeline (sonnet); tests first in packages/cli/src/commands/__tests__/update.test.ts: the help text names edge, stable and pr-N, and an empty `--channel ''` prints the new message and exits non-zero. The lead regenerates packages/shared/src/cli-contract/data/contract.generated.ts on the landed tree. Accept: `cd packages/cli && npx vitest run src/commands/__tests__/update.test.ts` rc 0 and `npm run check:ci-cli-contract` rc 0 and `npm run check:ci-i18n-completeness` rc 0 and `npm run check:ci-i18n-cli-key-usage` rc 0.
  Needs: none

### Phase 5: agent docs and skills

- [ ] A1 [writer] docs/agent-reference/release-process.md and CLAUDE.md per D4: the audience table in *Release channels*, line 3 naming the dispatch and the asked local entry, :89 "Latest is edge" with `production` as the stable marker, :115 the fast tier with no soak and the company rings waiting 7 days after it, and the one CLAUDE.md sentence on server-info and the absent shared stable Worker. Accept: `npm run check:ci-prose-style` rc 0 and `npm run check:ci-anchor-integrity` rc 0.
  Depends on: G2.
  Needs: none
- [ ] A2 [writer] .claude/skills/deploy/SKILL.md:46-50 per D4 and R4: `release:local --channel stable` is admitted behind `RELEASE_ASKED=ASKED:<YYYY-MM-DDTHH:MM>Z`, the dry run included (.ci/rediacc_ci/release/local.py:69-73, :2784-2789), beside the dispatch line, with the 7-day soak named for the CLI channel and the company rings and never for the public Workers. Accept: `npm run check:ci-prose-style` rc 0 and `npm run check:ci-skill-size` rc 0.
  (corrected 2026-12-23, lead d778be9d) .claude/skills/deploy/SKILL.md:46-50 now at .claude/skills/r-deploy/SKILL.md:46-50
  Needs: none
- [ ] A3 [lead] Mark the memory note /home/developer/.claude/projects/-home-developer-console/memory/project_tiers_naming_design.md SUPERSEDED (2026-12-03, by the `.cloud` product domain, `<company>.rediacc.cloud` and this plan's audience model) in its first line, and change its MEMORY.md index line to say superseded. Accept: `grep -q SUPERSEDED /home/developer/.claude/projects/-home-developer-console/memory/project_tiers_naming_design.md` rc 0.
  Needs: none

### Phase 6: Docker tags and the GitHub Latest badge

- [ ] G1 [writer] Docker per D2 in .github/workflows/cd-release-stable.yml, .github/workflows/cd-release-edge.yml and .ci/rediacc_ci/release/local.py: the soak promotion retags `server` to `:stable` beside renet and rdc, the edge step list gains the newest-version `:latest` rows, the docstring at .ci/rediacc_ci/release/local.py:10 and the stable workflow comment at :262-267 say Latest is edge; tests first in .ci/rediacc_ci/tests/test_release_local.py: the stable steps retag renet, rdc and server to `:stable`, no stable step pushes `:latest`, the edge steps push `:latest` for all three images, and a retry of an older version pushes no `:latest`. Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_release_local.py -q` rc 0 and `npm run check:ci-workflows` rc 0 and `npm run check:ci-actionlint` rc 0 and `npm run check:ci-workflow-invariants` rc 0.
  Needs: none
- [ ] G2 [writer] GitHub Latest per D3 in create_github_release.py, mark_production.py and promote_r2_to_stable.py; tests first: the newest version's Release is created with `--latest`, an older version's with `--latest=false`, the body's and release-notes.json's `stable` field reads `cli/stable/manifest.json`, `mark_production` moves `production` and runs no `release edit`, and both backfills compare against the `production` tag's version. The landing commit carries D3's `Release-Note:` trailer. Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/test_release_create_github_release.py .ci/rediacc_ci/tests/test_release_mark_production.py .ci/rediacc_ci/tests/test_deploy_promote_r2_to_stable_backfill.py -q` rc 0.
  Needs: none
- [ ] G3 [lead] Local dry runs on the landed tree: `npm run release:local -- --channel edge --dry-run` prints the `:latest` rows for renet, rdc and server and the GitHub release row with `--latest`; `RELEASE_ASKED=ASKED:2026-12-03T10:45Z npm run release:local -- --channel stable --dry-run` prints the `server` retag to `:stable` and no `--latest`. Accept: both commands rc 0, with the printed rows recorded in the tick.
  Depends on: G1, G2.
  Needs: none
- [ ] G4 [lead] The dispatch dry run of the edited stable workflow from the branch: `gh workflow run cd-release-stable.yml --ref <live branch> -f dry_run=true`, then the job's selection summary read with `.ci/scripts/ci/ci-trace.py --wait`. Accept: the dispatched job succeeds and prints the version it would promote. GitHub-only: CI parity -- a workflow_dispatch reads the workflow file from the branch on origin, and no local runner executes GitHub Actions YAML.
  Needs: pushed-head
  Depends on: G1.

### Phase 7: the drift gate

- [ ] K1 [writer] The gate per D5, tests first in .ci/rediacc_ci/tests/gates/test_gate_release_channel_claims.py: each phrase rule, each code fact and the locale-twin hash rule reds on a planted violation in a temporary copy of the real file; every rule's `must_match` and `must_not_match` examples run; a clean fixture tree is green; an empty corpus exits 77. Files: .ci/rediacc_ci/quality/release_channel_claims.py and .ci/config/release-channel-claims.json. Accept: `PYTHONPATH=.ci python3 -m pytest .ci/rediacc_ci/tests/gates/test_gate_release_channel_claims.py -q` rc 0.
  Needs: none
- [ ] K2 [writer] Wire the gate: `check:ci-release-channel-claims` in package.json, its scripts/ci-runner/gates.lock.json entry with a contract traced by `npx tsx scripts/ci-runner/path-trace.ts --gate check:ci-release-channel-claims --write`, a step in the quality-content job of .github/workflows/ci-quality.yml, .ci/config/gate-costs.json, and a row in docs/agent-reference/ci-gates.md; the lead runs `npx tsx scripts/gen/gen-docs.ts --write` on the landed tree. Accept: `npm run check:ci-release-channel-claims` rc 0 and `npm run check:ci-gate-contract` rc 0 and `npm run check:ci-test-gate-wiring` rc 0 and `npm run check:ci-gen-gates` rc 0.
  Depends on: K1, D1, D2, D3, L1, L2, P1, C1, A1, A2, G1, G2.
  Needs: none

### Phase 8: the ENVIRONMENT collapse, behind a bench proof

- [ ] E1 [writer] Account per D6: env.ts enum and default, the `Environment` type, `cliUpdateChannel` and its comment in app.ts, the `'production'` defaults in tracing.ts, otel.ts, auth.service.ts, org.service.ts, partner-application.service.ts and partner-customer.service.ts, portal.ts's union and private/account/web/src/api/types.ts:479; tests first in tests/integration/edge-environment.test.ts and cli-upgrade-channel.test.ts: an unset ENVIRONMENT and `stable` answer `updateChannel: stable`, `edge` and `bench` answer edge, a preview answers its pr-N, and `production` refuses at env parse with a message naming `stable`. Accept: `cd private/account && npx vitest run tests/integration/edge-environment.test.ts tests/integration/cli-upgrade-channel.test.ts && npm run typecheck` rc 0.
  Depends on: K2.
  Needs: none
- [ ] E2 [writer] Console side per D6: `DEFAULT_ENVIRONMENT = 'stable'` in workers/proxy/src/index.ts with its test, and the deploy_www.py:173 comment naming `stable`; `CHANNEL_TOKENS` in proxy_configs.py keeps `production` as a foreign token (Context 3). Accept: `cd workers/proxy && npx vitest run src/__tests__/index.test.ts` rc 0.
    (corrected 2026-12-20, d778be9d) deploy_www.py:173 now at .ci/rediacc_ci/deploy/deploy_www.py:191
  Depends on: K2.
  Needs: none
- [ ] E3 [live] Bench proof of the collapse: deploy the branch to bench eu (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`), then `curl -fsS https://bench-eu.rediacc.cloud/account/api/v1/.well-known/server-info` answers `updateChannel: edge`, a bench company host from `./run.sh enterprise list --bench` answers `stable`, and a local account server started with no `ENVIRONMENT` answers `stable` while `ENVIRONMENT=production` refuses to start naming `stable`. Accept: the three answers and the refusal recorded in the tick.
  Depends on: E1, E2.
  Needs: bench-deploy

### Phase 9: live checks

- [ ] V1 [live] Server-info today: `curl -fsS https://<r>.rediacc.cloud/account/api/v1/.well-known/server-info | jq -r .updateChannel` prints `edge` for eu, us and asia and for bench-eu, and a company host from `./run.sh enterprise list` prints `stable`. Accept: the five answers recorded in the tick, each rc 0.
  Needs: none
- [ ] V2 [live] Docker tags: `docker buildx imagetools inspect` digests of `ghcr.io/rediacc/{renet,rdc,server}:latest` equal those of `:<newest edge version>`, and after the first stable promotion that carries G1, `ghcr.io/rediacc/server:stable` equals `:<stable version>`. Accept: the digests recorded in the tick.
  Depends on: G1.
  Needs: none
- [x] V3 [live] GitHub Latest: after the first edge release that carries G2, `gh api repos/rediacc/console/releases/latest --jq .tag_name` names the version `cli/edge/manifest.json` names, and the `production` tag still points at the stable version. Accept: both versions recorded in the tick. GitHub-only: CD -- the edge release cuts from origin/main, so the Latest flag reaches GitHub only once G2 is on main.
  Needs: pushed-head
  Depends on: G2.
    (corrected ASKED:2026-12-19T10:54Z) retired: the operator ruled the signed R2 release manifest the version source and GitHub Releases retired, so the GitHub Latest flag is no longer a channel signal; the release check reads `cli/edge/manifest.json` and `cli/stable/manifest.json` directly (`.ci/rediacc_ci/release/check_existing_release.py`, worklist #1ff907c2).
    (ticked) 2026-12-19T13:20:36Z by d778be9d: retired by operator ruling ASKED:2026-12-19T10:54Z: the signed R2 release manifest is the version source and GitHub Releases are retired, so the GitHub Latest flag this box reads is no longer a channel signal; correction line at agent/plans/PLAN-release-channel-consistency.md:155
- [x] LP-bench [live] Deploy the branch to bench eu (`PYTHONPATH=.ci python3 -m rediacc_ci.ops.deploy_bench --region eu`) once E3 holds, and record the account smoke on that tree. Accept: `live_proof record` VERIFIED.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:12:23Z by d778be9d: tick-proven: live-proof lp-946e5ba3b29e bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

## Open rulings

1. Package-route examples. DEFAULT: installation.md shows the apt, rpm, apk, pacman and npm lines on `edge` with "replace `edge` with `stable` for the enterprise line", since R2 makes edge the public default; the package repos themselves are unchanged.
2. `ENVIRONMENT=production` on an existing self-hosted server. DEFAULT: refused at start with a message naming `stable` (clean break, CLAUDE.md rule 2); no alias.
3. `rdc server install` default image. DEFAULT: stays `server:latest` (edge) per R3, while that server answers its CLIs `stable`; on-premise.md names `--image ghcr.io/rediacc/server:stable` for the enterprise line. A default of `server:stable` would match the server's own channel and needs an operator answer.
4. Locale twins and /docs-sync. DEFAULT: L1 and L2 ride the owed 12-locale wave when it covers these pages, and run alone after D1-D3 otherwise.

## Risks

1. Moving the badge changes what `gh release view` and the GitHub page show without a flag; a reader expecting the soaked build follows the `production` tag or `cli/stable/`, which the docs now name.
2. The locale-twin hash rule makes any English edit of a guarded page red until its 12 twins follow; the five pages change rarely, and the rule names the stale twins.
3. A self-hosted server configured with `ENVIRONMENT=production` stops at start after E1 (Open ruling 2); the refusal names the fix.
