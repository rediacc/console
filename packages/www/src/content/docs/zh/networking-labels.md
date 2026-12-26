---
title: "路由标签"
description: "用自动的 rediacc 标签、自定义域名、Traefik 标签和中间件把流量路由到容器。"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6.1
language: zh
sourceHash: "9f0afa574613391c"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 路由标签

`docker-compose.yml` 中的 Docker 标签告诉代理如何路由到某个容器。`rediacc.*` 标签会被自动注入，`traefik.*` 标签则由手动添加，用于自定义域名、TLS 和中间件。路由模型请参见[网络](/zh/docs/networking)。

## 自动标签

`renet compose` 会注入这些标签，不需要手动编写。

| 标签 | 含义 |
|---|---|
| `rediacc.service_name` | 服务标识 |
| `rediacc.service_ip` | 分配的服务地址 |
| `rediacc.network_id` | 仓库环境的标识符 |
| `rediacc.repo_name` | 仓库名称 |
| `rediacc.tcp_ports`、`rediacc.udp_ports` | 服务监听的端口 |

只带有这些标签的容器不会得到来自互联网的路由。数据库和缓存等内部服务应保持在这种状态。要为某个服务提供自动 HTTPS 路由，请添加带有其 HTTP 端口的 `rediacc.service_port` 标签。

## 用一个标签设置自定义域名

`rediacc.domain` 无需编写 Traefik 规则即可设置域名。不含点的值是短名称，会附加机器的基础域名。含点的值则原样使用。

```yaml
labels:
  - "rediacc.domain=cloud"               # cloud.example.com
  - "rediacc.domain=cloud.example.com"   # used as given
```

配置了机器名称时，服务会得到两条路由：`cloud.example.com` 和 `cloud.server-1.example.com`。

## Traefik 标签

`traefik.enable=true` 告诉代理使用容器自己的规则，而不是自动路由。语法是标准的 [Traefik v3](https://doc.traefik.io/traefik/routing/providers/docker/)。

| 标签 | 用途 |
|---|---|
| `traefik.http.routers.<name>.rule` | 路由规则，通常是 ``Host(`domain`)`` |
| `traefik.http.routers.<name>.entrypoints` | `websecure`（基于 IPv4 的 HTTPS）和 `websecure-v6`（基于 IPv6 的 HTTPS） |
| `traefik.http.routers.<name>.tls.certresolver` | `letsencrypt`，用于自动签发证书 |
| `traefik.http.services.<name>.loadbalancer.server.port` | 应用在容器内监听的端口 |

`<name>` 是任意标识符，在同一路由的各个标签中保持一致。

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.myapp.rule=Host(`app.example.com`)"
  - "traefik.http.routers.myapp.entrypoints=websecure,websecure-v6"
  - "traefik.http.routers.myapp.tls.certresolver=letsencrypt"
  - "traefik.http.services.myapp.loadbalancer.server.port=8080"
```

公开的 HTTPS 路由需要先配置好机器的基础设施。参见 [TLS 证书](/zh/docs/networking-tls)和 [DNS 与端口](/zh/docs/networking-dns-ports)。

## 中间件

中间件会改变请求和响应。用标签声明一个，并把它附加到路由器上。

启用 HSTS：

```yaml
labels:
  - "traefik.http.middlewares.myapp-hsts.headers.stsSeconds=15768000"
  - "traefik.http.middlewares.myapp-hsts.headers.stsIncludeSubdomains=true"
  - "traefik.http.routers.myapp.middlewares=myapp-hsts"
```

允许大文件上传（这里是 512 MB）：

```yaml
labels:
  - "traefik.http.middlewares.myapp-buffering.buffering.maxRequestBodyBytes=536870912"
  - "traefik.http.routers.myapp.middlewares=myapp-buffering"
```

多个中间件用逗号串联：`traefik.http.routers.myapp.middlewares=myapp-hsts,myapp-buffering`。[Traefik 中间件参考](https://doc.traefik.io/traefik/middlewares/overview/)列出了其余的中间件。

## 相关内容

- [网络](/zh/docs/networking)
- [TLS 证书](/zh/docs/networking-tls)
- [DNS 与端口](/zh/docs/networking-dns-ports)
