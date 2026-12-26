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
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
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
| `HUB_ALLOWED_GROUPS` | メンバーがサインインできるグループ。カンマ区切り。全員の場合は`*`だけを指定 | はい |
| `HUB_OAUTH_GROUPS_PATH` | userinfoのJSON内で、グループを指すドット区切りのパス。既定はユーザー名と同じ階層の`groups` | いいえ |
| `HUB_ADMIN_USERS` | 管理者のユーザー名。カンマ区切り | いいえ |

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

プロバイダーでサインインするだけでは不十分です。Hubがユーザーを入れるのは、そのユーザーのグループのいずれかが`HUB_ALLOWED_GROUPS`にある場合だけです。グループはuserinfoの応答から読み取り、既定ではユーザー名と同じ階層の`groups`フィールドを使います。`HUB_ALLOWED_GROUPS`がないと、すべてのサインインが拒否されます。値を`*`だけにすると、プロバイダーでサインインできる人は全員入れます。

GitHubはこの応答でグループを送らないため、GitHubではグループ名が使えず、`*`はすべてのGitHubアカウントを入れます。アクセスを制限する必要がある場合は、グループを送るプロバイダーを使ってください。

サインインが有効なのは、最長で24時間です。サインアウトしたとき、`sudo renet hub signout <username>`または`--all`を実行したとき、あるいはサインインの設定を変更してHubを再起動したときは、それより早く終了します。それ以外の再起動では、誰もサインアウトされません。

プロバイダーでユーザーを削除すると、次回のサインインから反映されます。アクセスを今すぐ終了する方法は、[Hubの運用](/ja/docs/hub-operations)を参照してください。

まず`hub/.env`で`HUB_ALLOWED_GROUPS`を設定してから、`rdc machine setup <machine>`でエージェントを更新してください。

## 関連ページ

- [Hub](/ja/docs/hub)
- [Hubの設定](/ja/docs/hub-configuration)
- [Hubの運用](/ja/docs/hub-operations)
