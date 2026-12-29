---
title: "事件响应：调查、宣布并保全证据"
description: "对仓库或机器开启调查，验证证据，宣布事件以冻结证据并启动 24 小时和 72 小时的计时，再用 rdc 导出。"
category: "Guides"
tags:
  - security
  - compliance
subcategory: data-protection
order: 10
language: zh
sourceHash: "6d60d39c552007d6"
sourceCommit: "9e8638899d17cbb48c50df6c5ad0113bdbd08f60"
---

# 事件响应

此工作流程适用于发生在客户自己仓库内的事件。它读取[取证](/zh/docs/forensics)中描述的记录。在 Rediacc 托管的账户上，这些记录正在计划中，尚不可用。Rediacc 自身系统中的事件遵循[安全事件响应](/zh/docs/security-incident-response)。

## 访问

调查需要付费方案以及所有者或管理员角色。开启调查时会要求最近一次重新认证，并在 60 分钟内有效。每次查看都会被审计。Rediacc 支持团队只有在客户签发的授权下才能看到数据，授权最长 7 天，并且可以随时撤销。

CLI 读取需要 `forensics:read` 范围，宣布和关闭需要 `incident:manage`。所有者和管理员在门户中完成提升的浏览器批准后，会同时获得这两项。

## 阅读时间线

门户中的**调查**会先让您选择一个应用或服务器，再选择时间。列表会标出所有尚未发送记录的应用和服务器。应用页面和服务器页面都有一个**调查**按钮，可直接进入对应的时间线。

“调查”页面把一个仓库或机器的审计事件、运行、网络流量、文件打开和异常合并成一条时间线，时间窗口最长 31 天。没有证据的时段会显示为一个空缺行，并指明机器和原因。CLI 中也能获得同样的数据：

```bash
rdc repo flows mail --since 24h
rdc repo opens mail --since 2026-11-20T00:00:00Z --until 2026-11-21T00:00:00Z
```

`--since` 和 `--until` 接受 ISO 8601 时刻，或者从现在往回推算的时长，例如 `90m`、`24h` 或 `7d`。默认窗口是最近 24 小时。

## 验证证据

**验证证据** 会在浏览器中重新计算该窗口的哈希链，并列出每一处空缺和编辑。超过 2 GiB 的证据对浏览器来说太大，所以请从目录中验证：

```bash
rdc forensics verify --dir ./incident-evidence
rdc forensics verify --dir ./incident-evidence --machine-key web-1=<public-key-hex>
```

发现空缺或编辑时，该命令以 `1` 退出。`--machine-key` 用来提供来自目录之外的 64 个字符的机器密钥，可以重复使用。

## 宣布事件

宣布会冻结证据：事件会连同其时间窗口、宣布者和知悉时间一起被记录，该窗口被保护而不被移除，仓库被分叉为带有 `incident-<id>` 标签的快照，捕获切换到 `full`。

```bash
rdc incident declare mail
rdc incident declare mail --since 48h --aware-at 2026-11-20T09:30:00Z
rdc incident status
```

三个计时从知悉时开始，知悉时间可以设置得早于宣布时间，但绝不能晚于它：

| 计时 | 截止时间 |
|---|---|
| 预警 | 知悉后 24 小时 |
| 通知 | 知悉后 72 小时 |
| 最终报告 | 通知后一个日历月 |

`rdc incident status [id]` 会把每个计时显示为待处理、6 小时内到期、已逾期或已完成。

机器步骤失败时，记录会保留，命令以 `1` 退出，并指出只重复失败步骤的命令：

```bash
rdc incident declare mail --resume <id>
```

`--resume` 保持原来的窗口和知悉时间，所以它不能与 `--since`、`--until` 和 `--aware-at` 一起使用。

## 导出证据

```bash
rdc incident export <id> --out ./incident-evidence
```

导出内容包含事件记录、时间线和原始证据文件。导出过程中会验证各条链，结果写入 `verification.json`。当证据中存在空缺或编辑时，命令以 `1` 退出。带 `--stage` 时，它会改为写出一份签名报告（[事件报告](/zh/docs/incident-reports)）。

## 关闭事件

```bash
rdc incident close <id>
```

对证据的保护会在关闭后 30 天结束。

## 相关内容

- [取证](/zh/docs/forensics)
- [事件报告](/zh/docs/incident-reports)
- [安全事件响应](/zh/docs/security-incident-response)
