# Release channels: what is true today, where the text disagrees, and a cleanup

Read-only investigation, 2026-12-03. Evidence is file:line or commit sha.

## 1. What each channel means TODAY

| Layer | edge | stable |
|---|---|---|
| (a) CLI binary (R2 `releases/cli/{edge,stable}/`) | Every merge to main, no soak (`cd-release-edge.yml`; `release:local --channel edge`). Default of `install.sh`, `install.ps1` (`packages/www/public/install.sh:47`) and the CLI (`packages/shared/src/config/defaults.ts:710`). | Promoted from edge by dispatch-only `cd-release-stable.yml` after a 7-day soak or a weekly-fleet waiver. Also the `publish_stable` hotfix lane. Asked (`RELEASE_ASKED`). GitHub "Latest" badge and Docker `:latest` follow stable (release-process.md:89, installation.md:93). |
| (b) Account, proxy, mcp, signer, www Workers | ONE shared set per region: `account-<r>`, `proxy-<r>` on `<r>.rediacc.cloud` (`regions.json`: eu, us, asia), `www` on `www.rediacc.com`. All carry `ENVIRONMENT="edge"` (`workers/account/wrangler.eu.toml:18`, `workers/proxy/wrangler.eu.toml:17`, `workers/www/wrangler.toml:12`, `proxy_configs.py:44-45`). Bench: `bench-<r>.rediacc.cloud`, `ENVIRONMENT="bench"`, which `cliUpdateChannel` also maps to edge. Deployed free by `release:local --channel edge --workers-only`. | NO shared stable Workers exist (PLAN-product-domain-rename ruling 5; deploy skill SKILL.md:13). "Stable" for Workers means only the company Workers: `COMPANY_ENVIRONMENT = "stable"` (`proxy_configs.py:78`, `:325`). |
| (c) Enterprise company Workers | n/a (rings start with bench and the shared fast tier) | `<company>.rediacc.cloud` and `<company>-proxy.rediacc.cloud`, `ENVIRONMENT=stable`, so the account server tells the CLI `updateChannel: stable` (`private/account/src/app.ts:177-180`, `:224`, `:360`). Released by `cd-enterprise-release.yml`: bench, fast tier, then rings canary, small, medium, large (pauses 24 h and 48 h). Operated with `./run.sh enterprise add/reapply/update/release/...` (`.ci/rediacc_ci/enterprise/cli.py`). |

Who uses what:
- Public customers (eu, us, asia): the edge Workers and the edge CLI.
- Bench: the edge CLI.
- Enterprise companies: company Workers on stable, and CLI stable. A company CLI gets stable through server-info: `install.sh:221-238` auto-detects `.updateChannel` from `REDIACC_SERVER_URL` while the script is still on its default, and writes `account.updateChannel`.
- On-premise: `ENVIRONMENT` defaults to `production`, which maps to stable (`app.ts:179`, `env.ts` default). The on-premise doc says so.

The remembered enterprise deploy `.sh` does not exist as a tracked script (`git ls-files '*.sh'` has none for it). The old bash twins were deleted (`363a35892d`, `cf878bca05`, 2026-10). Enterprise deploy is now Python: `./run.sh enterprise ...`, `rediacc_ci.release.rings_run` and `cd-enterprise-release.yml`. A customer's own box installs with `rdc server install` (`private/account/docs/enterprise.md:30`).

There is no separate enterprise company installer. Companies use the public `install.sh` and auto-detect stable from their server.

The operator's phrase "edge is eu/asia/bench" omits `us`. `regions.json` has eu, us and asia as shared edge regions.

## 2. Disagreements, one row each

