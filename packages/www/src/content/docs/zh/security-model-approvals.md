---
title: "安全模型：审批、密钥更换与恢复"
description: "通行密钥的角色、危险命令如何被批准、组织密钥更换时会发生什么，以及哪些是可以恢复的。"
category: Guides
tags:
  - security
  - account
subcategory: account
order: 14.3
language: zh
sourceHash: "ed66a23f2d519ccb"
sourceCommit: "5bbb7a8901ea687511414fefd623064bf57d00b6"
---

# 安全模型：审批、密钥更换与恢复

本页介绍用于解锁和审批的通行密钥、危险命令的审批模式、密钥更换以及恢复。更广泛的模型见[安全模型](/zh/docs/security-model)。

## 通行密钥角色

| 角色 | 通行密钥 | 用途 |
|---|---|---|
| 解锁密钥 | 支持 PRF 的通行密钥：安全密钥、手机、iCloud 钥匙串、Google 密码管理器、1Password | 打开配置 |
| 审批密钥 | 任何通行密钥，包括 Bitwarden | 为审批签名；从不打开配置 |

默认情况下，一个通行密钥在能够解锁时同时承担这两项任务。成员或组织可以要求使用单独的审批密钥。每位成员都保留恢复码和第二个解锁密钥。

## 审批

- **安全模式（默认）。** 每条危险命令点按一次。每次审批只为这一条命令签名，且只有效一次。
- **危险放行。** 由组织启用（默认关闭）。成员可将其开启 15 分钟到 8 小时，开启期间会显示横幅，配置锁定时它就会结束。
- **不在涵盖范围内。** grand 仓库和整个仓库的删除在“危险放行”开启期间也会询问，“危险放行”不涵盖 AI 提出的命令。AI 会在某些步骤之前询问你，其他步骤可能不经询问就执行。
- **计划例程。** 安全检查、备份和健康检查只应用管理员预先批准的修复类型，且只针对已批准的机器和仓库。其他任何事情都会等待人来处理。

## 哪些命令需要通行密钥

在 Web 控制台中，以下命令需要通行密钥。其他所有命令无需通行密钥即可运行。预览（`--dry-run`，或在给出 `--apply` 之前只做预览的命令）不会更改任何内容，也不需要通行密钥。

| 类别 | 命令 |
|---|---|
| 仓库 | `repo delete`, `repo down`, `repo gc`, `repo policy set`, `repo privilege grant`, `repo promote`, `repo prune`, `repo resize`, `repo secret unset`, `repo canary remove`, `repo replicate remove`, `repo admin archive purge`, `repo admin orphan delete` |
| 备份 | `backup purge`, `backup restore`, `backup retention clear`, `backup retention set`, `backup snapshots delete`, `backup strategy remove`, `backup toc-key sync` |
| 机器 | `machine access push`, `machine access remove`, `machine deprovision`, `machine infra tls clear`, `machine provision`, `machine prune`, `machine remove`, `plan machines remove`, `plan retire` |
| 集群和数据存储 | `cluster create`, `cluster destroy`, `cluster evict`, `cluster fork`, `cluster join`, `cluster migrate`, `cluster scale`, `datastore attach`, `datastore create`, `datastore delete`, `datastore detach`, `datastore resize` |
| 配置和保险库 | `config access add`, `config access remove`, `config clear`, `config delete`, `config field rotate`, `config field unset`, `config master-password change`, `config master-password remove`, `config master-password set`, `config prune`, `config recover`, `config ssh remove`, `config ssh set`, `provider remove`, `vault disable`, `vault restore`, `vault rotate-key` |
| 其他 | `auth logout`, `job cancel`, `job dismiss`, `job gc`, `ops down`, `server backup`, `server upgrade`, `vscode cleanup` |

有些命令只在特定情况下需要：

- **针对原始仓库，而不是副本：**`repo merge` 和 `repo pull`。
- **带有购买机器的选项：**`repo push --provision` 和 `repo migrate --provision`。
- **带有丢弃数据的选项：**`ops up --discard-snapshots` 和 `ops up --discard-disks`。
- **带有用于首次登录机器的密码：**`machine add --password`。

此列表说明命令如何确认，并不表示每条命令都能在 Web 控制台中运行。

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
| 丢失设备 | 用第二个解锁密钥解锁，然后添加替代设备 |
| 丢失解锁密钥 | 用恢复套件解锁，然后注册新的解锁密钥 |
| 丢失套件 | 用可用的解锁密钥重新生成；旧的打印件将失效 |
| 全部丢失 | 所有者或管理员重新添加该成员 |
| 最后一位密钥持有者丢失了所有东西 | 无法恢复，这就是为什么要求有第二个解锁密钥和第二位密钥持有者 |
| 成员被移除 | 其密钥和令牌会立即失效 |

当删除解锁密钥、移除成员或成员退出会导致密钥持有者少于两人且没有恢复码时，服务器会拒绝执行。

## 相关内容

- [安全模型](/zh/docs/security-model)
- [安全公告](/zh/docs/security-advisories#approvals)
- [AI 代理安全](/zh/docs/ai-agents-safety)
