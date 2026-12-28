---
title: "网络"
description: "隔离仓库中的服务如何变得可以访问：内核网络隔离、反向代理、自动路由和一个完整的部署示例。"
category: "Guides"
tags:
  - networking
  - containers
subcategory: workloads
order: 6
language: zh
sourceHash: "c501ddc0cf9286f5"
sourceCommit: "e92a4ac06bbdd6a7f2d67389567b6624fc556e11"
---

# 网络

每个仓库都运行在自己隔离的 Docker 守护进程中，拥有自己的私有地址范围。机器上的反向代理会根据标签发现运行中的容器，并把来自互联网的流量路由给它们，包括 TLS 和 TCP/UDP 转发。本页介绍模型和一个完整的部署。细节在各子页面中。

关于服务如何获得各自的地址以及 `.rediacc.json` 槽位系统，参见[服务](/zh/docs/services-networking)。

## 网络隔离

隔离是自动的，需要 Linux 内核 6.1 或更高版本。

- 服务照常绑定到 `0.0.0.0` 或 `127.0.0.1`。每个服务最终仍会落在自己被分配的地址上。
- 一个仓库无法访问另一个仓库的服务。分叉也按同样方式处理：分叉对父级地址发起的连接会到达分叉自己的服务，所以分叉绝不会触及父级（参见[限制](/zh/docs/limits)）。

## 路由如何工作

每台机器上的 Traefik 反向代理会在几秒内发现所有仓库中运行的容器，读取它们的标签并应用结果：HTTP/HTTPS 路由、TLS 终止以及 TCP/UDP 转发。

带有 `rediacc.service_port` 标签并用 `renet compose` 启动的容器无需手动配置代理即可被路由。更新机器上的 Rediacc 代理不会中断流量：代理会继续使用其最后已知的配置提供服务，应用容器也不会被触动。

两层标签控制路由：

- **`rediacc.*` 标签**是自动注入的。同时设置了 `rediacc.service_port` 的服务会得到自动路由 `{service}.{repo}.{machine}.{baseDomain}`。分叉会得到 `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`。有 Cloudflare 令牌时，它使用父级的通配符证书。没有令牌时，每个地址都会获得[自己的证书](/zh/docs/networking-tls)。
- **`traefik.*` 标签**写在 compose 文件中，用于自定义域名、TLS 和入口点。

两层标签的说明见[路由标签](/zh/docs/networking-labels)。

## 部署 Web 应用

下面在 `app.example.com` 部署一个带 TLS 的应用。数据库不带 Traefik 标签，保持在内部。

1. 一次性配置机器（[机器设置](/zh/docs/setup#infrastructure-configuration)）：

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

2. 把 `app.example.com` 的 A 记录指向机器的公网 IP（[DNS 与端口](/zh/docs/networking-dns-ports)）。
3. 在 `docker-compose.yml` 中为服务添加标签：

   ```yaml
   services:
     webapp:
       image: myregistry/webapp:latest
       labels:
         - "traefik.enable=true"
         - "traefik.http.routers.webapp.rule=Host(`app.example.com`)"
         - "traefik.http.routers.webapp.entrypoints=websecure,websecure-v6"
         - "traefik.http.routers.webapp.tls.certresolver=letsencrypt"
         - "traefik.http.services.webapp.loadbalancer.server.port=3000"
     postgres:
       image: postgres:17
   ```

4. 通过 `up()` 运行 `renet compose -- up -d` 的 Rediaccfile 启动仓库：

   ```bash
   rdc repo up my-app
   ```

几秒钟之内，路由就会被发现并申请证书，`https://app.example.com` 随即上线。

## 故障排除

机器上的 Rediacc 代理会报告代理服务器的状态、它的路由以及路由的健康状况。在工作站上运行：

```bash
rdc term connect server-1 -c "sudo renet proxy status"
rdc term connect server-1 -c "sudo renet proxy routes"
rdc term connect server-1 -c "sudo renet proxy health"
```

| 问题 | 原因 | 解决办法 |
|---|---|---|
| 路由中缺少服务 | 容器已停止或缺少标签 | 在仓库的守护进程上检查容器及其标签 |
| 证书未签发 | DNS 没有指向机器，或 Cloudflare 令牌无效 | 验证 DNS 解析和令牌权限 |
| 502 Bad Gateway | 应用没有监听 `loadbalancer.server.port` | 让端口与应用一致 |
| TCP 端口无法访问 | 端口未注册 | 运行 `rdc machine infra set <machine> --tcp-ports ...`，然后 `rdc machine infra push` |
| 中继（STUN/TURN）无法访问 | 地址在启动时被缓存 | DNS 或 IP 变化之后重新创建服务 |

## 相关内容

- [路由标签](/zh/docs/networking-labels)
- [TLS 证书](/zh/docs/networking-tls)
- [DNS 与端口](/zh/docs/networking-dns-ports)
- [服务](/zh/docs/services)
- [机器设置](/zh/docs/setup)
