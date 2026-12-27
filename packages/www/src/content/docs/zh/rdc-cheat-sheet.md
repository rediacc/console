---
title: RDC CLI 速查表
description: "每次部署都会用到的 rdc 命令的快速参考。给任何命令加上 --help 可查看完整选项。"
category: Guides
tags:
  - cli
subcategory: cli-tools
order: 3
cardGrid: true
language: zh
sourceHash: "680d4ae26532d270"
sourceCommit: "f76712c379583efb3f7cb266bd190d4ee5221a65"
---

# RDC CLI 速查表

每次部署都会遇到的命令，按任务分组。仓库用引用来指定：`name`，分叉用 `name:tag`，也可以加上 `name@machine`。备份和迁移命令见[备份速查表](/zh/docs/rdc-cheat-sheet-backup)。给任何命令加上 `--help` 可查看全部选项。

## 仓库生命周期

| 命令 | 描述 |
|---------|-------------|
| `rdc repo create <repo> -m <machine> --size <size>` | 创建仓库 |
| `rdc repo up <repo>` | 挂载并部署仓库 |
| `rdc repo down <repo>` | 停止仓库；`--unmount` 还会将其锁定 |
| `rdc repo list [-m <machine>]` | 列出仓库 |
| `rdc repo fork <repo> --tag <tag>` | 近乎即时、共享未改动数据的分叉；`--up` 会启动它 |
| `rdc repo promote <repo>:<tag>` | 把验证过的分叉提升为生产 |
| `rdc repo resize <repo> --size <size>` | 调整已停止仓库的大小；`repo expand` 用于扩容运行中的仓库 |
| `rdc repo delete <repo>` | 删除仓库。应用的磁盘会保留至少 7 天 |
| `rdc repo undelete <repo>` | 恢复已删除的应用 |

## 备份的精确文件清单

`rdc backup browse --at` 显示已存储快照中的文件。对于开机时不会自动启动的仓库，该清单读取自实时文件，可能与快照略有差异。无论如何，恢复出的文件都是正确的。精确浏览可使清单准确无误。它默认关闭，并要求机器上有 cryptsetup 2.7 或更高版本。

| 命令 | 说明 |
|---------|-------------|
| `rdc repo exact-browse enable <repo>` | 开启；从下次挂载起生效。`--yes` 跳过确认提问 |
| `rdc repo exact-browse disable <repo>` | 关闭并立即移除密钥；用 `-m <machine>` 代替仓库名则作用于整台机器 |
| `rdc repo exact-browse status <repo>` | 显示设置；`keyActive` 表示密钥是否在内存中 |

仓库挂载期间，其加密密钥的第二份副本保留在内核内存中。程序无法读取它，它也从不写入磁盘。机器上的 root 可以用它打开该仓库的其他副本。在内核以 `lockdown=confidentiality` 运行的机器上请保持关闭：在那里，它会赋予 root 一项 root 原本没有的能力。

执行 `disable` 后，`status` 必须显示 `keyActive` 为 `no`。在机器上运行 `sudo keyctl search @u logon rediacc:vk:<guid>` 也找不到任何密钥。

## 每个仓库的密钥

只写的部署时凭证。`get` 返回摘要，而不是值。分叉不继承任何密钥，所以请在分叉上显式设置。参见[仓库](/zh/docs/repositories-secrets)。

| 命令 | 描述 |
|---------|-------------|
| `rdc repo secret set <repo> --key <KEY> --value - --current ""` | 创建密钥，值从 stdin 读取；`--mode env\|file` 选择传递方式 |
| `rdc repo secret unset <repo> --key <KEY> --current -` | 移除密钥，以从 stdin 读取的该密钥值作为证明；然后设置新值。`--rotate-secret` 跳过检查并会被审计 |
| `rdc repo secret list <repo>` | 名称和传递方式 |
| `rdc repo secret get <repo> --key <KEY>` | 摘要和方式 |
| `rdc repo secret unset <repo> --key <KEY> --current -` | 删除密钥 |

## 机器

| 命令 | 描述 |
|---------|-------------|
| `rdc machine add <machine> --ip <host> --user <user>` | 注册机器 |
| `rdc machine setup <machine>` | 置备机器 |
| `rdc machine status <machine>` | 完整状态；加上 `--system`、`--containers`、`--repositories`、`--services`、`--network` 或 `--block-devices` 可缩小范围 |
| `rdc machine prune <machine>` | 移除孤立的资源；`--dry-run` 预览 |
| `rdc machine deprovision <machine>` | 销毁云置备的机器 |

## 终端、容器与同步

| 命令 | 描述 |
|---------|-------------|
| `rdc term connect <machine\|repo>` | 机器上的 shell，或仓库内部的 shell |
| `rdc term connect <repo> -c "<command>"` | 运行一条命令后退出 |
| `rdc repo sync upload <repo> --local <paths...>` | 上传文件或目录 |
| `rdc repo sync download <repo> --local <dir>` | 下载目录 |
| `rdc repo logs <repo> -c <container> --follow` | 流式查看容器日志 |
| `rdc repo exec <repo> -c <container> -- <command>` | 在容器中运行命令；`-i` 用于 shell |
| `rdc repo tunnel <repo> -c <container> --port <port>` | 转发容器端口 |
| `rdc vscode connect <repo>` | 远程 SSH 会话；`--browser` 在浏览器中提供编辑器 |

## 配置

| 命令 | 描述 |
|---------|-------------|
| `rdc config init <name>` | 创建命名配置 |
| `rdc config list` | 列出配置；`show` 和 `current` 用于查看 |
| `rdc --config <name> <command>` | 使用命名配置运行 |
| `rdc doctor` | 检查工具链和设置 |

## 反馈

| 命令 | 描述 |
|---------|-------------|
| `rdc feedback report --last` | 预览根据最近一次失败命令生成的报告；`--yes` 会发送它 |
| `rdc feedback list` | 跟踪报告 |

## 相关内容

- [备份速查表](/zh/docs/rdc-cheat-sheet-backup)
- [CLI 参考](/zh/docs/cli-application)
- [工具](/zh/docs/tools)
- [故障排除](/zh/docs/troubleshooting)