| # | Location | Says | Code or ruling says |
|---|---|---|---|
| 1 | `packages/www/src/content/docs/en/release-channels.md:24` ("Stable is the default") and the 12 locale twins (ar:19 and others) | Stable is the default for everyone. | Installers default to edge since `e357da3b1f` (2026-11-08); CLI default since `2fcea3aeff` (2026-11-14). |
| 2 | `release-channels.md` table row "Best for: Production and paid workloads" vs "Early access and evaluation" | Edge is for evaluation. | Edge is the public production tier (ruling 5, `2adc2e509b`). |
| 3 | `packages/www/src/content/docs/en/subscription-licensing.md:44` | Edge accounts get doubled limits and cannot buy paid plans. | Doubling and `billingGuard` removed (`subscription.ts:262-270`: "environment never changes them"; no `billingGuard` or `isEdge` left; ruling 5, W9). Locale twins (ar:177, ru:178, ...) carry it too. |
| 4 | `private/account/web/src/i18n/locales/en/subscription.json:4` `edgeChannelNotice` | "Paid plans are only available on the stable channel." | Key is unused by any ts or tsx file (dead copy), and wrong. Remove in all locales. |
| 5 | `packages/www/src/content/docs/<locale>/account-management.md:85` (ar) | Edge accounts show an "Edge" badge and 2x limits. | No such badge or limits remain. |
| 6 | `release-channels.md` "One product, two channels" | "Both connect to the same product ... channels differ only in how soon". | True for the CLI binary, but the doc never says which audience gets which. Public Workers have no stable. |
| 7 | `docs/agent-reference/release-process.md:115` | "bench, the fast tier (the shared release, with the 7-day soak)". | The shared Workers ship with no soak (release-process.md:18; SKILL.md:46: "soak applies to the CLI channel and the rings' fast tier, never to the public Workers"). The phrase contradicts line 18. |
| 8 | `CLAUDE.md` "Release Channels" and release-process.md:18-19 | edge public, stable for enterprise, CLI promoted by dispatch. | Matches the code. Gap: does not say what a company or on-premise CLI defaults to, or that "stable" has no shared Worker. |
| 9 | `packages/cli/src/i18n/locales/en/cli.json:2720` | "Set release channel (stable or edge)". | Free-form R2 segment, `pr-N` also legal (`update.ts:374`). Minor. |
| 10 | `installation.md:37` | Package repos: "Replace `stable` with `edge` for the edge channel." | Install script and CLI default to edge, but package repo URLs are shown stable-first. The default differs by install route (script edge, apt/rpm stable, Docker `:latest` stable). |
| 11 | Docker `:latest` = stable, GitHub Latest = stable (release-process.md:89, installation.md:93) | Public "latest" names stable. | Public default (install.sh) is edge. Two meanings of "default" in one product. |
| 12 | Memory note `project_tiers_naming_design.md` (2026-11-05) | `www.rediacc.com` fast tier, `enterprise.rediacc.com` dedicated, `*.rediacc.com` region hosts. | Superseded: `.cloud` product domain, per-company `<company>.rediacc.cloud` (PLAN-product-domain-rename; PLAN-enterprise-isolation ruling 12). The note is stale and could mislead. |
| 13 | `private/account/src/types/env.ts` ENVIRONMENT enum `['edge','production','stable','bench','preview']` | Three names (`production`, `stable`) map to one channel. | `production` is a legacy name for stable. |
| 14 | `.claude/skills/deploy/SKILL.md:46-49` | `release:local --channel stable` is refused outright, stable is dispatch-only. | `release-process.md:106,111` and commit `2b1ab46ec7` (2026-11-27) say it is allowed behind `RELEASE_ASKED`; `d12ea3a5bb` (2026-12-03) re-states "dispatch-only". The docs disagree. Verify `.ci/rediacc_ci/release/local.py` before editing. |
| 15 | `install.sh:23-31` comment | Describes channel resolution. | Correct, but never states that company servers pull stable through server-info. |

## 3. History

- 2026-03-29, `f71454fc5c`: release channels introduced. `UPDATE_DEFAULTS.CHANNEL: 'stable'`, `install.sh` defaulted to stable. Edge was a beta channel with its own Worker pair (`edge-rediacc-*`), `billingGuard`, 2x limits and persistent D1 (release-process.md:23 correction). The release-channels doc (`ada8fa55fa`, 2026-09-15) says "Stable is the default".
- 2026-11-05: operator design talk (tiers and naming memory note). Ruling 5 of PLAN-product-domain-rename: "Business and every shared plan ride the fast tier with no soak. Billing opens on it. Edge's 2x limits are removed." Ruling 12: "internal tier name `enterprise`; channels stay `edge` and `stable`." The stable and edge Worker pairs collapse into one shared set on `rediacc.cloud`.
- 2026-11-08: `e357da3b1f` installers default to edge. `5cc5f4a621` stable workflow drops its Worker jobs. `abc292b1b7` and `1c88d0973e` rewrite release-channels for `.cloud` and "one product" (but kept "Stable is the default").
- 2026-11-13: `2adc2e509b`, "operator ruling 2026-11-13T05:02Z channel docs": edge serves the public regions with no soak, stable is the CLI channel for company Workers through rings. `2099b8d971` adds `--branch-release`.
- 2026-11-14: `2fcea3aeff` CLI default edge. `4189895d36` and `2e00dd9d98` name edge as the default in installation docs and locales. The release-channels page was missed.
- 2026-11-16 (ASKED:2026-11-16T09:19Z): stable promotion becomes manual, dispatch only (PLAN-retire-nightlies-and-mentions).
- 2026-11-27: `2b1ab46ec7` adds `release:local --channel stable` behind a proven ask. 2026-12-03: `d12ea3a5bb` "stable promotion is dispatch-only".

