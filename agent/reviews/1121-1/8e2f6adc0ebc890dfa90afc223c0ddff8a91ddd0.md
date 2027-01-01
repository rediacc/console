# Review 8e2f6adc: feat(billing): self-serve upgrade, dunning and the restore-only window of hosted R2

Commit: 8e2f6adc0ebc890dfa90afc223c0ddff8a91ddd0
Repo: private/account
Branch: 1121-1
Parent: 85d495be0f0c43d1dd39614f973cd87dde2044e5
Patch-Id: 4335e0c3133276247c39f65b48fab19792e142df
Reviewed-At: 2026-12-03T03:40:51Z
Model: claude-haiku-5-5
Cost: $0.0120 USD, 1 call(s), 36.7s
Diff: 214837 bytes, 41 files, truncated: yes
Unreviewed: src/i18n/locales/ru/emails.json, src/i18n/locales/tr/emails.json, src/i18n/locales/zh/emails.json, src/routes/billing.ts, src/routes/root-upgrades.ts, src/routes/root.ts, src/services/backup-gc.service.ts, src/services/backup-retention-on-drop.service.ts, src/services/backup-storage.service.ts, src/services/eligibility.service.ts, src/services/email.service.ts, src/services/notification.service.ts, src/services/reminder.service.ts, src/services/upgrade.service.ts, tests/integration/billing-upgrade.test.ts, tests/integration/notices-routes.test.ts, tests/integration/retention-cron.test.ts, tests/integration/route-latency-budget.test.ts
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=Adds self-serve upgrade, dunning reminders and a 30-day restore-only window for hosted R2 (new capability).
Dropped: 1
Body-Sig: d106c536608b8233

## Findings

### 8e2f6adc.1 [low] src/db/schema.ts:2590
Anchor: in-diff
Claim: backupRetentionOnDrop.subscriptionId cascades on subscription delete, so deleting the subscription row also deletes its retention window; the hosted data that window guards then has no delete_after date left, and the backup sweep can only delete it if it finds that data some other way.
Class: other
Resolution: fixed 9c60cbf79f42cb07deae09efe812d74f46506293 | d778be9d 2026-12-03T04:00:19Z
