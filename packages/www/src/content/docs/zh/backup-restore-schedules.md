---
title: "计划备份"
description: "定义命名的备份策略，把它们绑定到机器，部署为机器上的计划任务，并运行、检查或取消备份。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.7
language: zh
sourceHash: "936f111711ac67ed"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# 计划备份

策略是一个命名的计划，带有备份模式、可选的带宽限制、仓库过滤条件和保留策略。策略绑定到机器，部署时会把已绑定的策略变成机器上的定时计划。

常见的配置是：为所有原始仓库设置每小时的热策略，再为需要[应用一致性快照](/zh/docs/backup-restore-cold)的仓库设置每周的冷策略。共享的单元只存储一次。

## 定义策略

```bash
rdc backup strategy set hourly-hot --destination hosted --cron "0 * * * *" --mode hot --bwlimit 20M --enable
rdc backup strategy set weekly-cold --destination hosted --cron "15 3 * * 0" --mode cold --include orders,mail --enable
```

| 选项 | 作用 |
|--------|--------|
| `--destination <name>` | 目标位置的标签。加上 `--target <storeId>` 可选择存储，参见[备份目标位置](/zh/docs/backup-destinations) |
| `--cron <expression>` | 计划，例如 `"0 2 * * *"` |
| `--mode <hot\|cold>` | 备份模式 |
| `--bwlimit`、`--read-bwlimit`、`--cpu-limit` | 上传、磁盘读取和 CPU 的上限。`none` 会清除后两项 |
| `--include <repos>`、`--exclude <repos>` | 以逗号分隔的过滤条件。设置其中一个会清除另一个，`none` 会清除过滤条件 |
| `--include-forks`、`--no-include-forks` | 同时备份策略涵盖的每个仓库的分叉。默认关闭 |
| `--retention <spec>` | 例如 `last=7,daily=7,weekly=4,monthly=6`。`none` 会移除它。它作用于哪些应用，参见[声明策略](/zh/docs/backup-restore-retention#declare-a-policy) |
| `--rpo`、`--repo-rpo`、`--repo-cell-size` | 参见[关键级备份](/zh/docs/backup-restore-critical) |
| `--enable`、`--disable` | 开启或关闭策略 |

保存策略时，未知的名称会被拒绝。

用 `rdc backup strategy list` 和 `rdc backup strategy show <name>` 列出和查看。用 `rdc backup strategy remove <name>` 移除，加上 `--unbind` 会从每台机器上解除绑定，加上 `--destination <name>` 则只移除某一个目标位置。

## 原始仓库与分叉

策略备份的是原始仓库。分叉是供工作使用的副本，因此它的备份是可选的。不带 `--include` 时，策略涵盖数据存储上除配置中记录的分叉以外的所有内容。配置不认识的仓库仍在涵盖范围内。

| 要备份的对象 | 使用 |
|------------|-----|
| 一个原始仓库 | `--include orders` |
| 一个分叉 | `--include orders:test` |
| 一个原始仓库及其分叉 | `--include 'orders:*'` |
| 所有分叉 | `--include-forks` |

`--include` 把策略限定在它列出的名称上。要向涵盖所有内容的策略添加一个分叉，请用 `--repo-rpo orders:test=24h` 为该分叉设置目标，或另建一个策略。`--exclude orders` 排除原始仓库，`--exclude 'orders:*'` 则连它的分叉一起排除。

在计算机上用 rdc 创建、删除或提升分叉时，已部署的计划会随之更新。如果命令是通过托管服务运行的、有备份正在运行，或者定时器没有指明账户服务器，计划则保持原样。此时 rdc 会予以说明，运行 `rdc backup schedule -m server-1` 即可更新。提升之后，原始仓库保留其备份，只是现在备份的是提升后的数据。

当原始仓库被删除，或配置中的某个分叉被改名时，该分叉可能成为原始仓库，而定时器仍然把它排除在外。`rdc backup status` 会指出这样的应用，并以状态 1 退出。

用 rdc 4.0.1 部署的计划也会备份分叉。更新之后，请使用部署它的那个配置运行一次 `rdc backup schedule -m server-1`。运行时会先打印继续备份的原始仓库和被排除的分叉，`--dry-run` 打印相同内容但不做任何更改。此前一直在备份的分叉会在警告中连同其 id 一起列出，因为在另一个配置中，其中某一个可能是原始仓库。已经存储的快照不会被删除。

在使用 `--include-forks` 之前，请在共享该配置的每台计算机上更新 rdc：rdc 4.0.1 保存配置时会丢弃此设置。

## 绑定与部署

没有绑定到任何机器的策略永远不会被部署。绑定只改变本地配置，所以在部署之前机器不受影响。

1. 绑定：`rdc backup strategy bind hourly-hot --machine server-1`。用 `unbind` 撤销。
2. 预览：`rdc backup schedule -m server-1 --dry-run`。它把每个策略列为 `created`、`updated`、`unchanged` 或 `removed`。
3. 部署：`rdc backup schedule -m server-1`。每次更改策略或绑定后都要重新运行。在最后一个策略被停用或解除绑定之后，该命令会从机器上移除定时器。在此之前，定时器会继续运行。该命令会先询问确认，因为这会停止该机器上所有的定时备份，而另一个配置的定时器看起来可能一样。脚本使用 `--adopt-origin` 进行确认。

部署只会改动内容发生变化的计划，所以重复执行不会产生任何影响。如果某个即将更改的策略有备份正在运行，部署会停止，并提示取消它或传入 `--force`，后者会在下一个周期应用更改，而不会终止正在运行的任务。`--reset-failed` 会在部署成功后清除机器上之前失败运行的记录，默认关闭，以便之前的失败仍能被告警看到。

部署时会把新的定时器与机器上的定时器进行比较。它会列出每一个备份频率将降低的原始仓库，并给出更改前后的最长间隔或每周备份次数。一小时内的多次备份按一次计。对人会予以告知，部署继续进行；AI 代理则会被拒绝。在机器上直接用 `systemctl edit` 设置的时间保持有效，不参与比较。


## 运行、检查与取消

```bash
rdc backup run weekly-cold -m server-1
rdc backup status -m server-1
rdc backup cancel weekly-cold -m server-1
```

`run` 会立即开始一次备份，即使没有部署定时器。`status` 显示定时器、最近的结果以及每个目标位置一行，并列出每个自身备份已停止的仓库。没有任何计划涵盖的分叉会标为可选列出，不算作问题。省略策略名称则对所有策略生效。

## 让大型仓库远离高频策略

体积很大且完全可再生的仓库，或者备份时间会超过间隔的仓库，应通过 `--include` 放入每周的策略，因为超时运行会丢弃其间触发的每个定时器（[冷快照](/zh/docs/backup-restore-cold)）。通常只备份原始数据源就足够了。

## 存储池空间与中断

每次运行都基于数据存储在某一时刻的快照，所以在仓库持续写入的同时数据也是一致的。在运行结束之前，该快照会占住共享块，所以删除和[修剪](/zh/docs/repositories-storage#reclaim-space-with-trim)释放的空间会变少。[存储健康报告](/zh/docs/monitoring#storage-health)会显示占用了多少。停止或重启会中止传输，下一次运行从已存储的单元继续。

## 相关内容

- [备份与恢复](/zh/docs/backup-restore)
- [备份目标位置](/zh/docs/backup-destinations)
- [保留与存储](/zh/docs/backup-restore-retention)
