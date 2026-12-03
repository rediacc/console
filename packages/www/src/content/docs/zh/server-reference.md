---
title: "服务器参考"
description: "目录布局、systemd 服务，以及直接在 Rediacc 服务器上工作的日常工作流程。"
category: "Concepts"
tags:
  - operations
  - cli
subcategory: architecture
order: 3
language: zh
sourceHash: "2c30e5a8e1477481"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# 服务器参考

本页描述通过 SSH 看到的 Rediacc 服务器：文件放在哪里、运行着哪些服务，以及如何完成常见任务。大部分工作都用 `rdc` 在工作站上完成。直接访问服务器用于调试。架构请参见[架构](/zh/docs/architecture)，两个工具之间的区别请参见 [rdc 与 renet](/zh/docs/rdc-vs-renet)。

## 目录布局

```
/mnt/rediacc/                          main datastore
├── repositories/{uuid}                encrypted disk images (LUKS)
├── mounts/{uuid}/                     decrypted repository
│   ├── .rediacc.json                  service to IP slot mapping
│   ├── .rediacc/docker/               Docker daemon data
│   └── {service}/                     docker-compose.yml, Rediaccfile, data/
└── immovable/                         read-only shared content

/opt/rediacc/proxy/                    reverse proxy configuration and certificates
/run/rediacc/net-{id}/docker-{id}.sock per-repository Docker socket
```

`{id}` 是仓库的网络 ID，由 `renet list repositories` 显示。

## Systemd 服务

每个仓库都有这些单元：

| 单元 | 用途 |
|---|---|
| `rediacc-docker-{id}.service` 和 `.socket` | 隔离的 Docker 守护进程及其套接字 |
| `rediacc-loopback-{id}.service` | 环回 IP 别名 |
| `rediacc-k3s-{id}.service` | 集群节点（仅集群主机） |

所有仓库共用的单元：

| 单元 | 用途 |
|---|---|
| `rediacc-router.service` | 路由发现 |
| `rediacc-autostart.service` | 开机时挂载仓库 |
| `rediacc-autostart-reconcile.timer` | 每隔几分钟，重启已宕机的自动启动仓库 |

## 常见任务

所有 `renet` 命令都需要 root 权限。`renet compose` 和 `renet docker` 需要在传递的参数前加上 `--`。

### 在容器中运行命令

```bash
sudo renet docker --network-id {id} -- exec -it {container} bash
```

### 配置更改之后重新创建服务

在包含 `docker-compose.yml` 的目录中运行：

```bash
sudo renet compose -- up -d
```

发生变化的容器会被重新创建。

### 查找哪个守护进程运行着某个容器

```bash
renet list containers
```

也可以通过 `DOCKER_HOST=unix:///run/rediacc/net-{id}/docker-{id}.sock docker ps` 直接访问同一个 Docker 套接字。

### 创建并启动仓库

1. 创建它。仓库默认是加密的：

   ```bash
   sudo renet repository create --name {uuid} --network-id {id} --size 2G
   ```

2. 把 `docker-compose.yml`、`Rediaccfile` 和 `.rediacc.json` 添加到挂载点中。
3. 启动它：

   ```bash
   sudo renet repository up --name {uuid} --network-id {id} --password-stdin
   ```

## 提示

- 在保存 `docker-compose.yml` 的目录中运行 compose。
- 部署之后，绝不要更改 `.rediacc.json` 中的槽位分配。
- 请使用 `/run/rediacc/...` 套接字路径，而不是旧的 `/var/run/` 路径。
- 时不时运行 `renet prune --dry-run`，查找孤立的网络和 IP。
- 在有风险的更改之前，先做一次备份快照（`rdc backup snapshot`）。
- 丢失仓库的密码就意味着丢失其数据。

## 相关内容

- [服务器参考：命令](/zh/docs/server-reference-commands)
- [服务器参考：存储](/zh/docs/server-reference-storage)
- [网络](/zh/docs/networking)
- [Hub](/zh/docs/hub)
