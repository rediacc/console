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
sourceHash: "c025d06c5e0f700a"
sourceCommit: "92cd063828100d40fd8f3e78ee886fecc8e2905b"
---

# 网络

每个仓库都运行在自己隔离的 Docker 守护进程中，拥有自己的环回 IP 范围。机器上的反向代理会根据标签发现运行中的容器，并把来自互联网的流量路由给它们，包括 TLS 和 TCP/UDP 转发。本页介绍模型和一个完整的部署。细节在各子页面中。

关于服务如何获得环回 IP 以及 `.rediacc.json` 槽位系统，参见[服务](/zh/docs/services-networking)。

## 网络隔离

隔离是自动的，需要 Linux 内核 6.1 或更高版本。

- 服务照常绑定到 `0.0.0.0` 或 `127.0.0.1`。内核会把地址改写为该服务被分配的环回 IP。
- 对仓库自己的 `/26` 范围之外的环回 IP 的连接会被阻止，所以仓库无法访问另一个仓库。分叉是唯一的例外：它们对父级范围的连接会被重定向到分叉自己的服务（参见[限制](/zh/docs/limits)）。

## 路由如何工作

每台机器上运行两个组件。路由服务器发现所有仓库守护进程中的容器，并读取它们的标签。Traefik 每隔几秒轮询路由服务器并应用结果：HTTP/HTTPS 路由、TLS 终止以及 TCP/UDP 转发。

用 `renet compose` 启动的容器无需手动配置代理即可被路由。更新机器上的 renet 会让路由服务器短暂重启。在此期间 Traefik 继续使用其最后已知的配置提供服务，所以流量不会中断，应用容器也不会被触动。

两层标签控制路由：

- **`rediacc.*` 标签**是自动注入的。只带有这些标签的容器会得到自动路由 `{service}.{repo}.{machine}.{baseDomain}`。分叉会在父级的通配符证书下得到 `{service}-fork-{tag}.{repo}.{machine}.{baseDomain}`，所以分叉不需要新的证书。
- **`traefik.*` 标签**写在 compose 文件中，用于自定义域名、TLS 和入口点。

两层标签的说明见[路由标签](/zh/docs/networking-labels)。

## 部署 Web 应用

下面在 `app.example.com` 部署一个带 TLS 的应用。数据库不带 Traefik 标签，保持在内部。

1. 一次性配置机器（[机器设置](/zh/docs/setup#infrastructure-configuration)）：

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --public-ipv4 203.0.113.50 --base-domain example.com \
     --cert-email admin@example.com --cf-dns-token -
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

在机器上用 `renet proxy status`、`renet proxy routes` 和 `renet proxy health` 运行检查。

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
