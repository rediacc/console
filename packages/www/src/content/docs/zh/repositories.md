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
sourceHash: "94cbfa44c159155a"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 仓库

仓库是远程机器上一个加密的隔离单元，拥有自己的密钥，该密钥保存在客户的配置中。挂载之后，它提供用于应用数据的隔离文件系统、与主机分开的专用 Docker 守护进程，以及一个私有网络范围，其中每个服务都有自己的地址。

## 创建仓库

```bash
rdc repo create my-app -m server-1 --size 10G
```

`-m, --machine` 和 `--size`（例如 `5G` 或 `50G`）是必需的。该命令会生成仓库的值，包括：

- **仓库 GUID**：标识机器上的仓库。
- **磁盘密钥**：打开仓库磁盘及其备份的口令。它保存在客户配置的 `credential` 字段中，不存储在机器上。

> **请安全保存磁盘密钥。** 磁盘密钥丢失意味着数据无法恢复。

## 挂载与卸载

挂载是部署的一部分：`rdc repo up` 会解密并挂载仓库，然后运行其 Rediaccfile。没有单独的挂载命令。

```bash
rdc repo up my-app --no-start     # mount only, run no up() steps
rdc repo down my-app --unmount    # stop services, unmount, re-encrypt
```

此版本不接受 `--checkpoint`。应用从其磁盘启动。启动和停止请参见[服务](/zh/docs/services)。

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

用 [`rdc machine prune --prune-unknown`](/zh/docs/pruning#delete-unknown-images-with---prune-unknown) 清理未知条目。

## 分叉

分叉是一个新的独立仓库，拥有自己的 GUID 和自己的网络范围。它与父仓库共享未改动的数据，所以无论大小，几秒内即可就绪，并且只有在发生改动时才占用额外的磁盘空间。

```bash
rdc repo fork my-app --tag staging         # creates my-app:staging
rdc repo fork my-app --tag staging --up    # fork, mount and start in one step
rdc repo fork my-app --tag staging --to server-1 --up    # the same on another machine
rdc repo fork my-app --tag scratch --up --no-wait
```

- 分叉一开始就带有父仓库的磁盘密钥和数据，包括保存在文件中的凭证。参见 [Rediacc 不隔离的内容](/zh/docs/ai-agents-safety#what-rediacc-does-not-isolate)。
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
rdc repo admin template apply my-app --template my-template --file ./my-template.json
```

`validate` 检查文件系统的完整性。`template list` 显示可用的模板。

## 删除

```bash
rdc repo delete my-app
```

应用会被停止，其机器会将磁盘保留至少 7 天。在此之前，它可以连同数据、机密和云备份一起恢复：

```bash
rdc repo deleted list
rdc repo undelete my-app
```

分叉会立即删除，其数据无法恢复。人也可以在终端中使用 `--now` 立即删除应用。AI 代理则不能。

加上 `--dry-run` 可预览。使用 `--now` 时，加上 `--purge-backups` 可让它的云备份在[删除延迟](/zh/docs/backup-restore-retention#delayed-destruction)（默认 7 天）之后删除，而不是等它们过期。

## 相关内容

- [存储与容量规划](/zh/docs/repositories-storage)：调整大小、trim 和自动增长
- [资源限制](/zh/docs/repositories-limits)：内存、CPU、I/O 和内存卷
- [密钥](/zh/docs/repositories-secrets)：部署时的凭证
- [迁移仓库](/zh/docs/repositories-migrate)：迁移过程与清理
- [服务](/zh/docs/services)
