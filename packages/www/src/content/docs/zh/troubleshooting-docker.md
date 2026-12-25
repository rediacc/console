---
title: "故障排除：Docker"
description: "修复容器位于错误的 Docker 守护进程、容器没有网络，以及 Rediacc 代理升级之后仓库守护进程失败的问题。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 10.2
language: zh
sourceHash: "baaa161ad9ff5978"
sourceCommit: "7b57cc03bc2e45848fab557c77da8290a563e54f"
---

# 故障排除：Docker

每个仓库都运行自己的 Docker 守护进程，与主机和其他仓库相互隔离。大多数 Docker 的意外情况，都源于连到了错误的守护进程，或源于这种隔离。

## Docker 命令使用了错误的守护进程

每个仓库都有自己的 Docker 守护进程。请通过仓库 shell 运行 Docker 命令，它会选择正确的守护进程：

```bash
rdc term connect my-app@server-1 -c "docker ps"
```

出现在主机自己 Docker 上的容器，通常来自 Rediaccfile 中的 `sudo docker`。`sudo` 会丢掉用于选择仓库守护进程的环境，Rediacc 会阻止该调用。请去掉 `sudo`：Rediaccfile 函数本来就以所需的权限运行。

## `docker run` 内部没有网络

在仓库 shell 中用普通的 `docker run` 启动的容器没有可路由的网络，所以 `apt update`、`pip install` 和 `curl` 会在 DNS 上失败。这是有意为之：仓库之间相互隔离，通过 `renet compose` 启动的服务会获得各自的地址。对于一次性容器，请添加 `--network host`：

```bash
docker run --rm --network host -it ubuntu bash
```

对于生产服务，请使用 Rediaccfile（[服务](/zh/docs/services)）。

## Rediacc 代理升级之后守护进程失败

仓库的 Docker 配置会在每次启动时重建，所以无需迁移。请把仓库守护进程逐个重启到已安装的版本，这会重启每个仓库的容器：

```bash
rdc machine restart-services server-1 --include-docker
```

如果某个仓库仍然失败，请先停止再启动它，然后查看机器的检查结果：

```bash
rdc repo down my-app -m server-1
rdc repo up my-app -m server-1
rdc machine health server-1
```

## 相关内容

- [故障排除](/zh/docs/troubleshooting)
- [服务](/zh/docs/services)
