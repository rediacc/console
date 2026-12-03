---
title: "rdc repo diff"
description: "在两个写时复制的分叉仓库之间显示 git 风格的文件级差异，无需挂载，也无需手动遍历两棵目录树。"
category: Reference
tags:
  - forking
  - storage
subcategory: commands
order: 40
language: zh
sourceHash: "e9e14218b4e35ca9"
sourceCommit: "6c39e8613a8277c7408560ddfe97dc92b0836fea"
---

# rdc repo diff

`rdc repo diff` 会列出两个相关仓库之间发生变化的文件：分叉与其父仓库，或任何两个共享写时复制祖先的仓库。该命令是只读的。它在机器上运行，开销取决于发生变化的块的数量，而不是仓库的大小，所以编辑相同的 1 GB 仓库和 100 GB 仓库耗时一样。

## 何时使用

- 在把更改合并回来之前，查看 AI 代理在生产分叉中触碰了哪些文件。
- 恢复之后，确认预期的文件集已经恢复，且没有其他内容漂移。
- 检查长期存在的分叉累积的差异。

两边必须共享写时复制的祖先，所以无法比较毫不相关的仓库。

## 运行差异比较

```bash
rdc repo diff my-app:fork1                      # against the recorded parent
rdc repo diff my-app:fork1 --base my-app:latest # against any related repository
```

位置参数是目标（新的一侧）。`--base` 是旧的一侧，默认为本地配置中记录的父仓库。

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

`A` 表示新增，`M` 表示修改，`D` 表示删除，`R` 表示重命名。

## 选项

| 选项 | 描述 |
|---|---|
| `--base <ref>` | 用于对比的仓库 |
| `--name-only` | 每行一个路径，不带状态字母 |
| `--stat` | 每个文件的字节和块变化，并附总计 |
| `--content [path]` | 单个文本文件的统一差异。二进制文件会报告 `Binary files differ` |
| `--fast` | 跳过内容确认。更快，但文件可能被多报为已修改 |
| `-o json` | 供脚本和代理使用的结构化输出 |

```bash
rdc repo diff my-app:fork1 --stat
rdc repo diff my-app:fork1 --name-only | xargs -I{} echo "review: {}"
rdc repo diff my-app:fork1 --content hello.txt
rdc repo diff my-app:fork1 -o json | jq '.data.entries[] | select(.status=="M")'
```

## JSON 输出

结果位于标准信封的 `data` 中（[JSON 输出参考](/zh/docs/ai-agents-json-output)）：计数 `added`、`modified`、`deleted` 和 `renamed`，`total_bytes_changed`，以及一个 `entries` 数组。进度输出到 stderr，所以 stdout 对 `jq` 来说保持干净。

| 条目字段 | 描述 |
|---|---|
| `status` | `A`、`M`、`D` 或 `R` |
| `path`、`old_path` | 目标一侧的路径。重命名时会出现 `old_path` |
| `type` | `file`、`dir`、`symlink` 或 `other` |
| `old_size`、`size` | 两侧各自的字节大小 |
| `bytes_changed`、`blocks_changed` | 变化数据的量，向上取整到整块 |
| `content_changed` | 内容是否发生变化，而不仅是元数据 |
| `mode_changed`、`uid_changed`、`gid_changed` | 元数据的变化，为真时旁边会附带旧值和新值 |
| `old_target`、`new_target` | 符号链接的目标，用于发生变化的符号链接 |

## 限制

- 只有当同一个文件保持其标识时才会检测到重命名。删除后重新创建会显示为一次删除加一次新增。
- `--content` 只处理文本文件。
- 严重碎片化的文件系统会使运行时间变长，即使只有很少字节发生变化。

## 相关内容

- [类 Git 的分支](/zh/docs/repo-branching)
- [仓库](/zh/docs/repositories)
- [加密磁盘镜像的 Git diff](/zh/blog/git-diff-for-encrypted-disk-images)
