# Review bd57ac4b: feat(console): the page that a person reads before an app outside the ready-made list is installed, in 31 languages

Commit: bd57ac4baf5f60e91796b2c3c99cae6bdfe8d9b4
Repo: private/account
Branch: 1121-1
Parent: 23fab12ca217e25147f4fef8733ae6ef12f0d3a8
Patch-Id: 3956fac0ff9ddcc1d65c90eee2c36c9fa7526413
Reviewed-At: 2026-12-28T01:23:14Z
Model: claude-haiku-5-5
Cost: $0.0114 USD, 1 call(s), 40.2s
Diff: 452256 bytes, 34 files, truncated: yes
Unreviewed: web/src/i18n/locales/.translation-hashes.json, web/src/i18n/locales/en/appSummary.json, web/src/i18n/locales/es/appSummary.json, web/src/i18n/locales/et/appSummary.json, web/src/i18n/locales/fi/appSummary.json, web/src/i18n/locales/fr/appSummary.json, web/src/i18n/locales/hr/appSummary.json, web/src/i18n/locales/hu/appSummary.json, web/src/i18n/locales/id/appSummary.json, web/src/i18n/locales/it/appSummary.json, web/src/i18n/locales/ja/appSummary.json, web/src/i18n/locales/ko/appSummary.json, web/src/i18n/locales/lt/appSummary.json, web/src/i18n/locales/lv/appSummary.json, web/src/i18n/locales/nl/appSummary.json, web/src/i18n/locales/pl/appSummary.json, web/src/i18n/locales/pt/appSummary.json, web/src/i18n/locales/ro/appSummary.json, web/src/i18n/locales/ru/appSummary.json, web/src/i18n/locales/sk/appSummary.json, web/src/i18n/locales/sl/appSummary.json, web/src/i18n/locales/sv/appSummary.json, web/src/i18n/locales/th/appSummary.json, web/src/i18n/locales/tr/appSummary.json, web/src/i18n/locales/zh-Hant/appSummary.json, web/src/i18n/locales/zh/appSummary.json
Verdict: findings
Attempt: 1
Labels: bump=none kind=feature why=Unattached feature code, not user-facing in this commit; no release note.
Dropped: 0
Body-Sig: 2a9e7fd6255d7617

## Findings

### bd57ac4b.1 [medium] web/src/components/ai/chat/AppSummaryCard.tsx:91
Anchor: in-diff
Claim: The tick state is keyed to the last facts that were ticked, not to the current facts. If a person ticks a box on facts A, the facts change to B, and then they change back to A, the old tick reappears as checked and the install button is enabled again, although the commit says a changed fact empties every box.
Class: other
Resolution: open

### bd57ac4b.2 [medium] web/src/components/ai/chat/__tests__/app-summary-card.test.tsx:54
Anchor: in-diff
Claim: The regex /\\{\\{|image\\.|undefined/ matches a literal backslash, not '{{' or 'image.', so the unrendered-placeholder check cannot fail for the raw placeholder or dotted-key leaks it is meant to catch.
Class: missing-control-test
Resolution: open

### bd57ac4b.3 [medium] web/src/components/ai/chat/AppSummaryCard.tsx:131
Anchor: in-diff
Claim: facts.image.project.website is placed into href with no scheme check in this file, so a non-http(s) value such as javascript: would render as a clickable link; the diff shows no validation, and the shared summaryOf may or may not reject it, which this diff does not show.
Class: other
Resolution: open

### bd57ac4b.4 [low] web/src/components/ai/chat/AppSummaryCard.tsx:136
Anchor: in-diff
Claim: new URL(website) runs during render outside the try block, so a website string that is not an absolute URL throws and unmounts the card unless summaryOf already rejects it, which this diff does not show.
Class: other
Resolution: open
