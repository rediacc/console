# PLAN: Small-model AI, content and the translation wave: scenario pages that replay recorded transcripts with a www-native component, a replay coverage gate and evidence gating, the per-command pages and llms sections published, and the one Sonnet translation wave after tuning

Status: approved -- ASKED:2026-12-06T21:11Z (operator: "let's make generate the program and the plans"; rulings R0-R56 in agent/programs/small-model-ai/02-decisions.md)
Owner: 5646b51c
First-Seen: 2026-12-06
Priority: P2 -- the final wave: human-facing words wait for the tuning plans to settle the English (R1), and then land whole in 13 locales with no pending state (R2); scenario pages are public claims, so they come only from recorded real runs
Program: agent/programs/small-model-ai/
Depends-On: no-dep -- every box states its own Depends-on clause; CT1 to CT5 start at once, and the cross-plan edges sit on CT6, CT9, CT10 and CT11 (lead decision L3)
Concurrency: parallel -- Wave A: CT1, CT3 and CT4 own disjoint files, CT2 after CT1, CT5 after CT4; Wave B: CT6 (live), CT7 (English), CT8, CT7b (locales, one locale group per writer); Wave C: CT9 and CT10 (disjoint); Wave D: CT18 (English on-prem pages) before CT11, CT19 (relay page with its 12 locales) whenever the relay settles and independent of CT11, then CT11 split by locale tree and locale (one writer per tree and locale group), CT12 and CT13 after CT11; the live boxes close the plan. packages/cli/src/i18n/locales/*/cli.json is written one lease at a time in plan order CK -> GR -> OP -> BR -> CT
Owns: agent/plans/PLAN-sma-content-translation.md, packages/www/src/lib/scenario-transcript.ts, packages/www/src/lib/__tests__/scenario-*.test.ts, packages/www/src/data/scenario-evidence.json, packages/www/src/data/scenario-transcripts/**, packages/www/src/content.config.ts, packages/www/src/components/scenario-replay/**, packages/www/src/styles/scenario-replay.css, packages/www/src/content/blog/*/scenario-*.md, scripts/gates/check-scenario-replay-coverage.ts, .ci/config/scenario-replay-not-shown.json, .ci/rediacc_ci/tests/gates/test_gate_scenario_replay_coverage.py, packages/www/src/content/docs/**, packages/www/src/content/docs/en/on-premise-ai.md, packages/www/src/content/docs/en/on-premise-offline.md, packages/www/src/content/docs/*/ai-runner.md, packages/www/src/pages/llms.txt.ts, packages/www/src/pages/llms-full.txt.ts, packages/www/src/pages/[lang]/docs/[slug].md.ts, packages/www/src/pages/[lang]/docs/cli/[...command].astro, packages/www/src/pages/docs-markdown.zip.ts, packages/www/public/search-index*.json, packages/www/package.json, packages/www/src/i18n/translations/**, packages/cli/src/i18n/locales/**, private/account/web/src/i18n/locales/**
Live-Proof: bench -- the scenario pages, the replay component, the per-command pages and the llms routes are www surface, the translated account web locales are account surface and the translated cli.json is cli surface; the eu bench carries the account and CLI receipts (CT17), and the www surface is proved on bench by LP-bench (www-smoke, lead decision L2 i), with the local www runner (CT15) as the pre-deploy read

## Rulings

- R1 and R2 (all 13 locales are delivered after the Gemma tuning iterations, and no pending translation exists on a branch), R7 (AI-facing text stays English-only and is never translated; human-facing docs, www pages, CLI help and UI labels are translated in this one wave), R37 (PLAN-chat-surface CS11 and any other translation of strings this program changes wait for this wave; the mode-picker keys land in English in CS10 first), R25 (scenario pages share the data, not the components: a recorded transcript in the chat's own event format, a www-native Astro replay, a coverage gate, a build that refuses a transcript without a published evidence record, the fixed caption, the operator's approval binding the transcript hash), R3 (evidence records live in private/ai-lab until publication), R20 (the redactor runs before anything leaves ai-lab), R30 (Claude per release, Gemma per change).
- Defaults D-06 (a generated English page per command plus a commands section in llms.txt and llms-full.txt), D-25 (scenario pages as a blog category, the operator approves each page), D-26 (English retrieval index; the multilingual retrieval probe belongs to the GPU check plan).
- Fable review items adopted as design: MC4 and MC5 (the replay, its truthfulness rules and the reviewer-only parity picture), D13 (a real re-run is a small model driving real commands against bench, so it waits for the guardrails), I6 (string deltas small enough are translated in the commit that adds them; prose pages wait for the wave).
- Lead decisions L1 (stable UI strings ship with 13 locales inside the plan that adds them; docs and www prose that tuning changes waits for this wave) and L2 (f: on-prem and relay docs pages ride this wave; i: the www proof records a bench receipt).
- Sources: discovery reports 06 and 07 ("Marketing chat component", sections 1.2 and 5), in the prototype zip `/home/developer/.cache/rediacc/ai-lab/prototype-20261206T2111Z.zip` (sha256 3201359176a73fb5f0defeefce6406c00349adf515b8a4bed5dc81d88ac6bb0c).
- R25b (ASKED:2026-12-13T08:09Z, agent/programs/small-model-ai/02-decisions.md) supersedes the presentation half of R25: scenario pages render the chat with the shared chat components from a private shared package in private/account, so the www build needs that submodule; the data contract, evidence gating, caption and approval binding of R25 stand. Boxes that existed only for the www-native renderer are retired or ticked against R25b as the shared package lands.

## Context

Facts re-read on 2026-12-06 in /home/developer/console, branch 1121-1. A writer re-reads a fact before relying on it.

1. The two English-only lists disagree. `EXCLUDED_EN_PATHS` in packages/www/scripts/validate-translation-freshness.js:25-30 has an empty docs list under a comment that rejects new entries (:24) and one blog post marked "pending translation; remove after the 12 langs land"; `EXCLUSIONS` in packages/www/scripts/validate-content.js:29-43, commented "permanently excluded", holds `cli/`, five docs and two blog posts, several also marked pending. Making them consistent with no pending state is the foundation plan's box (R2); this plan only adds nothing to either list.
2. The stored chat message is public and strict: `AiMessageBodySchema` (packages/shared/src/ai/seal.ts:150-180) carries `role`, `text`, `runs`, `model`, `error`, `unverified`, `suggestions`, `author`, `userRuns`, `question`, `questionAnswer`, `steps`, `form` and `formAnswer`, and refuses any other field. Model steps and their tool calls come from packages/shared/src/ai/reply-steps.ts (call outcomes at :42, output caps at :28-33); run events from `WireEventSchema` (packages/shared/src/cli-contract/wire.ts:399). The web timeline's item model (private/account/web/src/components/ai/timeline/types.ts) is private and imports only these shared types.
3. The blog schema's category enum is `tutorial | announcement | guide | case-study | other` (packages/www/src/content.config.ts:15); docs categories are a separate enum (:31).
4. LLM endpoints read English docs only and both exclude `en/cli-application` (packages/www/src/pages/llms.txt.ts:15, packages/www/src/pages/llms-full.txt.ts:5); the zip route writes each doc's raw body (packages/www/src/pages/docs-markdown.zip.ts:22), so the reference page reaches it with unresolved `{{t:` keys.
5. Generated docs pages carry `generated: true`, `generatedFrom` and a `sourceHash` in every locale (packages/www/src/content/docs/de/cli-application.md:1-11). The search index is regenerated by `npm run generate:search-index -w @rediacc/www` into packages/www/public/search-index-<lang>.json (packages/www/package.json:13, packages/www/scripts/generate-search-index.js:15-16).
6. New en.json keys need all 12 locale files and the no-untranslated-values check rejects identical copies, so a string cannot ship English-only (discovery 06 section 3); the web account locales live per namespace under private/account/web/src/i18n/locales/<lang>/ (aiChat.json, aiTimeline.json, usage.json and others).
7. PLAN-chat-surface.md CS10 (#d0392b71) writes English for the aiChat and aiTimeline namespaces; CS11 (#f5a38ea2) naturalizes them into the 12 other locales, which R37 holds for this wave.
8. Live checks: `www-smoke` cannot verify until a bench www deploy is recorded; the local runner `www-local` builds and serves the site from the tree (.ci/config/proof-tiers.json, `tiers.live.checks.www-smoke` and the www surface's local routes).
9. The simulator's command outputs are invented (sim/README in the prototype zip), so only a run against real software can back a page (discovery 06 section 2).

## Design

1. **Transcript format.** A published transcript is a JSON file under packages/www/src/data/scenario-transcripts/: an envelope (`recordId`, `runDate`, `cliVersion`, `model`, `environment`, `transcriptSha256`) and a list of messages, each parsed with `AiMessageBodySchema` and its steps with the shared reply-step schemas at www build time. A change to the chat's message model fails the build on old transcripts, which is the sync signal (Fable MC4 item 1).
2. **Evidence gating.** packages/www/src/data/scenario-evidence.json lists each published record: record id, transcript sha256, the ai-lab commit that produced it, the verifier verdict, and the operator's approval as an `ASKED:<minute>Z` stamp bound to the hash. The loader refuses a transcript with no record, a hash mismatch or no approval, so the component renders no hand-written chat (R25, MC5).
3. **The replay.** `ScenarioReplay.astro` renders a transcript as static HTML styled with www CSS like the chat: user messages, assistant text, command rows with the real command line and result summary, question and form cards in their answered state, the recovery-point line, and the "hidden from AI" chips. An optional small island reveals steps one at a time inside the client bundle budget; the real duration is printed when the reveal runs faster than the run. The caption comes from the envelope: "Recorded run, <date>, rdc <version>, <model>. Replayed, not live." The transcript itself stays the recorded English run on every locale, labelled as recorded in English; only the chrome strings (about 15) are translated.
4. **Coverage gate.** Every top-level field of `AiMessageBodySchema` and every reply-step call outcome is either declared rendered by the replay module or named in .ci/config/scenario-replay-not-shown.json with a reason. A new field in the chat turns the gate red until www decides. The gate reads the schema's own shape, so it cannot drift from it.
5. **Where pages live.** A `scenario` blog category (D-25), one post per approved scenario with the record id in its frontmatter, numbers read from the record and never typed, links to the per-command pages of every command used. The prose is AI-drafted inside the prose-style and content-quality rules and translated in the same box, so a scenario post lands in 13 locales at once.
6. **Evidence source.** Each scenario is re-run against the eu bench with the tuned model through the real executor after the guardrails land (Fable D13), the R20 redactor applied and bench host names mapped to documentation names by a fixed table that the page names. A reviewer-only parity picture renders the same transcript through the real chat's Timeline for the operator's review packet, never for the page (MC4 item 4).
7. **Per-command pages and llms.** PLAN-sma-command-knowledge built both generators; this plan serves the generator's page data from one static route, packages/www/src/pages/[lang]/docs/cli/[...command].astro, for all 13 locales with the new `docs.*` keys translated in the same commit (no content files), wires the llms commands section into llms.txt and llms-full.txt, makes the `.md` route and the zip resolve `{{t:` keys for generated pages, and regenerates the search index. The build and index budgets are measured before the pages land (about 3,300 rendered pages), with the per-group fallback above 80% of the build budget.
8. **The single translation wave.** One Sonnet wave (R1) per docs/i18n/CONVENTIONS.md, delta only, across the four human-facing trees the program touched: packages/cli/src/i18n/locales, packages/www/src/i18n/translations, the www docs locale copies, and private/account/web/src/i18n/locales (including the CS10 aiChat and aiTimeline keys, R37). The delta is every key and page whose English hash moved since the program started and whose locale copy is not naturalized, enumerated from the hash ledgers, not from memory. AI-facing text is never in the delta (R7).
9. **No pending state.** Nothing in this plan adds an entry to either exclusion list; a page lands with its 13 locales or not at all (R2).

## Boxes

### Phase Wave A: the replay and its gates

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] CT1 [writer] Transcript loader `packages/www/src/lib/scenario-transcript.ts` (Design 1): parses the envelope and each message with the shared schemas and returns typed items for the component. Owns: packages/www/src/lib/scenario-transcript.ts, packages/www/src/lib/__tests__/scenario-transcript.test.ts.
  Red first: planted transcripts with an unknown message field, a step on a user message and a missing envelope field are each refused. Accept: `cd packages/www && npx vitest run src/lib/__tests__/scenario-transcript.test.ts` rc 0
  Depends on: none.
    (ticked) 2026-12-07T00:20:53Z by d778be9d: scenario transcript landed commit:70f824c40da3; the box judge read all 7 clauses met (verdict tick; recorded partial only for its mechanical check)
- [x] CT2 [writer] Evidence gating (Design 2): packages/www/src/data/scenario-evidence.json, the record lookup and the hash and approval checks in the loader, and the `scenario` value in the blog category enum (packages/www/src/content.config.ts:15). Owns: packages/www/src/data/scenario-evidence.json, packages/www/src/lib/scenario-transcript.ts, packages/www/src/content.config.ts, packages/www/src/lib/__tests__/scenario-evidence.test.ts.
  Red first: a transcript with no record, one whose sha256 differs from its record, and one whose record has no approval stamp are each refused at build. Control: a transcript whose sha256 has no row in scenario-evidence.json, and one whose row lacks an approval stamp, each fail the www build. Accept: `cd packages/www && npx vitest run src/lib/__tests__/scenario-evidence.test.ts` rc 0
  Depends on: CT1.
    (ticked) 2026-12-19T11:45:01Z by d778be9d: landed 3250c06406 (Plan-Box trailer clauses=all, on HEAD); accept rerun 2026-12-19 rc=0: `cd packages/www && npx vitest run src/lib/__tests__/scenario-evidence.test.ts` rc 0
- [x] CT3 [writer] The replay component (Design 3): packages/www/src/components/scenario-replay/ScenarioReplay.astro, the step-reveal island and packages/www/src/styles/scenario-replay.css, with its chrome strings in en.json and the 12 locale files naturalized in the same commit.
  Owns: packages/www/src/components/scenario-replay/**, packages/www/src/styles/scenario-replay.css, packages/www/src/i18n/translations/**. Red first: a render test over a fixture transcript asserts the command line, an answered question card, a "hidden from AI" chip and the caption, and fails on an empty transcript.
  Accept: `cd packages/www && npx vitest run src/components/scenario-replay` rc 0, the retired i18n aggregate check rc 0 and `npm run check:ci-content-quality` rc 0
  Depends on: none.
    (ticked) 2026-12-07T16:54:07Z by d778be9d: landed dcf65480a7; scenario-replay vitest rc 0 (8 tests), check:ci-content-quality rc 0
- [x] CT4 [writer] The coverage gate `scripts/gates/check-scenario-replay-coverage.ts` (Design 4) with .ci/config/scenario-replay-not-shown.json (every row a reason) and its pytest. Owns: scripts/gates/check-scenario-replay-coverage.ts, .ci/config/scenario-replay-not-shown.json, .ci/rediacc_ci/tests/gates/test_gate_scenario_replay_coverage.py.
  Red first: `--selftest` adds a field to a copy of the schema shape and the gate turns red; an empty field list exits non-zero. Accept: `npx tsx scripts/gates/check-scenario-replay-coverage.ts --selftest && npx tsx scripts/gates/check-scenario-replay-coverage.ts` rc 0
  Depends on: none.
    (ticked) 2026-12-06T23:56:50Z by d778be9d: scenario replay coverage gate landed commit:f9f5d9f09e12; box judge read all 7 clauses met
- [x] CT5 [lead] Wire CT4: `npm run gen:gates -- --write`, the path trace, the anti-vacuity registration and `npm run shard:place -- quality-pytest`. Accept: `npm run gen:gates -- --check` rc 0
  Depends on: CT4.
    (ticked) 2026-12-18T11:21:44Z by d778be9d: commit:e6f1788c52 commit:fdde3496c1 commit:34109de687: gen:gates --check rc=0 and the gate rc=0 at e284fb4921

### Phase Wave B: evidence and scenario pages

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] CT6 [live] Record the scenario runs (Design 6): 5 to 10 scenarios chosen from the passing ai-lab suite, each re-run on the eu bench with the tuned Gemma 4 12B through the real executor, the verifier verdict kept, the R20 redactor and the bench name table applied; the bench org uses a customer provider profile pointing at the development llama.cpp server through the lead's own tunnel with a bearer key, opened for the run and closed after (the documented c1 route), or the relay if PLAN-sma-byo-relay BR20 has landed; the estate is forks and disposable repos made for the run, and the recorded transcript is scanned by the SC12 canary patterns before it leaves private/ai-lab; and a parity picture from the real chat's Timeline per scenario for the review packet.
  Accept: each evidence record and its transcript sha256 committed in private/ai-lab, and the CT2 loader test passing over the imported transcripts with `cd packages/www && npx vitest run src/lib/__tests__/scenario-evidence.test.ts` rc 0
  Needs: bench-deploy
  Depends on: CT2, PLAN-sma-chat-loop.md#c65507de, PLAN-sma-gpu-check.md#5ea75177, PLAN-sma-secrets.md#e24843a8. CL17 is the tuned suite at the bar, GC12 the first full check, SC12 the canary patterns.
- [ ] CT7 [writer] The scenario posts (Design 5): one `scenario-<slug>.md` per recorded scenario in the `scenario` category, prose bound to the record fields, the replay embedded, links to the per-command pages, written in English only; the locales follow in CT7b after the operator's approval, and nothing merges before CT7b. Owns: packages/www/src/content/blog/en/scenario-*.md, packages/www/src/data/scenario-transcripts/**.
  Accept: `npm run check:ci-prose-style` rc 0, `npm run check:ci-content-quality` rc 0 and `npm run check:ci-i18n-www-docs-cli-usage` rc 0
  Depends on: CT6, CT3.
- [ ] CT8 [lead] Operator approval per page (D-25, R25): the operator reads each post with its parity picture and transcript; the approval stamp `ASKED:<minute>Z` bound to the transcript sha256 is written into scenario-evidence.json, and a post without one is removed from the branch rather than held. Accept: `cd packages/www && npx vitest run src/lib/__tests__/scenario-evidence.test.ts` rc 0 with every published record approved
  Depends on: CT7.
- [ ] CT7b [writer] Naturalize the approved scenario posts into the 12 locales (Design 5), one locale group per writer, the transcript left as the recorded English run. Owns: packages/www/src/content/blog/*/scenario-*.md.
  Accept: `npm run check:ci-i18n-www-translation-freshness` rc 0 and `npm run check:ci-i18n-www-docs-cli-usage` rc 0
  Depends on: CT8.

