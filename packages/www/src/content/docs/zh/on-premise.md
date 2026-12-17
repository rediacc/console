---
title: "本地部署安装"
description: "用一条命令在运营者控制的机器上安装 Rediacc 账户服务器，并保持其更新。"
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: zh
sourceHash: "9b1472ff7a0bea8e"
sourceCommit: "4ec99fab25c63723dfcdc4bb6dde189ef5bf8a1b"
---

# 本地部署安装

Rediacc 可以把账户服务器、Web 门户和 CLI 分发运行在客户控制的基础设施上。`rdc server install` 会在一台可通过 SSH 访问的机器上完成全部工作：机器检查、Rediacc 代理设置、DNS、TLS、密钥生成、许可、启动以及所有者账户。需要已注册的账户（`rdc auth login`）。之后服务器会在套餐限额之内自行管理其许可证。

每个值都有对应的参数。在终端上，缺少的值会被询问。带 `--yes` 时不会询问任何内容，缺少值会被拒绝。每一步都会被记录，所以重新运行会跳过已经完成的部分。

## 安装

机器必须已经存在：可以是数据中心里的服务器，也可以是局域网上的设备。云虚拟机需要先用 `rdc machine provision` 创建。

1. 安装到已配置的机器上，或用地址注册一台新机器：

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` 和 `--name` 设置 SSH 端口和注册的机器名称。

2. 创建安装过程中打印的 DNS 记录。它会列出服务器域名及其备份存储域名（`--store-domain`）的 A 和 AAAA 记录，并等待两者都能解析。不会向任何区域写入记录。`--no-dns-wait` 会打印它们并继续，适用于局域网名称。

3. 用 `--tls` 选择 TLS 方式：

   | 方式 | 需要 |
   |---|---|
   | `letsencrypt` | 80 和 443 端口可从互联网访问。`--cert-email` 接收到期通知。 |
   | `cloudflare` | `--cf-token`，用于 DNS-01 验证 |
   | `byo` | `--tls-cert` 和 `--tls-key`，提供涵盖两个域名的 PEM 证书。`--tls-ca` 指定健康检查使用的 CA。 |

4. 保存恢复包。在终端上，安装结束时会打印一次：签名密钥和对象存储凭证。它从不被记录到日志，也不会出现在 `--output json` 中。可随时重新写出：

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` 会以仅所有者可访问的权限写入文件。不带它时，恢复包会输出到标准输出。`--bws-project <id>` 还会把密钥复制到 Bitwarden Secrets Manager 项目。不带它时，密钥只会通过恢复包离开机器。

服务器镜像默认为 `ghcr.io/rediacc/server:latest`。`--image` 选择其他引用，`--image-file` 传送一个 `docker save` 的 tar 包，`--local-image` 会从本地 Docker 保存 `--image` 并传送。后两者可避免机器访问镜像仓库。

## 检查状态

```bash
rdc server status accounts.example.com
```

状态会显示健康、层级、证书和镜像。当设备上没有该域名的安装记录时，用 `--machine` 和 `--repo` 指定目标。

## 更新

| 组件 | 命令 |
|---|---|
| CLI | `rdc update` |
| 机器上的 Rediacc 代理 | `rdc machine setup <machine>` |
| 服务器镜像和模板 | `rdc server upgrade <domain>` |

`rdc server upgrade` 会把仓库分叉为回滚点，放入新的镜像，在内置模板更新时重新应用模板，然后重启。它和安装一样接受 `--image`、`--image-file` 和 `--local-image`。

## 远程 MCP 端点

服务器还在 `/mcp` 下托管[远程 MCP 端点](/zh/docs/ai-agents-mcp-remote)，因此智能体连接的是服务器自有域名下的 `/mcp/g/<grantId>`，而不是 `mcp.<region>.rediacc.cloud` 地址。这里运行的处理程序与云端相同，使用服务器自己的数据库，限额也相同：每个授权每分钟 60 次调用，同时最多 5 个调用。

工具调用在组织自己控制的守护进程上执行。该守护进程用 `rdc serve --mode daemon` 启动，并把 `REDIACC_TOKEN` 设为带有 `proxy:exec` 范围的令牌（参见[代理与执行器](/zh/docs/proxy-and-executor)）。服务器通过 `EXECUTOR_URL` 设置访问它；一次安装服务多个组织时，则通过组织上保存的执行器 URL 访问。该 URL 必须是 HTTPS，或者仅限指向回环地址的 HTTP，并且保存的 CA 证书会固定守护进程的证书。没有可用守护进程的组织会收到 `EXECUTOR_NOT_MAPPED` 或 `EXECUTOR_ENDPOINT_REFUSED`，绝不会连到其他组织的守护进程。

与云端的差异：

- 链路中没有 Cloudflare。云端作为 Worker 密钥保存的机密，在这里是服务器主机上的环境变量或配置，因此对该主机的访问权限取代了 Worker 密钥这道边界。
- 两个请求签名密钥在每个进程中随机生成。重启期间正在进行的登录或确认会被重新要求。
- 通过元数据文档注册的 OAuth 客户端需要服务器去获取该文档，因此无法联网的主机不能注册它们。智能体的 Bearer 令牌仍然可用。

## 相关内容

- [本地部署许可](/zh/docs/on-premise-licensing)：委托证书与续期
- [本地部署离线与 CLI](/zh/docs/on-premise-offline)：离线隔离环境的安装，以及从服务器获取 CLI
- [许可链与委托](/zh/docs/license-chain)
- [发布渠道](/zh/docs/release-channels)
