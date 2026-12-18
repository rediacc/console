# Review ffc85a8e: feat(account): inactive months skip the statement, activity is stamped hourly, owners close and restore accounts, unconfirmed sign-ups are purged, and dormant F

Commit: ffc85a8e387d4fd662fdd1d8a5fc820e4cb92afd
Repo: private/account
Branch: 1121-1
Parent: ed00fe1472edc05d5f7546cb8e5679168e8395d8
Patch-Id: c2f281d1f86d8f8308a99f2806c2f298f53d01f5
Reviewed-At: 2026-12-18T19:24:33Z
Model: claude-haiku-5-5
Cost: $0.0138 USD, 1 call(s), 47.7s
Diff: 454007 bytes, 100 files, truncated: yes
Unreviewed: src/middleware/org-gate.ts, src/routes/account-closure.ts, src/routes/index.ts, src/routes/root-account-lifecycle.ts, src/routes/root.ts, src/services/account-lifecycle/closed.ts, src/services/account-lifecycle/dormant.service.ts, src/services/account-lifecycle/lifecycle.service.ts, src/services/account-lifecycle/purge-plan.ts, src/services/activity.service.ts, src/services/api-token.service.ts, src/services/backup-storage.service.ts, src/services/email.service.ts, src/services/notification.service.ts, src/services/org.service.ts, src/services/reminder.service.ts, src/services/retention-sweep.service.ts, src/services/session.service.ts, src/services/subscription.service.ts, src/services/value-statement.service.ts, src/types/organization.ts, tests/integration/account-lifecycle.test.ts, tests/integration/dormant-accounts.test.ts, tests/integration/migration-0229-account-lifecycle.test.ts, tests/integration/notices-routes.test.ts, tests/integration/retention-cron.test.ts, tests/integration/value-statements-renewals.test.ts, tests/unit/__snapshots__/email/account-lifecycle--DormantNoticeEmail--final.ar.html, tests/unit/__snapshots__/email/account-lifecycle--DormantNoticeEmail--final.ar.txt, tests/unit/__snapshots__/email/account-lifecycle--DormantNoticeEmail--final.en.html, tests/unit/__snapshots__/email/account-lifecycle--DormantNoticeEmail--final.en.txt, tests/unit/__snapshots__/email/account-lifecycle--DormantNoticeEmail.ar.html, tests/unit/__snapshots__/email/account-lifecycle--DormantNoticeEmail.ar.txt, tests/unit/__snapshots__/email/account-lifecycle--DormantNoticeEmail.en.html, tests/unit/__snapshots__/email/account-lifecycle--DormantNoticeEmail.en.txt, web/src/api/__tests__/org-scoped-mounts.test.ts, web/src/api/account-lifecycle.ts, web/src/api/client.ts, web/src/components/Layout.tsx, web/src/components/account/AccountClosedScreen.tsx, web/src/components/account/CloseAccountCard.tsx, web/src/components/account/__tests__/account-lifecycle.test.tsx, web/src/components/settings/SettingsPage.tsx, web/src/i18n/locales/.translation-hashes.json, web/src/i18n/locales/ar/admin.json, web/src/i18n/locales/ar/settings.json, web/src/i18n/locales/de/admin.json, web/src/i18n/locales/de/settings.json, web/src/i18n/locales/en/admin.json, web/src/i18n/locales/en/settings.json, web/src/i18n/locales/es/admin.json, web/src/i18n/locales/es/settings.json, web/src/i18n/locales/et/admin.json, web/src/i18n/locales/et/settings.json, web/src/i18n/locales/fr/admin.json, web/src/i18n/locales/fr/settings.json, web/src/i18n/locales/it/admin.json, web/src/i18n/locales/it/settings.json, web/src/i18n/locales/ja/admin.json, web/src/i18n/locales/ja/settings.json, web/src/i18n/locales/ko/admin.json, web/src/i18n/locales/ko/settings.json, web/src/i18n/locales/pt/admin.json, web/src/i18n/locales/pt/settings.json, web/src/i18n/locales/ru/admin.json, web/src/i18n/locales/ru/settings.json, web/src/i18n/locales/tr/admin.json, web/src/i18n/locales/tr/settings.json, web/src/i18n/locales/zh/admin.json, web/src/i18n/locales/zh/settings.json, web/src/pages/Subscription.tsx, web/src/pages/admin/DormantAccountsCard.tsx, web/src/pages/admin/Overview.tsx
Verdict: findings
Attempt: 1
Labels: bump=minor kind=feature why=New account closure, restore, dormant sweep and purge capability in the portal and cron.
Dropped: 0
Body-Sig: d86eae702ab22d05

## Findings

### ffc85a8e.1 [medium] src/entry/node.ts:309
Anchor: in-diff
Claim: The Node closed-account purge passes only configBlobs, so audit, hosted-backup and forensics objects are never passed. The Workers step comments that an unbound bucket is skipped, so when purgeDue runs here it can delete an org's rows and tombstone it while its audit and backup objects stay in storage. The file already constructs AuditStore via s3AuditDriver.
Class: other
Resolution: open

### ffc85a8e.2 [medium] src/entry/on-premise.ts:429
Anchor: in-diff
Claim: The on-premise closed-account purge passes only configBlobs, the same omission as the Node entry. The purge can remove an org's rows while its audit and backup objects remain, and this file also imports AuditStore and s3AuditDriver.
Class: other
Resolution: open

### ffc85a8e.3 [medium] src/app.ts:991
Anchor: in-diff
Claim: apiBase falls back to an empty string when portalOrigin(env) is undefined, so the signed keep and delete links in dormant notice emails become relative URLs that fail in a mail client. Those owners then cannot keep the account before the day-30 closure.
Class: other
Resolution: open

### ffc85a8e.4 [medium] drizzle/0229_account_lifecycle.sql:1
Anchor: in-diff
Claim: The documented rollback ALTER TABLE organizations DROP COLUMN last_activity_at, closed_at and purge_after will fail on SQLite because each column is named in an index or a partial-index WHERE (idx_organizations_last_activity, idx_organizations_purge_after). The indexes must be dropped first, so the rollback as written does not work.
Class: doc-contradicts-code
Resolution: open