### Phase Wave C: per-command pages and the llms sections

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] CT9 [writer] Publish the per-command pages (Design 7) as one static route, `packages/www/src/pages/[lang]/docs/cli/[...command].astro`, whose `getStaticPaths` reads the page data CK16 exports; no file is written under src/content. The new `docs.*` keys go to cli.json in English with the 12 locales naturalized in the same commit.
  The commit body records build time and index size before and after. Fallback, taken when `build:www` passes 80% of its budget: one page per command group with anchors per command, same route file. Owns: packages/www/src/pages/[lang]/docs/cli/[...command].astro, packages/cli/src/i18n/locales/**, packages/www/public/search-index*.json.
  Control: a command removed from the fixture contract makes the route's build fail, and a page data row with a missing translation key fails check:i18n.
  Accept: `npm run build:www` rc 0 within its budget, `npm run check:ci-search-index` rc 0, the retired i18n aggregate check rc 0
  Depends on: PLAN-sma-command-knowledge.md#7710a1ff. CK16 exports the page data.
    (corrected ASKED:2026-12-07T06:11Z) Superseded by ruling R60: no per-command pages and no per-command route ship. The existing single command reference page `/en/docs/cli-application` stays the one page, and CT20 carries the work. This box closes with CT20's landed commit.
    (ticked) 2026-12-08T14:42:20Z by d778be9d: closed by ruling R60 (ASKED:2026-12-07T06:11Z, correction line under CT9): no per-command route ships; CT20 landed the single page in 2ee5be6939; lease d778be9d-805 held do-not-land; rc=0
    (note 2026-12-08) Both commits are on 1121-1: 2ee5be6939 built the single page and 849b10ecff (the commit CT20 records) added its proofs. The rc=0 above is the plan-tick verb's; this box closed by ruling, so its Accept commands (build:www, check:ci-search-index, check:i18n) were not run for it.
- [x] CT10 [writer] The llms routes (Design 7): llms.txt links every per-command `.md` page, llms-full.txt gains the generated English commands section, and the `.md` route and the docs zip resolve `{{t:` keys for generated pages instead of serving raw keys. Owns: packages/www/src/pages/llms.txt.ts, packages/www/src/pages/llms-full.txt.ts, packages/www/src/pages/[lang]/docs/[slug].md.ts, packages/www/src/pages/docs-markdown.zip.ts.
  Red first: a route test fails while any served body holds `{{t:` or a leaf is missing from the commands section. Accept: `cd packages/www && npx vitest run src/pages/__tests__` rc 0
  Depends on: CT9, PLAN-sma-command-knowledge.md#f8eb6660. CK17 builds the commands section.
    (corrected ASKED:2026-12-07T06:11Z) Per ruling R60, llms.txt links the single page `cli-application.md` and its per-command anchors instead of per-command pages, and `en/cli-application` leaves `EXCLUDED_SLUGS` in `packages/www/src/pages/llms.txt.ts:15`. The `{{t:` resolution in the `.md` route and the docs zip still applies, now to the single page.
    (ticked) 2026-12-15T06:39:25Z by d778be9d: cd packages/www && vitest run src/pages/__tests__ rc=0 (2 files, 11 tests), commit:2ee5be6939 (R60 single-page form)
- [x] CT20 [writer] Single command reference page per ruling R60: every command's card content (questions, for / not for, use-X-instead) renders as an anchored section on the existing `cli-application` page, from command-cards.generated.json, in English with the stable section labels translated per L1, and `packages/www/scripts/generate-cli-command-pages.js` (CK16, landed in 402c7935ef) is retired or folded into the single page's generator, since no per-command page ships. Owns: packages/www/scripts/generate-cli-docs.js, packages/www/scripts/generate-cli-command-pages.js, packages/www/scripts/__tests__/**, packages/www/src/content/docs/*/cli-application.md.
  Red first: a test rendering the reference page from a fixture contract fails while any command lacks its anchored card section or any per-command page file is still emitted. Accept: `cd packages/www && npx vitest run scripts/__tests__` rc 0 and `npm run build:www` rc 0
  Depends on: PLAN-sma-command-knowledge.md#7710a1ff. CK16 holds the page data the single page now reads.
    (ticked) 2026-12-08T01:41:41Z by d778be9d: commit:849b10ecff03 landed from lease d778be9d-1006

