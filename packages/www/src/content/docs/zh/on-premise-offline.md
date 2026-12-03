---
title: "本地部署离线与 CLI"
description: "在离线隔离的机器上安装服务器，并从本地部署服务器安装和更新 CLI。"
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: zh
sourceHash: "80255c0fef27d0d8"
sourceCommit: "65580c4d862ae6ceaadab5ea909951044d4c90b1"
---

# 本地部署离线与 CLI

离线隔离的机器通过在别处构建的签名包进行安装。服务器运行之后，可以从它安装 CLI，并让 CLI 从它更新。标准安装请参见[本地部署安装](/zh/docs/on-premise)。

## 在离线隔离的机器上安装

1. 在可以访问互联网的机器上构建安装包：

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   该命令会打印一个签名者指纹。请通过安装包之外的途径把它带到离线隔离的一侧。

2. 把安装包转移到能够访问该机器的工作站，然后开始安装：

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   安装会验证安装包，不会调用任何上游服务，并在许可步骤停止。它会写出一个证书请求文件。离线时只有 `--tls byo` 可用。

3. 在已联网并已登录的机器上，签发证书：

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. 带上 `--cert cert.json`，重新运行第 2 步的安装。

升级的方式相同，使用 `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`。

## 从服务器安装 CLI

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

该脚本从服务器下载 CLI，从服务器读取更新渠道，并写入一份指向它的默认配置。之后 `rdc update` 会检查该服务器。不需要渠道变量。

没有互联网访问时，还要设置发布位置，使更新来自服务器而不是公共 CDN：

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## 使用多个服务器

命名配置可以把各个环境分开。每个配置保存自己的账户服务器 URL 和 API 令牌，所以切换配置就切换了整个上下文。

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## 变量

| 变量 | 使用者 | 用途 |
|---|---|---|
| `REDIACC_SERVER_URL` | 安装脚本 | 账户服务器 URL |
| `REDIACC_RELEASES_URL` | 安装脚本、更新程序 | 发布端点。默认：`https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | 安装脚本 | 覆盖从服务器检测到的更新渠道 |
| `REDIACC_ACCOUNT_SERVER` | CLI | 为所有命令覆盖账户服务器 |
| `REDIACC_UPDATE_CHANNEL` | CLI | 覆盖 `rdc update` 的渠道 |

CLI 会从服务器本身获知服务器的加密公钥、支持的最低 CLI 版本和更新渠道，所以只需要服务器 URL。

## 相关内容

- [本地部署安装](/zh/docs/on-premise)
- [本地部署许可](/zh/docs/on-premise-licensing)
- [发布渠道](/zh/docs/release-channels)
