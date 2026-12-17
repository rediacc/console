---
title: "仓库"
description: "在远程机器上创建、挂载、列出、分叉和删除加密的仓库。"
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: zh
sourceHash: "638549f464dcc243"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 仓库

仓库是远程机器上一个加密的隔离单元，拥有自己的密钥，该密钥始终留在客户手中。挂载之后，它提供用于应用数据的隔离文件系统、与主机分开的专用 Docker 守护进程，以及一个私有网络范围，其中每个服务都有自己的地址。

## 创建仓库

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` 和 `--size`（例如 `5G` 或 `50G`）是必需的。该命令会打印生成的值，包括：

- **仓库 GUID**：标识机器上的仓库。
- **凭证**：解锁仓库的口令。它保存在本地 CLI 配置中，不存储在机器上。

> **请安全保存凭证。** 凭证丢失意味着数据无法恢复。

## 挂载与卸载

挂载是部署的一部分：`rdc repo up` 会解密并挂载仓库，然后运行其 Rediaccfile。没有单独的挂载命令。

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint` 会在卸载之前，保存标记为 `rediacc.checkpoint=true` 的容器的运行状态。启动和停止请参见[服务](/zh/docs/services)。

## 检查状态与列出

```bash
rdc repo status my-app
rdc repo list -m server-1
```

列表会显示一个 `Type` 列：

| 类型 | 含义 |
|---|---|
| `grand` | 顶层仓库 |
| `fork` | 另一个仓库的分叉 |
| `unknown` | CLI 无法对该仓库分类，通常是被中断的操作留下的残留 |

用 [`rdc machine prune --prune-unknown`](/zh/docs/pruning#phase-3---prune-unknown-surgical) 清理未知条目。

## 分叉

分叉是一个新的独立仓库，拥有自己的 GUID 和自己的网络范围。它与父仓库共享未改动的数据，所以无论大小，几秒内即可就绪，并且只有在发生改动时才占用额外的磁盘空间。

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- 分叉一开始就带有父仓库的凭证和数据，包括保存在文件中的凭证。参见 [Rediacc 不隔离的内容](/zh/docs/ai-agents-safety#what-rediacc-does-not-isolate)。
- 密钥、GPU 授权和权限授权不会被复制。分叉在没有它们的情况下启动。参见[密钥](/zh/docs/repositories-secrets)。
- `--no-wait` 会在容器启动后返回。用 `rdc machine status <machine> --containers` 跟踪进度。

若要像 git 提交那样冻结、命名和合并分叉，请参见[类 Git 的分支](/zh/docs/repo-branching)。

## 修复所有权

从工作站上传的文件保留本地用户的所有权。把它们交给统一的 `rediacc` 用户：

```bash
rdc repo admin ownership my-app
```

`--uid <uid>` 设置另一个所有者。`--root-owned` 会把 root 拥有的文件交给该所有者，`--dry-run` 用于预览，`--undo` 用于还原。[迁移指南](/zh/docs/migration)说明了何时使用它。

## 验证并应用模板

```bash
rdc repo admin validate my-app
rdc repo admin template apply my-app --template my-template --file ./my-template.tar.gz
```

`validate` 检查文件系统的完整性。`template list` 显示可用的模板。

## 删除

```bash
rdc repo delete my-app
```

删除会销毁仓库及其数据，且无法撤销。分叉的配置条目会被归档，并可用 `rdc repo admin archive restore` 恢复。对于 grand 仓库，`--archive-config` 也会归档其条目。加上 `--dry-run` 可预览，加上 `--purge-backups` 可立即删除其云备份，而不是等它们过期。

## 相关内容

- [存储与容量规划](/zh/docs/repositories-storage)：调整大小、trim 和自动增长
- [资源限制](/zh/docs/repositories-limits)：内存、CPU、I/O 和内存卷
- [密钥](/zh/docs/repositories-secrets)：部署时的凭证
- [迁移仓库](/zh/docs/repositories-migrate)：实时迁移与清理
- [服务](/zh/docs/services)