So "stable is the default" was true from 2026-03-29 to 2026-11-08 for installers, and until 2026-11-14 for the CLI. It was never corrected in `release-channels.md`.

## 4. Suggested single model

Name the two things by AUDIENCE, keep the channel ids `edge` and `stable` (ruling 12; no rename of R2 paths):

- edge = the public service. Shared Workers eu, us and asia, bench, and the CLI everyone gets by default. No soak. Paid plans live here.
- stable = the enterprise and self-hosted line. Company Workers, on-premise servers (`ENVIRONMENT=production`), and any CLI pointed at them. 7-day soak, promoted by dispatch, rolled out by rings.
- Defaults by audience: public `install.sh`, `install.ps1`, `rdc update` with no config: edge. Any CLI whose config names a server: that server's `updateChannel` (already implemented). Packages and Docker: state the channel explicitly rather than calling one "default".
- One sentence to reuse everywhere: "edge is the public service, stable is the enterprise line; both are the same product."

### Cleanup plan (one plan-sized change, `PLAN-release-channel-consistency`)

1. Docs, English then re-translate the delta to 12 locales: `release-channels.md` (rewrite default and audience; drop the "evaluation" wording), `subscription-licensing.md:44`, `account-management.md` (edge badge sentence in locales), `installation.md` (package repo paragraph and Docker tags: state which channel each route uses), `account-security.md` and `tools.md` channel bullets in locales, `on-premise.md` (`production` means stable).
2. Portal copy: delete `edgeChannelNotice` from `private/account/web/src/i18n/locales/*/subscription.json` (submodule first).
3. CLI text: `cli.json` `commands.update.channelDescription` (`stable`, `edge` or `pr-N`) across locales.
4. Agent docs: `release-process.md:115` (remove "with the 7-day soak" from the fast tier), reconcile the `release:local --channel stable` statement in `SKILL.md:46-49` with `release-process.md:106-111` after checking `.ci/rediacc_ci/release/local.py`. Add the audience table (section 1) to `release-process.md` and one line to CLAUDE.md "Release Channels".
5. Naming debt: collapse `ENVIRONMENT` values `production` and `stable` (`env.ts`, `app.ts:179`, `proxy_configs.py`, well-known) into `stable` only, default `stable` for self-hosted. Optional and small; code and test change.
6. Stale memory note `project_tiers_naming_design.md`: mark superseded by the `.cloud` model.
7. Gate: a `check-*` that fails when a docs page says "Stable is the default" or the `edgeChannelNotice` key returns (control: plant the phrase and see it fail).
8. Verify live, not by assumption: `curl https://eu.rediacc.cloud/account/api/v1/.well-known/server-info` shows `updateChannel: edge`; a company host shows `stable`.

## Decisions for the operator

1. Public default and "Latest": keep edge as the default for install scripts and the CLI (already true), and what of Docker `:latest` and the GitHub "Latest" badge? Recommended: leave them on stable but document them as "the enterprise line", so no one reads them as the default. Lowest risk, no tag churn.
2. Meaning of stable: confirm "stable = enterprise and self-hosted line, 7-day soak, dispatch-only promotion", with public edge keeping paid plans and no soak. Recommended: confirm (the code and rulings 5 and 12 already do this), and rewrite `release-channels.md` around audience rather than "evaluation vs production".
3. `release:local --channel stable`: allowed behind `RELEASE_ASKED` (release-process.md, `2b1ab46ec7`) or refused (deploy skill, `d12ea3a5bb`)? Recommended: allowed only behind the ask, because 2026-11-27 is a later explicit ruling. Fix the skill to match, after reading `local.py`.
4. Packaging: one comprehensive plan this session (docs, portal copy, locales, agent docs, drift gate, `ENVIRONMENT` collapse), or docs and copy only first? Recommended: one plan, with the `ENVIRONMENT` collapse as the last box (a code change, so bench deploy proof first).
