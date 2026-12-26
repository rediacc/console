---
title: "Claude Codeセットアップガイド"
description: "Rediaccのインフラを自律的に管理できるよう、Claude Codeを設定する手順を順を追って説明します。"
category: "Guides"
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 31
language: ja
sourceHash: "3202010b720b586d"
sourceCommit: "d27ac9a5cb09b0f1f81db2fa7484d43029fd7d1d"
---

Claude Codeは、`rdc` CLIを通じてRediaccと連携します。プロジェクトファイルにコマンドとルールを一度書いておけば、あとはCLIがClaude Codeをエージェントとして認識し、[エージェントのガードレール](/ja/docs/ai-agents-safety)を適用します。重要な変更には`--current`が必要で、`rdc config edit`は拒否され、grandリポジトリは人が許可しない限り閉じたままです。

## セットアップ

1. CLIをインストールします：`curl -fsSL https://www.rediacc.com/install.sh | bash`
2. [AGENTS.mdテンプレート](/ja/docs/agents-md-template)を、プロジェクトのルートに`CLAUDE.md`としてコピーします。
3. プロジェクトのディレクトリでClaude Codeを起動します。起動時に`CLAUDE.md`を読み込み、コンテキストとして保持します。

最小限の`CLAUDE.md`には、よく使う操作と3つのルールがあれば十分です。

```markdown
# Rediacc Infrastructure

## CLI Tool: rdc
- Status: rdc machine status <machine> -o json
- Containers: rdc machine status <machine> --containers -o json
- Health: rdc machine health <machine> -o json
- Deploy: rdc repo up <repo>@<machine> --yes
- Shell: rdc term connect <repo>@<machine>

## Rules
- Use --output json when parsing output
- Use --yes for automated confirmations
- Use --dry-run before destructive operations
```

## 読み取り専用コマンドを事前に許可する

Claude Codeは、`rdc`を実行する前に許可を求めます。読み取り専用のチェックでこの確認を省くには、Claude Codeの設定で次のパターンを許可します。

- `rdc machine status *`
- `rdc machine health *`
- `rdc repo list`

`rdc repo up`と`rdc repo delete`は許可リストに入れず、Claude Codeが毎回確認するようにしておきます。

## タスクの例

マシンを確認する：`prod-1`の状態を尋ねます。Claude Codeは`rdc machine status prod-1 -o json`を実行し、マシン、リポジトリ、コンテナー、サービスを読み取ります。

リポジトリをデプロイする：

1. `mail`を`prod-1`にデプロイするよう依頼します。
2. Claude Codeは`rdc repo up mail@prod-1 --dry-run -o json`でプレビューします。
3. 承認後に、`rdc repo up mail@prod-1 --yes`を実行します。

異常なコンテナーを診断する：

1. Claude Codeは、`rdc machine status prod-1 --containers -o json --fields name,status,repository`でコンテナーの状態を一覧表示します。
2. `rdc repo logs nextcloud@prod-1 -c nextcloud-app --lines 50`で、直近のログを読み取ります。

ファイルを同期する：`rdc repo sync upload mail@prod-1 --local ./config --dry-run`でプレビューし、`--dry-run`を外した同じコマンドで転送します。

## ヒント

- Claude Codeはターミナルなしで動作するため、出力はすでにJSONになっており、`-o json`は省略できます。
- `rdc --help-all`を使えば、Claude Codeがすべてのコマンドを自分で見つけられます。
- 一部のキーだけが必要なときは、`--fields`でコンテキストの使用量を抑えられます。
- 前提条件を満たさずに失敗した場合、Claude Codeはエラーの`next.options[].run`フィールドにあるコマンドを、そのままユーザーに伝えます。

## 関連ページ

- [AIエージェントの安全性](/ja/docs/ai-agents-safety)
- [MCPサーバーのセットアップ](/ja/docs/ai-agents-mcp)
- [JSON出力リファレンス](/ja/docs/ai-agents-json-output)
