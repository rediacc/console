---
title: "离开 Rediacc"
description: "带走每个应用及其数据、密钥和配置，并用普通 Docker 运行。"
category: "Guides"
tags:
  - account
  - migration
subcategory: account
order: 7.4
language: zh
sourceHash: "631e4f2935303e6f"
sourceCommit: "1297791228b37bffe290e12edfc1f3f17fe07b03"
---

# 离开 Rediacc

以下步骤把应用迁移到没有 Rediacc 的 Linux 服务器。在此期间，应用会在原来的机器上继续运行。请在付费方案结束之前完成第 1 步和第 2 步。这些步骤适用于默认本地存储上的 Docker 仓库，不适用于 Kubernetes 仓库或 Ceph。你自己存储桶中的快照只有未关闭的 Rediacc 账户才能读取，因此请先下载。

- 新服务器需要带 Compose 的 Docker 和 `cryptsetup`。用外置硬盘把镜像带到该服务器，或用 `rsync --sparse` 复制。
- 硬盘需要有存放镜像的空间，镜像可能达到仓库的完整大小。新服务器还需要存放解出文件的空间。
- 这些命令使用标签 `latest` 和配置 `rediacc`。如果是其他标签，请替换指针和文件名中的 `latest`。如果是其他配置，请加上 `--config <name>`；其文件为 `<name>.json`。

## 1. 保存配置和密钥

```bash
rdc vault disable
rdc config field get --pointer /resources/repositories/my-app/tags/latest/credential --reveal
rdc config field get --pointer /resources/repositories/my-app/tags/latest/secrets --reveal
```

1. `rdc vault disable` 会获取最新配置并保留在本设备上。如果配置从未放入[配置存储](/zh/docs/config-storage)，请跳过此命令。
2. 把 `~/.config/rediacc/rediacc.json` 复制到安全的地方。该文件以明文保存 SSH 密钥、每个仓库的磁盘密钥以及已存储的机密。
3. 另外两条命令会显示某个仓库的磁盘密钥（即 `credential` 字段）及其机密。请把两者保存在密码管理器中。它们需要交互式终端。
4. 如果设置了主密码，文件中的机密仍保持加密，上面的命令会要求输入主密码。`rdc config master-password remove` 会把文件转为明文。

## 2. 复制应用及其数据

应用只在复制其镜像期间停止。

```bash
rdc repo down my-app
rdc backup download my-app@server-1 --to /mnt/usb
rdc repo up my-app
```

用上面的最后一条命令 `rdc repo up my-app` 重新启动应用。副本是硬盘上的 `server-1/my-app.latest.<time>.img`，不包含此后的变更。最终迁移时，再次运行前两条命令，并让应用保持停止。每次运行都会写入一个单独的文件。使用 `--update` 时只传输差异，新副本会取代旧副本。

如需更早的状态，请同时下载托管备份。`rdc backup manifests -o json` 会列出 ID，每个都附有所属仓库和机器：

```bash
export REDIACC_TOKEN=<api-token>
rdc backup manifests my-app -o json
rdc backup download my-app --store --to /mnt/usb --at <snapshot-id>
```

每个快照都有自己的文件 `my-app.latest.<snapshot>.img`，因此一个文件夹就能存放全部快照。令牌和选项见[备份下载](/zh/docs/backup-download)。

## 3. 不用 Rediacc 打开副本

镜像是标准的加密 Linux 磁盘。在任意装有 `cryptsetup` 的 Linux 服务器上打开最新的文件，并输入第 1 步中的磁盘密钥：

```bash
sudo cryptsetup open /mnt/usb/server-1/my-app.latest.<time>.img my-app
sudo mkdir -p /mnt/my-app /srv/my-app
sudo mount /dev/mapper/my-app /mnt/my-app
sudo cp -a /mnt/my-app/. /srv/my-app/
sudo umount /mnt/my-app
sudo cryptsetup close my-app
```

`cp -a` 会保留数据库所需的文件所有者。用 `--store` 获取的镜像直接位于 `--to` 指定的文件夹中，没有机器文件夹。

## 4. 用普通 Docker 启动

先修改 compose 文件：

1. 为每个需要对外访问的服务添加 `ports:`。此前由 Rediacc 的代理负责。
2. 替换由 Rediacc 设置的变量，例如 `SERVICE_IP`、`DB_IP` 等 `<SERVICE>_IP` 名称，以及 `REDIACC_*`。连接时使用服务名，监听时使用 `0.0.0.0`。
3. 把每个 `REDIACC_SECRET_<KEY>` 变量以及 `secrets:` 下由 Rediacc 提供的每个文件路径替换为应用自己的 `.env` 或机密文件。
4. 迁移命名卷。其数据位于 `.rediacc/docker/data/volumes/<volume>/_data`。
5. 手动执行 Rediaccfile 中 `up()` 在启动容器之前所做的操作。

```bash
cd /srv/my-app
docker compose config
docker compose up -d
```

启动前请查看 `docker compose config` 的输出。它会对每个未设置的变量发出警告。Compose 仍会启动并使用空值，遗漏的机密也是如此。

容器之间的服务名继续有效。然后把域名指向新服务器，并用你选择的反向代理提供 HTTPS。

## 方案结束后会发生什么

| 内容 | 结束后 |
|---|---|
| 运行中的应用 | 继续运行，也可以重启。参见[每种操作需要什么](/zh/docs/subscription-licensing-operations) |
| 许可证续期 | 继续，与机器数量无关 |
| 托管备份 | 不再生成新备份。30 天内仍可恢复和下载，之后备份会被删除。期间会发送提醒邮件 |
| 你自己存储桶中的备份 | 文件保留在存储桶中，但只有未关闭的 Rediacc 账户才能读取。请按第 2 步加上 `--from <store-id>` 下载 |
| 已关闭的账户 | 所有者可在 30 天内恢复。之后账户及其数据会被删除，包括配置存储 |
