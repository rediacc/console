---
title: "迁移指南"
description: "把现有项目连同其文件、Docker 服务和数据库迁移到加密的 Rediacc 仓库中。"
category: "Guides"
tags:
  - migration
  - repositories
subcategory: data-protection
order: 11
language: zh
sourceHash: "2544eaea9bc25e0c"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# 迁移指南

无论是在传统服务器上，还是在开发机器上，现有项目都可以分六步迁移到加密仓库中：创建仓库、上传文件、修复所有权、添加 Rediaccfile、调整 compose 文件，以及启动服务。前提条件是已安装 [rdc CLI](/zh/docs/installation)，并且机器已完成[机器设置](/zh/docs/setup)。

## 1. 创建仓库

按项目加上 Docker 镜像和容器数据的大小来确定其容量。

```bash
rdc repo create my-project -m server-1 --size 20G
```

已停止的仓库可以用 `rdc repo resize` 扩容，运行中的仓库则用 `rdc repo expand`。

## 2. 上传文件

挂载仓库但不启动服务，预览传输，然后上传。

```bash
rdc repo up my-project --no-start
rdc repo sync upload my-project --local ./my-project --dry-run
rdc repo sync upload my-project --local ./my-project
```

之后需要与本地目录完全一致的同步，请添加 `--mirror`，它会删除本地不存在的远程文件。请先用 `--dry-run` 运行。更多选项见[工具](/zh/docs/tools)。

## 3. 修复文件所有权

上传的文件带有本地用户的 UID。仓库使用统一的所有者 UID 7111，所以 VS Code、终端和各种工具都拥有相同的访问权限。

```bash
rdc repo admin ownership my-project
```

当存在 Docker 容器时，该命令会检测它们可写的数据目录并跳过它们，因为 MariaDB（UID 999）或 Nextcloud（UID 33）等服务拥有自己的文件。

- 在上传之后运行它。
- 当需要排除数据目录时，在第一次 `repo up` 之后再运行一次。容器运行之前，不会排除任何内容，容器会在首次启动时重新创建其数据。
- `--uid <uid>` 为旧文件选择其他所有者。新仓库请保留默认值。

## 4. 添加 Rediaccfile

项目根目录中的 `Rediaccfile` 定义了服务如何启动和停止。

```bash
#!/bin/bash

up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
```

请使用 `renet compose --`，不要使用 `docker compose` 或 `sudo docker`。该封装会添加仓库所依赖的主机网络、环回地址和服务发现，而单独的 `docker compose` 会在验证时被拒绝。`sudo` 还会丢掉 `DOCKER_HOST`，使容器被送到系统守护进程上。生命周期的详情见[服务](/zh/docs/services)。

## 5. 调整 compose 文件

删除 `ports:` 映射和 `network_mode`，并通过名称连接服务。详情以及前后对照的示例见[迁移 Compose 文件](/zh/docs/migration-compose)。

## 6. 启动服务

```bash
rdc repo up my-project
rdc machine status server-1 --containers
```

`repo up` 会挂载仓库、启动其 Docker 守护进程，并运行 Rediaccfile 中的 `up()`。若要在服务器重启后自动启动服务，请运行 `rdc repo admin autostart enable my-project`，它会在服务器上存放一个密钥，所以任何拥有 root 权限的人都可以挂载该仓库。参见[服务](/zh/docs/services-autostart)。

## 数据库和依赖

对于带有数据库的项目，例如使用 MariaDB 的 WordPress 或使用 Redis 的 API，请先上传文件，运行 `repo up` 让容器创建各自的数据目录，再运行所有权修复。上传时跳过 `node_modules`，并在 `up()` 中安装依赖。

## 故障排除

| 现象 | 解决办法 |
|---------|-----|
| 上传后出现 Permission denied | 运行 `rdc repo admin ownership my-project` |
| 所有权修复后某个容器无法工作 | 用 `rdc repo down` 停止，删除该容器的数据目录，然后运行 `rdc repo up`；容器会重新创建它 |
| 容器无法启动 | 阅读 `rdc repo logs my-project -c <container>`，并确认服务是通过 `renet compose` 启动的 |

## 相关内容

- [迁移 Compose 文件](/zh/docs/migration-compose)
- [服务](/zh/docs/services)
- [Rediacc 规则](/zh/docs/rules-of-rediacc)
- [备份与恢复](/zh/docs/backup-restore)
