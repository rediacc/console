---
title: "关键级备份"
description: "为只能损失几分钟而不是一天数据的仓库声明保护目标，用钩子让应用静默，并调整单元大小。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.6
language: zh
sourceHash: "ee55e3ed023ec27a"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# 关键级备份

只能损失几分钟而不是一天数据的仓库，需要声明一个保护目标。之后快照会以较短的间隔运行，只上传发生变化的单元，账户会监控该目标。

## 声明目标

```bash
rdc backup churn mail --samples 12 --interval 5m
rdc backup strategy set nightly-hot --repo-rpo mail=15m
rdc backup strategy set nightly-hot --rpo 15m
```

1. 用 `rdc backup churn` 测量仓库的变化量。结果会给出预测值和单元大小建议。
2. 用 `--repo-rpo <repo>=<duration>` 为单个仓库声明目标，或用 `--rpo <duration>` 为该策略涵盖的每个仓库声明目标（至少 `5m`，`none` 表示清除）。
3. 阅读命令输出的每月成本估算。没有测量数据的仓库会被拒绝，直到运行过 `churn`，或传入 `--no-estimate`。`--dry-run` 只显示更改而不写入。

目标是一个损失窗口：从恢复所能找回的最后一次更改，到故障发生之间的时间，包含上传时间。完成时间晚于目标的运行即使快照成功，也算作未达标。`rdc machine health` 会在目标旁边显示实际达成的数值。

未发生变化的仓库会记录一次 `unchanged` 运行，而不是新的快照。每次运行都有截止时间，所以卡住的运行会被终止并算作未达标。同一台机器的仓库共用一个运行位。

## 未达标告警

设有目标的流在下一次运行逾期，或最近三次运行都未达标时，会发出自己的告警，每个流每 6 小时最多一次。告警会指明目标、实际达成的数值和原因。检测每小时运行一次，所以告警可能比未达标晚最多一小时。没有目标的流仍然使用每日摘要。

## 备份前钩子

仓库可以用两个可选的 Rediaccfile 函数，在冻结前后让其应用静默。

```bash
backup_prepare() { docker exec db psql -c "CHECKPOINT"; }
backup_finish()  { :; }
```

热运行时，先运行 `backup_prepare`，然后冻结文件系统，之后 `backup_finish` 总会运行，即使 prepare 失败也是如此。只有在 `backup_finish` 返回之后才开始上传，所以上传期间应用不会被占用。每个函数默认 30 秒超时（最多 300 秒），超时即被终止。使用了钩子的快照记录为 `app-quiesced`，没有使用的记录为 `crash-consistent`。冷运行从不使用钩子。

钩子是仓库自己的代码，运行时没有备份凭证。失败或超时的钩子会被记录并上报，而超时的 finish 会立即告警，因为应用可能仍处于静默状态。

## 单元大小

默认单元为 4 MiB。像邮件存储这样由零散小写入构成的仓库，使用 1 MiB 时上传的字节要少得多，而大块连续的写入则不会因为单元更小而受益。`rdc backup churn` 会推荐一个大小，`--repo-cell-size mail=1M` 会在 `strategy set` 时应用它。

更改单元大小会重新播种仓库：每个单元都会重新上传，在保留策略丢弃旧链之前按有效数据计费，而且位于旧网格上的分叉不再去重。计划运行从不会自行改变网格。如果某个大小会把镜像切分成超过 262,144 个单元，则会被拒绝。

## 相关内容

- [保留与存储](/zh/docs/backup-restore-retention)
- [计划备份](/zh/docs/backup-restore-schedules)
- [验证与修复](/zh/docs/backup-restore-verify)
