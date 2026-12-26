# Review d7f998bd: fix(cli): never resolve a description to a placeholder-only i18n value

Commit: d7f998bd6d7fd0d52d161ead6c5efa27d61fbdbc
Repo: console
Branch: 1121-1
Parent: 590f5082cf1762ea942627765380da45d93d798e
Patch-Id: 811d1985a3ca5c11fff31072eda2149e6eab999f
Reviewed-At: 2026-12-07T14:02:47Z
Model: claude-haiku-5-5
Cost: $0.0079 USD, 1 call(s), 9.8s
Diff: 170312 bytes, 33 files, truncated: yes
Unreviewed: packages/www/public/search-index-ko.json, packages/www/public/search-index-pt.json, packages/www/public/search-index-ru.json, packages/www/public/search-index-tr.json, packages/www/public/search-index-zh.json, packages/www/public/search-index.json, packages/www/src/content/docs/de/cli-application.md, packages/www/src/content/docs/en/cli-application.md, packages/www/src/content/docs/es/cli-application.md, packages/www/src/content/docs/et/cli-application.md, packages/www/src/content/docs/fr/cli-application.md, packages/www/src/content/docs/it/cli-application.md, packages/www/src/content/docs/ja/cli-application.md, packages/www/src/content/docs/ko/cli-application.md, packages/www/src/content/docs/pt/cli-application.md, packages/www/src/content/docs/ru/cli-application.md, packages/www/src/content/docs/tr/cli-application.md, packages/www/src/content/docs/zh/cli-application.md
Verdict: clean
Attempt: 1
Labels: bump=patch kind=bug why=Fixes the description resolver so placeholder-only i18n values stop claiming unrelated descriptions; help keys for -V and --to-machine/--from-machine go back to null.
Dropped: 0
Body-Sig: e3b0c44298fc1c14

## Findings

(none)
