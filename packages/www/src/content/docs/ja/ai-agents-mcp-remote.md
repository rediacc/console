---
title: "リモートMCPサーバー"
description: "パソコンに何もインストールせずにclaude.aiを接続：リモートMCPサーバー、サインイン、グラントで許可される内容、トークンの有効期間、リージョン、各種制限。"
category: "Guides"
tags:
  - ai-agents
  - cli
subcategory: ai-agents
order: 34
language: ja
sourceHash: "027cab492d5d1641"
sourceCommit: "c1fcfb7a324dc74d55254cb7326f0d465f593776"
---

claude.aiや同様のAIアプリを接続するには、ポータルでグラントを作成し、そのURLをアプリに設定してサインインします。パソコンに何かをインストールする必要はありません。リモートMCPサーバーを使うと、エージェントのマシンに`rdc`をインストールしなくても、エージェントから1つのconfigにアクセスできます。各エージェントは、グラントのURL（`https://mcp.<region>.rediacc.cloud/g/<grantId>`）に接続します。グラントは、1つのconfig、有効期限、スコープ（読み取り専用フラグ、ツールの許可リスト、マシン名とリポジトリ名のパターン）を指定します。ツールの呼び出しは、組織のエグゼキューターで実行されます。Rediaccがホストするエグゼキューターは、グラントのマシンとリポジトリをそのシークレットとともに、またconfigのSSHキーと設定を、作業メモリ内で開きます。グラントが終了するまで、呼び出しと呼び出しの間も開いたままにすることがあります（[詳細](/ja/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)）。

## エージェントを接続する

1. アカウントポータルでconfig用のグラントを作成し、そのURLをコピーします。
2. URLをMCPクライアントに追加します。
3. クライアントから求められたらサインインするか（OAuth）、グラントのエージェントベアラートークンを送信します。

どちらの認証情報も、グラントを識別します。URLのグラントIDは、グラントに名前を付けるだけです。

| 形式 | 用途 | 送信方法 |
|---|---|---|
| OAuthアクセストークン | claude.aiなどの対話型クライアント | `Authorization: Bearer <token>` |
| エージェントベアラー`rmcp_<grantId>.<secret>` | ヘッドレスのエージェント | `Authorization: Bearer`または`x-api-key` |

クエリ文字列に認証情報を含めると、400で拒否されます。OAuthトークンが欠けている、期限切れ、または別のグラント向けに発行されたものである場合は、401が返ります。`WWW-Authenticate`ヘッダーがそのグラントの保護リソースドキュメントを指すため、クライアントはトークンを更新するか、再度サインインします。未知のグラント、誤ったシークレット、別のグラントのベアラーは、すべて同じ素の401になります。

## OAuth

このサーバーは、PKCE（S256のみ）に対応したOAuth 2.1の認可サーバーです。クライアントは、Client ID Metadata Documentまたは動的クライアント登録で登録します。ディスカバリーは`/.well-known/oauth-authorization-server`から始まり、グラントごとに`/.well-known/oauth-protected-resource/g/<grantId>`があります。

クライアントは`resource=https://mcp.<region>.rediacc.cloud/g/<grantId>`を送信します。認可が完了するのは、そのリソースが指すグラントだけで、トークンもそのグラントのURLでしか使えません。

| トークン | 有効期間 |
|---|---|
| アクセストークン | 1時間と、グラントの残り時間のうち短いほう |
| リフレッシュトークン | 30日と、グラントの残り時間のうち短いほう |

トークンの有効期間は、グラントより長くなりません。リフレッシュトークンはローテーションされ、同じトークンを2回提示すると、そのグラントのOAuthセッションが失効します。

## スコープ

グラントが扱うのは、指定された1つのconfigだけです。別のconfigを指定したツール呼び出しは、何かが実行される前に`REDIACC_GRANT_SCOPE`で拒否されます。複数のconfigを持つユーザーは、configごとに1つのグラントを認可します。許可リストにないツールや、読み取り専用のグラントでの書き込みツールは、ツール一覧に表示されず、呼び出しても拒否されます。

## リージョン

グラントIDは、`eu_`のようにリージョンで始まります。別のリージョンのサーバーでそのグラントを要求すると、421と正しいURLが返ります。

```json
{
  "code": "REDIACC_WRONG_REGION",
  "message": "This grant lives in the us region. Use https://mcp.us.rediacc.cloud/g/us_...",
  "region": "us",
  "mcpUrl": "https://mcp.us.rediacc.cloud/g/us_..."
}
```

## 期限切れのグラントと制限

有効期限が切れた、失効した、またはconfigキーのローテーションでキーを失ったグラントも、`initialize`とツール一覧には応答します。その後のツール呼び出しは、`REDIACC_GRANT_EXPIRED`、`REDIACC_GRANT_REVOKED`、`REDIACC_KEY_ROTATED`のいずれかを返し、ユーザーが再度認可するために開く`reauthUrl`が含まれます。

各グラントでは、1分あたり60回の呼び出しと、同時5件の呼び出しまで許可されます。どちらかの上限を超えた呼び出しは、`REDIACC_RATE_LIMITED`と`retryAfterSeconds`を返します。

## 関連ページ

- [MCPサーバーのセットアップ](/ja/docs/ai-agents-mcp)
- [ツールリファレンス](/ja/docs/ai-agents-mcp-tools)
- [AIエージェントの安全性](/ja/docs/ai-agents-safety)
