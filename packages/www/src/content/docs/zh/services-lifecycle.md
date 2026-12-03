---
title: "Rediaccfile 生命周期"
description: "Rediaccfile 函数的健康检查、修复类别、超时和关闭顺序。"
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5.1
language: zh
sourceHash: "1421e5583a666d9d"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# Rediaccfile 生命周期

除了 `up()` 和 `down()`，Rediaccfile 还可以报告仓库的健康状况并修复它。每个函数都有时间限制，并且 `down()` 总会在容器停止之前获得完成的机会。基础知识见[服务](/zh/docs/services)。

## 健康

`health()` 通过退出码报告仓库自身的状态：`0` 正常，`1` 警告，`2` 错误，`75` 仍在预热（警告）。它会在 `rdc repo health`、`rdc machine health` 以及部署的健康关卡中运行。

- 每个 Rediaccfile 的 `health()` 都会运行，并以最差的级别为准。
- 没有任何 Rediaccfile 定义 `health()` 的仓库会报告没有检查，绝不会报告为健康。
- 对 `rdc repo health` 和 `rdc machine health` 来说，超时属于错误。部署的健康关卡会把它当作仍在预热并重试。

## 修复

`repair()` 在 `rdc repo repair` 上运行，也会在 `rdc machine repair` 中针对 `health()` 不正常的仓库运行。它只在其自身文件的 `health()` 不正常时才运行，之后会再次运行 `health()`。失败或超时的 `repair()` 属于错误。仍在预热的仓库应当不去动它。

`repair()` 会收到 `REDIACC_HEALTH_LEVEL`（`warning` 或 `error`）和 `REDIACC_HEALTH_OUTPUT`（`health()` 输出的末尾部分）。注释行用来声明该函数的安全程度：

```bash
# rediacc:repair class=auto-safe
# rediacc:repair class=auto-with-backup window=only
```

| 类别 | 谁来运行 |
|---|---|
| `auto-safe` | `rdc machine repair` 和 `rdc repo repair` 会自行运行它 |
| `auto-with-backup` | 仅在带 `--with-backup` 且快照成功之后运行 |
| `operator-only` | 从不自行运行。`rdc repo repair` 会先询问或接受 `--yes`，而 `rdc machine repair` 从不运行它 |

没有声明的 `repair()` 属于 `operator-only`。除非给出 `--window-override`，否则 `window=only` 会把运行限制在机器的维护窗口内（参见[监控](/zh/docs/monitoring#repair)）。当多行声明了类别时，以最严格的为准。

## 超时

`up()` 和 `down()` 各有 10 分钟。可以用 `--up-timeout` 和 `--down-timeout` 更改，或在机器上用 `RENET_UP_TIMEOUT`、`RENET_DOWN_TIMEOUT`、`RENET_HEALTH_TIMEOUT` 和 `RENET_REPAIR_TIMEOUT` 更改。Rediaccfile 可以用注释行提高限制：

```bash
# rediacc:timeout up=20m down=15m backup=120s health=60s repair=10m
```

| 键 | 默认值 | 上限 |
|---|---|---|
| `up` | 10 分钟 | 60 分钟 |
| `down` | 10 分钟 | 15 分钟 |
| `backup` | 30 秒 | 300 秒 |
| `health` | 30 秒 | 300 秒 |
| `repair` | 5 分钟 | 30 分钟 |

指令只会提高限制，并被限制在其上限之内，所以仓库无法把 `down()` 缩短成强制终止。未知的键会被忽略并给出警告。超时时，会先请求函数停止，10 秒后再将其终止。

## 关闭顺序

在仓库的 `down()` 完成之前，它的容器不会停止。这涵盖 `rdc repo down --unmount`、`machine converge`、仓库 Docker 服务的重启以及主机关机，并且每次停止只运行一次 `down()`。

- 当 `down()` 在需要它先完成的路径（例如 `repo down --unmount`）中超时，容器会继续运行。`--force` 会无视这一点继续进行。
- 当 `down()` 在主机关机或服务重启期间超时，它会被终止，停止流程继续进行。
- Docker 守护进程或主机崩溃，或断电，都会跳过 `down()`。

## 相关内容

- [服务](/zh/docs/services)
- [自动启动与恢复](/zh/docs/autostart-recovery)
- [监控](/zh/docs/monitoring)
