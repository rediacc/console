---
title: 账户安全与API
description: 身份验证、API令牌、会话管理和权限模型。
category: Guides
tags:
  - account
  - security
subcategory: account
order: 13
language: zh
sourceHash: "50cebe3f30df6018"
sourceCommit: "3a27de8dcbfe7b68f530c8f784f2ad12155197fd"
---

### 身份验证

Rediacc支持多种身份验证方法：

![Auth Flow](/img/account-auth-flow.svg)

- **密码**：传统的电子邮件加密码登录
- **Magic Link**：通过电子邮件链接进行无密码登录（15分钟过期）
- **双因素认证（2FA）**：基于TOTP，附带备用码

启用2FA后，登录需要密码（或Magic Link）和6位TOTP码。

### API令牌

API令牌用于验证机器间操作（CLI许可证激活、状态检查）。

![API Token Lifecycle](/img/account-api-token-lifecycle.svg)

**作用域：**
- `license:read` -- 查询订阅和许可证状态
- `license:activate` -- 激活机器并颁发仓库许可证
- `subscription:read` -- 读取订阅详情

**安全功能：**
- IP绑定：令牌只在首次请求的IP地址上有效；换了新地址需要TOTP验证或重新登录（见下文）
- 团队范围限定：令牌可限制为特定团队
- 自动撤销：当创建者从组织中被移除时，令牌会被撤销

创建令牌：
```bash
# Via the portal: API Tokens > Create
# Token value is shown once -- save it securely
```

#### IP地址变化时

绑定到某个IP地址的令牌，从其他任何地址访问都会被拒绝，例如网络运营商分配了新地址时。迁移由CLI处理：

- **交互式终端，已开启2FA**：CLI会询问身份验证器应用中的6位验证码，把令牌迁移到新地址，然后重新运行命令。迁移不接受备用码。
- **脚本和CI（无终端）**：命令会失败，并给出两种解决方法：在交互式终端中运行一次任意 `rdc` 命令（例如 `rdc auth status`）并输入验证码，或运行 `rdc auth login`。
- **未开启2FA**：令牌无法迁移。运行 `rdc auth login` 获取新令牌；开启2FA后，下次迁移只需一个验证码。
- **验证码错误**：15分钟内输错5次会锁定迁移，第一次锁定5分钟，之后每次加倍，最长1小时。被锁定4次后，该令牌的迁移将被禁用，直到下一次运行 `rdc auth login`。
- IP绑定为 `unbound` 或 `cloudflare` 的**executor令牌**不受影响。

每次迁移都会记录在门户的活动日志中，包括旧地址和新地址。

### 设备码流程

CLI可以使用设备码流程在无界面机器上进行身份验证：

![Device Code Flow](/img/account-device-code-flow.svg)

```bash
rdc auth login
# Displays: Enter code XXXX-XXXX-XX at https://www.rediacc.com/account/authorize
# After approval, CLI receives credentials automatically
```

将配置关联到[Config Storage](/en/docs/config-storage)时，会使用另一个同样经由账户服务器的请求。该请求绑定到CLI当前登录的账户；链接把密钥放在 `#` 之后，因此不会进入服务器日志；用户则在批准页面输入终端中显示的配对码。请求在10分钟后过期。

### Config Storage

有关加密的服务器同步配置，请参阅[Config Storage](/en/docs/config-storage)完整指南。Config Storage使用：
- 服务器从不持有的组织密钥，因此服务器无法解密任何配置
- 用于打开配置的解锁密钥（支持 PRF 的 Passkey 和恢复码），以及用于批准危险命令的审批密钥（任意 Passkey）
- 按请求轮换的轮换令牌

[安全模型](/zh/docs/security-model)页面说明了谁能看到什么、密钥如何划定范围、命令如何审批，以及哪些内容可以恢复。

### 会话安全

