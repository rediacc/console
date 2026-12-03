---
title: "备份快照"
description: "数据块存储快照如何工作、它们占用多少配额，以及它们不承诺什么。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 7.1
language: zh
sourceHash: "e2e803f75db38526"
sourceCommit: "e74547261db50cfecb370f1611f0eb33b10900e4"
---

# 备份快照

快照会把仓库镜像切分成固定大小的单元。每个单元要么是一个空洞，表示那里从未写入过数据，要么以其密文的 SHA-256 作为键进行存储。下面的特性都源于此。

## 特性

- **只有变化的部分才产生成本。** 第一次运行会上传每个已写入的单元。之后的运行只读取发生变化的区段，并上传存储中尚没有的单元。
- **相同的数据只存储一次。** 共享某个单元的快照共用同一个对象，仓库及其[分叉](/zh/docs/tutorial-forking)也是如此。
- **恢复不会随时间变慢。** 快照会解析为一份完整的单元列表并被直接获取。空洞仍是空洞，所以稀疏镜像恢复后依然稀疏。
- **每个快照都是独立的。** 不需要保留任何完整备份，任何损坏的增量也不会使之后的快照失效。
- **验证就是重新计算哈希。** 参见[验证与修复](/zh/docs/backup-restore-verify)。
- **被中断的运行可以续传。** 已经传完的单元不会再次发送。

## 命令

```bash
rdc backup snapshot my-app
rdc backup snapshot my-app --dry-run
rdc backup snapshot my-app --cold
rdc backup snapshot my-app --reseed
```

| 选项 | 作用 |
|--------|--------|
| `--dry-run` | 只做规划。仍然需要许可证和账户服务器 |
| `--cold` | 在冻结前后停止容器。参见[冷快照](/zh/docs/backup-restore-cold)。不能与 `--dry-run` 同时使用 |
| `--reseed` | 不信任本地锚点，上传完整清单。会重新计入配额 |
| `--accept-identity-change` | 在 LUKS 标识变更或缩容之后，把该镜像作为新的基线。计划运行从不带有它 |
| `--bwlimit <rate>` | 上传限速，默认不限 |
| `--read-bwlimit <rate>` | 从磁盘读取镜像的限速（默认 `50M`，`0` 表示不限） |
| `--parallelism <n>` | 同时上传的数据块数量（默认 4） |
| `--hash-parallelism <n>` | 哈希计算的工作线程数（默认 1，`0` 表示每个 CPU 一个，最多 16） |
| `--cpu-limit <percent>` | CPU 上限，1-100（默认 50） |

## 成本

配额统计的是去重之后实际存储的唯一物理字节数，所以一个变化缓慢的仓库的三十个快照，成本接近一个。`rdc backup usage` 会显示已存储字节数与配额的对比。各套餐的额度见[定价页面](/zh/pricing)。使用 Free 许可证的机器没有托管备份，备份命令会拒绝它并提示升级。

## 快照不承诺什么

- **一次只针对一个仓库。** 两个相互依赖的仓库不会作为一对协调一致的副本被捕获。
- **不是持续复制。** 自上次快照以来的写入可能丢失。
- **不是经过认证的 WORM。** 单元只能以创建方式写入，机器的授权无法删除，删除在服务器端按保留策略进行。这能阻止被攻陷的机器销毁自己的备份，但并不是合规认证。

## 相关内容

- [备份与恢复](/zh/docs/backup-restore)
- [备份目标位置](/zh/docs/backup-destinations)
- [保留与存储](/zh/docs/backup-restore-retention)
