---
title: "网络规则"
description: "Rediacc 仓库内的服务地址、服务名称、路由、端口转发和存储。"
category: "Guides"
tags:
  - containers
  - networking
subcategory: workloads
order: 5.1
language: zh
sourceHash: "e0fd6b0ba005acbc"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# 网络规则

每个仓库都有自己的 Docker 守护进程和自己的私有地址范围，每个服务从中获得一个地址。这些规则说明了服务如何互相发现、外部流量如何到达它们，以及它们的数据存放在哪里。

## 地址与隔离

- **每个服务一个地址。** 服务绑定到 `0.0.0.0` 或 `localhost`，每个服务最终仍会落在自己的地址上。绑定到 `${SERVICE_IP}` 依然可行，但不是必需的。
- **健康检查**可以使用 `localhost` 或 `${SERVICE_IP}`。
- **仓库之间不会发生端口冲突。**
- **仓库之间无法相互访问。** 对仓库自己范围之外的地址的连接会被阻止。分叉也同样处理：它对父仓库地址的连接会到达分叉自己的服务，所以它读取自己的数据副本，绝不会读取父仓库的数据。
- **普通的 `docker run` 没有网络。** 仓库守护进程禁用了桥接网络，所以手动启动的容器无法访问网络。请使用 `renet compose`，或给一次性容器传入 `--network host`。

## 服务名称

服务之间通过 compose 服务名称相互连接，例如 `db` 或 `redis`。每个名称在仓库内都会解析到正确的地址。Docker 自己的 DNS 名称在主机网络中不起作用。

不要把 `${DB_IP}` 或原始地址存放在文件或数据库中。分叉会重定向其父级的地址，但只有一代：分叉的分叉仍持有无处可达的地址。名称总是能正确解析。

## 路由

compose 服务名称是路由 URL 的第一部分。

| 仓库 | URL |
|------------|-----|
| 原始 | `https://{service}.{repo}.{machine}.{baseDomain}` |
| 分叉 | `https://{service}-fork-{tag}.{repo}.{machine}.{baseDomain}` |

有 Cloudflare 令牌时，分叉使用父级的通配符证书，不需要新的证书。没有令牌时，分叉的每个地址都会获得[自己的证书](/zh/docs/networking-tls)。自定义域名使用 Traefik 标签，属于原始仓库，所以对分叉并不友好。域名和 TLS 设置见[公共流量设置](/zh/docs/setup-infrastructure)。

用标签转发非 HTTP 端口：

```yaml
labels:
  - "rediacc.tcp_ports=5432,3306"
  - "rediacc.udp_ports=53"
```

## 存储

- Docker 存储的一切，包括镜像、命名卷和容器层，都位于加密的仓库内。它们会随仓库一起被备份和分叉。
- 为了清晰起见，建议使用 `${REDIACC_WORKING_DIR}` 下的绑定挂载。命名卷同样安全。

```yaml
volumes:
  - ${REDIACC_WORKING_DIR}/data:/data
  - pgdata:/var/lib/postgresql/data
```

- 快照会捕获整个仓库，包括绑定挂载的数据。
- 数据存储是固定大小的存储池。`rdc machine status <machine> --system` 显示可用空间。如需扩容，请参见[扩大数据存储](/zh/docs/setup-datastore#grow-a-datastore)。

## 相关内容

- [Rediacc 规则](/zh/docs/rules-of-rediacc)
- [网络](/zh/docs/networking)
- [服务](/zh/docs/services)