| 令牌类型 | 有效期 | 存储 | 刷新 |
|----------|--------|------|------|
| Access Token (JWT) | 15分钟 | HttpOnly cookie | 通过refresh token自动刷新 |
| Refresh Token | 7天 | HttpOnly cookie | 每次使用时轮换 |
| Elevated Session | 10分钟 | 服务器端 | 通过重新认证触发 |

敏感操作需要提升会话：密码更改、电子邮件更改、2FA设置、所有权转让和管理员破坏性操作。

### 权限模型

Rediacc使用三个独立的权限层：

![Permission Flow](/img/account-permission-flow.svg)

**第1层：系统角色** -- 决定对系统管理端点的访问权限。

**第2层：组织角色** -- 控制用户在其组织内可以执行的操作（owner、admin、member）。

**第3层：团队角色** -- 将访问范围限定为特定团队资源（team_admin、member）。组织所有者和管理员可绕过团队角色检查。

每个API请求按顺序通过所有适用的层。对团队范围端点的请求必须满足会话认证、组织成员资格和团队访问权限。

### 更新渠道

CLI支持两个发布渠道：
- **edge**（默认）：最新功能，每次发布时更新
- **stable**：经过 7 天浸泡期后从 edge 升级而来；若偏好保守的升级节奏请选择此通道

```bash
rdc update --channel stable    # 切换到 stable
rdc update --channel edge      # 切回 edge
rdc update --status            # Show current channel
```

### AI 智能体的 CLI 安全态势

调用 `rdc` 的编程智能体是一个真实的威胁面，因此我们将其视为独立的主体。每次 `rdc` 调用在启动时基于环境信号（CLAUDECODE、GEMINI_CLI、COPILOT_CLI、CURSOR_TRACE_ID、REDIACC_AGENT）以及 Linux `/proc` 进程树遍历，被分类为**人类**或**智能体**。检测是尽力而为的，有意为之的包装器可以伪造环境变量，这正是进程树遍历重要的原因。智能体获得缩减后的权限集：敏感的配置变更需要知识门控（`--current <旧值>`），`rdc config edit`（交互式、`--apply`、`--reveal`）会被拒绝且没有任何覆盖方式，任何显示命令上的 `--reveal` 都会被屏蔽。智能体只在人类的主动授权和策略上限都允许的范围内行动（[AI 智能体安全](/zh/docs/ai-agents-safety)）。每一个决策（允许、拒绝或授予 `--reveal`）都会向 `~/.config/rediacc/audit.log.jsonl` 写入一条哈希链式 JSONL 记录。运行 `rdc config audit verify` 可检查链的完整性。

请参阅 [AI 智能体安全与防护](/zh/docs/ai-agents-safety)，了解智能体能做和不能做的完整矩阵、知识门控的示例以及范围覆盖机制。


### 活动与会话

**/account/activity** 的活动页面回答谁在账户上做了什么、来自哪里。它列出已登录的会话及其 IP 地址和设备，每个会话都有 **撤销** 控件，**撤销其他会话** 则撤销除当前会话外的所有会话。会话下方是事件历史，包含类型筛选器、每个事件的来源和操作者，以及用于查看完整记录的 **查看详情**。

历史分为个人和组织两种。个人只显示成员自己的事件。组织对所有者和管理员显示所有成员的事件，范围选择器可将其缩小到当前团队或所有团队。

### 账户设置

设置对话框的“账户”标签页，位于 **/account/settings**，包含成员自己的登录信息。安全摘要显示活跃会话数量和最近一次安全事件，并链接到活动页面。页面接着涵盖：

- **资料。** 公司名称和账户邮箱，邮箱变更需通过邮件验证。
- **显示名称。** 变更需附上原因提交，并在管理员批准后生效。待处理或被拒绝的申请会连同其备注一并显示。
- **密码。** 更改当前密码，或为仅使用魔法链接登录的账户设置密码。
- **双重身份验证。** 启用身份验证器应用，或通过确认验证码将其停用。
- **反馈报告。** 从 CLI 发送的故障报告是否与组织管理员共享，以及当 Rediacc 的问题导致故障时，控制台是否提示发送错误报告。
