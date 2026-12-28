---
title: 快速开始
description: 安装 rdc，添加服务器，并在加密仓库中运行容器化服务。
category: Guides
tags:
  - getting-started
  - containers
subcategory: setup
order: -1
language: zh
sourceHash: "221846a8e7bff970"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 快速开始

Rediacc 在客户自己拥有的服务器上运行加密、隔离的容器环境。仓库是磁盘上的一个加密文件；挂载之后，它会变成一个文件夹，带有自己的 Docker 守护进程和应用数据。本页从一台全新的工作站出发，直到运行一个服务并为其创建分叉。

这里涉及两个工具。`rdc` 是工作站上的 CLI。Rediacc 代理运行在服务器上，由 `rdc machine setup` 安装，所以服务器上无需手动安装任何东西。

## 安装 CLI

```bash
curl -fsSL https://www.rediacc.com/install.sh | bash
rdc doctor
```

`rdc doctor` 会检查工具链和 SSH 密钥。Windows、包管理器和 Docker 的安装方式见[安装](/zh/docs/installation)；服务器要求见[要求](/zh/docs/requirements)。

## 为 rdc 提供 SSH 密钥

服务器必须信任工作站的公钥。

```bash
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519
ssh-copy-id -i ~/.ssh/id_ed25519 user@your-server-ip
rdc config ssh set --key ~/.ssh/id_ed25519
```

## 添加并设置服务器

如果你有账户，请在添加服务器之前先运行 `rdc auth login`，再运行 [`rdc vault enable`](/zh/docs/config-storage-sync)。之后，账户门户会列出这台电脑上的服务器和应用。

```bash
rdc machine add my-server --ip 192.168.1.100 --user admin
rdc machine setup my-server
```

设置会扫描主机密钥、安装 Rediacc 代理并创建加密的数据存储。各选项见[机器设置](/zh/docs/setup)。

## 创建并启动仓库

1. 创建一个 2 GB 的仓库。它会被挂载，其 Docker 守护进程随之启动：

   ```bash
   rdc repo create my-app -m my-server --size 2G
   ```

2. 列出模板并应用其中一个。仓库需要有 `docker-compose.yml` 和 `Rediaccfile`，才能启动任何东西：

   ```bash
   rdc repo admin template list
   rdc repo admin template apply my-app --template app-postgres
   ```

3. 启动服务，然后检查状态：

   ```bash
   rdc repo up my-app
   rdc repo status my-app
   ```

`repo up` 会在需要时挂载仓库。

## 在仓库内工作

```bash
rdc vscode connect my-app
rdc term connect my-app
rdc repo tunnel my-app -c app
```

VS Code 和终端会在仓库沙箱内打开，其中 `docker ps` 只列出这个仓库的容器。隧道会把容器端口转发到 `localhost`。文件传输和更多选项见[工具](/zh/docs/tools)。

## 分叉仓库

```bash
rdc repo fork my-app --tag experiment --up
rdc repo list -m my-server
rdc repo delete my-app:experiment
```

分叉是一个隔离的副本，与原仓库共享未改动的数据，所以无论仓库多大，几秒内即可就绪。它是测试迁移或升级的安全场所。删除分叉不会影响原仓库。

## 备份与迁移

```bash
rdc backup snapshot my-app
rdc repo push my-app --to backup-server
```

快照会存入数据块存储，需要账户服务器和已获得许可的仓库。`repo push` 会把仓库复制到另一台机器。计划、保留和恢复见[备份与恢复](/zh/docs/backup-restore)。

## 相关内容

- [仓库](/zh/docs/repositories)，了解调整大小、分叉和提升
- [服务](/zh/docs/services)，了解 Rediaccfile
- [网络](/zh/docs/networking)，了解域名和 TLS
- [架构](/zh/docs/architecture)，了解隔离模型
- [迁移指南](/zh/docs/migration)，用于迁入现有项目
- [Rediacc 规则](/zh/docs/rules-of-rediacc)，请在首次生产部署之前阅读
- [故障排除](/zh/docs/troubleshooting)
