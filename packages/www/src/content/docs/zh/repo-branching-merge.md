---
title: "合并与清理提交"
description: "在不改动运行中仓库的情况下，把一个分叉或提交合并到另一个中，然后回收不可达的提交并检查引用。"
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.1
language: zh
sourceHash: "825a40ffd0b50bf9"
sourceCommit: "87a3d0cb9f85285dcb8ea5bdebfe149e17b06002"
---

# 合并与清理提交

`rdc repo merge` 会把源提交或分叉合并到目标工作分叉中。结果在副本中构建，然后换入，所以被中断的合并不会影响原来的目标。`rdc repo gc` 和 `rdc repo admin fsck` 用于保持提交存储整洁。提交和分支背后的模型请参见[类 Git 的分支](/zh/docs/repo-branching)。

## 合并

```bash
rdc repo merge my-app:main --from my-app:work
rdc repo merge my-app:main --from my-app:work --force
rdc repo merge my-app:feature --from my-app:hotfix --resolve theirs
```

| 选项 | 描述 |
|---|---|
| `--from <source>` | 源提交或分叉。必需 |
| `--force` | 先关闭已挂载或正在运行的目标，再合并。不带它时，这样的目标会被拒绝 |
| `--resolve <ours\|theirs>` | 按文件进行三方合并。两边都改动的文件，保留目标的版本（`ours`）或采用源的版本（`theirs`） |
| `--base <guid>` | 三方合并的共同祖先。默认为源提交的父提交，或目标的当前提交 |

不带 `--resolve` 时，合并会采用整个源镜像，所以目标会变成源。带 `--resolve` 时，只在一边改动的文件取自该边，两边都改动的文件则遵循该参数。冲突的路径会被报告：

```
Merged my-app:hotfix into my-app:feature (three-way); 1 conflict(s) resolved --theirs: [config/app.yaml]
```

解决冲突以整个文件为单位。它不会产生行级的差异块或冲突标记。

## 回收不可达的提交

```bash
rdc repo gc -m server-1           # preview
rdc repo gc --apply -m server-1   # delete
```

当分支顶端或 `HEAD` 通过父链指向某个提交时，该提交是可达的。`gc` 会列出机器上没有任何引用到达的提交，并且只在带 `--apply` 时才删除它们。已挂载的提交或工作分叉绝不会被回收。被 promote 替换下来的数据同样不会被回收：`gc` 会单独列出这些 `pre-promote-` 条目，不再需要的条目可用 `rdc repo delete <name>:pre-promote-<date>` 删除。务必写出冒号后面的部分：没有它，名称指的就是应用本身。此时，只要配置中还有该应用的分叉，命令就会被拒绝；否则命令会删除该应用。

## 检查引用

```bash
rdc repo admin fsck -m server-1
```

`fsck` 是只读的。它会报告悬空引用（指向不在机器上的提交的分支或 `HEAD`）和孤立提交（没有任何引用到达的提交）。要删除孤立提交，请先查看 `rdc repo gc -m server-1` 的预览，然后再加上 `--apply`。

## 相关内容

- [类 Git 的分支](/zh/docs/repo-branching)
- [rdc repo diff](/zh/docs/repo-diff)
