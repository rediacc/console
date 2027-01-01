---
title: "AIアシスタント向けAGENTS.mdテンプレート"
description: "Claude CodeやCursorなどのAIコーディングアシスタントを、Rediaccのインフラで動かすための、コピーして貼り付けられるテンプレート。"
category: "Reference"
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 50
language: ja
sourceHash: "de1d804c19fe0d7d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

AIコーディングアシスタントは、存在しない`rdc`のフラグを作り出したり、リポジトリ名からマシンを割り出せずに質問してきたりします。短い指示ファイルを用意すれば、どちらも解消できます。下のブロックを、プロジェクトの`CLAUDE.md`、`.cursorrules`、またはツールが読み込むファイルに貼り付けてください。

## テンプレート

```markdown
# Rediacc Infrastructure

Self-hosted platform. Each machine runs Docker-based repositories with encrypted, isolated environments.

## CLI Tool: rdc

Install: curl -fsSL https://www.rediacc.com/install.sh | bash

### Key Flags
- --output json (or -o json): machine-readable output
- --yes (or -y): skip confirmations
- --quiet (or -q): suppress informational output
- --fields name,status: limit output keys
- Output is JSON automatically when piped (no terminal)

### JSON Envelope
{"success": true, "command": "...", "data": ..., "errors": null, "warnings": [], "metrics": {"duration_ms": N}}
On error: success is false and errors holds {code, message, retryable, guidance}.
Relay errors[].next.options[].run to the user verbatim.

### Common Operations
rdc machine status <machine> -o json
rdc machine status <machine> --containers -o json
rdc machine health <machine> -o json
rdc repo up <repo>@<machine> --yes
rdc repo down <repo>@<machine> --yes
rdc term connect <repo>@<machine>
rdc term connect <machine> -c "command"
rdc repo sync upload <repo>@<machine> --local ./path
rdc repo sync download <repo>@<machine> --local ./path
rdc --help-all

### Rules
- Use --output json when parsing output
- Use --yes in automated workflows
- Use --dry-run before repo up, repo down and repo delete
- Never run rdc config edit; change one field with rdc config field set --current
- Change a grand (production) repository only when the human exported REDIACC_ALLOW_GRAND_REPO
```

## カスタマイズ

1. `<machine>`と`<repo>`を実際の名前に置き換えます。
2. `rdc repo list`を実行して、リポジトリをマシンとGUIDとともに一覧表示します。
3. `rdc machine status <machine>`を実行して、マシンに接続できることを確認します。
4. `rdc --help-all`を実行して、すべてのコマンドを確認します。

## ツールごとの読み込み先

| ツール | ファイル |
|---|---|
| Claude Code | プロジェクトルートの`CLAUDE.md` |
| Cursor | プロジェクトルートの`.cursorrules` |
| Cline | システムプロンプトまたはプロジェクトの指示 |
| Windsurf | プロジェクトルートの`.windsurfrules` |

## 関連ページ

- [Claude Codeのセットアップ](/ja/docs/ai-agents-claude-code)
- [JSON出力リファレンス](/ja/docs/ai-agents-json-output)
- [AIエージェントの安全性](/ja/docs/ai-agents-safety)
