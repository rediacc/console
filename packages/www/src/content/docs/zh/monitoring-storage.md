---
title: "监控：存储健康与擦洗"
description: "阅读存储健康报告，了解配额、共享空间和可回收空间，并检查每周的数据存储完整性擦洗。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.2
language: zh
sourceHash: "11b9b44331887555"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# 监控：存储健康与擦洗

仓库只为其实际保存的数据占用磁盘，分叉与其父仓库共享未改动的数据。存储健康报告显示每个仓库实际上占用存储池多少空间，每周的擦洗则检测静默的数据损坏。

## 存储健康报告

```bash
rdc machine status server-1 --storage-health
```

| 列 | 含义 |
|---|---|
| Quota | 仓库可以增长到的最大大小 |
| Allocated | 仓库目前在存储池中占用的空间 |
| Unique | 仅由该仓库拥有的数据 |
| Shared | 与分叉及其他相关仓库共享的数据 |
| Reclaimable | 不再使用的已分配空间；[`rdc repo trim`](/zh/docs/repositories-storage#reclaim-space-with-trim) 会把它归还。未挂载时显示 `-` |
| Discards | 仓库内释放的空间是否会归还给存储池 |
| Divergence | 仓库中仅属于它自己的比例 |
| Frag | 碎片化评分；仅供参考 |

配额和分配有意不同。配额为 20 GB 但只存储了 6 GB 的仓库，占用存储池约 6 GB，所以配额总和可以超过存储池的大小。

表格下方的存储池摘要显示填充水平，以及备份快照占住了多少空间。备份运行期间，其快照会持续引用共享的数据，所以在周期结束之前，删除和修剪释放的空间会变少。被中断的备份留下的过期快照会被自动清除，也可以用 `rdc machine prune` 清除。第二个摘要给出虚拟大小、唯一数据、共享数据和效率。一个父仓库的多个分叉出现接近 100% 的效率是正常的。

扫描需要 5 到 15 秒。

### 关于碎片化

Frag 列在数据库和容器工作负载下数值偏高，并不能预测 SSD 上的读取速度。我们有意不提供碎片整理命令：碎片整理会让分叉和快照不再共享数据，并可能使存储池用量膨胀。

## 每周擦洗

每台机器每周对其数据存储运行一次完整性擦洗，时间为机器时间周日 02:00，随机延迟最多一小时，使用空闲 I/O 优先级。在 SSD 上，预计每 100 GB 约 8 分钟。安装或更新 Rediacc 代理时会自动设置该计划。

最近一次的结果会以 `scrub_status` 出现在 `rdc machine status server-1 --system --output json` 中。

| 状态 | 含义 |
|---|---|
| `ok` | 最近一次擦洗没有发现错误 |
| `never_run` | 擦洗已排入计划，但尚未运行 |
| `overdue` | 最近一次擦洗已超过 14 天 |
| `errors_found` | 校验和不匹配；参见 `total_errors` 和 `uncorrectable` |
| `failed` | 擦洗以错误退出 |

无法纠正的块无法修复，因为单磁盘数据存储没有第二份副本。请从最近的备份恢复受影响的仓库（[备份与恢复](/zh/docs/backup-restore)）。

### 立即运行擦洗

在断电或磁盘迁移之后：

```bash
rdc term connect server-1 -c "sudo systemctl start rediacc-scrub.service"
```

该命令在擦洗完成后结束，不打印任何结果。请在 `scrub_status` 中查看结果。

## 相关内容

- [监控](/zh/docs/monitoring)
- [仓库](/zh/docs/repositories)
- [限制](/zh/docs/limits)
