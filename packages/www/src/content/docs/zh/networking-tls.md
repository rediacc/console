---
title: "TLS 证书"
description: "自动的 Let's Encrypt 证书、通配符覆盖、把证书导出到仓库中，以及同步客户端缓存。"
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: zh
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS 证书

证书通过 Let's Encrypt 自动签发。有 Cloudflare 令牌时，签发的是通配符证书，使用 DNS-01 验证。没有令牌时，每个地址都获得自己的证书。凭证只需为每个配置设置一次，所有机器共用。续期在机器上于到期前约 30 天进行，无需任何操作。

## 配置签发

1. 创建一个对要保护的域名具有 `Zone:Zone:Read` 和 `Zone:DNS:Edit` 权限的 Cloudflare API 令牌。
2. 保存它并推送配置：

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

没有该令牌时，只要 Let's Encrypt 能访问机器的 443 端口，指向该机器的每个地址都可以使用 HTTPS。通配符证书无法签发，因此每个新地址都要申请自己的证书，分叉则为每个 Web 服务申请一份。Let's Encrypt 允许[每个域名每周 50 份](/zh/docs/limits-networking#https-routes-and-certificates)。

## 每种路由得到什么

有令牌时：

- **自动路由**为每个仓库使用一个通配符 `*.marketing.server-1.example.com`，在第一次 `rdc repo up` 时申请。
- **分叉**重用父级的通配符，不会触发新的申请。
- **自定义域名路由**（`rediacc.domain`）使用基础域名的通配符 `*.example.com`。它们在机器下的第二个地址使用 `*.server-1.example.com`。
- **带有 `tls.certresolver=letsencrypt` 的路由**会根据路由的主机名添加通配符名称。基础域名之外的主机名会获得只用于该名称的证书。

## 在容器内使用证书

自己读取证书文件的服务，例如邮件服务器，通过在其被路由的容器上添加标签 `rediacc.cert_export=true` 来选择启用。之后机器会把该仓库的 Traefik 规则中所列主机的证书写入仓库挂载点：

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

只导出仓库自己的主机，所以没有仓库能收到另一个仓库的证书。文件每隔几分钟以及路由变化时都会刷新。请在 compose 文件中以只读方式挂载该目录。位于 `mail/` 等子目录中的 compose 文件通过父目录访问它：

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

如果 `data/tls/<domain>/` 一直为空，请检查三件事：

1. 被路由的容器带有 `rediacc.cert_export=true`。
2. 该域名出现在其 Traefik 的 `Host` 或 `HostSNI` 规则之一中，并且已有签发的证书。
3. 已安装导出功能。`rdc machine infra push <machine>` 会把它与代理服务器一起安装；如有疑问，请再运行一次。

## 客户端证书缓存

CLI 在配置中保存一份已签发证书的压缩副本，以基础域名为键。它让多台机器可以共享证书，也可作为离线清单。

| 操作 | 命令 |
|---|---|
| 从机器拉取 | `rdc machine infra tls pull <machine>` |
| 推送到机器 | `rdc machine infra tls push <machine>` |
| 在检查状态时拉取 | `rdc machine status <machine> --sync-certs` |
| 显示缓存 | `rdc machine infra tls status` |
| 移除过期条目 | `rdc config prune --certs-only` |

当基础域名的缓存副本超过 6 小时时，`rdc repo up` 会自动拉取。`rdc machine infra push` 会把缓存发送到机器，到期时间更晚的证书优先。每次拉取都会清理过期的自动路由条目，以及已过期超过 7 天的证书。

## 相关内容

- [网络](/zh/docs/networking)
- [路由标签](/zh/docs/networking-labels)
- [DNS 与端口](/zh/docs/networking-dns-ports)
- [机器设置](/zh/docs/setup#infrastructure-configuration)
