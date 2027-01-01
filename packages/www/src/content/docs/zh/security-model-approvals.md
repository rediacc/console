---
title: "安全模型：审批、密钥更换与恢复"
description: "为什么有些命令要求触碰通行密钥、如何放行最长 8 小时、更换密钥会怎样，以及哪些内容可以恢复。"
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: zh
sourceHash: "14111e189df3224b"
sourceCommit: "c4fdff236fec3e102c3a398a411e21660138c863"
---

# 安全模型：审批、密钥更换与恢复

本页介绍用于解锁和审批的通行密钥、危险命令的审批模式、密钥更换以及恢复。更广泛的模型见[安全模型](/zh/docs/security-model)。

## 通行密钥角色

| 角色 | 通行密钥 | 用途 |
|---|---|---|
| 解锁密钥 | 支持 PRF 的通行密钥：安全密钥、手机、iCloud 钥匙串、Google 密码管理器、1Password | 打开配置 |
| 审批密钥 | 任何通行密钥，包括 Bitwarden | 为审批签名；从不打开配置 |

默认情况下，一个通行密钥在能够解锁时同时承担这两项任务。成员或组织可以要求使用单独的审批密钥。每位成员都保留恢复码。建议在另一台设备上备有单独的审批密钥。

## 审批

- **安全模式（默认）。** 每条危险命令点按一次。每次审批只为这一条命令签名，且只有效一次。
- **危险放行。** 由组织启用（默认关闭）。成员可将其开启 15 分钟到 8 小时。在此期间，危险命令无需触碰确认即可运行，下面列出的例外情况除外。开启期间会显示横幅，配置锁定时它就会结束。
- **不在涵盖范围内。** grand 仓库和整个仓库的删除在“危险放行”开启期间也会询问，“危险放行”不涵盖 AI 提出的命令。AI 会在某些步骤之前询问您，其他步骤可能不经询问就执行。
- **计划例程。** 安全检查、备份和健康检查只应用管理员预先批准的修复类型，且只针对已批准的机器和仓库。其他任何事情都会等待人来处理。

## 哪些命令需要通行密钥

在 Web 控制台中，以下命令需要通行密钥。其他所有命令无需通行密钥即可运行。预览（`--dry-run`，或在给出 `--apply` 之前只做预览的命令）不会更改任何内容，也不需要通行密钥。

| 类别 | 命令 |
|---|---|
| 仓库 | `repo delete`, `repo down`, `repo gc`, `repo gpu grant`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete`, `blueprint publish` |
| 备份 | `backup immutability set`, `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup store key remove`, `backup store key set`, `backup strategy remove`, `backup toc-key sync` |
| 机器 | `machine access push`, `machine access remove`, `machine converge`, `machine deprovision`, `machine infra push`, `machine infra set`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `machine setup`, `plan machines remove`, `plan retire` |
| 集群和数据存储 | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| 配置和保险库 | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| 其他 | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

有些命令只在特定情况下需要：

- **针对原始仓库，而不是副本：**`repo merge` 和 `repo pull`。
- **带有购买机器的选项：**`repo push --provision` 和 `repo migrate --provision`。
- **带有丢弃数据的选项：**`ops up --discard-snapshots` 和 `ops up --discard-disks`。
- **带有让机器命令执行更多操作的选项：**`machine repair --with-backup`、`machine repair --window-override` 和 `machine restart-services --include-docker`。
- **带有用于首次登录机器的密码：**`machine add --password`。

此列表说明命令如何确认，并不表示每条命令都能在 Web 控制台中运行。

### 终端中的 rdc

组织也可以让 `rdc` 在终端中要求使用通行密钥。对应的开关是“组织安全”页面上的**在终端中要求使用通行密钥**。自 5.0.0 版本起创建的组织默认开启此开关，更早创建的组织默认关闭。所有者或管理员在确认身份后将其开启，关闭则需要通行密钥。

开关开启期间：

- `rdc` 对与 Web 控制台相同的命令进行询问，当命令显示机密（`--reveal`）或用机器机密关联配置（`vault enable --machine-secret`）时也会询问。
- `rdc` 会打印一个链接和一个匹配码。在浏览器或手机上打开链接，核对匹配码并用通行密钥确认。之后命令继续执行。
- 只有来自保险库的配置才会询问。仅作为计算机上一个文件的配置从不询问。
- 脚本、计划任务以及用机器机密关联的计算机无法运行这些命令，因为那里没有人可以应答。`rdc` 会立即报错并停止。要让它们运行这些命令，唯一的办法是为整个组织关闭此开关。
- 没有通行密钥的人会立即收到错误。此人需在“保险库”页面添加通行密钥，然后重新运行命令。如果组织只有一位所有者，且此人没有通行密钥，也要先这样做，关闭此开关时同样如此。

此开关用于防范误操作。它无法阻止持有被盗设备的人：5.0.0 版本之前的 `rdc` 不会询问，而被人改动过的 rdc 可以省去这一询问。请用磁盘加密和屏幕锁保护设备，并立即移除丢失的设备。

## 密钥更换

更换组织密钥有四个效果：

1. 管理员已核对其代码的每位现有成员都会收到新密钥。
2. 每个配置及其历史都会重新加密。
3. 服务器自己的密钥会被替换。
4. 被移除的成员不会收到任何内容。

两个代码通过电话或当面核对：管理员输入每位成员的代码，每位成员在使用新密钥之前输入保险库代码。服务器不会显示其中任何一个。组织也可以选择在更换密钥后重新邀请所有成员。

## 哪些是可以恢复的

![解锁与恢复路径](/img/security-unlock-recovery.svg)

| 情况 | 恢复方式 |
|---|---|
| 丢失解锁密钥，单独的审批密钥在手边 | 用恢复套件解锁，用审批密钥移除丢失的密钥，然后添加新的解锁密钥 |
| 丢失解锁密钥，没有审批密钥 | 用恢复套件解锁，并在**密钥槽位**页面报告该密钥丢失。3 到 7 天后可以移除，然后添加新的解锁密钥 |
| 丢失套件 | 用可用的解锁密钥重新生成；旧的打印件将失效 |
| 全部丢失 | 所有者或管理员重新添加该成员 |
| 最后一位密钥持有者丢失了所有东西 | 无法恢复，这就是为什么要求有恢复套件和第二位密钥持有者 |
| 成员被移除 | 其密钥和令牌会立即失效 |

当删除解锁密钥、移除成员或成员退出会导致密钥持有者少于两人且没有恢复码时，服务器会拒绝执行。

## 相关内容

- [安全模型](/zh/docs/security-model)
- [安全公告](/zh/docs/security-advisories#approvals)
- [AI 代理安全](/zh/docs/ai-agents-safety)
