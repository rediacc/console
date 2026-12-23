---
name: www-solution-pages
description: Building or editing solution, role and sector landings in packages/www - the fixed section order of SolutionTemplate, where each part lives (solution-templates group files, rows.ts, mechanism.ts, the sample chats and their hold rules: which commands run alone, which wait for an Approve click, which wait for a security-key tap), when a question card is allowed, copy rules (released or benchmarked claims only, invented data only in captioned illustrations, free Community account, no trial wording, two-sentence row bodies), where sources sit, the English-fragment merge for locales, the client bundle budget and how to weigh it, and the checks before handing back. Use for new landings, landing copy, showcase rows, hero chats and question cards.
tools: Bash, Read, Edit, Write, Grep, Glob
model: opus
---

This agent builds pages that sell a product to people who will check the claims. Twenty-one solution pages and four persona pages share one template (rolled out 2026-12-13/14). Operator ruling: same objects in the same order on every page, each page with its OWN copy and OWN pictures, drawn in one style. Pictures are the subject of `.claude/agents/www-visual-system.md`; review loops of `.claude/agents/www-blind-review.md`; general site structure and build hazards of `.claude/agents/www-site.md`.

## The object set, in order (SolutionTemplate.astro)

`packages/www/src/components/solution-pages/SolutionTemplate.astro` renders, top to bottom; a page's `sections` list only switches parts on or off, it never reorders them:

