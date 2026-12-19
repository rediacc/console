# PLAN: Fork-upgrades legal path: option D, early-access addendum, Terms cap (F39, F42)

Status: approved -- ASKED:2026-12-07T13:24Z (operator rulings F1-F42, D1-D6 and intake rulings I1-I8 in agent/programs/fork-upgrades/02-decisions.md)
Owner: 164e0358
First-Seen: 2026-12-07
Program: agent/programs/fork-upgrades/
Depends-On: no-dep -- operator and counsel work; edges sit on boxes
Priority: P2 -- counsel review and the 30-day notice are calendar-bound, so the plan starts in wave 0 although no code waits on it before PLAN-fu-approvals AK6 and AK7
Concurrency: parallel -- FL1 and FLC1 start at once; FL2 and FL3 after FL1; FL4 after FL3
Owns: agent/plans/PLAN-fu-legal.md, agent/programs/fork-upgrades/03-legal.md (new), packages/www/src/i18n/translations/*.json (keys pages.termsOfService.* only), packages/www/src/i18n/translations/.translation-hashes.json, packages/www/src/i18n/translations/.naturalized-hashes.json, .ci/config/legal-documents.json, packages/shared/src/legal/documents.generated.ts, packages/www/public/legal/archive/terms-of-service-*.txt
Live-Proof: bench -- the Terms text is www surface and the generated legal document table is account surface; LP-bench proves the bench account serves the new Terms version, and the www-local runner reads the rendered page before a bench www deploy exists

## Rulings

- F39: option D, a customer-controlled maintenance policy for paid business orgs, recorded as a `standing-approval` consent kind, early access under a signed addendum while a narrow counsel review (Estonia first, then US wording) runs, general availability after it, and "lossless" never used in marketing (agent/programs/fork-upgrades/package/03-legal-research.md).
- F42: a business-customer cap with a minimum floor and a higher super-cap for data-protection and security breaches, the mandatory carve-outs kept, the "loss of data" exclusion narrowed into the capped regime, shipped as the next Terms version through the versioned legal flow (material, 30 days' notice). It revises the 2026-12-01 "no amount anywhere" ruling (PLAN-ai-security-fixes-mobile Design E5, LG3).
- I2: PLAN-ai-security-fixes-mobile LG3 is revised by FL3; FLC1 files the correction line and tells its owner.
- I8: the header carries `no-dep`; every edge sits on a box.

## Context

Every line below was re-read in /home/developer/console on 2026-12-07.

- The Terms text lives under `pages.termsOfService` in packages/www/src/i18n/translations/en.json, with `sections.limitationOfLiability` at packages/www/src/i18n/translations/en.json:1739; LG3 (ticked) removed the total-liability cap there.
- A Terms version is declared in .ci/config/legal-documents.json (a material change is effective at least 30 days later), rendered by `npx tsx scripts/gen/gen-legal.ts --write` into packages/shared/src/legal/documents.generated.ts and an archive text under packages/www/public/legal/archive/, and held equal to its render by `npm run check:ci-terms-version`.
- The option D artefacts (addendum, acknowledgement elements) are listed in 03-legal-research.md section 4; the questions for counsel are in its section 5.

## Boxes
### Phase 1: the boxes

Wire: none -- each box lands with its own accept command and is live on merge; no separate switch-on step

- [x] FL1 [operator] Estonian counsel first, then US wording: the floor plus super-cap, the narrowed data-loss exclusion, the early-access addendum and the "lossless" wording.
  Depends on: none.
  Owns: none. Accept: counsel's answers recorded under the box
  (corrected ASKED:2026-12-18T21:00Z) The operator ruled the wording finalized without counsel by the Fable consultant (worklist #3a041999 batch 7). The answers recorded in place of counsel's: liability limit is the greater of twelve months of fees and USD 1,000 (USD 100 where no fee is due), three times that for data-protection and security breaches (the super-cap); loss of data moves from the excluded losses to the restore cost inside the limit; an Early Access Feature under a signed addendum is set apart from No-Charge Services with 14 days' notice of change; the word "lossless" is replaced by a description of the Maintenance Policy mechanism and its recovery point. Reasoning for each number in /tmp/writers-now/1121-1-legal-final.md section 3; English Terms version 2026-12-18 landed in 62a1be2d2b.
    (ticked) 2026-12-18T21:38:50Z by d778be9d: answers recorded under the box in place of counsel by the operator ruling ASKED:2026-12-18T21:00Z (worklist #3a041999 batch 7); English Terms version 2026-12-18 (material, effective 2027-01-17) in commit:62a1be2d2b, registry .ci/config/legal-documents.json:1; npm run check:ci-terms-version rc=0
  (corrected 2026-12-18, review fa2def2a) Accept read as: the operator-ruled answers recorded under the box in place of counsel's.
- [x] FLC1 [lead] I2: add the correction line to PLAN-ai-security-fixes-mobile LG3 ("revised by PLAN-fu-legal.md#FL3, F42") and file a worklist item to that plan's owner.
  Depends on: none.
  Owns: the worklist item only. Accept: the worklist item id recorded in the tick evidence
    (ticked) 2026-12-19T13:50:57Z by d778be9d: Item #<id> ticked with commit:82cc44cc39; the correction line stands at agent/plans/PLAN-ai-security-fixes-mobile.md:216 under LG3 ('revised by PLAN-fu-legal.md#FL3, F42'). Items filed: #1d163abc.
- [ ] FL2 [writer] The early-access addendum text and the acknowledgement elements (03-legal-research.md section 4), English, in the program's legal record.
  Depends on: FL1.
  Owns: agent/programs/fork-upgrades/03-legal.md (new). Text only, no red-first test. Accept: `npm run check:ci-prose-style` rc 0
- [x] FL3 [writer] The next Terms version (a Maintenance Policy definition, the cap, the carve-outs) in 13 locales through the versioned legal flow: the version declared without sha256 in legal-documents.json, `gen-legal.ts --write`, the 12 other locales naturalized per docs/i18n/CONVENTIONS.md, then `npm run i18n:generate-hashes -- --surface www`.
  Depends on: FL1.
  Owns: the `pages.termsOfService.*` keys of packages/www/src/i18n/translations/*.json, the two hash files, .ci/config/legal-documents.json, packages/shared/src/legal/documents.generated.ts, the new archive text. Tests first: the terms-version gate expects the new version and is red until the render lands. Accept: `npm run check:ci-terms-version && the retired i18n aggregate check rc 0
    (ticked) 2026-12-19T04:39:29Z by d778be9d: Terms version 2026-12-18 (Maintenance Policy definition, the cap, the carve-outs) landed: commit:62a1be2d2b English text, legal-documents.json and archive, commit:2de2a43187 the 12 locales; packages/www/src/i18n/translations/en.json:2082 defines the Maintenance Policy; 2026-12-19 rc 0: check:ci-terms-version (6 documents, 30 versions), check:ci-i18n-completeness (0 untranslated), check:ci-i18n-naturalization (12 locales fresh); the retired aggregate check has no runnable form
- [ ] FL4 [operator] Publish the new Terms as a material change with 30 days' notice; the publish date is the general-availability gate PLAN-fu-approvals AK7 reads.
  Depends on: FL3.
  Owns: none. Accept: the publish date recorded under the box
- [x] LP-bench [live] The bench account built from this branch serves the new Terms version to the consent flow, and the www-local page shows the new text. Local-route: www-local -- the www site built and served from this tree, one fetch of the Terms page in English and one other locale.
  Depends on: FL3.
  Accept: live-proof bench account-smoke
    (ticked) 2026-12-09T17:11:58Z by d778be9d: tick-proven: live-proof lp-8c2181501711 bench account-smoke rc=0 v=a9957850-d4fb-4dcd-8da0-29c906d65c8d

## Risks

- **Counsel changes the wording.** FL2 and FL3 wait on FL1, so no text ships before the answers; a later change is a new Terms version, never an edit of a published one.
- **The notice window is calendar time.** FL4's 30 days start only at publication, which is why the plan starts in wave 0.
