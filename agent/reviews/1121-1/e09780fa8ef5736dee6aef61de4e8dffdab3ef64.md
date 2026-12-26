# Review e09780fa: fix(migrate): repo migrate takes no --checkpoint for now, and the pages say what a move is

Commit: e09780fa8ef5736dee6aef61de4e8dffdab3ef64
Repo: console
Branch: 1121-1
Parent: 13b9f8960b7cb119f4e1ba27774a0db10b73ab9f
Patch-Id: 4585d06bdc1dc7de5602b6f8e425a480cc219f9c
Reviewed-At: 2026-12-26T00:51:25Z
Model: claude-haiku-5-5
Cost: $0.0167 USD, 1 call(s), 16.0s
Diff: 179859 bytes, 48 files, truncated: yes
Unreviewed: packages/shared/src/mcp/__tests__/tools-list.snapshot.json, packages/shared/src/mcp/knowledge/search-index.generated.json, packages/shared/src/mcp/tools.generated.json, packages/www/src/content/docs/de/cli-application.md, packages/www/src/content/docs/en/backup-download.md, packages/www/src/content/docs/en/backup-restore-machine-copy.md, packages/www/src/content/docs/en/cli-application.md, packages/www/src/content/docs/en/limits-platform.md, packages/www/src/content/docs/en/rdc-cheat-sheet-backup.md, packages/www/src/content/docs/en/repositories-migrate.md, packages/www/src/content/docs/en/repositories.md, packages/www/src/content/docs/en/rules-of-rediacc-criu.md, packages/www/src/content/docs/en/server-reference-commands.md, packages/www/src/content/docs/en/tutorial-live-migration.mdx, packages/www/src/content/docs/es/cli-application.md, packages/www/src/content/docs/et/cli-application.md, packages/www/src/content/docs/fr/cli-application.md, packages/www/src/content/docs/it/cli-application.md, packages/www/src/content/docs/ja/cli-application.md, packages/www/src/content/docs/ko/cli-application.md, packages/www/src/content/docs/pt/cli-application.md, packages/www/src/content/docs/ru/cli-application.md, packages/www/src/content/docs/tr/cli-application.md, packages/www/src/content/docs/zh/cli-application.md, packages/www/src/data/tutorial-storyboard/tutorial-live-migration.json, packages/www/src/data/tutorial-transcripts/en/tutorial-live-migration.json, packages/www/src/i18n/translations/en.json, workers/proxy/src/__tests__/ai-egress-provider.test.ts
Verdict: clean
Attempt: 1
Labels: bump=patch kind=bug,docs why=migrate now refuses --checkpoint before any work; docs, help and i18n strings updated to match.
Dropped: 0
Body-Sig: e3b0c44298fc1c14

## Findings

(none)
