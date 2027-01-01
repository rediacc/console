---
title: "公開流量設定"
description: "為機器設定基礎網域、公開位址與 TLS 聯絡人，然後推送代理伺服器設定。"
category: "Guides"
tags:
  - getting-started
  - networking
subcategory: setup
order: 3.2
language: zh-Hant
sourceHash: "3458c86c13ab5afb"
---

# 公開流量設定

要在網際網路上提供儲存庫服務的機器，需要基礎網域、公開位址與 TLS 聯絡人。這些基礎架構設定儲存在設定檔中，一次推送即可部署反向代理伺服器，將流量導向儲存庫服務。

## 設定機器

```bash
printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 \
  --public-ipv4 203.0.113.50 \
  --base-domain example.com \
  --cert-email <your-email-address> \
  --cf-dns-token -
```

| 選項 | 範圍 | 說明 |
|--------|-------|-------------|
| `--public-ipv4 <ip>` | 機器 | 公開 IPv4 位址 |
| `--public-ipv6 <ip>` | 機器 | 公開 IPv6 位址 |
| `--base-domain <domain>` | 機器 | 應用程式的基礎網域 |
| `--cert-email <email>` | 設定檔 | Let's Encrypt 為憑證收到的地址。它不會寄送到期通知 |
| `--cf-dns-token <token>` | 設定檔 | 用於憑證驗證的 Cloudflare DNS API 權杖 |
| `--tcp-ports <ports>` | 機器 | 額外轉送的 TCP 連接埠，以逗號分隔（`25,143,993`） |
| `--udp-ports <ports>` | 機器 | 額外轉送的 UDP 連接埠（`53`） |

機器範圍的選項只套用於一台機器。設定檔範圍的選項（`--cert-email`、`--cf-dns-token`）設定一次，由設定檔中的所有機器共用。代理伺服器的進入點只會為已設定的位址類型建立。

檢視結果：

```bash
rdc machine infra show server-1
```

## 推送設定

```bash
rdc machine infra push server-1
```

推送會部署相符的 Rediacc 代理程式、設定反向代理伺服器及其服務，並在已設定 DNS 權杖時，為機器建立 Cloudflare DNS 紀錄（`server-1.example.com` 與 `*.server-1.example.com`）。系統會建立缺少的紀錄、更新已變更的位址，正確的紀錄則保持不動。沒有權杖時，會略過 DNS 並顯示警告。

各儲存庫的萬用字元紀錄由 `rdc repo up` 建立。

## 檢查結果

1. 執行 `rdc machine infra show server-1`，確認已儲存的設定。
2. 部署一個服務帶有 `rediacc.service_port` 標籤的儲存庫。
3. 開啟 `rdc repo up` 在部署結束時印出的 URL。

新路由會在部署後數秒生效。

## 在機器之間共用憑證

憑證快取在設定檔中。`rdc machine infra tls push <machine>` 將快取複製到機器，`tls pull` 從機器下載，`tls status` 列出快取的清單。憑證流程請參閱[網路](/zh-Hant/docs/networking)。

## 相關內容

- [網路](/zh-Hant/docs/networking)：標籤、路由與 DNS 紀錄
- [機器建置](/zh-Hant/docs/setup)：基本建置
- [雲端佈建](/zh-Hant/docs/setup-cloud-provisioning)：可自動設定基礎架構
