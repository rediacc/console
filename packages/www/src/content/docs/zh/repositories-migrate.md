---
title: "迁移仓库"
description: "以较短的停机时间把仓库迁移到另一台机器，并在操作失败后清理残留。"
category: "Guides"
tags:
  - repositories
  - operations
subcategory: workloads
order: 4.4
language: zh
sourceHash: "9445679630ce338f"
sourceCommit: "066bfd20c3710a2d70a311a0d2b8753c08c25ea8"
---

# 迁移仓库

`rdc repo migrate` 把仓库从一台机器迁移到另一台机器。第一次复制在应用运行时进行。随后应用停止，此后的变更接着传输过去，应用在新机器上启动。停机时间包括应用的关闭、最后这次复制以及在新机器上的启动，通常是几秒到几分钟。

```bash
rdc repo migrate my-app@server-1 --to server-2
```

## 迁移如何进行

1. **预复制。** 在仓库于源端持续运行的同时传输数据。
2. **切换。** 仓库在源端停止，最后一遍同步剩余的更改，然后仓库在目标端启动。
3. **转换。** 路由指向新的机器，DNS 也会更新，除非给出了 `--skip-dns`。

应用会连同它的分叉一起迁移。先在它们运行期间把它们全部复制过去。然后它们逐个停止、迁移并启动，应用排在最前。如果磁盘已加密，而配置中没有它的密码，则会在复制任何内容之前要求输入密码。

两台机器都需要支持这种迁移方式的 Rediacc 版本。如果其中一台的版本较旧，则不会复制任何内容，命令会指出需要更新的机器：`rdc machine setup <machine>`。

## 旧磁盘

旧机器会保留每个应用的磁盘，从它在新机器上启动起至少 7 天。如果旧机器在此期间关过机，则需要更久，因为只计算旧机器运行的小时数。不会有任何东西从这个磁盘启动。`rdc repo deleted list` 会列出它以及它最早何时被移除。使用 `--keep-source` 时，它会一直保留，直到有人在终端上将其删除：`rdc repo delete my-app@server-1 --now`。

要把应用连同此后写入的所有内容迁回去，请反方向使用同一条命令。这可以立即进行。只要旧磁盘还在，就只需传输差异部分：

```bash
rdc repo migrate my-app --to server-1
```

这个过程只读取旧磁盘。它的移除时间保持不变，因此旧机器上随后会有该应用的两个磁盘：正在使用的那个和较早的那个。`rdc repo deleted list` 会列出这两个。终端前的人可以用 `rdc repo delete my-app@server-1 --old-disk` 删除较早的那个。在此之前，该应用无法被删除，也无法再次迁走。

如果要原样启用旧磁盘，放弃此后写入的内容，请先删除新机器上的应用，以免两份应用同时写入新数据，然后再恢复旧磁盘：

```bash
rdc repo delete my-app@server-2
rdc repo undelete my-app@server-1
```

有分叉的应用在删除命令中要带上标签来指定，这里是 `my-app:latest@server-2`。

## 迁移中断时

命令会说明应用和每个分叉位于何处：在旧机器上、在新机器上，或者停在中途但数据完整。每一项旁边都给出了继续执行的命令。大多数情况下就是再次运行同一条 `rdc repo migrate`，它会查询两台机器，并从迁移停下的地方继续。`rdc repo status my-app` 也会指出尚未结束的迁移，并给出两条出路：完成迁移的命令和放弃迁移的命令。

如果要在应用仍在旧机器上时放弃迁移，请指定同一个目标并加上 `--abandon`：

```bash
rdc repo migrate my-app --to server-2 --abandon
```

应用保持在原处，目标上等待中的副本会被删除。命令还会说明应用及其分叉中哪些正在运行。迁移中断时，原先就已停止的应用或分叉仍保持停止。刚中断时，机器可能仍在重新启动应用：这时命令会要求您几分钟后再运行一次。如果迁移已经进行到更后面的阶段，放弃请求会被拒绝，并给出完成迁移的命令。对于在此期间已在旧机器上被删除的应用，`--abandon` 同样有效。只有真人才能放弃这样的迁移，而且只能在旧机器证明自己仍保有完整磁盘时进行。

![Repository Live Migration](/img/repo-migrate-flow.svg)

## 选项

| 选项 | 描述 |
|---|---|
| `--to <place>` | 目标机器或集群 |
| `--provision <provider>` | 先通过云提供商置备目标，例如 `hetzner` 或 `linode` |
| `--checkpoint` | 此版本不接受。应用从其磁盘启动 |
| `--bwlimit <limit>` | 传输上限，例如 `12.5M`、`12Mi` 或 `100Mbps` |
| `--skip-dns` | 不更改 DNS 记录 |
| `--keep-source` | 保留旧磁盘，直到有人将其删除。不带此选项时，它在至少 7 天后移除 |
| `--abandon` | 在应用仍在旧机器上时，放弃已中断的迁移 |
| `--delta-base <guid>`、`--strategy <strategy>` | 对切换增量的高级控制。参见[增量传输](/zh/docs/repo-branching-delta) |

## 推送还是迁移

| | `repo push` | `repo migrate` |
|---|---|---|
| 操作 | 复制 | 移动 |
| 之后的源 | 不变 | 已停止，其磁盘至少保留 7 天；带 `--keep-source` 时保留到有人将其删除为止 |
| 停机时间 | 无 | 短暂的切换 |
| DNS 更新 | 否 | 是，除非带 `--skip-dns` |
| 典型用途 | 备份、预发布克隆 | 更换机器 |

## 清理残留

删除仓库或从失败的操作中恢复之后，可能会残留孤立的挂载目录和锁文件。先预览，再移除：

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

只会移除没有对应仓库镜像的资源，非空的挂载目录绝不会被移除。完整的选项请参见[清理](/zh/docs/pruning)。

## 相关内容

- [仓库](/zh/docs/repositories)
- [实时迁移教程](/zh/docs/tutorial-live-migration)
- [迁移指南](/zh/docs/migration)
