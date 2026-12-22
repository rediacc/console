---
title: "增量推送与拉取"
description: "利用两端都有的不可变基础镜像，在机器之间只传输仓库中发生变化的块。"
category: Reference
tags:
  - forking
  - repositories
subcategory: commands
order: 41.2
language: zh
sourceHash: "d8c930220364651e"
sourceCommit: "b389db63c496da16f6b73e9c0f0b6bf3becb1395"
---

# 增量推送与拉取

当同一个不可变基础镜像存在于两台机器上时，`rdc repo push` 和 `rdc repo pull` 只移动发生变化的块，而不是整个加密镜像。一个只有少量块发生变化的 1 GB 仓库，传输量只有几 MB。

## 自动增量

通常情况下不需要任何参数。完整推送之后，CLI 会把推送的镜像作为不可变基础镜像保留在两台机器上并记录下来。该仓库的下一次推送就只发送增量。

```bash
rdc repo push my-app:work --to backup-1    # first push: full transfer, keeps a base
rdc repo push my-app:work --to backup-1    # later pushes: changed blocks only
```

对已有分叉进行完整的重新推送需要 `--force`，因为这会替换整个镜像。

## 固定基础镜像

```bash
rdc repo push my-app:work --to backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --delta-base 4f3c2a1b-9d8e-4c7a-b6f5-2e1d0c9b8a76
rdc repo pull my-app:work --from backup-1 --force
```

- `--delta-base <guid>` 指定一个存在于两台机器上的不可变提交。它在两端必须完全相同，提交或 `--immutable` 分叉可以保证这一点。
- `--strategy <auto|physical|shared>` 控制如何检测变化的块。`auto` 在几乎所有情况下都是正确的选择。
- `pull --force` 会覆盖已有的本地仓库。

## 限制

- 增量传输只适用于机器之间。推送到云对象存储始终发送完整镜像。
- 基础镜像必须在两台机器上都存在，且字节完全相同。

完整的运行示例请参见[增量传输教程](/zh/docs/tutorial-delta-transfer)。

## 相关内容

- [类 Git 的分支](/zh/docs/repo-branching)
- [迁移仓库](/zh/docs/repositories-migrate)
