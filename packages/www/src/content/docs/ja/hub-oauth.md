---
title: "Hub OAuth"
description: "Hubを、Nextcloud、Keycloak、GitHubなどのOAuth2プロバイダーに接続します。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: ja
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# Hub OAuth

Hubは、標準的なOAuth2プロバイダーであれば、どれとでも連携します。設定は、Hubサービスの隣にある`hub/.env`の環境変数です。セットアップについては、[Hub](/ja/docs/hub)を参照してください。

## 変数

| 変数 | 意味 | 必須 |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2のクライアントID | はい |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2のクライアントシークレット | はい |
| `HUB_OAUTH_AUTHORIZE_URL` | プロバイダーの認可エンドポイント | はい |
| `HUB_OAUTH_TOKEN_URL` | プロバイダーのトークンエンドポイント | はい |
| `HUB_OAUTH_USERINFO_URL` | プロバイダーのuserinfoエンドポイント | はい |
| `HUB_OAUTH_USERINFO_PATH` | userinfoのJSON内で、ユーザー名を指すドット区切りのパス | はい |
| `HUB_OAUTH_REDIRECT_URI` | コールバックURLの上書き。空の場合は自動で計算されます | いいえ |
| `HUB_OAUTH_SCOPES` | 追加のスコープ。スペース区切り | いいえ |
| `HUB_SESSION_SECRET` | セッションCookieの署名に使う、16進数の文字列。32バイト以上 | 推奨 |

userinfoのパスは、JSONレスポンス内のドット区切りのパスです。`{"ocs":{"data":{"id":"alice"}}}`の場合は、`ocs.data.id`を使います。

## プロバイダーごとの設定

Nextcloud：

```bash
HUB_OAUTH_AUTHORIZE_URL=https://cloud.example.com/apps/oauth2/authorize
HUB_OAUTH_TOKEN_URL=https://cloud.example.com/apps/oauth2/api/v1/token
HUB_OAUTH_USERINFO_URL=https://cloud.example.com/ocs/v2.php/cloud/user?format=json
HUB_OAUTH_USERINFO_PATH=ocs.data.id
```

Keycloak：

```bash
HUB_OAUTH_AUTHORIZE_URL=https://auth.example.com/realms/master/protocol/openid-connect/auth
HUB_OAUTH_TOKEN_URL=https://auth.example.com/realms/master/protocol/openid-connect/token
HUB_OAUTH_USERINFO_URL=https://auth.example.com/realms/master/protocol/openid-connect/userinfo
HUB_OAUTH_USERINFO_PATH=preferred_username
```

GitHub：

```bash
HUB_OAUTH_AUTHORIZE_URL=https://github.com/login/oauth/authorize
HUB_OAUTH_TOKEN_URL=https://github.com/login/oauth/access_token
HUB_OAUTH_USERINFO_URL=https://api.github.com/user
HUB_OAUTH_USERINFO_PATH=login
HUB_OAUTH_SCOPES=read:user
```

設定したプロバイダーで認証できるユーザーは、誰でも環境を開けます。アクセスの制限は、専用のOAuthアプリケーションやグループポリシーなどを使って、プロバイダー側で行ってください。

## 関連ページ

- [Hub](/ja/docs/hub)
- [Hubの設定](/ja/docs/hub-configuration)
- [Hubの運用](/ja/docs/hub-operations)
