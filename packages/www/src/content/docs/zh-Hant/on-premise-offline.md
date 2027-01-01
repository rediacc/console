---
title: "地端部署的離線安裝與 CLI"
description: "在實體隔離的機器上安裝伺服器，並從地端伺服器安裝與更新 CLI。"
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5.2
language: zh-Hant
sourceHash: "80255c0fef27d0d8"
---

# 地端部署的離線安裝與 CLI

實體隔離的機器使用在別處建置、經簽署的套件組合進行安裝。伺服器運作後，可以從它安裝 CLI，並讓 CLI 從它更新。標準安裝方式請參閱[地端部署安裝](/zh-Hant/docs/on-premise)。

## 在實體隔離的機器上安裝

1. 在可連網的機器上建置套件組合：

   ```bash
   rdc server bundle --out ./bundle --arch amd64 --with-cli linux-x64,mac-arm64
   ```

   指令會印出簽署者指紋。請透過套件組合以外的途徑將它帶到隔離端。

2. 將套件組合移到能連到該機器的工作站，開始安裝：

   ```bash
   rdc server install server-1 --domain accounts.example.com --offline \
     --bundle ./bundle --signer <fingerprint> \
     --tls byo --tls-cert host.crt --tls-key host.key --no-dns-wait
   ```

   安裝程序會驗證套件組合，不呼叫任何上游服務，並停在授權步驟。它會寫出一個憑證請求檔案。離線時只有 `--tls byo` 可用。

3. 在已連網並登入的機器上核發憑證：

   ```bash
   rdc server cert mint --request <request-file> --out cert.json
   ```

4. 加上 `--cert cert.json`，重新執行步驟 2 的安裝。

升級方式相同，使用 `rdc server upgrade <domain> --bundle <dir> --signer <fingerprint>`。

## 從伺服器安裝 CLI

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com bash
```

指令稿會從伺服器下載 CLI、讀取伺服器的更新通道，並寫入指向該伺服器的預設設定檔。之後 `rdc update` 會向該伺服器檢查更新，不需要任何通道變數。

沒有網際網路連線時，請一併設定發行版本位置，讓更新來自伺服器而非公開 CDN：

```bash
curl -fsSL https://accounts.example.com/install.sh | \
  REDIACC_SERVER_URL=https://accounts.example.com \
  REDIACC_RELEASES_URL=https://accounts.example.com/releases bash
```

## 使用多台伺服器

具名設定檔可區隔不同環境。每個設定檔儲存自己的帳戶伺服器 URL 與 API 權杖，因此切換設定檔就會切換整個使用情境。

```bash
rdc config init myserver --server https://accounts.example.com
rdc --config myserver auth login
rdc --config myserver machine status prod-1
```

## 變數

| 變數 | 由誰使用 | 用途 |
|---|---|---|
| `REDIACC_SERVER_URL` | 安裝指令稿 | 帳戶伺服器 URL |
| `REDIACC_RELEASES_URL` | 安裝指令稿、更新程式 | 發行版本端點。預設值：`https://releases.rediacc.com` |
| `REDIACC_CHANNEL` | 安裝指令稿 | 覆寫從伺服器偵測到的更新通道 |
| `REDIACC_ACCOUNT_SERVER` | CLI | 覆寫所有指令使用的帳戶伺服器 |
| `REDIACC_UPDATE_CHANNEL` | CLI | 覆寫 `rdc update` 使用的通道 |

CLI 會從伺服器本身取得伺服器的加密公開金鑰、支援的最低 CLI 版本與更新通道，因此只需要伺服器 URL。

## 相關內容

- [地端部署安裝](/zh-Hant/docs/on-premise)
- [地端部署授權](/zh-Hant/docs/on-premise-licensing)
- [發行通道](/zh-Hant/docs/release-channels)
