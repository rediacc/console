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
sourceHash: "730579437467ecf3"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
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

任何能通过所配置提供商认证的用户都可以打开环境。请在提供商一侧限制访问，例如使用专用的 OAuth 应用或组策略。

## 相关内容

- [Hub](/zh/docs/hub)
- [Hub 配置](/zh/docs/hub-configuration)
- [Hub 运维](/zh/docs/hub-operations)
