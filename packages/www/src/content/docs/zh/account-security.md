---
title: 账户安全与 API
description: 登录方式、API 令牌、会话、权限模型和 CLI 认证。
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: zh
sourceHash: "a28aac8898e51ee2"
sourceCommit: "20c819c694791599ccb0a976bf9ab52e60e914fe"
---

# 账户安全与 API

Rediacc 在门户中对用户进行认证，脚本和代理使用 API 令牌，CLI 则使用设备码流程。三层权限决定它们各自能做什么。

## 登录方式

![Auth Flow](/img/account-auth-flow.svg)

- **密码。** 邮箱加密码。
- **魔法链接。** 通过邮件发送的免密码链接，有效期 15 分钟。
- **双因素认证。** 身份验证器应用（TOTP）加备用码。开启 2FA 后，登录需要密码或魔法链接，外加 6 位验证码。
- **关联账号。** 在**设置**中关联的 Google、GitHub、Microsoft 或 GitLab 账号可免密码登录。以这种方式开始的会话，在更改凭据之前必须先证明一个本地因素，例如身份验证器代码。参见[单点登录与关联账号](/zh/docs/single-sign-on)。

个人资料、密码和 2FA 在[活动、会话与设置](/zh/docs/account-security-activity)中管理。

2FA 设置显示备份码后，`我已保存备用码` 按钮会记录备份码已保存。之后也可以用账户设置中的**确认备用码**按钮完成同样的操作。重新生成备份码会清除该确认，安全检查清单中的“备份码已保存”一行也随之变化。组织所有者和管理员可在[组织安全](/zh/docs/organization-security)查看成员的双因素状态。

## API 令牌

API 令牌用于机器之间的操作认证，例如许可激活和状态检查。

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

1. 在门户中打开**令牌**并选择 **+ 创建令牌**。
2. 选择权限范围，也可以选择指定一个团队。
3. 复制令牌。令牌值只显示一次。

令牌会绑定到其首次请求的 IP 地址，可限定在某一个团队内使用，并在创建者离开组织时被吊销。

### IP 地址变化时

令牌来自其绑定地址之外的任何地址时都会被拒绝，例如运营商分配了新地址之后。

- **开启 2FA 的交互式终端。** CLI 会询问 6 位验证码，把令牌迁移到新地址，然后重新执行命令。迁移时不接受备用码。
- **脚本和 CI。** 命令会失败，并给出两种解决办法：在交互式终端中随便运行一次 `rdc` 命令（例如 `rdc auth status`）并输入验证码，或者运行 `rdc auth login`。
- **未开启 2FA。** 令牌无法迁移。`rdc auth login` 会签发新令牌。
- **验证码错误。** 15 分钟内输错 5 次验证码会锁定迁移，首次锁定 5 分钟，之后每次时长翻倍，最长 1 小时。锁定 4 次后，令牌在下一次 `rdc auth login` 之前无法迁移。

每次迁移都会连同旧地址和新地址记录在门户的活动日志中。

## 在 CLI 中登录

```bash
rdc auth login
```

该命令会打印一个验证码和一个地址，例如 `/account/authorize`。在浏览器中批准该验证码即可完成登录，无界面的机器上同样适用。自动化场景下，用 `rdc auth login --token -` 传入令牌，或设置 `REDIACC_TOKEN`。

[配置存储](/zh/docs/config-storage)使用单独的批准流程，它绑定到已登录的账户，并在 10 分钟后过期。[安全模型](/zh/docs/security-model)说明了谁能看到什么。

## 会话

| 会话 | 有效期 | 续期 |
|---|---|---|
| 访问 | 15 分钟 | 通过刷新会话自动续期 |
| 刷新 | 7 天 | 每次使用时轮换 |
| 提升 | 10 分钟 | 需要重新认证 |

提升会话用于保护敏感操作：密码和邮箱更改、2FA 设置、所有权转让以及具有破坏性的管理操作。

## 权限层级

![Permission Flow](/img/account-permission-flow.svg)

1. **系统角色。** 系统管理的访问权限。
2. **组织角色。** 所有者、管理员或成员。
3. **团队角色。** 团队管理员或成员。组织所有者和管理员跳过团队检查。

对团队资源的请求必须通过所有适用的层级。

## AI 代理

`rdc` 会根据环境信号和进程祖先关系，把每次调用归类为人工或代理。代理获得的是缩减后的权限集，每个决定都会写入 CLI 的本地审计日志，即运行 `rdc` 的机器上的一个文件。用 `rdc config audit verify` 检查日志。完整的权限矩阵见 [AI 代理安全与防护措施](/zh/docs/ai-agents-safety)。

## 相关内容

- [账户管理](/zh/docs/account-management)
- [活动、会话与设置](/zh/docs/account-security-activity)
- [单点登录与关联账号](/zh/docs/single-sign-on)
- [安全模型](/zh/docs/security-model)
- [发布渠道](/zh/docs/release-channels)