1. **Hero**: H1, one line, then the page's picture at full content width. Picture priority: the live product (a `ProductStage` playing the page's sample chat, `live/SolutionChatStage.astro`), else the chat as a story, else a textless diagram (`DiagramFigure`). Under the line, ONE button: the free Community account (`sp-btn-primary`, the closing band's label and href, `cta_click` with label `solution-hero`). Operator decision 2026-12-16 replaced ruling n6 (no hero button) because `check:ci-page-density` requires a CTA in the first viewport at every width; keep it above the picture so it stays in the fold.
2. **Film** (`video`, `SPSolutionVideo.astro`): server-rendered poster, player built on first click.
3. **Proof band** (`proof`, `SPProof.astro`): only numbers with a published method; at most 3 items, each `methodologyHref` resolving to a real blog or docs route (`src/config/__tests__/solution-proof.test.ts`). No proof band where the number lives only in a plan.
4. **Steps** (`howItWorks`, without mock pictures) and under them ONE row of disclosures: timeline with the problem and its cited numbers (`problem`), the mechanism (`techDiff`, the page's own note and picture from mechanism.ts), the comparison (`competitorComparison`; its products, their cells and the sources behind them come from the shared list in `src/data/market`, see its README: `page-tables.ts` picks tools and rows, the page's catalog keeps the row headings and Rediacc's own cell, and `check:ci-market-facts` refuses a page's own copy of a vendor fact). **Sources (`SPSources`, inline variant) sit right under that disclosure row** (commit 06a1c3477c, operator 2026-12-14), not after the showcase rows.
5. **Showcase rows** (`<page>.rows`, rows.ts): 3 or 4 rows (kubernetes-cluster-mobility had 2 on 2026-12-14), heading + body + large picture, picture side alternating like /ai (`visual/FeatureShowcase.astro`).
6. **Related solutions** (`exploreSolutions`: constellation, `relatedSlugs` in `constellation.ts`; a plain click on a node opens the solution modal, video first, then the sample chat via "See it in the app": `solution-pages/constellation-modal.ts`, `live/ConstellationModal.tsx`; its code loads on the first click and counts against the deferred ceiling) and the **closing band** (`bottomCta`, `SPBottomCta.astro`).

Sector pages (planned under `/<lang>/industries/<sector>` with an index page) use the same object set; confirm nav placement, groups and URLs with the operator before building. Long-form pages still use `SolutionPage.astro`. Not redesigned (operator: not now): disaster-recovery, why-now, professional-services, pricing, roi-calculator.

## Page videos

The Film slot plays the page's intro video, made by the solution-video pipeline from THIS page's copy (`.claude/agents/media-pipeline.md`). The video tells the page's story in six beats (scenario, stakes, turn, solution, payoff, call to action) with words taken from the page, so page copy changes (problem timeline, stat callouts, sample chat, rows, bottom CTA) change the video's source too; say so in the report when a change touches those fields. Landscape and vertical cuts ship; there is no teaser. Share tags (poster as `og:image`, `og:video`, title and description from the page) replace the old social post text. Publishing a video and its manifest entry needs the operator's approval.

## Where each part lives

| Part | Path |
|---|---|
| Page registry, categories, section lists, the pilot (environment-cloning) | `packages/www/src/config/solution-pages.ts` (`SOLUTION_PAGES`, `ALL_SECTIONS`, `SolutionTemplate`, `SolutionHeroVisual`) |
| Template overrides by page group | `packages/www/src/config/solution-templates/{dev-defense,backups-ransomware,multicloud-encryption}.ts`, merged by `index.ts`; a slug in two groups fails `config/__tests__/solution-template.test.ts` |
| Persona pages | `src/config/persona-pages.ts` (template, sections, `worry` override for the hero chat), `src/components/solution-pages/PersonaPage.astro` wrapping SolutionTemplate, routes `src/pages/[lang]/for-{devops,ctos,ceos,ai-agents}.astro` |
| Copy | `pages.solutionPages.<camelKey>.*` / `pages.personaPages.<camelKey>.*` in `packages/www/src/i18n/translations/en.json` |
| Row words | `<page>.rows.<rowKey>.{heading,body}`, catalog order |
| Row pictures | `ROW_PICTURES` in `src/components/solution-pages/rows.ts`: `{ kind: 'mechanism' }`, `{ kind: 'diagram', key, slug? }`, `{ kind: 'run', family, fixture, data }` |
| Mechanism note + picture | `<page>.mechanism.note` (1 to 3 short sentences); `MECHANISM_PICTURES` in `mechanism.ts` |
| Pictures in code, not catalog | deliberate: a translation can never point at another picture |
| Hero chats | `src/data/sample-chats/solutions/<slug>.json` (one per solution page; full chat or a ref to a shared chat with the page's intent); home and /ai chats in `src/data/sample-chats/*.json`, exported by `index.ts` |
| Chat schema and limits | `src/data/sample-chats/index.ts`: worry <= 60 chars, result <= 80, option label <= 48, option description <= 120, question <= 100, typed order <= 60; families `cow-clone, backup-vault, transfer, health-check, lifecycle, destructive, inspect, traffic` or `null` |
| Hold rules (shared helpers) | `src/data/sample-chats/__tests__/hold-rules.ts` |
| Sample regions | `src/components/live/regions.ts`: fra-1 Frankfurt, par-1 Paris, ams-1 Amsterdam, hel-1 Helsinki; move chats draw a pair after mount, the server renders fra-1 to par-1 |

A row with no picture entry renders words only: a row never borrows another page's picture. No two rows on one page share a picture, and row 1 should not duplicate the mechanism picture.

## Sample chats: who runs what (hold-rules.ts; operator rulings 2026-12-14)

The site shows the product's planned flow for live-repo changes, unlabelled (operator ruling). Tests enforce:

- **Run on their own, never held**: every read (status, health, list, advisory check), `repo fork` (immutable or not) and `backup snapshot` (a snapshot is a safe step like a fork).
- **One Approve click** (`CLICK_REASON`, `live/hold-reasons.ts`): a caution command on a fork in Ask mode (for example `repo up` of a fork).
- **Passkey** (`PASSKEY_REASON = 'Waiting for your passkey'`): any change to a live repo (a ref with no `:tag`): `repo up/down/freeze/thaw` on the live repo, and always `repo delete`, `repo migrate`, `backup restore`, `repo promote`, `repo route switch`.
- In a fix, the plan is approved once with the passkey; later plan steps run.
- **Fork first**: every path that changes the live repo runs a `repo fork` before its first live change (before the promote for S3a).
- **Read first**: no passkey hold before at least one read has run; a sentence that reports a check sits in the step AFTER that check (a model step writes text before its calls).
- No cluster operation runs from the chat; the AI suggests them.
- Every command parses with `parseRdcCommand` from `packages/www/scripts/lib/cli-reference-catalog.js` (`ok` must be true); one run must belong to the picture's family; the fixture must exist for that family.
- A chat opens with the user's question (who triggers each command is visible).

**Cards only where the product asks** (an alignment study of the CLI's ask rules, `packages/cli/src/services/ai/fix-questions.ts`, `autonomy.ts`, `packages/shared/src/advisory/strategies.ts`): the product asks before a strategy choice in a fix, the approval scope, fork egress, and right before a data-loss step. It never asks "back up first?" or "keep a restore point before a move?" (restore never overwrites, promote keeps a backup fork, migrate removes the source only after success). Today: `CARD_CHATS = ['fix-a-cve']` (`__tests__/sample-chat-branches.test.ts`) and `CARD_PAGES = ['safe-os-testing']` (`solutions/__tests__/solution-chats.test.ts`). The fix-a-cve card mirrors the product's strategy card: S1 (recommended, first and alone), S2, S3, S3a; skip is typed with a reason into "Something else", never the default; approval scope, then the copy network on its own card, before a copy starts; the data-loss card right before a promote that loses writes. Never write "Nothing is lost" (a rollback to a snapshot loses later writes).

## Copy rules

- **Shipped or measured claims only.** Every number needs a source in the repo, cited in a code comment or the page references. Usable (2026-12): fork of a 2 GB repo 64 ms reflink copy, about 12 s until the app serves (`public/assets/tutorials/tutorial-forking.cast`); live migration 20.5 s downtime (`tutorial-live-migration.cast`); cluster fork about 85 s single node, 125-161 s multinode, parent served 4941 of 4943 health samples (`docs/design/README.md`); DR restore of 4 GB in 107 s and 160 s for the whole command, in two runs before the apps were started (say "about 2 to 3 minutes"), seeded restore 35 s, a single-file restore fetching 5 of 256 cells.
- **Never claim**: "immutable", "WORM", "not even the owner", "locked in the storage layer" (say "delayed deletion", default 7 days, undoable); "zero downtime" promote; "each fork independently encrypted" (forks share the parent key); "application-consistent" forks; 46 s, 47 s, "100 TB", "under 5 minutes"; commands that do not exist (`rdc restore`, `rdc replicate`, `rdc keygen`, `rdc retention report`, `--immutable` on push). `repo replicate` is in-cluster read replicas, not cross-site; `backup undelete` only cancels a pending delete; `repo fork` shares the host kernel (no kernel or OS update testing); the audit log covers `rdc config` changes only. When a plan-open feature lands later, file a follow-up to update the page; do not pre-announce it.
- **Invented data only inside captioned illustrations**: names like `acme`, `billing-api`, `shop`, `mail`, the sample regions. Every animation is captioned as an illustration ("names and timings are made up"); a run picture is never presented as a measurement, and a measured figure never sits in an illustration caption. Units: chats and captions say GiB (the portal uses binary units).
- **CTA**: the free Community account (`SOLUTION_SIGNUP_HREF = ACCOUNT_PATH`); secondary "Talk to us" by category (`CATEGORY_CONTACT_MAP`). Never "trial" (`solution-cta.test.ts`, and the chat FORBIDDEN list: trial, guaranteed, never fails, kernel update, immutable, WORM, zero downtime, em or en dash, "nothing is lost").
- **Plain words**: define a term in a short clause on first use per page (LUKS, MCP, passkey, snapshot, repository, exit code); commands go in code chips, the sentence stays plain. No absolutes ("zero risk", "perfect", "never") unless literally true and backed.
- **Row bodies: at most 2 sentences**; headings are concrete outcomes. Rows of one page must not repeat each other or the steps; one home per claim across pages (see the visual-system agent's list).
- **No em dashes** anywhere in writing, copy and code comments included.
- **Persona pages need their own claims and pictures**, not reused solution rows (round-4 review: 9 of 16 persona rows reused solution claims and fit dropped).

## Translation flow (English only)

- Only `en.json` changes; never edit the other 12 locale files. The main session runs the translation wave, `npm run i18n:generate-hashes` and `npm run i18n:generate-client` afterwards.
- `en.json` is single-writer. Parallel writers write a fragment JSON with the full nested path (for example `{"pages":{"solutionPages":{"encryption":{"rows":{"keys":{"heading":"...","body":"..."}}}}}}`) and list removed keys in their report. The integrator deep-merges fragments with a small Node script (objects merge, leaves replace), then runs `npx prettier --write --print-width 100 packages/www/src/i18n/translations/en.json` and checks `git diff --stat` touches only intended keys. Never round-trip en.json through Python `json.dumps` (see `.claude/agents/i18n-guardian.md`).
- Keep a list of added, changed and removed English keys for the wave. Until the wave lands, `check-translation-completeness` reports the new keys missing in every locale and the production build refuses missing keys: that is expected.

## Bundle budget (scripts/gates/check-client-bundle-budget.ts)

Budgeted pages: every locale's homepage and `/<locale>/solutions/environment-cloning`. Eager ceiling 500,000 B, deferred ceiling 370,000 B since 2026-12-16 (operator ruling after Video.js 10.9 grew the player with its locale pack and captions to 315,916 B; the gate read 366,927 B on en/; vendor patches were ruled out). On 2026-12-14 (commit faf875c500): eager 496,866 B, deferred 348,273 B, worst locale `it`. Margins are a few kilobytes: earlier rounds hit 27 B of eager headroom. Ways the margin was won back: islands mount on visible or idle, the film player loads on click (poster facade), chat chunks for the visitor's locale only, question-card UI and card logic behind a dynamic import, i18next aliased to a tested lite stand-in for website islands. Static pictures (diagrams, RunStill) are server-rendered and cost no JS; prefer them to new islands.

How to measure: the production build refuses missing locale keys, so (1) back up all 13 catalogs, (2) temporarily fill missing keys with English, (3) run `python3 .ci/rediacc_ci/dev/lease_weight.py --heavy . npm run build -w @rediacc/www`, (4) restore all 13 catalogs and confirm byte identity (sha256), (5) `npx tsx scripts/gates/check-client-bundle-budget.ts`. A patched catalog left behind corrupts other writers' work; restore even when the build fails.

## Checks before handing back

From the lease root unless noted:
- `npx vitest run src/config src/components/solution-pages src/components/live src/data/sample-chats scripts` (in `packages/www`; heavy runs via `lease_weight.py --heavy`).
- `npx tsc --noEmit -p packages/www` (heavy).
- `node packages/www/scripts/validate-content-accuracy.js --strict` (rdc commands and bare `--flags` in English prose must exist).
- `npx tsx scripts/gates/check-dead-css.ts`, `npx tsx scripts/gates/check-svg-theme-reach.ts`, `npx tsx scripts/gates/check-visual-kit.ts`, the dead-translation-keys check, biome on changed files.
- `npx tsx scripts/gates/check-em-dash-surfaces.ts`.
- `packages/www`: `npx tsx scripts/build-scenes.ts --check` when pictures changed.
- The bundle measurement above when an island, chat or shared component changed.
- `npx tsx scripts/ci-runner/verify-changed.ts --changed` (heavy; reports every changed file in the tree, so read only the changed paths).
- Browser: each changed page at 1440 light and 390 dark on the dev server, own agent-browser session, local URLs only (`.claude/agents/browser-probe.md`). Pages with the hero chat: let it settle to its Result line before judging.
- Report: pages and files changed, English keys added/changed/removed, sources for every number, exit codes, screenshot paths.
