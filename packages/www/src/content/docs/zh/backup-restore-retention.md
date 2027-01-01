---
title: "备份保留与存储"
description: "声明要保留多少快照历史，延迟破坏性请求，并查看有效存储和等待中的存储。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.4
language: zh
sourceHash: "5ef695053596d4e2"
sourceCommit: "2b7e2262646f40d6290054e42390a0b76cbdde64"
---

# 备份保留与存储

服务器在数据块存储上执行保留策略，所以不需要客户端清理。策略属于仓库谱系：一个仓库及其分叉共享同一份历史，按名称设置的策略涵盖整个家族。每个备份流（一台机器上的一个仓库）也各自受到保护，所以保留策略绝不会删除某个流最新的快照或其当前锚点，某个分叉清理自己的历史也不会占用另一个流的下限。

未声明策略时，使用服务器或方案的默认值。

## 声明策略

```bash
rdc backup retention my-app
rdc backup retention preview my-app
rdc backup retention set my-app --keep-daily 7 --keep-weekly 4 --keep-monthly 6
rdc backup retention set my-app --stream <stream-id> --keep-last 3
rdc backup retention clear my-app
```

1. 用 `rdc backup retention my-app` 查看当前生效的策略及其来源。不带名称时，该命令只列出已设置的策略，应用及其分叉显示在同一行。
2. 运行 `preview`，查看下一次清理会删除什么以及释放多少空间。不会删除任何内容。
3. 至少带一条规则运行 `set`。`set` 会替换所有规则，所以每次都要传入完整的策略，不带规则的 `set` 会被拒绝。
4. 运行 `clear` 恢复默认值。之后应用默认值，而默认值同样会删除较旧的备份。如果设有延迟销毁窗口，更改可能稍后才生效。

| 规则 | 保留 |
|------|-------|
| `--keep-last <n>` | 最近的若干个快照 |
| `--keep-hourly`、`--keep-daily`、`--keep-weekly`、`--keep-monthly`、`--keep-yearly <n>` | 这么多个周期中，每个周期最新的快照 |
| `--keep-within <duration>` | 距该流最新快照这段时间内的每个快照，例如 `24h` |
| `--stream <id>` | 把策略应用到单个流 |

策略可以由备份策略为其仓库携带：`rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`，用 `--retention none` 可移除它。保留策略作用于该备份策略本身涵盖的应用。只涵盖某个分叉的备份策略不会设置任何保留策略，因为分叉与其应用共享同一份历史。出于同样的原因，应用上的保留策略也会删除其分叉的旧备份。

当两个备份策略涵盖同一个应用、但各自带有不同的保留策略时，两个保留策略都不会发送，`rdc backup schedule` 会指出这两个备份策略。请为它们设置相同的 `--retention`，或让其中一个排除该应用，或用 `retention set` 为应用本身设置保留策略。在此之前，已生效的保留策略保持不变，`rdc backup retention clear my-app` 会恢复默认值。

通过检查的最新快照也会受到保护，参见[验证与修复](/zh/docs/backup-restore-verify)。

单个快照用 `rdc backup snapshots delete my-app <snapshot-id>` 删除。只有它使用的数据，会在[删除延迟](#delayed-destruction)之后 7 天移除。以应用的名称操作分叉的快照会被拒绝，因此请指定分叉本身，例如 `my-app:test`。当快照所属的仓库已不在配置中时，需要由人在终端中输入快照 ID 来删除它。

## 删除仓库之后

| 删除的对象 | 其云备份 |
|---------|-------------------|
| 应用，由人删除并用通行密钥批准 | 快照原样保留，直到机器释放磁盘后满 7 天；如果[删除延迟](#delayed-destruction)结束得更晚，则保留到延迟结束。之后每个流只保留最新的 3 个快照，保留 90 天，然后过期 |
| 应用，由脚本或 AI 删除，或未经上述批准 | 快照会保留并计入方案配额，直到由人删除 |
| 应用，使用 `rdc repo delete my-app --now --purge-backups` | 延迟结束时删除全部快照，包括其分叉的快照。只有人可以执行此操作。在脚本中，应用会被删除，其备份会保留，命令以错误结束，错误信息中会给出由人删除这些备份所用的命令 |
| 分叉 | 快照会保留并计入方案配额，直到由人删除，或被应用的保留策略移除 |

机器会将应用的磁盘保留至少 7 天；使用 `--now` 时则完全不保留。

已删除分叉的快照与其应用的快照存储在一起。需要由人按上述方法逐个删除。`rdc backup purge my-app` 会在删除延迟结束时，将它们连同该应用的所有备份一起删除。

### 应用已经删除

使用 `--now` 删除之后，`rdc backup purge my-app` 仍然可用。以其他任何方式删除之后，应用的名称已不在配置中，因此要按 ID 删除其备份：

```bash
rdc backup purge --lineage <id>
```

1. 从删除操作的输出中复制带 ID 的命令，或运行 `rdc backup purge my-app`，它会给出该命令。`rdc backup usage` 也会列出这些 ID。
2. 当命令提示时，再输入一次 ID。
3. 要在延迟结束前撤回，请带 `--cancel` 运行同一命令。

如果配置中仍有该应用的分叉，它们的备份也会一并删除，并且只能由人在终端中执行。即使没有备份，只要应用所在的机器仍保留着磁盘，仍可用 `rdc repo undelete` 找回应用。

## 延迟销毁

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

窗口为 `D` 天（0 到 30，默认 7）时，快照删除、仓库清除（`rdc backup purge`）以及保留量变少的保留策略更改，都会等待 `D` 天，在此之前可以用 `undelete` 或 `purge --cancel` 撤销。被删除的快照在等待期间仍可恢复，所有者和管理员会立即收到通知。保留量变多的更改会立即生效。清除操作会在窗口结束时删除数据。快照删除或保留量变少的更改之后，数据会在请求后的 `D + 7` 天被移除。

限制：窗口由账户服务器而不是对象存储来强制执行，所以这不是 WORM 存储。它无法防范等到窗口结束的所有者或管理员，也无法在只有一个目标位置时防范存储本身的丢失。

## 有效存储与等待中的存储

`rdc backup usage` 会报告两个数字。“有效”是保留的快照能够恢复的部分，只有它计入方案配额。“等待中”是不再被任何保留快照引用的存储，会保留 7 天宽限期后才删除，不计费。

等待中的存储以方案配额的两倍为上限。超过上限时，距上次提交不到 60 分钟的流会被拒绝新的上传，直到它清空，该次运行未达到其[保护目标](/zh/docs/backup-restore-critical)。每小时或更慢运行的流从不会被拒绝。`rdc backup reconcile --check` 会把已存储字节账本与存储对比，有差异时以 1 退出。

## 相关内容

- [备份与恢复](/zh/docs/backup-restore)
- [清理](/zh/docs/pruning)
- [备份目标位置](/zh/docs/backup-destinations)
