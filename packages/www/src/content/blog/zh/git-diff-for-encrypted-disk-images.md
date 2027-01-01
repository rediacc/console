---
title: "在接受之前，先看清 AI 智能体或同事对运行中的应用改了什么"
description: "rdc repo diff 以 git status 的格式列出 fork 改动过的每一个文件，让运行中应用的变更在进入生产之前先经过审查。"
author: Rediacc
publishedDate: 2026-05-28T00:00:00.000Z
updatedDate: 2026-12-17
category: guide
tags:
  - ai-agents
  - code-review
  - disaster-recovery
  - cli
featured: false
language: zh
audience: "允许 AI 智能体或同事修改生产副本、并需要在上线前审查结果的团队"
readerProblem: "智能体或同事在运行中应用的副本上做完工作后，没有人能确切说出哪些文件、设置或数据被改动了。"
benefit: "一份 git 风格的文件清单，列出 fork 改动的全部内容，成本取决于改动的大小，而不是应用的大小。"
proofSource:
  - packages/www/src/content/docs/en/repo-diff.md
  - packages/www/src/content/docs/en/ai-agents-json-output.md
  - packages/www/src/content/docs/en/backup-restore-verify.md
sourceHash: "fc0fb91df64386a7"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
translatedFrom: en
---

> **TL;DR.** 让 AI 智能体或同事在生产副本上工作的团队，最后都会面对同一个问题：到底改了什么？`rdc repo diff` 用 git 用户早已熟悉的文件清单（A、M、D、R）来回答，而且成本跟着改动走，所以改动相同的情况下，1 GB 和 100 GB 的应用耗时一样。

## 问题所在

运行中应用的 fork，是做高风险改动的安全场所：AI 智能体在里面尝试修复，同事在里面测试升级，恢复的备份落在里面等待检查。难的是之后那一步。在任何东西回到生产之前，总得有人知道这些工作碰了哪些地方。

没有 diff，可选的办法都不好。把两份副本都挂上，手动逐个比较文件，应用越大耗时越长。相信智能体自己写的总结，但那只是说法，不是证据。或者跳过审查直接上线，一次“小修复”就这样带着一份没人看过的配置变更上了生产。

## 带来的改变

- **给运行中的基础设施加上审查环节。** fork 就是分支，diff 就是审查。变更集在被接受之前清清楚楚。
- **熟悉的输出格式。** 新增、修改、删除和重命名的文件，采用 `git status --short` 的格式，还可以按需查看每个文件的大小和文本差异。
- **成本跟着改动走。** 命令只比较两份副本之间不共享的部分，所以大应用上的小改动依然很快。
- **在哪里运行都安全。** diff 是只读的，在同时保存两份副本的机器上运行。

所有选项见 [repo diff 参考](/zh/docs/repo-diff)。

## 实际操作

一个智能体 fork 了 `orders` 应用，在 fork 里做了修复，然后停下。审查从一条命令开始：

```bash
rdc repo diff orders:fix-checkout
```

```
M  hello.txt

1 file changed: 0 added, 1 modified, 0 deleted, 0 renamed
```

对智能体本身，同样的结果可以输出为 JSON，这样它可以在请求批准之前先报告自己的变更集：

```bash
rdc repo diff orders:fix-checkout -o json
```

还有其他视图服务于同一次审查：

```bash
rdc repo diff orders:fix-checkout --stat             # bytes and blocks changed per file
rdc repo diff orders:fix-checkout --name-only        # bare path list
rdc repo diff orders:fix-checkout --content hello.txt  # unified diff of one text file
rdc repo diff orders:fix-checkout --base orders:latest # compare with any related copy
```

### 智能体审查

一个在上线前先展示 diff 的智能体，才是团队敢让它接近生产的智能体。影响范围可以检查，而不是凭它一句话。审查者读一遍清单，打开重要的文本差异，然后批准，或者删掉这个 fork。

### 恢复演练

同一条命令也能在不碰生产的情况下检查一次恢复。把备份恢复到一份独立的副本里，再和线上应用做 diff。清单会显示恢复是否带回了预期的文件集，以及自备份以来发生了哪些漂移。如果要定期检查备份到底能不能恢复，`rdc backup verify orders --restore-test` 会完成整个往返流程并删除副本（[验证备份](/zh/docs/backup-restore-verify)）。

## 实测证据

- **大小不决定耗时。** 成本取决于变更的块数，所以改动相同的 1 GB 和 100 GB 仓库耗时一样（[repo diff 参考](/zh/docs/repo-diff)）。
- **1 GB 仓库里的一个文件。** 上面的输出来自一次真实运行：一个 1 GB 的测试仓库（这里改名为 `orders`），其中只编辑了一个文件。diff 报告的正是那一个文件。
- **默认即准确。** 每个被标记为已变更的文件，都会比较两边的内容来确认。当速度比偶发的误报更重要时，可以用 `--fast` 跳过确认。

## 局限

- **只能比较相关的副本。** 两边必须有共同的祖先，例如一个 fork 和它的父仓库。两个毫不相关的仓库无法比较，就像对两段不相关的历史做 `git diff` 没有什么意义一样。
- **只有文本差异。** `--content` 对文本文件显示统一格式的差异。二进制文件会报告 `Binary files differ`。
- **重命名按文件身份判断。** 一个文件被删除后又以新名字重新创建，会显示为一次删除加一次新增，而不是重命名。
- **大量改写会变慢。** 经历过大量随机写入的文件系统，扫描时间会更长，从毫秒级变成秒级，即使改动的字节很少。但它仍然与应用的大小无关。

## 下一步

按照 [repo diff 参考](/zh/docs/repo-diff)，fork 一个应用，改一个文件，然后运行 diff。
