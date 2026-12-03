---
title: "仓库"
description: "在远程机器上创建、挂载、列出、分叉和删除 LUKS 加密的仓库。"
category: "Guides"
tags:
  - repositories
  - security
subcategory: workloads
order: 4
language: zh
sourceHash: "a55e02da7f8ec219"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# 仓库

仓库是远程机器上经过 LUKS 加密的磁盘镜像。挂载之后，它提供用于应用数据的隔离文件系统、与主机分开的专用 Docker 守护进程，以及供其服务使用的私有环回 IP 范围。

## 创建仓库

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` 和 `--size`（例如 `5G` 或 `50G`）是必需的。该命令会打印三个生成的值：

- **仓库 GUID**：标识机器上的加密镜像。
- **凭证**：解锁镜像的口令。它保存在本地 CLI 配置中，不存储在机器上。
- **网络 ID**：决定仓库的环回子网。

> **请安全保存凭证。** 凭证丢失意味着数据无法恢复。

## 挂载与卸载

挂载是部署的一部分：`rdc repo up` 会解密并挂载仓库，然后运行其 Rediaccfile。没有单独的挂载命令。

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

`rdc repo down --checkpoint` 会在卸载之前，为标记为 `rediacc.checkpoint=true` 的容器创建 CRIU 检查点。启动和停止请参见[服务](/zh/docs/services)。

## 检查状态与列出

```bash
rdc repo status my-app
rdc repo list -m server-1
```

列表会显示一个 `Type` 列：

| 类型 | 含义 |
|---|---|
| `grand` | 顶层仓库 |
| `fork` | 另一个仓库的写时复制分叉 |
| `unknown` | CLI 无法对该仓库分类，通常是被中断的操作留下的残留 |

用 [`rdc machine prune --prune-unknown`](/zh/docs/pruning#phase-3---prune-unknown-surgical) 清理未知条目。

## 分叉

分叉是一个拥有自己的 GUID 和网络 ID 的新仓库，它通过写时复制与父仓库共享数据。无论大小，分叉所需时间大致相同。

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag scratch --up --no-wait
```

- 分叉共享父仓库的凭证和磁盘上的数据，包括保存在文件中的凭证。参见 [Rediacc 不隔离的内容](/zh/docs/ai-agents-safety#what-rediacc-does-not-isolate)。
- 密钥、GPU 授权和权限授权不会被复制。分叉在没有它们的情况下启动。参见[密钥](/zh/docs/repositories-secrets)。
- `--no-wait` 会在容器启动后返回。用 `rdc machine status <machine> --containers` 跟踪进度。

若要像 git 提交那样冻结、命名和合并分叉，请参见[类 Git 的分支](/zh/docs/repo-branching)。

## 修复所有权

从工作站上传的文件带有本地 UID。把它们设置为统一用户（UID 7111）：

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

删除会销毁加密镜像，且无法撤销。分叉的配置条目会被归档，并可用 `rdc repo admin archive restore` 恢复。对于 grand 仓库，`--archive-config` 也会归档其条目。加上 `--dry-run` 可预览，加上 `--purge-backups` 可立即删除其云备份，而不是等它们过期。

## 相关内容

- [存储与容量规划](/zh/docs/repositories-storage)：调整大小、trim 和自动增长
- [资源限制](/zh/docs/repositories-limits)：内存、CPU、I/O 和内存卷
- [密钥](/zh/docs/repositories-secrets)：部署时的凭证
- [迁移仓库](/zh/docs/repositories-migrate)：实时迁移与清理
- [服务](/zh/docs/services)
