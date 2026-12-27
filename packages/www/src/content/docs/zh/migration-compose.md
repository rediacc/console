---
title: "迁移 Compose 文件"
description: "为 Rediacc 仓库调整 docker-compose.yml：主机网络、服务名称和自动绑定。"
category: "Guides"
tags:
  - migration
  - containers
subcategory: data-protection
order: 11.1
language: zh
sourceHash: "c83e1490d45712ec"
sourceCommit: "25178adb5eb56a7efa6b38ede621bfeefc3f72cf"
---

# 迁移 Compose 文件

每个仓库都运行自己的 Docker 守护进程，它的每个服务都有自己的地址。为普通 Docker 编写的 compose 文件，需要删除几处内容才能在 `renet compose`（Rediacc 代理用来启动服务的命令）下运行。不需要添加任何东西。

`rdc repo import-check` 会按照仓库实施的规则进行检查，列出 compose 文件需要做的改动。参见[先检查应用](/zh/docs/migration#check-the-app-first)。

## 之前与之后

传统文件：

```yaml
services:
  postgres:
    image: postgres:16
    ports:
      - "5432:5432"
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    ports:
      - "8080:8080"
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

仓库文件：

```yaml
services:
  postgres:
    image: postgres:16
    volumes:
      - ./data/postgres:/var/lib/postgresql/data
    environment:
      POSTGRES_PASSWORD: secret

  app:
    image: my-app:latest
    environment:
      DATABASE_URL: postgresql://postgres:secret@postgres:5432/mydb
```

## 有哪些变化

1. **删除 `ports:` 映射。** 主机网络会忽略它们。若要通过 HTTP 暴露服务，请添加 `rediacc.service_port` 标签。TCP 和 UDP 转发使用 `rediacc.tcp_ports` 和 `rediacc.udp_ports`。
2. **删除 `network_mode`。** `renet compose` 会为每个服务设置主机网络。
3. **保留重启策略。** 它们会被自动处理，已停止的容器会由看门狗恢复。
4. **通过服务名称连接。** 每个服务名称在仓库内都会解析到正确的地址，例如 `postgres` 或 `redis`。连接字符串中的原始 IP，尤其是保存在数据库或配置文件中的，会破坏分叉隔离。名称在每个分叉中都能正确解析。
5. **不要管绑定。** 服务可以监听 `0.0.0.0` 或 `localhost`，最终仍会落在它自己的地址上。仓库之间不会发生端口冲突。

服务的地址也可通过 `{SERVICE}_IP` 获得：服务名称转为大写，连字符替换为下划线。服务 `listmonk-app` 变为 `LISTMONK_APP_IP`。显式绑定到它是可选的。

## 被阻止的设置

`privileged: true`、`pid: host`、`ipc: host` 以及指向系统路径的主机绑定挂载会被拒绝。不要设置由 `renet compose` 注入的标签，例如 `rediacc.service_ip`。需要手动设置的标签列在[路由标签](/zh/docs/networking-labels)中。

## 检查结果

```bash
rdc repo up my-project
rdc repo logs my-project -c <container>
```

如果某个服务行为异常，请确认它是通过 `renet compose` 而不是 `docker compose` 启动的。

## 相关内容

- [迁移指南](/zh/docs/migration)
- [服务](/zh/docs/services-networking)，了解地址分配
- [网络](/zh/docs/networking)，了解路由和域名
- [Rediacc 规则](/zh/docs/rules-of-rediacc)
