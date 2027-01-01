---
title: "Hub OAuth"
description: "把 Hub 连接到 Nextcloud、Keycloak 或 GitHub 等 OAuth2 提供商。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14.2
language: zh
sourceHash: "442892003ed3dd89"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# Hub OAuth

Hub 适用于任何标准的 OAuth2 提供商。设置是 `hub/.env` 中的环境变量，与 Hub 服务放在一起。设置方法见 [Hub](/zh/docs/hub)。

## 变量

| 变量 | 含义 | 是否必需 |
|---|---|---|
| `HUB_OAUTH_CLIENT_ID` | OAuth2 客户端 ID | 是 |
| `HUB_OAUTH_CLIENT_SECRET` | OAuth2 客户端密钥 | 是 |
| `HUB_OAUTH_AUTHORIZE_URL` | 提供商的授权端点 | 是 |
| `HUB_OAUTH_TOKEN_URL` | 提供商的令牌端点 | 是 |
| `HUB_OAUTH_USERINFO_URL` | 提供商的用户信息端点 | 是 |
| `HUB_OAUTH_USERINFO_PATH` | 用户信息 JSON 中指向用户名的点分路径 | 是 |
| `HUB_OAUTH_REDIRECT_URI` | 覆盖回调 URL，为空时自动计算 | 否 |
| `HUB_OAUTH_SCOPES` | 额外的 scope，以空格分隔 | 否 |
| `HUB_SESSION_SECRET` | 用于签名会话 cookie 的十六进制字符串，至少 32 字节 | 建议设置 |
| `HUB_ALLOWED_GROUPS` | 其成员可以登录的组，以逗号分隔；单独的 `*` 表示所有人 | 是 |
| `HUB_OAUTH_GROUPS_PATH` | 用户信息 JSON 中指向组的点分路径，默认是与用户名并列的 `groups` | 否 |
| `HUB_ADMIN_USERS` | 管理员的用户名，以逗号分隔 | 否 |

用户信息路径是进入 JSON 响应的点分路径。对于 `{"ocs":{"data":{"id":"alice"}}}`，使用 `ocs.data.id`。

## 提供商设置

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

仅在提供商处登录还不够。只有当用户所属的某个组在 `HUB_ALLOWED_GROUPS` 中时，Hub 才允许该用户进入。它从用户信息响应中读取组，默认读取与用户名并列的 `groups` 字段。没有设置 `HUB_ALLOWED_GROUPS` 时，所有登录都会被拒绝。值单独设为 `*` 时，任何能在提供商处登录的人都可以进入。

GitHub 在该响应中不发送任何组，因此组名对它不起作用，而 `*` 会让所有 GitHub 账户进入。需要限制访问时，请使用会发送组的提供商。

一次登录最长保持 24 小时。退出登录、执行 `sudo renet hub signout <username>` 或使用 `--all`，或者在更改登录设置后重启 Hub，登录状态会提前结束。其他任何重启都不会让任何人退出登录。

在提供商处删除用户，要到下次登录时才生效。[Hub 运维](/zh/docs/hub-operations)说明了如何立即终止访问。

请先在 `hub/.env` 中设置 `HUB_ALLOWED_GROUPS`，然后用 `rdc machine setup <machine>` 更新代理。

## 相关内容

- [Hub](/zh/docs/hub)
- [Hub 配置](/zh/docs/hub-configuration)
- [Hub 运维](/zh/docs/hub-operations)
