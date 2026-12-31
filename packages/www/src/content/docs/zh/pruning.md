---
title: "清理"
description: "移除孤立的数据存储产物、未知的仓库镜像和本地配置中的残留，以回收磁盘空间并保持状态一致。"
category: "Guides"
tags:
  - storage
  - operations
subcategory: data-protection
order: 12
language: zh
sourceHash: "75b4727cea984677"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# 清理

清理会移除不再对应任何现存资源的状态。两条命令涵盖两个范围，各自都可以独立运行。两者默认都会直接应用更改，所以请先运行 `--dry-run`。试运行不会在机器上或配置中写入任何内容。

| 命令 | 清理对象 |
|---|---|
| `rdc machine prune <machine>` | 机器上的数据存储产物，以及可选的孤立或未知的仓库镜像 |
| `rdc config prune` | 本地配置中的残留：证书缓存、已过期的归档、悬空引用 |

数据块存储中的快照不在这里清理。服务器会按照[保留策略](/zh/docs/backup-restore-retention)清理它们。若要回收现存仓库内部的空间，请使用 [`rdc repo trim`](/zh/docs/repositories-storage#reclaim-space-with-trim)。

## 机器清理

```bash
rdc machine prune server-1 --dry-run
rdc machine prune server-1
```

基础运行会清理被删除的仓库留下的东西：空的挂载目录、过期的锁文件、被终止的备份运行留下的快照、孤立的 VS Code 沙箱、孤立的防火墙链，以及不再活跃的仓库的孤立 SSH `authorized_keys` 条目。有些类别会暴露出其他类别，所以第二次运行会处理连带的内容。数据存储干净时，试运行会以 `No orphaned resources found. Datastore is clean.` 结束。

### 删除仓库镜像

两个需要选择启用的参数还会删除仓库镜像。两者都会先检查：在机器上已挂载或正在运行的仓库会被报告并跳过，`--force-delete-mounted` 可覆盖这一点。

- `--orphaned-repos` 比较粗放。它会删除所有未被 `~/.config/rediacc/` 中任何配置文件提及的镜像，包括其他工具创建的分叉。
- `--prune-unknown` 比较精准，是日常清理的首选。它只删除不在这些配置文件中任何一个里、且在机器状态镜像里没有分叉标记的镜像。

配置中提及的镜像永远不会被删除，配置中记录的分叉所源自的镜像也不会被删除。要移除这样的父镜像，请先删除它的分叉：运行时会列出它们的名称。已删除仓库的镜像只会在执行删除的那台机器上被移除。在其他机器上，无论 `--force` 或 `--grace-days` 怎么指定，镜像都会保留，运行时会给出在那里删除它的命令：`rdc repo admin orphan delete <guid>@<machine>`。如果归档条目没有记录仓库是在哪里删除的，处理方式相同。`--force` 只会结束已归档镜像的宽限期，不会跳过任何确认提问。对于存储在账户服务器上的配置，服务器上的副本和本地文件都会被读取，因此尚未上传的本地修改也会算数。只要有一个配置无法读取，本次运行就会被拒绝，即使带有 `--force` 也是如此，并且命令以非零状态退出。

每次删除前的一刻，都会重新读取机器和每个配置。在此期间被挂载、恢复或登记的镜像会被跳过，运行时会说明原因。如果中途某个配置无法再读取，运行会停止，报告已删除和已保留的内容（JSON 输出中同样如此），并以状态 1 退出。

在 Web 控制台中以及通过 `rdc serve` 运行时，只读取一个配置。它会列出该配置自己归档的镜像，但一个也不删除。要删除它们，请在计算机上用 `rdc` 运行该命令。

### 用 `--prune-unknown` 删除未知映像

```bash
rdc machine prune server-1 --prune-unknown --dry-run
rdc machine prune server-1 --prune-unknown
```

在状态镜像出现之前创建、且之后没有重新挂载过的仓库，无论它们是什么，在 `rdc repo list -m` 中都会显示为 `unknown`。删除之前请先查看试运行的结果。

用 `rdc repo up` 启动分叉会记录它是一个分叉，而 `--prune-unknown` 从不删除已记录的分叉。只有在某个配置中指名的仓库才能以这种方式启动。原始仓库只能靠这台计算机可以读取的配置来保护。当列表上的某个镜像属于另一台计算机上的配置时，不要在这里不带 `--dry-run` 运行该命令：这次运行可能会删除该镜像。

运行时会列出每个镜像的 GUID、大小和存在时间，以及读取过的配置。其他计算机上的配置不在其中，因此其中某个配置正在使用的镜像可能出现在列表中。

### 移除推送保留下来的内容

```bash
rdc machine prune server-1 --push-bases --dry-run
rdc machine prune server-1 --push-bases
```

推送到另一台机器时，两台机器上都会保留一份镜像副本，这样下一次推送只需发送差异部分。`--push-bases` 会列出这些副本，并且不移除任何其他内容。只有确定属于这类的副本才会被移除：机器或某个配置中有该次推送的记录。已经被人作为应用打开的副本会保留，运行时无法确定的内容也都会保留。它会先列出可腾出的空间并询问确认。这些应用的下一次推送会完整发送一次镜像。AI 以及在 Web 控制台中的运行只能得到列表。删除仓库时，它在两台机器上的副本也会一并删除，并会说明哪些副本仍留在机器上。之后可用 `--push-bases` 删除这些副本。

## 配置清理

`rdc config prune` 只作用于本地配置文件，不使用 SSH。它清理三类内容：

1. **证书缓存条目**，其仓库、机器或 GUID 已不在配置中。
2. **已过期的归档仓库**，即删除超过 90 天、且配置中另有条目持有相同磁盘密钥的仓库。持有某个磁盘密钥唯一副本的条目无论多旧都会保留，命令会指出它的名称。较新的条目会连同剩余天数一起报告。
3. **悬空引用**：绑定到已不存在的策略的机器，以及指名已不存在仓库的策略过滤条件。备份策略的 `--include` 列表中的仓库，只有在它已被删除时，或经过询问确认之后，才会从列表中移除，因为否则改了名的应用会失去备份。当它的新名称可以确定时，列表会随之更新。列表中的最后一个名称总会保留，因为空列表表示所有原始仓库。

```bash
rdc config prune --dry-run
rdc config prune
rdc config prune --certs-only
rdc config prune --archives-only
rdc config prune --refs-only
```

| 参数 | 作用 |
|------|--------|
| `--purge-archived` | 无论归档了多久，删除所有归档仓库及其磁盘密钥。之后将无法再打开这些仓库的备份。命令会逐一列出这些仓库，标记出密钥的唯一副本，并要求由人输入条目数量。代理会被拒绝 |
| `--orphan-repos` | 将未放置在任何机器上的仓库条目移入归档。每个条目都保留其磁盘密钥和仓库密钥。AI 只有经人批准才能执行此操作。请先运行 `rdc config reconcile` |
| `--gone-machine-repos` | 归档放置在已不在配置中的机器上的条目。只选择这一类 |

活跃的资源、凭证、账户块和已知主机从不会被触及。

## 安全

- **多个配置。** 两个参数都会读取计算机上的每个配置文件，所以 `production.json` 中的仓库在针对 `staging.json` 的清理中得以保留。过时的配置会失去这种保护。
- **归档条目。** 用 `--archive-config` 移除的仓库可以用 `rdc repo admin archive restore <guid>` 恢复。90 天后，两条清理命令都会删除该条目，除非它持有其磁盘密钥的唯一副本。这样的条目只有在由人用 `rdc repo admin archive purge <guid>` 永久删除时才会删除。
- **镜像的宽限期。** 除非给出 `--force`，否则两个参数都会把归档仓库的镜像在执行删除的那台机器上保留 7 天。`--grace-days` 优先于 `defaults.pruneGraceDays`，后者优先于 7。用 `rdc config field set --pointer /defaults/pruneGraceDays --new 14` 设置默认值。这不会缩短 90 天。当计算机与机器的时钟不一致时，以较早的时间为准。
- **整台机器和整个数据存储。** 只要其中还有当前配置未提及的镜像，只要那里仍保留着已删除的应用，或者无法列出镜像，`rdc machine deprovision` 和 `rdc datastore delete` 就会被拒绝。`--force` 也不能改变这一点。已经不存在或不再响应的机器，用 `rdc machine remove` 从配置中移除，该命令不会销毁任何东西。

## 相关内容

- [保留与存储](/zh/docs/backup-restore-retention)
- [仓库](/zh/docs/repositories)
- [备份下载](/zh/docs/backup-download)
