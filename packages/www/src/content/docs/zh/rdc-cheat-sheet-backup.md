---
title: 备份速查表
description: "rdc 备份、恢复、保留、计划和迁移命令的快速参考。"
category: Guides
tags:
  - cli
  - backup
subcategory: cli-tools
order: 3.1
cardGrid: true
language: zh
sourceHash: "22a622101e3c983b"
sourceCommit: "f54dc894fbcf5e4c3056cb49550bef1cf1d3ba51"
---

# 备份速查表

用于快照、恢复、保留、计划以及在机器之间迁移仓库的命令。快照会存入数据块存储，需要账户服务器和已获得许可的仓库。给任何命令加上 `--help` 可查看全部选项。通用命令见 [RDC CLI 速查表](/zh/docs/rdc-cheat-sheet)。

## 快照与恢复

| 命令 | 描述 |
|---------|-------------|
| `rdc backup snapshot <repo>` | 上传快照：先上传完整清单，再上传变化的数据 |
| `rdc backup snapshot <repo> --dry-run` | 报告将会上传什么 |
| `rdc backup manifests <repo> -o json` | 列出已存储的快照及其仓库和机器 |
| `rdc backup browse <repo>` | 列出仓库包含的文件 |
| `rdc backup verify <repo>` | 对照数据块存储验证备份 |
| `rdc backup usage` | 已存储字节数与配额的对比 |
| `rdc backup restore <repo>@<machine> --as <name> --at <snapshot-id> -m <machine> --up` | 把快照恢复为一个新名称并启动它 |
| `rdc backup snapshots delete <repo> <snapshot-id>` | 删除一个快照；下一次垃圾回收会释放其数据 |

## 保留

| 命令 | 描述 |
|---------|-------------|
| `rdc backup retention <repo>` | 显示对某个仓库谱系生效的策略 |
| `rdc backup retention preview <repo>` | 显示下一次清理会删除什么 |
| `rdc backup retention set <repo> --keep-daily 7` | 声明策略；`--stream <id>` 将其限制在一个流 |
| `rdc backup retention clear <repo>` | 移除策略，这样每个快照都会被保留 |

## 策略与计划

策略绑定一个目标位置、一个计划和一种模式。`backup schedule` 会把已绑定的策略作为定时器部署到机器上。

| 命令 | 描述 |
|---------|-------------|
| `rdc backup strategy set <name> --destination <name> --cron <expr> --mode <mode> --enable` | 创建或更新策略 |
| `rdc backup strategy list`、`show <name>`、`remove <name>` | 查看或删除策略 |
| `rdc backup schedule -m <machine>` | 部署策略；`--dry-run` 预览定时器 |
| `rdc backup run [<name>] -m <machine>` | 立即运行策略 |
| `rdc backup status [<name>] -m <machine>` | 定时器状态、最近的结果以及备份已停止的仓库 |
| `rdc backup cancel [<name>] -m <machine>` | 取消正在运行的备份 |

## 在机器之间迁移仓库

| 命令 | 描述 |
|---------|-------------|
| `rdc repo push <repo> --to <machine>` | 作为备份产物复制到另一台机器 |
| `rdc repo pull <repo>@<machine> --from <machine>` | 从另一台机器拉取；`--up` 会启动它 |
| `rdc repo migrate <repo> --to <machine>` | 迁移仓库并更新 DNS |
| `--checkpoint` | 用于推送、拉取或迁移：保留进程内存状态 |
| `--provision <provider>` | 在云提供商处创建目标 |
| `--bwlimit <limit>` | 限制传输带宽，例如 `10M` |
| `--skip-dns` | 用于迁移：不更改 DNS |

推送的副本是备份产物。用 `rdc backup restore` 启动它。

## 相关内容

- [备份与恢复](/zh/docs/backup-restore)
- [备份目标位置](/zh/docs/backup-destinations)
- [RDC CLI 速查表](/zh/docs/rdc-cheat-sheet)
