---
title: "TLS 憑證"
description: "自動取得 Let's Encrypt 憑證、萬用字元涵蓋範圍、將憑證匯出到儲存庫，以及同步用戶端快取。"
category: "Guides"
tags:
  - networking
  - security
subcategory: workloads
order: 6.2
language: zh-Hant
sourceHash: "df7f4003a063739f"
sourceCommit: "1d8a28a9cb2e8251a4cc8cbcebdc5078eea77428"
---

# TLS 憑證

憑證透過 Let's Encrypt 自動核發。有 Cloudflare 權杖時，核發的是萬用字元憑證，使用 DNS-01 驗證。沒有權杖時，每個網址都取得自己的憑證。認證資訊在每個設定檔中設定一次，所有機器共用。憑證在到期前約 30 天於機器上自動續期，不需任何操作。

## 設定憑證核發

1. 建立 Cloudflare API 權杖，並授予該權杖對要保護網域的 `Zone:Zone:Read` 和 `Zone:DNS:Edit` 權限。
2. 儲存權杖並推送設定：

   ```bash
   printf '%s' "$CF_DNS_TOKEN" | rdc machine infra set server-1 --cert-email <your-email-address> --cf-dns-token -
   rdc machine infra push server-1
   ```

沒有權杖時，只要 Let's Encrypt 能連到該機器的 443 連接埠，指向該機器的每個網址都能使用 HTTPS。萬用字元憑證無法核發，因此每個新網址都要申請自己的憑證，分叉則為每個網頁服務各申請一張。Let's Encrypt 允許[每個網域每週 50 張](/zh-Hant/docs/limits-networking#https-routes-and-certificates)。

## 各類路由取得的憑證

有權杖時：

- **自動路由**使用每個儲存庫的萬用字元憑證 `*.marketing.server-1.example.com`，在首次 `rdc repo up` 時申請。
- **分叉**沿用父儲存庫的萬用字元憑證，絕不會觸發新的申請。
- **自訂網域路由**（`rediacc.domain`）使用基礎網域的萬用字元憑證 `*.example.com`。它們在機器之下的第二個網址使用 `*.server-1.example.com`。
- **設有 `tls.certresolver=letsencrypt` 的路由**會依路由的主機名稱加入萬用字元名稱。基礎網域以外的主機名稱會取得只用於該名稱的憑證。

## 在容器中使用憑證

需要自行讀取憑證檔案的服務（例如郵件伺服器），在其有路由的容器上加標籤 `rediacc.cert_export=true` 即可啟用。機器接著會把該儲存庫 Traefik 規則中所列主機的憑證寫入儲存庫掛載點：

```
<repo mount>/data/tls/<domain>/cert.pem
<repo mount>/data/tls/<domain>/key.pem
```

只會匯出儲存庫自己的主機，因此任何儲存庫都拿不到別的儲存庫的憑證。檔案每隔幾分鐘以及路由變更時更新。請在 compose 檔案中以唯讀方式掛載該目錄。位於子目錄（例如 `mail/`）的 compose 檔案透過上層目錄存取：

```yaml
volumes:
  - ../data/tls/mail.example.com/:/etc/dms/tls-acme/:ro
```

如果 `data/tls/<domain>/` 一直是空的，請檢查三件事：

1. 有路由的容器帶有 `rediacc.cert_export=true`。
2. 該網域出現在它的某條 Traefik `Host` 或 `HostSNI` 規則中，且已核發憑證。
3. 匯出功能已安裝。`rdc machine infra push <machine>` 會將它與代理伺服器一併安裝；如有疑問，請再執行一次。

## 用戶端憑證快取

CLI 會以基礎網域為索引，在設定檔中保留已核發憑證的壓縮副本。這讓多台機器可以共用憑證，也可作為離線清冊。

| 操作 | 指令 |
|---|---|
| 從機器拉取 | `rdc machine infra tls pull <machine>` |
| 推送到機器 | `rdc machine infra tls push <machine>` |
| 檢查狀態時拉取 | `rdc machine status <machine> --sync-certs` |
| 顯示快取 | `rdc machine infra tls status` |
| 移除過時項目 | `rdc config prune --certs-only` |

當該基礎網域的快取副本超過 6 小時，`rdc repo up` 會自動拉取。`rdc machine infra push` 會把快取送到機器，到期日較晚的憑證優先。每次拉取都會清理過時的自動路由項目，以及過期超過 7 天的憑證。

## 相關內容

- [網路](/zh-Hant/docs/networking)
- [路由標籤](/zh-Hant/docs/networking-labels)
- [DNS 與連接埠](/zh-Hant/docs/networking-dns-ports)
- [機器建置](/zh-Hant/docs/setup#infrastructure-configuration)
