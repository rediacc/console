# Review ffe1c9c0: fix(vault): a key change stops when the server leaves out what a version needs, and offers no erasing for it

Commit: ffe1c9c06ba6b003fd76ccefeefdb51c3f26853e
Repo: private/account
Branch: 1121-1
Parent: 5421994fbe4360adebb07239baf60a962a5789fe
Patch-Id: c8f3f5c8a05a3fff29256ad5b585048ca46c1ae6
Reviewed-At: 2026-12-31T23:25:34Z
Model: claude-haiku-5-5
Cost: $0.0134 USD, 1 call(s), 46.0s
Diff: 96002 bytes, 38 files, truncated: yes
Unreviewed: web/src/i18n/locales/ru/configStorage.json, web/src/i18n/locales/sk/configStorage.json, web/src/i18n/locales/sl/configStorage.json, web/src/i18n/locales/sv/configStorage.json, web/src/i18n/locales/th/configStorage.json, web/src/i18n/locales/tr/configStorage.json, web/src/i18n/locales/zh/configStorage.json
Verdict: findings
Attempt: 1
Labels: bump=patch kind=bug why=Changes the key-change stop message and behaviour for old versions that do not open; user-facing fix.
Dropped: 0
Body-Sig: bf3dd21726585482

## Findings

### ffe1c9c0.1 [medium] web/src/components/config/keys/key-change-history.ts:165
Anchor: in-diff
Claim: The catch-all turns every error from the try block that is not a lost version, a newer form or a not-served error into HistoryNotServedError, so a network or session failure inside keysFor is shown as 'the server did not send what this page needs ... the server needs an update', which misattributes the cause.
Class: doc-contradicts-code
Resolution: not-a-bug | private/account/web/src/components/config/keys/key-change-history.ts:253 keysFor asks no network: it imports the sdk_derived that came with the version, so a failure there is what the server sent; the pull with its network failures stands before the try (:147) | d778be9d 2026-12-31T23:33:38Z
