---
title: 連接埠、路由與憑證
description: Rediacc 開啟哪些連接埠、如何公開更多連接埠，以及 HTTPS 路由與憑證的限制。
category: Reference
tags:
  - storage
  - account
subcategory: platform
order: 99.1
language: zh-Hant
sourceHash: "773739ef8badfe13"
---

# 連接埠、路由與憑證

機器在以 `rdc machine infra set <machine> --public-ipv4 <ip>` 設定公開 IP 之前，不開啟任何連接埠。之後只開啟一小組固定的連接埠，其他連接埠在您要求開啟之前一律保持關閉。

## 預設開啟的連接埠

| 連接埠 | 通訊協定 | 用途 |
|---|---|---|
| 80 | TCP | HTTP，由 Traefik 處理 |
| 443 | TCP | HTTPS，由 Traefik 處理 |
| 10000-10010 | TCP | Rediacc 管理的 TCP 轉送範圍 |

連接埠 80 和 443 與原始 TCP 連接埠不同。反向代理伺服器會依明確的路由表檢查每個請求。對沒有設定任何服務之網域的請求會得到 404，永遠不會到達應用程式程式碼。

## 開啟其他連接埠

資料庫、快取、訊息代理、DNS 與郵件連接埠預設關閉。要公開某一個服務的連接埠，請在其 compose 檔案中加入標籤：

```yaml
labels:
  - "rediacc.tcp_ports=5432"
  - "rediacc.udp_ports=53"
```

要為機器上的每個服務開啟連接埠：

```bash
rdc machine infra set server-1 --tcp-ports 25,587,993
rdc machine infra push server-1
```

請避免將資料庫或快取連接埠對外公開。網頁服務使用自動的 HTTPS 路由，儲存服務則保持內部存取。

## HTTPS 路由與憑證

每個帶有 `rediacc.service_port` 標籤的服務會自動取得一條 HTTPS 路由。路由數量僅受儲存庫 61 個服務的上限限制。

萬用字元憑證在首次部署時，透過 Let's Encrypt 使用 DNS-01 驗證，按儲存庫核發。Let's Encrypt 允許每個註冊網域每週核發 50 張憑證。由於每個儲存庫取得一張萬用字元憑證，一週內在同一網域下建立 50 個以上的儲存庫就會達到上限。分叉沿用父儲存庫的憑證，不消耗任何配額。

## 相關內容

- [網路](/zh-Hant/docs/networking)
- [限制與配額](/zh-Hant/docs/limits)
