---
title: 服务
description: >-
  用 Rediaccfile 部署和管理容器化服务：启动、停止、批量操作以及每个服务都遵循的 compose 规则。
category: Guides
tags:
  - containers
  - operations
subcategory: workloads
order: 5
language: zh
sourceHash: "01421373905c026d"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 服务

服务是仓库运行的容器。**Rediaccfile** 是仓库内的 Bash 脚本，定义它们如何启动和停止，机器上的 Rediacc 代理的命令 `renet compose` 则在仓库自己的 Docker 守护进程上运行它们。

## Rediaccfile

Rediaccfile 命名为 `Rediaccfile` 或 `rediaccfile`，位于仓库根目录或一级子目录中。隐藏目录会被跳过。该文件是通过 source 加载的，所以其中的函数共享同一个 shell，并能看到导出的环境变量。

| 函数 | 运行时机 | 失败时 |
|---|---|---|
| `up()` | 仓库启动时 | 根目录中的失败会停止一切。子目录中的失败会被记录，其余继续 |
| `down()` | 仓库停止时 | 尽力而为：会尝试每个 Rediaccfile |
| `health()` | 运行健康检查时 | 退出 `0` 正常，`1` 警告，`2` 错误，`75` 仍在预热 |
| `repair()` | `rdc repo repair` | 修复其自身 `health()` 所报告的问题 |

每个函数都是可选的。最小的文件：

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

请使用 `renet compose --` 而不是 `docker compose`：它会应用主机网络、分配 IP 并添加代理所需的标签，而单独的 `docker compose` 会被拒绝。不要使用 `sudo docker`：`sudo` 会丢掉 `DOCKER_HOST`，并且 Rediacc 会阻止它。

### 顺序与布局

`up` 先运行根目录，再按 A 到 Z 运行子目录。`down` 按 Z 到 A 运行子目录，然后运行根目录。相互独立的服务组各自使用一个子目录，其中有自己的 Rediaccfile 和 compose 文件。

### 环境

| 变量 | 描述 |
|---|---|
| `REDIACC_WORKING_DIR` | 仓库的挂载路径 |
| `REDIACC_REPOSITORY` | 仓库 GUID |
| `REDIACC_NETWORK_ID` | 仓库隔离环境的标识符 |
| `DOCKER_HOST` | 仓库自己的 Docker 守护进程 |
| `{SERVICE}_IP` | 每个服务的地址，例如 `POSTGRES_IP` |

健康、修复、超时和关闭行为见 [Rediaccfile 生命周期](/zh/docs/services-lifecycle)。

## 启动与停止

```bash
rdc repo up my-app
rdc repo down my-app
```

`repo up` 会在需要时挂载仓库，启动其 Docker 守护进程，根据 compose 文件生成服务映射，并在每个 Rediaccfile 中运行 `up()`。随后输出会列出每个服务的代理路由，自定义域名会作为主要 URL 显示。

| 参数 | 适用于 | 描述 |
|---|---|---|
| `--no-start` | `up` | 挂载并准备，但不运行 `up()` |
| `--no-wait` | `up` | 容器启动后即返回。健康检查在后台完成 |
| `--unmount` | `down` | 同时停止 Docker 守护进程并卸载仓库 |
| `--skip-router-restart` | 两者 | 不刷新代理路由 |

`up()` 之后，每个 HTTP 服务都会被探测，直到它接受连接，所以第一个请求不会遇到代理的 502。探测在 15 秒后放弃，`--no-wait` 会跳过它。

## 批量操作

```bash
rdc repo up --all -m server-1
rdc repo down --all -m server-1
```

`down --all` 也会停止分叉。`up --all` 只有加上 `--include-forks` 时才会启动分叉，否则会指出每个被略过的分叉，并给出启动它的命令。

| 参数 | 描述 |
|---|---|
| `--include-forks` | 仅用于 `up`：同时启动分叉 |
| `--dry-run` | 显示将会发生什么 |
| `--parallel` | 仅用于 `up`：并行运行操作 |
| `--concurrency <n>` | 仅用于 `up`：最大并发操作数（默认 3） |

## compose 中的密钥

不要把真实的凭证放进仓库里的 compose 文件和 `.env` 文件，因为分叉会继承它们。[仓库密钥](/zh/docs/repositories-secrets)在部署时注入，且不会复制到分叉。

## 相关内容

- [Rediaccfile 生命周期](/zh/docs/services-lifecycle)：健康、修复、超时
- [权限与能力](/zh/docs/services-privileges)
- [服务网络](/zh/docs/services-networking)
- [开机自动启动](/zh/docs/services-autostart)
- [网络](/zh/docs/networking)和 [CLI 与服务器代理](/zh/docs/cli-and-server-agent)
