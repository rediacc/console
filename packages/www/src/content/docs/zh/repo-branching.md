---
title: "类 Git 的分支"
description: "把分叉当作 git 提交：把分叉冻结为不可变的提交，为分支命名，把提交检出为可写的分叉，并遍历历史。"
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41
language: zh
sourceHash: "bc3cbc366cf18cbc"
sourceCommit: "00f0d9ca6834ec1c2f44ded20bc1e8c7b8ca887a"
---

# 类 Git 的分支

Rediacc 把即时分叉变成类似 git 的历史。**提交**是被冻结、字节稳定且拒绝挂载的分叉。**分支**是指向某个提交的名称。`rdc repo checkout` 会把提交变回可写的分叉，`rdc repo merge` 则合并两条历史线。

机器保存提交。本地 CLI 配置保存分支名称、`HEAD` 和 reflog，这与 git 对对象和引用所做的划分相同。

## 何时使用

- 冻结值得保留的分叉并为其命名，例如在生产分叉中运行 AI 代理得到的结果。
- 在有风险的迁移之前提交，以得到一个不会改变的回滚点。
- 用 [`rdc repo diff`](/zh/docs/repo-diff) 对比任意两个提交。
- 用 [`rdc repo merge`](/zh/docs/repo-branching-merge) 把经过审查的工作线合并回来。

对于一次性的副本，普通的 `rdc repo fork` 就足够了。当某个状态值得命名或交付时，提交才有价值。

## 提交

```bash
rdc repo commit my-app:work --message "schema migration applied"
rdc repo commit my-app:work --message "nightly snapshot" --author ci-bot
```

分叉必须处于已挂载状态。提交会记录消息、作者、时间和父提交，工作分叉则保持不变继续运行。对不可变的仓库提交会被拒绝：请先把它检出为可写的分叉。

## 分支

```bash
rdc repo branch my-app:work --branch staging
```

这只会在本地配置中记录一个名称。分叉至少需要有一次提交。

## 检出

```bash
rdc repo checkout 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76 --tag rollback-test
rdc repo checkout staging --from my-app:work --tag staging-copy
```

第一种形式按完整 GUID 检出提交，该 GUID 由 `rdc repo commit` 打印。缩短的 GUID 找不到。带 `--from` 时，第一个参数是该工作分叉上的分支名称。无论仓库多大，检出都近乎即时。

## 遍历历史

```bash
rdc repo log my-app:work
rdc repo log my-app:work -o json
```

`log` 读取提交时记录的父链，无需挂载任何内容，最新的在前。JSON 结果包含 `success`、`start` 和一个 `entries` 数组。每个条目都有 `guid`、`parent`、`immutable`，以及设置了之后的 `message`、`author` 和 `committed_at`。

## 不可变分叉

`rdc repo fork --immutable` 可以一步创建被冻结的分叉，无需单独提交。它适合用作必须在两台机器上完全相同的基础镜像，以便进行[增量传输](/zh/docs/repo-branching-delta)。

```bash
rdc repo fork my-app --tag baseline-v1 --immutable
```

## 限制

- 分支名称、`HEAD` 和 reflog 保存在本地配置中，而不是机器上。推送提交时会传送提交，而不是分支名称。
- 提交无法挂载。请把它检出后再运行或编辑。
- 历史是单一的父链。`log` 会在被查询的机器上缺少元数据的提交处停止。

## 相关内容

- [合并与清理](/zh/docs/repo-branching-merge)
- [增量推送与拉取](/zh/docs/repo-branching-delta)
- [rdc repo diff](/zh/docs/repo-diff)
- [仓库](/zh/docs/repositories)
- [分支教程](/zh/docs/tutorial-branching)
