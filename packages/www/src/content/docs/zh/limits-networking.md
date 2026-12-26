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
sourceHash: "773739ef8badfe13"
sourceCommit: "a401390da0819dea7debf32403c6eaf629da5d8a"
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

通配符证书在首次部署时通过 Let's Encrypt 按仓库签发，使用 DNS-01 验证。Let's Encrypt 允许每个注册域名每周签发 50 份证书。由于每个仓库获得一份通配符证书，一周内在同一个域名下创建 50 个或更多仓库就会达到上限。分叉会重用其父仓库的证书，不占用配额。

## 相关内容

- [网络](/zh/docs/networking)
- [限制与配额](/zh/docs/limits)
