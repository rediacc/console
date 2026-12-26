# PLAN: Fork-upgrades docs and the single translation wave

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- edges sit on boxes (I8); DX1 waits on the surfaces crawl, the legal text and the security docs fixes
Priority: P3 -- docs and their 12 locales follow the shipped product and change nothing a customer runs
Concurrency: parallel -- DX1 and DX2, then DX3, then DX4. risk-free-upgrades.md and tutorial-forking.mdx: PLAN-fu-security-now FS9 first, then DX1.
Owns: agent/plans/PLAN-fu-docs-translation.md, packages/www/src/content/docs/en/**, packages/www/src/content/docs/ar/**, packages/www/src/content/docs/de/**, packages/www/src/content/docs/es/**, packages/www/src/content/docs/et/**, packages/www/src/content/docs/fr/**, packages/www/src/content/docs/it/**, packages/www/src/content/docs/ja/**, packages/www/src/content/docs/ko/**, packages/www/src/content/docs/pt/**, packages/www/src/content/docs/ru/**, packages/www/src/content/docs/tr/**, packages/www/src/content/docs/zh/**, .claude/commands/cve-patch.md, agent/programs/fork-upgrades/CHECKLIST.md
Live-Proof: bench -- the docs pages sit under packages/www/src/**, the www surface of .ci/config/proof-tiers.json, whose only live target is bench (www-smoke)

## Rulings

small-model-ai R1 and L1 (agent/programs/small-model-ai/02-decisions.md: docs and www prose wait for one Sonnet translation wave at the end; L1 c), I4 (the four corrected security docs pages ship in all 13 locales inside PLAN-fu-security-now, the exception to L1 c for false security claims; DX3 translates only what DX1 changes afterwards), F39 and F8' (never market "lossless"; the sentence "a fork starts with no API keys" goes), F24'' (the residual leak is stated in the docs).

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- The four existing pages DX1 edits are packages/www/src/content/docs/en/repositories-secrets.md, security-advisories.md, kubernetes-clusters.md and risk-free-upgrades.md; each has 12 locale twins under packages/www/src/content/docs/<locale>/.
- The runbook .claude/commands/cve-patch.md drives hostinger patching by hand today; PLAN-fu-apply.md FA8 ships `rdc repo apply`, the verb DX2 moves it onto.
- agent/programs/fork-upgrades/CHECKLIST.md does not exist yet.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [ ] DX1 [writer] English pages: rehearsal, change cases, unattended maintenance policies, the Secrets tab, the residual-leak statement, and "lossless" replaced by the mechanism (rollback point and restore).
  Depends on: PLAN-fu-surfaces.md#UXL1, PLAN-fu-legal.md#FL1, PLAN-fu-security-now.md#FS10.
  Owns: packages/www/src/content/docs/en/**. Accept: `npm run validate:content -w @rediacc/www && npm run check:ci-prose-style` rc 0
- [ ] DX2 [writer] The runbook cve-patch.md moved onto the product verbs.
  Depends on: PLAN-fu-apply.md#FA8.
  Owns: .claude/commands/cve-patch.md. Accept: `npm run check:ci-i18n-www-docs-cli-usage` rc 0
- [ ] DX3 [writer] The 12 locales of DX1's pages, naturalized per docs/i18n/CONVENTIONS.md.
  Depends on: DX1.
  Owns: packages/www/src/content/docs/<locale>/** for the 12 non-English locales. Tests first: the freshness gate fails on the stale twins. Accept: `npm run check:ci-i18n-www-translation-freshness` rc 0
- [ ] DX4 [lead] Tick the program CHECKLIST and record the docs-sync point.
  Depends on: DX2, DX3.
  Owns: new agent/programs/fork-upgrades/CHECKLIST.md. Accept: `grep -c '^- \[ \]' agent/programs/fork-upgrades/CHECKLIST.md` prints 0
- [x] LP-bench [live] The bench www Worker serves the branch's docs pages in all 13 locales.
  Depends on: DX1, DX3.
  Accept: live-proof bench www-smoke
    (ticked) 2026-12-13T07:47:04Z by d778be9d: tick-proven: live-proof lp-7a6d16caecd1 bench www-smoke rc=0 v=c7763a44-ecec-4f11-969e-cf82ec2225d1

## Risks

- **English moves after DX1.** A later product change to a page DX1 wrote makes DX3's twins stale again; the freshness gate catches it, and the delta is translated in the same plan.
- **The www deploy is unrecorded.** The `www-smoke` check exists, but the program split notes the bench www deploy is not recorded; LP-bench may need that deploy route fixed first.
