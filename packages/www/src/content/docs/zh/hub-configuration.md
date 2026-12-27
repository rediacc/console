---
title: "Hub 配置"
description: "用标签配置 Hub 环境：路由、容器模板、每用户 Docker、限制、钩子、空闲超时和临时模式。"
category: "Guides"
tags:
  - containers
  - operations
subcategory: workloads
order: 14.1
language: zh
sourceHash: "612072087601eda5"
sourceCommit: "9cebff837d5360aba50bc00c0bc44c2db97a84df"
---

# Hub 配置

Hub 的所有行为都通过 Hub 服务上的标签来设置。密钥应放在 `hub/.env` 中，绝不要放在标签里。安装方法见 [Hub](/zh/docs/hub)。

## 路由

`rediacc.hub.route.<prefix>=<port>` 把 `<prefix>.<domain>` 映射到用户容器上的一个端口。

```yaml
labels:
  - "rediacc.hub.route.code=8080"      # code.example.com -> :8080
  - "rediacc.hub.route.term=7681"      # term.example.com -> :7681
```

每个前缀还需要一个指向 Hub 端口的 Traefik 路由器。

## 容器模板

| 标签 | 含义 | 默认值 |
|---|---|---|
| `rediacc.hub.image` | 容器镜像 | `--container-image` 参数 |
| `rediacc.hub.command` | 启动命令，兼容 `bash -c` | 无 |
| `rediacc.hub.user` | 容器用户，建议使用非 root | `vscode` |
| `rediacc.hub.workspace` | 工作区挂载点 | `/workspace` |
| `rediacc.hub.shm_size` | 共享内存（字节） | 1 GB |
| `rediacc.hub.docker` | `per-user` 为每个用户提供专用的 Docker 守护进程 | 无 |

命令中可以用 `__SERVICE_IP__`（或 `${SERVICE_IP}`）表示容器自己的地址。使用 `__` 形式可以避免被 compose 过早展开。

## 每用户 Docker

设置 `rediacc.hub.docker=per-user` 后，每个用户都有一个专用的 `dockerd`，在其容器中以 `/var/run/docker.sock` 提供。用户可以运行 `docker build` 和 `docker run`，无需特权容器或 Docker-in-Docker，也看不到其他用户的容器或镜像。data-root 在会话之间保持不变，所以缓存的镜像在空闲超时之后依然还在。

## 限制

| 标签 | 示例 | 作用对象 |
|---|---|---|
| `rediacc.hub.limits.cpu` | `200%`（2 核） | 容器和用户的守护进程 |
| `rediacc.hub.limits.memory` | `8G` | 容器和用户的守护进程 |

## 多个模板

用户在登录时通过 `https://code.example.com/_hub/login?template=python` 选择模板。之后登录时更换模板会重建容器。模板用 `rediacc.hub.templates.<name>.<field>` 定义，字段包括 `image`、`command` 和 `user`。`rediacc.hub.template` 指定默认模板。

```yaml
labels:
  - "rediacc.hub.template=lite"
  - "rediacc.hub.templates.lite.image=ghcr.io/org/devcontainer:lite"
  - "rediacc.hub.templates.lite.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
  - "rediacc.hub.templates.python.image=python:3.12-slim"
  - "rediacc.hub.templates.python.command=pip install jupyterlab && exec jupyter lab --ip=__SERVICE_IP__ --port=8888"
```

不带模板名的 `rediacc.hub.image` 和 `rediacc.hub.command` 标签定义隐含的默认模板。

## 生命周期钩子

钩子在容器内以容器用户的身份运行。

| 标签 | 运行时机 |
|---|---|
| `rediacc.hub.hook.on_create` | 容器创建之后（空闲超时后重新创建时也一样） |
| `rediacc.hub.hook.checkpoint.pre_dump` | 在此版本中不会调用 |
| `rediacc.hub.hook.checkpoint.post_restore` | 在此版本中不会调用 |

## 空闲超时

当容器空闲时间超过 `--idle-timeout` 时，Hub 会移除该容器并停止用户的守护进程。工作区和主文件夹保留，临时模式除外。下次访问会创建一个新容器。工作区和主文件夹中的文件还在。正在运行的程序、终端会话以及安装在容器其他位置的任何内容则不在了。`--idle-timeout=0` 会让容器无限期运行。

`--checkpoint` 和标签 `rediacc.hub.checkpoint` 在此版本中不起作用。

## 临时模式

`rediacc.hub.mode=ephemeral` 让每个新容器都提供一个干净的环境，适用于演示、培训或 CI。工作区由内存支撑，没有持久保留的主文件夹，所有文件都会随容器一起消失。默认的 `persistent` 会保留工作区和主文件夹。

## 相关内容

- [Hub](/zh/docs/hub)
- [Hub OAuth](/zh/docs/hub-oauth)
- [Hub 运维](/zh/docs/hub-operations)
