---
title: "MCPサーバーのセットアップ"
description: "Model Context Protocol（MCP）サーバーを使って、AIエージェントをRediaccのインフラに接続します。"
category: "Guides"
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 33
language: ja
sourceHash: "9d36d2259deb5662"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

Model Context Protocol（MCP）を使うと、AIエージェントはシェルコマンドを入力する代わりに、`rdc`の操作をツールとして呼び出せます。Rediaccは、1つのツールレジストリから作られた2つのMCPサーバーを提供します。ユーザーのマシンで動くローカルサーバーと、エージェントごとに1つのグラントを扱うリモートサーバーです。

| サーバー | トランスポート | 起動方法 | ツール |
|---|---|---|---|
| ローカル | stdio | エージェントが起動する`rdc mcp serve` | すべてのツール |
| リモート | Streamable HTTP | `https://mcp.<region>.rediacc.cloud/g/<grantId>` | [ローカル専用ツール](/ja/docs/ai-agents-mcp-tools#local-only-tools)を除くすべて |

ローカルサーバーには、`rdc`がインストールされ、少なくとも1台のマシンが設定されている必要があります。リモートサーバーには、configに対するグラントが必要です。

## ローカルサーバー

`rdc mcp serve`は、stdioでMCPサーバーを起動します。エージェントがサブプロセスとして起動し、ツールを呼び出すたびに、既存の設定とSSHキーを使って対応する`rdc`コマンドを実行します。呼び出しの間に状態は保持されません。

### Claude Code

1. プロジェクトの`.mcp.json`にサーバーを追加します。

```json
{
  "mcpServers": {
    "rdc": {
      "command": "rdc",
      "args": ["mcp", "serve"]
    }
  }
}
```

2. 名前付きのconfigを使うには、`args`に`"--config", "production"`を追加します。
3. Claude Codeを再起動して、サーバーを読み込ませます。

### Cursor

1. Settings、MCP Servers、Add Serverの順に開きます。
2. 名前を`rdc`、コマンドを`rdc mcp serve`、トランスポートをstdioに設定します。

### オプション

| オプション | 既定値 | 説明 |
|--------|---------|-------------|
| `--config <name>` | 既定のconfig | すべてのコマンドに使う名前付きのconfig |
| `--timeout <ms>` | `120000` | コマンドのタイムアウト（ミリ秒） |

制限時間を超えたコマンドは、ジョブのハンドルを返します。エージェントは、ジョブが完了するまで`job_wait`と`job_logs`で追跡します。

## リモートサーバー

MCPサーバーはリージョンごとに1つ動作します。各エージェントは1つのグラントのURLに接続します。グラントは、config、有効期限、スコープ（読み取り専用フラグ、ツールの許可リスト、マシン名とリポジトリ名のパターン）を指定します。claude.aiなどの対話型クライアントはOAuthでサインインし、ヘッドレスのエージェントはエージェントのベアラートークンを送信します。認証情報、トークンの有効期間、リージョン、レート制限は[リモートMCPサーバー](/ja/docs/ai-agents-mcp-remote)にあります。

## ツール

[ツールリファレンス](/ja/docs/ai-agents-mcp-tools)には、すべてのツールの説明と破壊的かどうかがまとまっており、会話の例も載っています。

## 安全性

grand（オリジナル）リポジトリは、エージェントを起動する前に人がオプトインしない限り、エージェントには閉じられたままです。それも、組織のポリシーが許可している場合に限られます。フォークにオプトインは不要です。

1. サーバーをホストするエージェントを起動する前に、ターミナルでオプトインをエクスポートします。

```bash
export REDIACC_ALLOW_GRAND_REPO='gitlab'
```

2. 同じターミナルからエージェントを起動します。

エージェントがセッション中に設定した変数は有効になりません。リポジトリごとのシークレットは、ダイジェストとして読み取れますが、MCP経由では書き込めません。エージェントは、エラーの`next.options[].run`フィールドにあるコマンドを、人に伝えます。[AIエージェントの安全性](/ja/docs/ai-agents-safety)と[リポジトリ](/ja/docs/repositories-secrets)を参照してください。

## 関連ページ

- [AIエージェントの安全性](/ja/docs/ai-agents-safety)
- [Claude Codeのセットアップ](/ja/docs/ai-agents-claude-code)
- [JSON出力リファレンス](/ja/docs/ai-agents-json-output)
