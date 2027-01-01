---
title: "公共流量设置"
description: "为机器设置基础域名、公网地址和 TLS 联系人，然后推送代理配置。"
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: zh
sourceHash: "3458c86c13ab5afb"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 公共流量设置

在互联网上提供仓库服务的机器，需要有基础域名、公网地址和 TLS 联系人。这些基础设施设置保存在配置中，一次推送就会部署把流量路由到仓库服务的反向代理。

## 配置机器

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| 选项 | 范围 | 描述 |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | 机器 | 公网 IPv4 地址 |
| `--public-ipv6 <ip>` | 机器 | 公网 IPv6 地址 |
| `--base-domain <domain>` | 机器 | 应用的基础域名 |
| `--cert-email <email>` | 配置 | Let's Encrypt 为证书收到的地址。它不发送到期通知 |
| `--cf-dns-token <token>` | 配置 | 用于证书验证的 Cloudflare DNS API 令牌 |
| `--tcp-ports <ports>` | 机器 | 要转发的额外 TCP 端口，以逗号分隔（`25,143,993`） |
| `--udp-ports <ports>` | 机器 | 要转发的额外 UDP 端口（`53`） |

机器范围的选项只适用于一台机器。配置范围的选项（`--cert-email`、`--cf-dns-token`）设置一次，由配置中的每台机器共用。只有已配置的地址族才有代理入口点。

查看结果：

```bash
rdc machine infra show server-1
```

## 推送配置

```bash
rdc machine infra push server-1
```

推送会部署匹配的 Rediacc 代理，配置反向代理及其服务，并在设置了 DNS 令牌时，为机器在 Cloudflare 中创建 DNS 记录（`server-1.example.com` 和 `*.server-1.example.com`）。缺失的记录会被创建，变化的地址会被更新，正确的记录则保持不动。没有令牌时，DNS 会被跳过并给出警告。

每个仓库的通配符记录由 `rdc repo up` 创建。

## 检查结果

1. 运行 `rdc machine infra show server-1` 确认已保存的设置。
2. 部署一个服务带有 `rediacc.service_port` 标签的仓库。
3. 打开 `rdc repo up` 在部署结束时打印的 URL。

新路由会在部署后几秒内生效。

## 在机器之间共享证书

证书缓存在配置中。`rdc machine infra tls push <machine>` 会把缓存复制到某台机器，`tls pull` 从它下载，`tls status` 列出已缓存的清单。证书流程请参见[网络](/zh/docs/networking)。

## 相关内容

- [网络](/zh/docs/networking)，了解标签、路由和 DNS 记录
- [机器设置](/zh/docs/setup)，了解基础设置
- [云置备](/zh/docs/setup-cloud-provisioning)，它可以自动配置基础设施
