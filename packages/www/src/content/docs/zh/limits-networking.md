---
title: 端口、路由与证书
description: Rediacc 开放哪些端口、如何开放更多端口，以及 HTTPS 路由和证书的限制。
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: zh
sourceHash: "aac6e2c1d7e552d7"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# 端口、路由与证书

在用 `rdc machine infra set <machine> --public-ipv4 <ip>` 配置公网 IP 之前，机器不会开放任何端口。之后会开放一小组固定的端口，其余端口在被请求之前保持关闭。

## 默认开放的端口

| 端口 | 协议 | 用途 |
|---|---|---|
| 80 | TCP | HTTP，由 Traefik 处理 |
| 443 | TCP | HTTPS，由 Traefik 处理 |
| 10000-10010 | TCP | Rediacc 管理的 TCP 转发范围 |

80 和 443 端口与原始 TCP 端口不同。反向代理会对照明确的路由表检查每个请求。对没有配置服务的域名的请求会得到 404，永远不会到达应用代码。

## 开放其他端口

数据库、缓存、消息代理、DNS 和邮件端口默认关闭。若要从某个服务开放端口，请在其 compose 文件中添加标签：

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

若要为机器上的所有服务开放端口：

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

避免把数据库或缓存端口暴露到外部。Web 服务使用自动的 HTTPS 路由，存储服务保持在内部。

## HTTPS 路由与证书

每个带有 `rediacc.service_port` 标签的服务都会自动获得一条 HTTPS 路由。路由数量仅受仓库 61 个服务上限的限制。

证书来自 Let's Encrypt，它允许每个注册域名每周签发 50 份新证书。多快达到这个上限，取决于 [Cloudflare 令牌](/zh/docs/networking-tls#configure-issuance)：

- **有令牌时**，每个仓库在首次部署时获得一份通配符证书，它的分叉也使用这份证书。一周内在同一个域名下新建 50 个仓库就会达到上限。
- **没有令牌时**，每个地址都获得自己的证书，因此新的分叉会为每个 Web 服务申请一份。一周内出现 50 个新地址就会达到上限。

## 相关内容

- [网络](/zh/docs/networking)
- [限制与配额](/zh/docs/limits)
