---
title: "单点登录与关联账号"
description: "使用 Google、GitHub、Microsoft 或 GitLab 登录，通过组织自己的 OpenID Connect 提供方登录，或在自托管服务器上通过 SAML 或 LDAP 登录。还介绍关联账号，以及会话如何绑定到一个组织。"
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13.2
language: zh
sourceHash: "71037c99cd71b1b7"
sourceCommit: "fbef09a5c8b0dcd1f09f2dc2e49428a756dbec29"
---

# 单点登录与关联账号

社交登录让用户用现有的 Google、GitHub、Microsoft 或 GitLab 账号进入门户。所有方案都可使用。只有服务器配置了某个提供商，它才会出现在登录页上。

## 社交登录

1. 在登录页选择某个提供商的**使用……继续**。
2. 提供商请求授权，然后返回 Rediacc。
3. **/account/sso/continue** 上的一个简短确认页完成登录。

每个提供商都必须为邮箱地址作保，无法作保的提供商账号会被拒绝：

- **Google。** 邮箱必须已验证。
- **GitHub。** 账号需要已验证的主邮箱，且注册至少满 7 天。
- **Microsoft。** 个人账号和工作账号均可。账号由租户和对象 ID 标识，因此同一个人在两个租户中算作两个账号。
- **GitLab。** 邮箱必须已在 gitlab.com 上确认。

账号由提供商的稳定 ID 标识，而不是邮箱，所以在提供商处更改邮箱，不会改变打开的是哪个 Rediacc 账号。

## 关联到现有账号

提供商的邮箱与现有 Rediacc 账号匹配时，不会自动关联。只有完成以下任一步骤后，关联才会生效：

- 浏览器中已有该账号的会话。
- 输入发送到该账号邮箱的 6 位验证码。

邮箱没有对应账号时，在开放注册的地方会创建一个账号，并将邮箱标记为已验证。从[禁止提供的国家/地区](/zh/docs/installation#closed-countries)无法创建账号。在账号仅限工作用途的国家，社交登录不会创建账号：首次注册需改用邮箱地址并确认该用途。企业模式的实例不开放注册，社交登录保持关闭，直到所有者启用。

**设置**中会列出已关联的账号。取消关联会结束通过该提供商登录的所有会话。剩下的唯一登录方式无法取消关联，需要先添加密码或另一个提供商。

## 凭据锁

以社交账号开始的会话不属于凭据会话。更改密码、注册通行密钥、设置或关闭双因素认证、更改邮箱、触碰恢复材料，以及取消关联账号，在会话证明一个本地因素之前，都会返回 403 `LOCAL_FACTOR_REQUIRED`。同一会话中新的验证器代码或通行密钥校验可将锁解除 10 分钟。魔法链接或密码不算，其他会话的证明也不起作用。

社交会话还会在登录 12 小时后结束，无论是否活跃。

## 与组织绑定的会话

每个会话都属于一个组织，在登录时选定。有多个组织而未指定时，会话绑定到最近使用的那个。

- 指向其他组织的请求会返回 403 `ORG_SESSION_MISMATCH`，门户还会锁定所有已解锁的配置存储。
- 在门户的工作区菜单中选择另一个组织会打开一个绑定到目标组织的新会话，并结束旧会话。社交会话不能切换，要求自行登录的组织会返回 403 `SSO_REQUIRED` 及其登录 URL。
- 被服务器撤销的会话返回 401 `SESSION_REBIND`。在这一绑定出现之前创建的会话需要再登录一次。

CLI 会把这些响应转换成易懂的提示。看到提示后，用 `rdc auth login` 重新登录，或使用提示中的登录 URL，然后重复该命令。

## 组织的单点登录

在 Rediacc 云上，组织可以通过自己的 OpenID Connect 提供商让成员登录。单点登录包含在 Professional 及以上方案中。

1. 所有者或管理员在门户中打开**单点登录**，输入提供商的颁发者、客户端 ID 和客户端密钥。
2. 同一页面上的登录 URL 名称决定成员登录的地址 `/account/login/<name>`。

该页面还通过 TXT 记录验证组织的域名。SCIM 适用于 Business 及以上方案，可让身份提供商添加和移除成员。其令牌通过 API 创建，因为门户中暂时没有相应页面。

## 自托管服务器上的 SAML 和 LDAP

[自托管服务器](/zh/docs/on-premise)可以通过公司自己的 SAML 提供商或 LDAP 目录让成员登录。Rediacc 云两者都不提供，自托管服务器不提供社交登录。单点登录包含在 Professional 及以上方案中。

服务器从环境变量中读取两者的设置。如果只设置了部分必需变量，服务器不会启动，日志会指出缺少哪些。`rdc server install` 生成的 compose 文件不会传递这些变量，因此要把用到的每个变量添加到其 `web` 服务的 `environment` 列表中。

**SAML** 需要 `SAML_IDP_ENTITY_ID`、`SAML_IDP_SSO_URL`、`SAML_IDP_CERT` 和 `PUBLIC_SITE_URL`。之后登录页面会显示一个跳转到提供商的按钮。提供商按以下值配置：

| 提供商处的设置 | 值 |
|---|---|
| 实体 ID（受众） | `https://<server>/account/api/v1/auth/saml` |
| 应答地址（ACS URL） | `https://<server>/account/api/v1/auth/saml/acs` |
| 签名 | 对断言签名，而不只是对响应签名 |
| Name ID | 持久标识。电子邮件地址或临时 ID 会被拒绝。 |
| 属性 | 电子邮件地址，属性名为 `email` 或 `mail` |

**LDAP** 需要 `LDAP_URL`、`LDAP_BIND_DN`、`LDAP_BIND_PASSWORD` 和 `LDAP_BASE_DN`。连接始终加密：使用 `ldaps://`，或使用 `ldap://` 并设置 `LDAP_START_TLS=true`。`LDAP_CA_CERT` 指定私有证书颁发机构，`LDAP_USER_FILTER` 替换搜索过滤器。过滤器必须包含 `{username}`，否则服务器不会启动。登录是一个请求：`POST /account/api/v1/auth/ldap/login`，携带 `username` 和 `password`。登录页面没有相应的表单。

两者的规则相同：

- 只有服务器所属组织的成员才能登录，因此新人需要先受邀请。
- 首次登录时，按提供商或目录给出的电子邮件地址匹配成员。必须确保用户无法在那里自行修改该地址。
- 之后的登录按永久 ID 匹配，因此更换姓名或电子邮件地址不会有任何影响。
- 会话在登录 12 小时后结束，并适用[凭据锁](/zh/docs/single-sign-on#the-credential-lock)。

## 身份只属于一台服务器

自托管服务器在首次 SAML 或 LDAP 登录时为自己分配一个 ID，在该服务器上关联的每个身份都带有它。来自 Rediacc 云的身份永远无法让任何人登录自托管服务器，反之亦然，即使两者使用同一个身份提供商。同时使用两者的人拥有两个独立的账号。
