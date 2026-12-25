---
title: "备份下载"
description: "把仓库的加密镜像复制到本地目录或外接硬盘，为每个快照保留一个文件，或在没有机器的情况下从备份存储重建。"
category: "Guides"
tags:
  - backup
  - storage
subcategory: data-protection
order: 8
language: zh
sourceHash: "081d4435f059ca03"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# 备份下载

`rdc backup download` 会把仓库的加密镜像保存一份到本地目录或外接硬盘。该副本与机器上的密文完全相同，能打开它的磁盘密钥则留在配置中，所以注册[配置存储](/zh/docs/config-storage)就是妥善保管磁盘密钥的方法。没有磁盘密钥，镜像就无法打开。

## 从机器下载

```bash
rdc backup download mail@prod --to /mnt/usb
```

1. 挂载硬盘。`--to` 必须是已存在且可写的目录，不会自动创建。
2. 运行命令。每次运行都会临时为仓库做一个快照，用 rsync 发送差异，并与机器上快照的 sha256 比较。
3. 在 `<machine>/<name>.<tag>.<time>.img` 找到镜像，旁边有一个 `.state.json` 文件。

每次运行都会写入单独的文件，因此以前的副本会保留。为节省传输量和空间，可加上 `--update`：运行会通过 rsync 增量把最新的旧副本转换为新快照，目标位置只需要一份的空间，而不是两份。之后较旧的副本不再存在，输出会列出两个快照。`--update <file>` 可选择另一个副本。会先检查可用空间。

常用参数：`--all -m <machine>` 复制机器上所有 grand 仓库（`--include-forks` 会加上分叉），`--bwlimit <rate>` 限制带宽（`100Mbps`、`12.5M`），`--checkpoint` 先冻结仓库，`--retries <n>` 设置网络故障后的重试次数（默认 3），`--skip-verify` 跳过 sha256 比较，`--skip-space-check` 在可用空间可能不足时只发出警告而不拒绝。

### 被中断的运行

状态文件记录了 `status`，在某次运行通过验证之前它一直是 `incomplete`（不可用）。中断之后，再运行一次相同的命令。只会发送差异，状态变为 `complete` 后以退出码 0 结束。

### 要求与硬盘

传输需要本地有 rsync 3.1.3 或更新版本，没有 SFTP 回退。在 macOS 上运行 `brew install rsync`，因为自带的 openrsync 无法运行它。在 Windows 上，安装带有 rsync 的 MSYS2，或使用桌面应用。FAT32 无法容纳超过 4 GiB 的文件，此类运行会被拒绝。不支持稀疏文件的 exFAT 会存储完整的表观大小。

## 从备份存储下载

```bash
export REDIACC_TOKEN=<api-token>
rdc backup download mail --store --to /mnt/usb
rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z
```

`--store` 会在完全不涉及机器的情况下，从数据块存储重建镜像。它只接受一个仓库名称，也不接受上面任何一个机器下载参数，因为从存储获取会校验每个数据块，并能自行续传。

- **令牌。** `REDIACC_TOKEN` 需要 `backup:read` 和 `backup:restore` 范围。CLI 登录从不带有 `backup:restore`，所以请以组织所有者或管理员的身份，在门户的 API Tokens 页面为某个团队创建令牌。
- **快照。** 默认获取所指定仓库的最新快照。分叉有自己的快照，请用 `name:tag` 指定。`--at <time|snapshot>` 选择其他快照，`--from <storeId>` 读取指定的[存储](/zh/docs/backup-destinations)。
- **脚本。** 当仓库的备份来自两台机器，而 `rdc` 无法判断指的是哪一台时，脚本会被拒绝。用 `mail@<machine>` 指定一次机器，同一条命令每晚都能正常运行。对于不在配置中的机器，拒绝信息会打印一个代号，用来代替它的名称。
- **续传。** 被中断的获取会保留部分副本，同一条命令会继续。

镜像写入 `<dir>/<name>.<tag>.<snapshot>.img`。`<snapshot>` 是快照的 UTC 时间和短 ID，因此每个快照都保留自己的文件，一次下载绝不会更改另一次下载。在非 Linux 系统上它仍是加密的，无法在本地打开，所以请用 `rdc backup upload` 把它发送到 Linux 机器。

为节省传输量和空间，`--update <file>` 会把同一目录中较旧的镜像转换为所获取的快照。之后较旧的镜像不再存在，输出会列出两个快照。

## 把副本上传回去

```bash
rdc backup upload /mnt/usb/prod/mail.latest.20261001T030000Z.img --to prod --as mail-copy --up
```

`rdc backup upload` 会把下载的镜像发送到机器上，并将其注册为新仓库。传输中断后可以续传，机器在放置镜像之前会检查 sha256，并确认镜像是有效的加密仓库。镜像旁的状态文件提供磁盘密钥，如果文件丢失，可以用 `--from-repo <name>` 指定持有磁盘密钥的仓库。其他参数：`--as <name>` 为仓库命名，`--datastore <name>` 选择数据存储，`--up` 启动它，`--bwlimit` 和 `--retries` 与下载相同，`--skip-verify` 跳过 sha256 比较。

上传的镜像带回的是客户自己的数据。它的首个许可证从不因机器数量而等待，即使仓库在几天后启动，或从使用同一配置的另一台计算机启动。如果账户不认识镜像所复制自的仓库，许可证按新工作计算，`rdc` 会在传输前说明。如果较旧的 `rdc` 在首个许可证之前更改了配置，来源信息会丢失，许可证随后按新工作计算：应先更新使用该配置的每个 `rdc`。

## 过期的传输快照

被强行终止的传输可能会留下它的快照。`rdc machine prune <machine>` 会清除它（先用 `--dry-run` 列出）。

## 相关内容

- [备份与恢复](/zh/docs/backup-restore)
- [机器间复制](/zh/docs/backup-restore-machine-copy)
- [清理](/zh/docs/pruning)
