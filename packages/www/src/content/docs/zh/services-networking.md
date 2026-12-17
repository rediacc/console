---
title: "服务网络"
description: "服务如何获得自己的 IP 地址，容器如何通过名称互相访问，以及重启策略的行为。"
category: Guides
tags:
  - containers
  - networking
subcategory: workloads
order: 5.3
language: zh
sourceHash: "3cc17f5ccb1ce400"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 服务网络

每个仓库获得自己的私有地址范围，每个服务在其中获得自己的地址。不同仓库中的服务可以使用相同的端口而不会冲突，并且彼此无法访问。关于服务如何通过反向代理对外暴露，请参见[网络](/zh/docs/networking)。

## 服务映射

仓库根目录中的 `.rediacc.json` 把每个服务名称映射到一个**槽位**，每个槽位对应仓库地址范围中的一个地址：

```json
{
  "services": {
    "api": {"slot": 0},
    "postgres": {"slot": 1},
    "redis": {"slot": 2}
  }
}
```

该文件不需要手动编写。`rdc repo up` 会扫描每个带有 Rediaccfile 的目录中的 compose 文件（`docker-compose.yml`、`docker-compose.yaml`、`compose.yml` 或 `compose.yaml`），把新服务加入下一个空闲槽位，并保存结果。

一个仓库最多容纳 61 个服务（槽位 0 到 60）。槽位在仓库的整个生命周期内保持其地址不变，因此部署之后不要更改槽位分配。

每个地址都会以 `{SERVICE}_IP` 的形式导出给 Rediaccfile，名称为大写，连字符变为下划线：`listmonk-app` 变为 `LISTMONK_APP_IP`。

## 在 compose 中使用服务

`renet compose` 是 Rediaccfile 用来启动服务的命令，它会为每个服务设置主机网络。不要手动添加 `network_mode: host`。服务可以绑定 `0.0.0.0` 或 `localhost`，最终仍然落在它自己的地址上。要连接到另一个服务，请使用它的**服务名称**，它会解析到正确的地址，分叉也包括在内。

```yaml
services:
  postgres:
    image: postgres:16
  api:
    image: my-api:latest
    environment:
      DATABASE_URL: postgresql://app:secret@postgres:5432/mydb
      LISTEN_ADDR: 0.0.0.0:8080
```

不要把 `${POSTGRES_IP}` 放进保存在数据库或配置文件中的连接字符串。那会固化一个原始 IP，破坏分叉隔离，并且无法通过验证。

分叉的路由位于父仓库的子域名之下，格式为 `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`。分叉会跳过自定义域名。

## 重启策略

`restart: always`、`unless-stopped` 和 `on-failure` 可以放心地保留在 compose 中。Rediacc 会在运行的容器上把它们替换为 `restart: no`，这样 Docker 自己的重启就不会在检查点和恢复期间，从过时的状态恢复容器。原始值存放在 `.rediacc.json` 的 `services.<name>.restart_policy` 下，机器级别的看门狗会据此重启已停止的容器。

- 看门狗在停止之后等待 30 秒，这样就不会与刚刚运行了 `docker stop` 的运维人员相冲突。
- `on-failure` 只在非零退出之后重启。正常停止（退出码 0）不算失败，会保持停止。
- 为冷备份而有意停止的容器，无论其策略如何，之后都会被重启。
- `docker inspect` 始终显示 `no`。`.rediacc.json` 中保存的策略才是真正的意图。
- 已过时的保存策略，通过再次运行 `rdc repo up` 来纠正，它会重新创建容器。

## 桥接网络已关闭

仓库的 Docker 守护进程没有桥接网络。在仓库 shell 中直接运行 `docker run <image>` 可以启动，但容器没有 DNS，也没有出站访问，否则它就会绕过仓库之间的隔离。请对服务使用 `renet compose`。临时调试时，传入 `--network host`：

```bash
docker run --rm --network host -it ubuntu bash
```

## 相关内容

- [服务](/zh/docs/services)
- [网络](/zh/docs/networking)
- [备份与恢复](/zh/docs/backup-restore)
