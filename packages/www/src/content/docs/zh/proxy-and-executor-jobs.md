---
title: 任务、票据与轮询
description: 机器平面命令如何作为任务运行，客户端如何重新连接，以及后续步骤会发生什么
category: Concepts
tags:
  - cli
  - operations
subcategory: architecture
order: 4.2
language: zh
sourceHash: "5d54f2b562339fb8"
sourceCommit: "f7237bd431fa9f155c41dfb4eae3ee1551734c3b"
---

# 任务、票据与轮询

每个机器平面命令都在机器上作为一个任务运行。连接中断绝不会停止工作，任何客户端都可以凭任务 ID 重新接上该任务。执行模型请参见[代理与执行器](/zh/docs/proxy-and-executor)。

## 连接窗口

执行器会流式传输任务的事件，最长 20 秒，静默期间每 10 秒发送一次心跳。

- 在窗口内完成的任务，会在同一个请求中返回其结果。
- 更长的任务会返回 `state: running` 和任务 ID，之前会有一行指明机器以及任何重叠任务的信息。

之后客户端会轮询自己见到的最后一行之后的事件，在空回复之间退避，并且可以取消该任务。这两个调用适用与启动该任务的命令相同的策略。

## 通过 CLI 管理任务

每次调用都会在 CLI 的配置目录中写入一张票据。

```bash
rdc job list
rdc job status <job-id>
rdc job logs <job-id> --follow
rdc job wait <job-id>
rdc job cancel <job-id>
rdc job gc -m <machine>
```

`job wait` 会以该任务的退出码退出。如果任务成功，但某个后续步骤失败或仍在等待处理，则该命令以 1 退出。在跟随期间按 Ctrl-C 只会分离，而不会取消任务。

## 后续步骤

跟在任务之后的工作，例如把结果记录到配置中或打印列表，是记录在票据和机器上的一个**步骤**。步骤只运行一次，由最先看到任务完成的位置执行：命令本身、`rdc job wait`、下一条命令打印的通知，或者执行器的轮询。

- 成功步骤只在任务成功时运行。失败步骤（例如回滚）只在任务失败或被取消时运行。
- 在连接窗口内完成的任务，即使客户端已断开，也会完成其步骤。
- 步骤只会为启动该任务的配置运行。其他任何配置会显示 `N steps pending for config <name>`。
- 下一条命令的通知最多运行待处理步骤 20 秒，且仅限交互式文本运行。在 `-o json`、`-q` 或 MCP 下，它不运行任何内容，并在 stderr 上打印 `steps pending: rdc job wait <id>`。
- 在所属命令结束之后才运行的步骤，如果它所针对的对象此后发生了变化，就什么也不做。在永久删除任何内容之前，它会询问终端前的人；当没有人能够回答时，它不会删除，并给出需要运行的命令。
- 步骤等待期间，服务会继续运行，但 DNS 名称、证书同步、`repo up` 之后的 URL 列表、分叉、迁移或恢复的备份计划，以及下一次推送的基础记录都会被延迟。`rdc job list` 会显示 `steps pending`。

## 重叠的任务

与同一仓库或机器上某个运行中的任务重叠的启动，会打印警告以及接入该任务的命令。当重叠策略拒绝该启动时，命令以 15（`BUSY`）退出，拒绝信息会列出重叠的任务。

## 不属于任务的命令

交互式命令（`term connect`、`repo tunnel`、`vscode connect`、`repo exec -i`、`repo logs -f`）、客户端侧的传输（`repo sync upload`、`download` 和 `status`，`backup upload` 和 `download`）、`job` 命令、`serve`、`cluster kubeconfig` 以及 `machine access push` 都不作为任务运行。`machine provision` 和 `deprovision` 的本地 OpenTofu 环节在客户端运行。其他所有机器平面命令都是任务。

## 保留

| 任务 | 保留时间 |
|---|---|
| 已完成的只读任务 | 1 小时 |
| 其他任何已完成的任务 | 7 天 |
| 带有未认领步骤的任务 | 7 天 |
| 运行中的任务 | 从不回收 |

缓冲区最多保存 2000 个已完成的任务和 256 MiB，从最旧的开始，跳过带有未认领步骤的任务。回收在任务启动时运行，最多每小时一次。

## 相关内容

- [代理与执行器](/zh/docs/proxy-and-executor)
- [Web 控制台](/zh/docs/web-console)
- [访问与机器通行证](/zh/docs/proxy-and-executor-access)
