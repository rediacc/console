---
title: "机器设置"
description: "创建配置，注册服务器，并为加密仓库置备它。"
category: "Guides"
tags:
  - getting-started
  - operations
subcategory: setup
order: 3
language: zh
sourceHash: "e48efb31c3dc2ea7"
sourceCommit: "ec7f8614b5825d019205c042b202b82f0afe8a79"
---

# 机器设置

机器是托管仓库的服务器。设置一台机器需要三条命令：创建配置、注册服务器和置备它。公共流量、存储后端和云置备是可选的，各有自己的页面。

## 创建配置

配置是一个命名文件，保存 SSH 设置、机器和仓库映射。它存储在 `~/.config/rediacc/<name>.json` 中；默认配置是 `rediacc.json`，首次使用时会自动创建。

```bash
rdc config init my-infra --ssh-key ~/.ssh/id_ed25519
```

`--renet-path <path>` 会覆盖 renet 二进制文件在远程机器上的位置。之后若要切换密钥，运行 `rdc config ssh set --key <path>`。

## 添加机器

```bash
rdc machine add server-1 --ip 203.0.113.50 --user deploy
```

| 选项 | 描述 |
|--------|-------------|
| `--ip <address>` | 服务器的 IP 地址或主机名 |
| `--user <username>` | SSH 用户，需要 `sudo` 权限 |
| `--port <port>` | SSH 端口，默认为 `22` |

该命令会获取服务器的 SSH 主机密钥。服务器重新安装之后，用 `rdc machine scan-keys server-1` 刷新它们。用 `rdc machine list` 列出已注册的机器。

## 置备机器

```bash
rdc machine setup server-1
```

该命令会安装匹配的 renet 二进制文件、Docker、containerd 和 cryptsetup，创建 `rediacc` 系统用户，并准备保存加密仓库的数据存储。重复运行是安全的。

| 选项 | 描述 |
|--------|-------------|
| `--datastore-path <path>` | 服务器上的数据存储目录，默认为 `/mnt/rediacc` |
| `--datastore-size <size>` | 要分配的磁盘份额，默认为 `95%`；接受 `50G` 或 `1T` |
| `--offline` | 离线隔离环境的设置：不调用包管理器，所以 Docker 及其工具必须已经安装 |
| `--no-converge` | 跳过重启运行旧运行时布局的仓库守护进程 |
| `--debug` | 详细输出 |

数据存储后端和调整大小见[数据存储](/zh/docs/setup-datastore)。

## 验证连接

```bash
rdc term connect server-1 -c "hostname"
rdc doctor
```

第一条命令通过 SSH 运行一条命令。`rdc doctor` 检查本地工具链、SSH 密钥和配置。故障的说明见[故障排除](/zh/docs/troubleshooting)。

## 基础设施配置

提供公共流量服务的机器需要基础域名、公网地址和 TLS 联系人。它们用 `rdc machine infra set` 设置，并用 `rdc machine infra push` 推送。选项和 DNS 行为见[公共流量设置](/zh/docs/setup-infrastructure)。

## 多个配置

为每个环境保留一个配置，并在任意命令上用 `--config` 选择它：

```bash
rdc config init production --ssh-key ~/.ssh/id_prod
rdc config init staging --ssh-key ~/.ssh/id_staging
rdc repo list -m server-1 --config production
rdc config list
rdc config show
```

`rdc config current` 会打印当前使用的配置。环境变量 `REDIACC_CONFIG` 可为整个 shell 选择一个配置。

## 相关内容

- [数据存储](/zh/docs/setup-datastore)，了解本地存储和 Ceph 存储
- [公共流量设置](/zh/docs/setup-infrastructure)，了解域名、TLS 和 DNS
- [云置备](/zh/docs/setup-cloud-provisioning)，从提供商处创建服务器
- [要求](/zh/docs/requirements)，了解支持的服务器操作系统
- [仓库](/zh/docs/repositories)，了解下一步
