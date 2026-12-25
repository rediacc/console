---
title: "检查点与历史"
description: "检查点保存什么，如何查看历史和变更，如何在新副本上回到之前的状态，以及每个检查点在你的方案中的成本。"
category: "Concepts"
tags:
  - forking
  - repositories
subcategory: architecture
order: 0.3
language: zh
sourceHash: "895d77c23b59d58b"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# 检查点与历史

**检查点**是整个仓库的一个已保存状态：应用、数据库和文件，三者一起。无论仓库多大，`rdc repo commit` 都能瞬间创建检查点，因为检查点与工作副本共享所有未改变的数据。有了检查点，运维人员或替其工作的 AI 代理就有了可查阅的历史、查看变更的方法，以及安全回退的途径。

## 检查点是什么

```bash
rdc repo commit my-app:work --message "before the schema migration"
```

工作副本必须已挂载，并且可以处于运行状态。检查点会记录消息、作者、时间和父检查点，因此检查点构成一段历史。工作副本保持不变，继续运行。该命令会打印检查点的 GUID，并在本地配置中记录检查点所在的位置。

检查点是只读的。它不能被挂载或启动，之后也没有任何操作能更改它，这正是它成为可靠回退点的原因。要运行或编辑某个检查点，请把它检出为新的副本（参见[回退](#go-back)）。

## 崩溃一致性

运行中应用的检查点具有崩溃一致性：它保存的是突然断电后磁盘上会留下的内容。带有日志或预写日志的数据库（PostgreSQL、MySQL、SQLite 以及大多数其他数据库）会在下次启动时从该状态恢复，就像断电之后一样。仍在应用内存中的写入不会包含在检查点中。如需完全静止的状态，请在提交之前用 `rdc repo down` 停止应用。

## 查看历史

```bash
rdc repo log my-app:work
```

`log` 按从新到旧的顺序列出工作副本背后的检查点，并显示每个检查点的消息、作者和时间。它只读取历史记录，因此不会解锁任何内容，无论有多少检查点都保持快速。

## 查看变更

```bash
rdc repo diff my-app:work --base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
```

`diff` 列出两个相关状态之间新增、修改、删除或重命名的文件，例如一个检查点与工作副本之间，或两个检查点之间。它无需读取仓库的数据即可工作，因此其成本取决于变更的大小，而不是仓库的大小。`--content <path>` 显示单个文本文件的逐行差异。全部选项请参见 [rdc repo diff](/zh/docs/repo-diff)。

## 回退

回退从不覆盖任何内容。`checkout` 把检查点复制为一个**新的**可写副本，工作副本和每个检查点都保持原样：

```bash
rdc repo checkout before-migration --from my-app:work --tag rollback-test
rdc repo up my-app:rollback-test
```

第一个参数是工作副本上的分支名称（参见[分支名称](#branch-names)），或者不带 `--from` 时，是检查点的完整 GUID，即 `rdc repo commit` 和 `rdc repo log` 打印出的值。写成 `<guid>@<machine>` 时，还会指明保存该检查点的机器。启动新副本并检查，然后保留或删除它。当它应当取代生产环境时，`rdc repo promote my-app:rollback-test` 会把它设为生产仓库。promote 具有破坏性，因为它会替换生产环境中的内容，所以它更改的是 grand 仓库，并且始终需要审批；当配置位于[配置存储](/zh/docs/config-storage)中时，需要轻触通行密钥。

## 合并

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --resolve theirs
```

合并在设计上是粗粒度的。不带 `--resolve` 时，目标直接采用整个源状态。使用 `--resolve ours` 或 `--resolve theirs` 时，只在一侧更改过的文件取自该侧，两侧都更改过的文件则整体取自该参数指定的一侧。没有逐行合并，也没有冲突标记。参见[合并与清理](/zh/docs/repo-branching-merge)。

## 清理

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

不会自动删除任何内容：没有保留策略。一个检查点只为其后发生变化的数据占用磁盘，但这些会不断累积，因此在运行 `gc` 之前，存储会随每个检查点增长。`gc` 删除没有任何分支名称和 `HEAD` 能到达的检查点，并且只在带 `--apply` 时执行。它不会触碰被 promote 替换下来的内容，即标记为 `pre-promote-` 的条目。

## 分支名称

```bash
rdc repo branch my-app:work --branch before-migration
```

分支名称指向工作副本的最新检查点，因此 `checkout` 可以用它代替 GUID。分支名称、`HEAD` 和过往位置的记录保存在本地 CLI 配置中，而不是机器上，这与 git 在对象和引用之间所做的划分相同。把检查点推送到另一台机器时，传送的是检查点本身，而不是它的分支名称。

## 面向 AI 代理

[MCP 服务器](/zh/docs/ai-agents-mcp)以工具的形式提供相同的操作：`repo_commit`、`repo_log`、`repo_diff` 和 `repo_checkout`。代理可以在有风险的步骤之前创建检查点，查看自己的工作改变了什么，并在新副本上从某个检查点重新开始，而不会触及生产环境。除非有人明确开启，否则更改生产仓库的操作始终会被拒绝；参见 [AI 代理安全](/zh/docs/ai-agents-safety)。

## 检查点的成本

每个检查点都是一个拥有独立许可证的新仓库，每次检出也是如此。

- **有账户时**（免费账户或付费方案），每个检查点和每次检出都会占用方案每月额度中的一次服务器设置。[方案限额](/zh/docs/subscription-licensing)列出了每月的设置次数。一个检查点恰好占用一次设置，之后续期其许可证不再占用。
- **检查点不计入仓库限额。** 该限额只统计原始仓库，因此再长的历史也不会让方案超限。
- **没有账户时**（免费许可证），每个检查点和每次检出都会占用一台机器同时最多可持有的 3 个免费许可证之一，每个许可证有效期为 48 小时。

更多的检查点是升级到付费方案的理由之一：更大的设置额度可以支撑频繁的检查点，例如在每次运行代理之前都创建一个。

**相关内容：** [类 Git 的分支](/zh/docs/repo-branching)、[rdc repo diff](/zh/docs/repo-diff)、[分支教程](/zh/docs/tutorial-branching)、[AI 代理安全](/zh/docs/ai-agents-safety)。
