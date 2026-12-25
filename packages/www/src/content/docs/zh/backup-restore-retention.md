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
sourceHash: "d9a509cf877e79ad"
sourceCommit: "0eb7a1dfb98a45a151eee6938f761aa536c07264"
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

1. 用 `rdc backup retention my-app` 查看当前生效的策略及其来源。
2. 运行 `preview`，查看下一次清理会删除什么以及释放多少空间。不会删除任何内容。
3. 至少带一条规则运行 `set`。`set` 会替换所有规则，所以每次都要传入完整的策略，不带规则的 `set` 会被拒绝。
4. 运行 `clear` 恢复默认值。它既不表示什么都不保留，也不表示全部保留。

| 规则 | 保留 |
|------|-------|
| `--keep-last <n>` | 最近的若干个快照 |
| `--keep-hourly`、`--keep-daily`、`--keep-weekly`、`--keep-monthly`、`--keep-yearly <n>` | 这么多个周期中，每个周期最新的快照 |
| `--keep-within <duration>` | 距该流最新快照这段时间内的每个快照，例如 `24h` |
| `--stream <id>` | 把策略应用到单个流 |

策略可以由备份策略为其仓库携带：`rdc backup strategy set daily --retention last=7,daily=7,weekly=4,monthly=6`，用 `--retention none` 可移除它。通过检查的快照也会受到保护，参见[验证与修复](/zh/docs/backup-restore-verify)。

单个快照用 `rdc backup snapshots delete my-app <snapshot-id>` 删除，只有它使用的数据会在下一次垃圾回收时释放。以应用的名称操作分叉的快照会被拒绝，因此请指定分叉本身，例如 `my-app:test`。当快照所属的仓库已不在配置中时，需要由人在终端中输入快照 ID 来删除它。当应用只剩下分叉时，`rdc backup purge --lineage <id>` 也是如此。

## 延迟销毁

```bash
rdc backup immutability show
rdc backup immutability set 7
rdc backup undelete <snapshot-id>
```

窗口为 `D` 天（0 到 30）时，快照删除、仓库清除（`rdc backup purge`）以及保留量变少的保留策略更改，都会等待 `D` 天，在此之前可以用 `undelete` 或 `purge --cancel` 撤销。被删除的快照在等待期间仍可恢复，所有者和管理员会立即收到通知。保留量变多的更改会立即生效。字节会在请求后的 `D + 7` 天被移除。

限制：窗口由账户服务器而不是对象存储来强制执行，所以这不是 WORM 存储。它无法防范等到窗口结束的所有者或管理员，也无法在只有一个目标位置时防范存储本身的丢失。

## 有效存储与等待中的存储

`rdc backup usage` 会报告两个数字。“有效”是保留的快照能够恢复的部分，只有它计入方案配额。“等待中”是不再被任何保留快照引用的存储，会保留 7 天宽限期后才删除，不计费。

等待中的存储以方案配额的两倍为上限。超过上限时，距上次提交不到 60 分钟的流会被拒绝新的上传，直到它清空，该次运行算作未达标。每小时或更慢运行的流从不会被拒绝。`rdc backup reconcile --check` 会把已存储字节账本与存储对比，有差异时以 1 退出。

## 相关内容

- [备份与恢复](/zh/docs/backup-restore)
- [清理](/zh/docs/pruning)
- [备份目标位置](/zh/docs/backup-destinations)
