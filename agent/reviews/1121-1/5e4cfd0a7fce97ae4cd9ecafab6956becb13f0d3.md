# Review 5e4cfd0a: feat(account-web): ja, ko, zh and ar carry the config picker, configs-per-team setting, ownership transfer and 2FA column strings

Commit: 5e4cfd0a7fce97ae4cd9ecafab6956becb13f0d3
Repo: private/account
Branch: 1121-1
Parent: f946e1e6ed16765d4ce7e29c025a71cdf1cee0a1
Patch-Id: 0d40fa8d77e901c20e575ae149d5aee999bf345e
Reviewed-At: 2026-12-03T12:36:26Z
Model: claude-haiku-5-5
Cost: $0.0094 USD, 1 call(s), 19.0s
Diff: 90154 bytes, 28 files, truncated: yes
Unreviewed: web/src/i18n/locales/zh/dashboard.json, web/src/i18n/locales/zh/settings.json, web/src/i18n/locales/zh/team.json
Verdict: findings
Attempt: 1
Labels: bump=patch kind=docs why=Translation-only change to ja/ko/zh/ar locale strings; user-visible text changes but no code or API change.
Dropped: 0
Body-Sig: 1009dfafcffe6d28

## Findings

### 5e4cfd0a.1 [low] web/src/i18n/locales/ko/team.json:40
Anchor: in-diff
Claim: The Korean transferScheduledMessage uses the particle "(으)로의" and then "양도이 예약되었습니다", where the subject particle should be "가" ("양도가"). It reads as a grammar error to any Korean user; the placeholder is intact.
Class: other
Resolution: fixed 8e9fb72a904de9a902d55f8a84c6bb72e667c20a | d778be9d 2026-12-05T13:34:36Z

### 5e4cfd0a.2 [low] web/src/i18n/locales/ko/team.json:44
Anchor: in-diff
Claim: pendingTransferCancelledMessage reads "소유권 양도을 취소했습니다", where the object particle after the vowel-ending "양도" should be "를"; pendingTransferCancelFailedMessage on line 45 has the same "양도을" error.
Class: other
Resolution: fixed 8e9fb72a904de9a902d55f8a84c6bb72e667c20a | d778be9d 2026-12-05T13:34:37Z
