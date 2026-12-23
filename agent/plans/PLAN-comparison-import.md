# PLAN: an honest comparison on the pricing page, one shared list of vendor facts, and import help in rdc

Status: approved -- operator answers ASKED:2026-12-22T10:10Z, given in the landing-page-video-pipeline session (cyber) and read there by the lead
Depends-On: no-dep -- rides the pricing work of PLAN-pricing-audience-tabs.md in the same lease, d778be9d-1776
Priority: P1 -- the pricing page is the revenue page, and its import text must match what rdc does
Concurrency: parallel -- the website boxes and the CLI box own disjoint files; the import box shares no file with a live plan's boxes
Owns: agent/plans/PLAN-comparison-import.md, packages/www/src/data/market/**, packages/www/src/components/pricing/**, packages/www/src/pages/[lang]/pricing.astro, packages/www/src/i18n/translations/**, scripts/gates/check-market-facts.ts, packages/cli/src/**, private/renet/**, packages/www/src/content/docs/en/migration*.md, .claude/skills/rdc/**
Live-Proof: bench, vm -- the comparison section served by the bench www Worker (www-smoke); one compose app with its data arrives in a repository on a fleet VM and serves (box CM-L1), and the machine side answers there (renet-live)
Owner: d778be9d
Updated: 2026-12-22
First-Seen: 2026-12-22

## Rulings

- R1 (ASKED:2026-12-22T10:10Z) All three tabs ship at launch and name vendors with their prices: provider snapshots (Hetzner, DigitalOcean, AWS EC2), backup products (Veeam, AWS Backup, Comet) and deploy panels (Coolify, Laravel Forge, Ploi). The section admits where another product is cheaper.
- R2 (ASKED:2026-12-22T10:10Z) "Build now, publish now. Validate the facts/laws with other agent." No lawyer reviews it; the independent agent of CM3 does, and that is not legal advice.
- R3 (ASKED:2026-12-22T10:10Z) The work rides lease d778be9d-1776 together with the pricing work, and nothing of it lands before the operator releases that lease.
- R4 (ASKED:2026-12-22T10:10Z) rdc gains import hints. Linux with containers is the usual easy case; on Windows it reports what can move, for example an application that has to be containerised first. The pricing page speaks in the present tense, and only about what works at landing.
- R5 The other 28 solution, persona and sector pages move to the shared list in a later round.

## Boxes

### Phase 1: the comparison and the import help

Wire: none -- the page section and the command are live once they land, with no switch

- [x] CM1 [writer] One shared list of vendor facts, prices and sources in packages/www/src/data/market/, read with the Rediacc prices from packages/shared constants, and the gate check:ci-market-facts: a source and a check date for every fact, no row with one value in every column, no unknown tool. A price older than 120 days is not shown, and ageing fails only the scheduled run. Accept: a red self-test per rule, the gate rc 0 on the real list.
    (ticked) 2026-12-22T21:48:29Z by d778be9d: landed commit:5bedf09119: one list in packages/www/src/data/market, a red self-test per rule at scripts/gates/check-market-facts.ts:360, entries older than 120 days hidden (packages/www/src/components/pricing/__tests__/without-rediacc.test.ts:42), ageing only in the scheduled run (.github/workflows/ops-housekeeping.yml:273); check:ci-market-facts rc=0
- [x] CM2 [writer] The comparison section on the pricing page, id `without-rediacc`, after "Ways to pay less": what Rediacc adds, one price row, a "does not" row, two worked bills of which one costs more with Rediacc, the VM note, and dated sources with the trademark line. Accept: every figure computed from the list or the constants, one vendor at a time on a phone, no layout shift, axe clean, the client script within its budget.
  (corrected ASKED:2026-12-22T10:45Z) No worked bills. The title is "What Rediacc adds to the tools in use" in meaning; the published wording is the one the operator chose in the cyber session. The section is not shown on /tr, and the comparison tables of the 26 Turkish solution, persona and sector pages are hidden.
  Depends on: CM1.
  (recorded 2026-12-22, production build of c14b0b91b4, headless Chromium) Layout shift of the section: 0 on load and on every tab at 390, 1024 and 1440 px; choosing another vendor on a phone moves at most 0.0267, below the 0.1 limit. axe on the section: no violation and nothing undecided in en, de and ar, light and dark, phone and desktop. Its client script is 798 bytes (479 compressed), and the bundle budget check measures the pricing page from lease 1781 on.
    (ticked) 2026-12-23T01:36:09Z by d778be9d: landed commit:5bedf09119, the pricing page in the bundle budget landed commit:e8ede0ae5f; measured 2026-12-22 on a production build: layout shift 0 on load and tabs and at most 0.0267 on a vendor choice, axe 0 violations, client script 798 bytes; one vendor at a time on a phone, hidden on /tr (packages/www/src/components/pricing/__tests__/without-rediacc.test.ts:81); vitest run src/components/pricing rc=0 on 2026-12-23
- [x] CM3 [writer] An independent check of the facts and the advertising law by an agent that wrote none of it: every vendor cell and price read again at its source, every Rediacc claim checked against code or a recorded run, and the text read against Directive 2006/114/EC, German UWG section 6, the Estonian Advertising Act and the vendors' trademark rules. Accept: no open "wrong" or "unsupported" finding.
  (recorded 2026-12-22) An agent that wrote none of the section checked the rendered page in three passes, the last at 10:57Z: 15 of 16 findings are closed, none is open as wrong or unsupported, and one is open by date only (the DigitalOcean prices change on 2027-01-01 and are read again then). The 12 translations were not part of that check.
  Depends on: CM2.
    (ticked) 2026-12-22T22:08:51Z by d778be9d: landed commit:5bedf09119: independent check in three passes, 15 of 16 findings closed, none open as wrong or unsupported, one open by date (2027-01-01); recorded under the step; vitest rc=0
- [x] CM4 [writer] Import help in rdc: a read-only check of an existing application or server that says what can move, what needs work first and what cannot, then prepares the next steps, for people and as JSON. It changes nothing on the source and prints no secret value. Accept: tests over a compose application with a database, plain containers and a service outside containers, each refusing to guess; an honest report for Windows; docs/en/migration.md and the rdc skill updated.
  (corrected ASKED:2026-12-22T10:45Z) The command is `rdc repo import-check`.
    (ticked) 2026-12-22T21:48:36Z by d778be9d: landed commit:5bedf09119: compose with a database, plain containers, outside service and Windows at packages/cli/src/services/import-check/__tests__/report.test.ts:174, :220, :305 and tree.test.ts, read-only at packages/cli/src/services/import-check/__tests__/collect-script.test.ts:6, docs packages/www/src/content/docs/en/migration.md:33 and .claude/skills/rdc/SKILL.md:85; packages/cli npm test rc=0
- [x] CM5 [writer] The page's import text matches what CM4 does, in the present tense, or says only what works; the "no time limit" FAQ line is corrected; one translation wave covers all new text in the 12 languages. Accept: check:ci-i18n-completeness, check:ci-i18n-hashes and check:ci-i18n-naturalization rc 0.
  Depends on: CM2, CM3, CM4.
    (ticked) 2026-12-22T22:08:59Z by d778be9d: landed commit:5bedf09119: the import text names rdc repo import-check in the present tense, the no-time-limit line is gone, 12 languages; check:ci-i18n-completeness rc=0, check:ci-i18n-hashes rc=0, check:ci-i18n-naturalization rc=0
- [x] CM-L1 [live] vm: one compose application with its data is checked, moved into a repository on a fleet VM by the steps CM4 prepares, and serves there with its data intact.
  Depends on: CM4.
    (ticked) 2026-12-22T22:09:09Z by d778be9d: VM fleet 2026-12-22T21:17-21:22Z at commit:ea3ef20def: a compose application (postgres with 50000 rows, nginx) checked by repo import-check, moved by its printed steps, 50000 rows and md5 d5f1cb05 equal, same page, HTTP 200 on the service address, rc=0; the public HTTPS name was not part of the run; .ci/cache/pause/d778be9d/drills/vm2/logs/cm-verify.log
- [ ] LP-bench [live] The plan's bench live proof: the comparison section is served by the bench www Worker deployed from the branch.
  Accept: live-proof bench www-smoke
  Needs: bench-deploy
  Depends on: CM1, CM2.
- [ ] LP-vm [live] Fresh VM fleet receipt through worklist.py --live-proof, after CM-L1.
  Accept: live-proof vm renet-live
  Depends on: CM-L1.
