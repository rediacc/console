---
title: "Hub OAuth"
description: "將 Hub 連接到 Nextcloud、Keycloak 或 GitHub 等 OAuth2 供應商。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: zh-Hant
sourceHash: "442892003ed3dd89"
---

# Hub OAuth

Hub 可搭配任何標準的 OAuth2 供應商使用。設定值是 `hub/.env` 中的環境變數，位於 Hub 服務旁。安裝方式請參閱 [Hub](/zh-Hant/docs/hub)。

## 變數

| 變數 | 意義 | 必填 |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2 用戶端 ID | 是 |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2 用戶端密鑰 | 是 |
| `HUB_OAUTH_AUTHORIZE_URL` | 供應商的授權端點 | 是 |
| `HUB_OAUTH_TOKEN_URL` | 供應商的權杖端點 | 是 |
| `HUB_OAUTH_USERINFO_URL` | 供應商的使用者資訊端點 | 是 |
| `HUB_OAUTH_USERINFO_PATH` | 使用者資訊 JSON 中指向使用者名稱的點號路徑 | 是 |
| `HUB_OAUTH_REDIRECT_URI` | 覆寫回呼 URL，留空時自動計算 | 否 |
| `HUB_OAUTH_SCOPES` | 額外的範圍（scope），以空格分隔 | 否 |
| `HUB_SESSION_SECRET` | 用於簽署工作階段 Cookie 的十六進位字串，32 位元組以上 | 建議 |
| `HUB_ALLOWED_GROUPS` | 成員可以登入的群組，以逗號分隔；單獨一個 `*` 表示所有人 | 是 |
| `HUB_OAUTH_GROUPS_PATH` | 使用者資訊 JSON 中指向群組的點號路徑，預設為使用者名稱旁的 `groups` | 否 |
| `HUB_ADMIN_USERS` | 管理員的使用者名稱，以逗號分隔 | 否 |

使用者資訊路徑是以點號分隔、指向 JSON 回應內部的路徑。以 `{"ocs":{"data":{"id":"alice"}}}` 為例，請使用 `ocs.data.id`。

## 供應商設定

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

僅在供應商端登入並不足夠。只有當使用者所屬的某個群組列在 `HUB_ALLOWED_GROUPS` 中時，Hub 才會讓該使用者進入。它從使用者資訊（userinfo）回應讀取群組，預設讀取使用者名稱旁的 `groups` 欄位。未設定 `HUB_ALLOWED_GROUPS` 時，所有登入都會遭拒。單獨使用值 `*` 會讓任何能在供應商端登入的人進入。

GitHub 在此回應中不傳送群組，因此群組名稱對它無效，而 `*` 會讓所有 GitHub 帳戶進入。需要限制存取時，請使用會傳送群組的供應商。

登入最長維持 24 小時。登出、執行 `sudo renet hub signout <username>` 或 `--all`，或 Hub 在登入設定變更後重新啟動時，會提早結束。其他的重新啟動不會讓任何人登出。

在供應商端移除使用者，會在下次登入時生效。[Hub 維運](/zh-Hant/docs/hub-operations)說明如何立即結束存取。

請先在 `hub/.env` 中設定 `HUB_ALLOWED_GROUPS`，再用 `rdc machine setup <machine>` 更新代理程式。

## 相關內容

- [Hub](/zh-Hant/docs/hub)
- [Hub 設定](/zh-Hant/docs/hub-configuration)
- [Hub 維運](/zh-Hant/docs/hub-operations)
