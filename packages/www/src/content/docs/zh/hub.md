---
title: "Hub"
description: "为每个用户提供经过认证的隔离容器环境，拥有自己的 Docker 守护进程，按需启动，空闲时移除，工作区则保留。"
category: "Guides"
tags:
  - containers
  - security
subcategory: workloads
order: 14
language: zh
sourceHash: "8c1e52ffb2d03e7e"
sourceCommit: "cb59141ddcf8bcec46738b87c27e23d7fe82c037"
---

# Hub

Hub 在 OAuth2 登录之后，为每个用户提供容器化的环境。用户打开一个 URL，用任意 OAuth2 提供商完成认证，就进入属于自己的容器。容器按需启动，每个用户都有隔离的 Docker 守护进程，空闲的容器会被移除，其工作区则保留。

Hub 完全通过仓库 `docker-compose.yml` 中某个服务上的标签来配置。它作为主机上的服务运行，用机器上的 Rediacc 代理的命令 `sudo renet hub install` 安装在机器上。

## 工作原理

1. 用户打开 `code.example.com` 或任何其他已配置的前缀。
2. 没有会话 cookie 时，Hub 会重定向到 OAuth2 提供商。
3. 登录之后，Hub 查找该用户的容器。如果不存在，就创建一个专用的 Docker 守护进程并启动容器。
4. 请求被代理到该容器。
5. 空闲超时之后，容器会被移除，用户的守护进程会停止以释放内存。工作区和主文件夹保留。下次访问会创建一个新容器。工作区和主文件夹中的文件还在。正在运行的程序、终端会话以及安装在容器其他位置的任何内容则不在了。

## 设置 Hub

1. 把 Hub 服务添加到仓库的 `docker-compose.yml`。标签 `rediacc.install_as=systemd` 让它作为主机服务运行，每用户守护进程需要这样：

   ```yaml
   services:
     hub:
       env_file:
         - ./hub/.env
       command:
         - hub
         - start
         - --docker-socket=${DOCKER_SOCKET}
         - --network-id=${REDIACC_NETWORK_ID}
         - --base-domain=${HUB_DOMAIN}
         - --workspace-dir=${REDIACC_WORKING_DIR}/devbox/workspaces
         - --idle-timeout=30m
       labels:
         - "rediacc.install_as=systemd"
         - "rediacc.hub.route.code=8080"
         - "rediacc.hub.image=ghcr.io/your-org/devcontainer:latest"
         - "rediacc.hub.command=exec openvscode-server --host __SERVICE_IP__ --port 8080"
         - "rediacc.hub.docker=per-user"
         - "traefik.http.routers.hub-code.rule=Host(`code.${HUB_DOMAIN}`)"
         - "traefik.http.routers.hub-code.entrypoints=websecure"
         - "traefik.http.routers.hub-code.tls.certresolver=letsencrypt"
         - "traefik.http.services.hub-code.loadbalancer.server.port=7112"
   ```

   每个路由都需要自己的 Traefik 路由器，指向 Hub 的端口 7112。

2. 把 OAuth2 设置和 `HUB_DOMAIN` 放入 `hub/.env`（参见 [Hub OAuth](/zh/docs/hub-oauth)）。同时在其中把 `HUB_ALLOWED_GROUPS` 设置为其成员可以登录的组，以逗号分隔：没有它，Hub 会拒绝所有登录。
3. 用 `rdc repo up` 启动一次仓库。然后以 root 身份在机器上安装主机服务。请在 compose 文件所在的文件夹中运行该命令，因为它从那里读取仓库的设置：

   ```bash
   cd <folder of docker-compose.yml>
   sudo env DOCKER_SOCKET="$DOCKER_SOCKET" REDIACC_NETWORK_ID="$REDIACC_NETWORK_ID" REDIACC_WORKING_DIR="$REDIACC_WORKING_DIR" renet hub install docker-compose.yml
   ```

   `sudo env` 会带上 shell 中已有的设置，因为单独使用 `sudo` 会丢弃它们。如果缺少某个 Hub 启动所必需的设置，该命令会指出它的名称，并且不写入任何内容。否则它还会启动 Hub。

## 命令

| 命令 | 用途 |
|---|---|
| `sudo renet hub install <compose-file>` | 为 `install_as=systemd` 的服务创建主机服务 |
| `sudo renet hub uninstall <compose-file>` | 移除该服务。用户的 data-root 会保留。 |
| `sudo renet hub gc <workspace-dir>` | 移除被遗弃的每用户 data-root（`--max-age`、`--dry-run`） |
| `sudo renet hub status` | 所有容器的 JSON 状态 |
| `sudo renet hub stop <username>` | 停止某个用户的容器 |
| `sudo renet hub signout <username>` | 立即让某个用户退出登录。用 `--all` 代替用户名，则让所有用户退出登录。 |

## 启动参数

| 参数 | 默认值 | 含义 |
|---|---|---|
| `--idle-timeout` | `30m` | 移除空闲超过该时间的容器。其工作区和主文件夹保留。 |
| `--max-containers` | `30` | 并发容器的最大数量 |
| `--checkpoint` | 关闭 | 在此版本中不起作用：空闲容器会被移除，其工作区保留 |
| `--container-image` | `ghcr.io/rediacc/devcontainer:latest` | 没有标签指定镜像时使用的镜像 |
| `--port` | `7112` | Hub 监听端口 |

## 相关内容

- [Hub 配置](/zh/docs/hub-configuration)：模板、限制、钩子和模式
- [Hub OAuth](/zh/docs/hub-oauth)：提供商设置
- [Hub 运维](/zh/docs/hub-operations)：仪表板、审计日志和清理
- [网络](/zh/docs/networking)
- [开发环境](/zh/docs/development-environments)
