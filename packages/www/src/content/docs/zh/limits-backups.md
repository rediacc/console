---
title: 备份限制与配额
description: Rediacc 备份的并发、保留和存储配额限制。
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.2
language: zh
sourceHash: "d244d01bbed443e3"
sourceCommit: "4f1bcdc9d8bc505a9a2973b82207e17ff324fefe"
---

# 备份限制与配额

备份受到并发规则、保留策略以及每个订阅的存储配额的限制。

## 限制

| 限制 | 值 |
|---|---|
| 每个仓库的快照数 | 除存储配额外没有限制。每个快照都可以独立恢复 |
| 同一仓库同时进行的快照 | 1 个。第二次运行会被跳过，而不是排队。请稍后再运行 |
| 同时进行的冷快照 | 每个数据存储 1 个。第二个 `rdc backup snapshot --cold` 会被立即拒绝，且不会停止任何内容 |
| 备份频率 | 没有最小间隔。可用 `rdc backup strategy set <name> --bwlimit "6M"` 限制上传速度 |
| 跨机器备份 | 支持。目标需要有足够的数据存储空间 |

## 保留

用 `rdc backup retention set` 声明保留策略，参数包括 `--keep-last`、`--keep-hourly`、`--keep-daily`、`--keep-weekly`、`--keep-monthly`、`--keep-yearly` 或 `--keep-within`。保留策略在服务器端执行。用 `rdc backup retention preview` 预览策略。`rdc backup retention clear` 会移除策略，之后重新应用方案或服务器的默认值。每个方案对这些值都有自己的上限。

## 存储配额

快照存入托管的数据块存储，按每个订阅的**实际存储的唯一物理字节数**计量：即去重之后保存的数据。共享数据的快照，以及同一个分叉家族中的仓库，对该数据只计一次。各方案的配额见[定价页面](/zh/pricing)。订阅可以带有自己的覆盖值，所以请查看实际的数字：

```bash
rdc backup usage
```

已注册（免费）的账户没有托管存储，备份到它们自己的 S3 存储。

配额在数据移动之前检查。会超出配额的快照，在机器请求上传时就会被拒绝。恰好达到配额是允许的，超出一个字节则被拒绝。仍在进行的上传也算作已使用。超出配额从不会删除任何内容：新的上传会停止，已有的快照保持不变。

## 订阅失效时

备份存储变为只读。已有的快照仍可读取，不再上传新的快照。当付费方案结束且账户转为免费方案时，数据至少保留 **30 天**，然后删除。当订阅到期而没有发生这种转换时，数据保留 **60 天**。暂停本身不会删除任何内容。订阅有退款时会暂停删除。

用 `rdc repo push` 进行的机器间复制不使用此配额。它们存放在目标数据存储中，受其可用空间限制。

## 相关内容

- [备份目标位置](/zh/docs/backup-destinations)
- [备份与恢复](/zh/docs/backup-restore)
- [限制与配额](/zh/docs/limits)
