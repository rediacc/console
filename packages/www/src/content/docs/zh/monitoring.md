---
title: "监控"
description: "检查机器健康、仓库健康、容器、服务和存储，并通过 CLI 运行诊断。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: zh
sourceHash: "a9d0d8c631051be2"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 监控

CLI 会报告机器、其仓库、容器和服务以及本地环境的健康状况。每项检查都是只读的，并返回一个退出码，所以相同的命令既可以手动运行，也可以在 CI 中运行。

## 机器健康

```bash
rdc machine health server-1
```

报告涵盖系统资源、容器、systemd 服务、磁盘健康、仓库挂载和用量、备份、许可证、过时的 Rediacc 代理进程、仓库健康以及代理证书。每条发现都有一个代码、一个严重程度（`info`、`warning`、`error` 或 `critical`）、一个对象和详情。有安全修复办法的发现还带有一个 `fix`。

| 退出码 | 含义 |
|---|---|
| `0` | 没有发现 |
| `1` | 警告 |
| `2` | 错误 |
| `3` | 严重：磁盘故障，或容器或服务处于重启循环 |

加上 `--output json` 可获得完整的报告，包括 `findings` 以及每个仓库一条的 `repo_health`。

距离到期不足 21 天的证书会触发 `cert.expiry.near`（警告，不足 7 天时为错误）。代理会提前 30 天续期，所以出现告警说明续期已经连续失败了好几天。`acme.challenge.cname-shared` 会标记使续期发生冲突的 DNS 记录。两者都可通过[修复](/zh/docs/monitoring-repair)解决。

## 仓库健康

Rediaccfile 可以定义 `health()` 函数：退出 `0` 表示正常，`1` 表示警告，`2` 表示错误（[服务](/zh/docs/services)）。

```bash
rdc repo health my-app@server-1
```

没有 `health()` 检查的仓库会打印 **no check** 并以 `0` 退出；它从不会被报告为健康。超时、被终止或无法连接到机器的检查属于错误。`rdc machine health` 会运行每个已挂载仓库的检查，并把最差的级别并入自己的退出码。

## 容器、服务和仓库

`rdc machine status` 为每种视图提供一个参数。每种视图都接受 `--output json`。

| 命令 | 显示内容 |
|---|---|
| `rdc machine status server-1` | 主机、内存、磁盘、数据存储和每个仓库的概览 |
| `rdc machine status server-1 --containers` | 容器状态、健康、CPU、内存和所属仓库 |
| `rdc machine status server-1 --services` | systemd 单元、状态和重启次数 |
| `rdc machine status server-1 --repositories` | 大小、挂载状态、Docker 守护进程、容器和磁盘用量 |

`--health-check` 会增加对容器的主动检查。`--stability-check` 会标记失败的单元以及重启超过 3 次的单元。`--search <text>` 按名称或挂载路径筛选仓库。

## 存储健康

`rdc machine status server-1 --storage-health` 报告每个仓库的配额、分配、唯一数据和共享数据以及可回收空间，外加存储池摘要。参见[存储健康与擦洗](/zh/docs/monitoring-storage)。

## 修复

`rdc machine repair` 会对健康发现应用安全修复并重新检查。类别、维护窗口、仓库修复和 ACME 锚点见[修复](/zh/docs/monitoring-repair)。

## 诊断

```bash
rdc doctor
```

`rdc doctor` 会检查 CLI、Node.js、Rediacc 代理、Docker、当前配置、SSH 密钥以及本地虚拟机支持。每项检查报告 OK、Warning 或 Error，退出码相应地为 `0`、`1` 或 `2`。出现任何故障时，请先运行它。

## 部署期间的服务就绪状态

在 `repo up` 期间，Docker 报告为健康的服务会被立即信任。其他 HTTP 服务会通过 TCP 探测，最长 15 秒。为启动缓慢的服务添加 [Docker 健康检查](https://docs.docker.com/reference/dockerfile/#healthcheck)，可为部署提供明确的就绪信号。

## 相关内容

- [监控：修复](/zh/docs/monitoring-repair)
- [监控：存储健康与擦洗](/zh/docs/monitoring-storage)
- [故障排除](/zh/docs/troubleshooting)
- [服务](/zh/docs/services)
- [SIEM 集成](/zh/docs/siem-integration)