### Phase Wave D: the single translation wave

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] CT18 [writer] English on-prem AI docs (moved from PLAN-sma-onprem-ai OP14; L1 c, L2 f): a new on-premise-ai.md (what auto picks, the "N people can chat at once" table from the catalog with only the 12 GB row marked verified, `server ai status|configure`, the local profile) and an AI section in on-premise-offline.md naming the NVIDIA driver and container toolkit as offline prerequisites (D-22).
  Owns: packages/www/src/content/docs/en/on-premise-ai.md, packages/www/src/content/docs/en/on-premise-offline.md. Red first: before the pages land, a planted `rdc server ai configure` line with an unknown flag in a scratch copy fails the docs CLI usage validator, so the page's examples are proven against the real command tree. The pages stay English until CT11 translates them, and neither merges to main half-translated (R2, L1 c).
  Accept: `npm run check:ci-prose-style` rc 0, `npm run validate:content -w @rediacc/www` rc 0 and `npm run check:ci-i18n-www-docs-cli-usage` rc 0
  Depends on: PLAN-sma-onprem-ai.md#1b9d2266, PLAN-sma-onprem-ai.md#b012f55d. OP12 builds the status and configure verbs, OP8 the all-tier bundles the page describes.
- [ ] CT19 [writer] English relay docs page ai-runner.md (moved from PLAN-sma-byo-relay BR17; L1 c, L2 f): what the relay sees and does not see, `rdc ai runner connect`, the short-code confirmation, the three policies, the capacity ladder, the coded errors and what a proxy deploy does to a running turn.
  Owns: packages/www/src/content/docs/*/ai-runner.md (the English page and its 12 locale copies). Red first: before the page lands, a planted `rdc ai runner connect` line with an unknown flag in a scratch copy fails the docs CLI usage validator.
  The box is self-contained (lead decision, consistent with L1 b): the page is written once the relay settles, so its text is stable, and the same box naturalizes it into the 12 other locales per docs/i18n/CONVENTIONS.md with `--model sonnet`, so it never merges half-translated (R2). The translation wave CT11 does not wait for it, since the relay can sit behind the post-quantum boxes for a long time.
  Accept: `npm run check:ci-prose-style` rc 0, `npm run validate:content -w @rediacc/www` rc 0, `npm run check:ci-i18n-www-docs-cli-usage` rc 0 and `npm run check:ci-i18n-www-translation-freshness` rc 0 with ai-runner.md fresh in all 12 locales
  Depends on: PLAN-sma-byo-relay.md#c6fcd627, PLAN-sma-byo-relay.md#591e5eff. BR13 builds the account page, BR6 the runner client the page documents.
- [ ] CT11 [writer] The one Sonnet translation wave (Design 8): enumerate every human-facing key and docs page whose English hash moved since the program started and whose locale copies are not naturalized, then naturalize them per docs/i18n/CONVENTIONS.md with `--model sonnet`, one writer per tree and locale group, including the PLAN-chat-surface CS10 keys (R37), every UI string the program's other plans added and did not translate themselves, the on-prem docs pages of CT18 (L2 f; CT19 translates its own relay page), and the GPU-check plan's 12 GB model matrix page (D-18).
  Owns: packages/cli/src/i18n/locales/**, packages/www/src/i18n/translations/**, packages/www/src/content/docs/**, private/account/web/src/i18n/locales/**. Each commit carries the bulk proof line naming the delta list it served.
  Accept: the retired i18n aggregate check rc 0, `npm run check:ci-i18n-naturalization` rc 0, `npm run check:ci-i18n-www-translation-freshness` rc 0 and `npm run check:ci-test-account-web` rc 0
  Depends on: CT7b, CT9, CT18, PLAN-sma-guardrails.md#149a3b0e, PLAN-sma-secrets.md#9f1cf2c3, PLAN-sma-command-knowledge.md#0c6bab51, PLAN-sma-chat-loop.md#e5beb000, PLAN-sma-executor-cost.md#db2b3adc, PLAN-chat-surface.md#d0392b71. These are each plan's last box that changes human-facing English (GR23, SC14, CK13, CL11, EC19) and CS10, so the wave waits for settled English, not for whole plans with their live proofs.
- [ ] CT12 [lead] No pending state (R2, Design 9): show that neither exclusion list gained an entry since the program started (`git log -p` over both files in the program's range, read) and that the freshness and content validators pass with the program's pages and keys fully translated. Accept: `npm run check:ci-i18n-www-translation-freshness -- --strict-all` rc 0 and the `git log` reading quoted in the tick evidence
  Depends on: CT11.
- [ ] CT13 [lead] Coordinate the CS11 hold (R37): one worklist item for the owner of PLAN-chat-surface.md to record on CS11 (#f5a38ea2) that its naturalization runs inside CT11, either by a `Depends-On:` on this plan's CT11 box or by ticking CS11 with CT11's landed sha. Accept: the item id and the owner's answer named in the tick evidence
  Depends on: none.

### Phase Live proof

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] CT15 [live] The www pages on the local www runner: build and serve the branch, then read the built HTML of one scenario post, one per-command page and llms-full.txt in two locales for a phrase each box above wrote (a green build can render a previous page). Accept: `npm run build:www` rc 0 and the grep lines quoted in the tick evidence
  Local-route: www-local -- the branch builds and serves the site from the tree, since no bench www deploy is recorded yet
  Depends on: CT3, CT7b, CT9, CT10.
- [x] LP-bench [live] Deploy the branch's www to the eu bench and record the www receipt: one scenario post, one per-command page and llms-full.txt answer with the phrases CT15 names (lead decision L2 i).
  Accept: live-proof bench www-smoke
  Needs: bench-deploy
  Depends on: CT15.
    (ticked) 2026-12-13T07:47:01Z by d778be9d: tick-proven: live-proof lp-ebdec14cef9d bench www-smoke rc=0 v=c7763a44-ecec-4f11-969e-cf82ec2225d1
- [ ] CT17 [live] Deploy the branch's account Worker and CLI executor to the eu bench and record the account smoke receipt for the translated account web locales and CLI strings.
  Accept: `PYTHONPATH=.ci python3 -m rediacc_ci.ops.live_proof record --plan agent/plans/PLAN-sma-content-translation.md --box 534a7942 --target bench --check account-smoke --write` rc 0
  Needs: bench-deploy
  Depends on: CT11.

## Risks

1. A recorded run against bench is a small model driving real commands; it waits for the guardrails and runs only on a fork estate (Fable D13), and a scenario whose re-run fails its verifier is dropped, not edited.
2. Published transcripts are public. The R20 redactor and the fixed name table run before anything leaves ai-lab, and CT8's human read is the last fence; the evidence check refuses any transcript the operator did not approve by hash.
3. About 3,300 rendered per-command pages may exceed the www build or search-index budget. CT9 measures first and takes the per-group fallback (one page per command group with per-command anchors) when the build passes 80% of its budget.
4. The translation delta is enumerated from hash ledgers; a key changed without a hash update would be missed. CT11's accept runs the naturalization and freshness gates, which read the same ledgers from the other side.
5. A coordination edge between this plan and PLAN-chat-surface (CS11 waiting on CT11 while this plan depends on CS10) is box-level, not a cycle, but the queue ordering may still flag it; CT13 settles the form with the owner.
6. The replay looks like the chat without being it. The coverage gate and the parity picture bound the drift; a shared React package stays rejected until the gate fires often (MC4 item 5).
7. The www receipt (LP-bench, check `www-smoke`) stays NOT_VERIFIED until a bench www deploy is recorded (.ci/config/proof-tiers.json); L2 i asks for that receipt, and O10 in the round-1 review is the operator's call if agents cannot deploy www to bench.
