---
title: "地端部署安裝"
description: "用一個指令在營運者掌控的機器上安裝 Rediacc 帳戶伺服器，並保持更新。"
category: "Guides"
tags:
  - account
  - operations
subcategory: setup
order: 5
language: zh-Hant
sourceHash: "1dd0a3795414c4d9"
---

# 地端部署安裝

Rediacc 可以在客戶掌控的基礎架構上執行帳戶伺服器、入口網站與 CLI 發行服務。`rdc server install` 在可透過 SSH 連線的機器上處理全部工作：機器檢查、Rediacc 代理程式建置、DNS、TLS、金鑰產生、授權、啟動與擁有者帳戶。您需要一個已註冊的帳戶（`rdc auth login`）。之後伺服器會在方案限制內自行管理授權。

每個值都有對應的旗標。在終端機上執行時，缺少的值會詢問您。加上 `--yes` 時不詢問任何問題，缺少值就拒絕執行。每個步驟都會記錄下來，因此重新執行時會略過已完成的部分。

## 安裝

機器必須已經存在：資料中心裡的伺服器或區域網路上的裝置。雲端 VM 請先用 `rdc machine provision` 建立。

1. 安裝到已設定的機器，或依位址註冊新機器：

   ```bash
   rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes
   rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com
   ```

   `--port` 與 `--name` 設定 SSH 連接埠與註冊的機器名稱。

2. 建立安裝程序印出的 DNS 紀錄。它會列出伺服器網域及其備份儲存區網域（`--store-domain`）的 A 與 AAAA 紀錄，並等到兩者都能解析為止。它不會寫入任何 DNS 區域。`--no-dns-wait` 會印出紀錄後直接繼續，適用於區域網路名稱。

3. 用 `--tls` 選擇 TLS 方式：

   | 方式 | 需要 |
   |---|---|
   | `letsencrypt` | 網際網路可連到 443 連接埠。Let's Encrypt 會收到 `--cert-email` 中的地址，但不會寄送到期通知。 |
   | `cloudflare` | `--cf-token`，用於 DNS-01 驗證 |
   | `byo` | `--tls-cert` 與 `--tls-key`，提供涵蓋兩個網域的 PEM 憑證。`--tls-ca` 指定健康檢查使用的 CA。 |

4. 儲存復原套件組合。在終端機上，安裝結束時會印出一次：簽署金鑰與物件儲存認證資訊。它絕不寫入紀錄，也絕不包含在 `--output json` 中。您隨時可以重新寫出：

   ```bash
   rdc server backup accounts.example.com --out recovery.env
   ```

   `--out` 以僅限擁有者存取的權限寫入檔案。不加此旗標時，套件組合輸出到 stdout。`--bws-project <id>` 另外把金鑰複製到 Bitwarden Secrets Manager 專案。不加此旗標時，金鑰只會透過復原套件組合離開機器。

伺服器映像檔預設為 `ghcr.io/rediacc/server:latest`。`--image` 選擇其他參照，`--image-file` 傳送 `docker save` 產生的 tar 檔，`--local-image` 則從本機 Docker 儲存 `--image` 指定的映像檔後傳送。後兩種方式讓機器不必存取登錄庫。

## 檢查狀態

```bash
rdc server status accounts.example.com
```

狀態會顯示健康狀態、方案等級、憑證與映像檔。當此裝置沒有該網域的安裝紀錄時，用 `--machine` 與 `--repo` 指定目標。

## 通行密鑰與設定檔儲存空間


[設定檔儲存空間](/zh-Hant/docs/config-storage)需要通行密鑰，而瀏覽器會把通行密鑰綁定到入口網站的網域。伺服器從它的公開位址取得這兩個值，因此使用 `--domain` 安裝時不需額外設定。伺服器 `secrets.env` 中的兩個變數可以覆寫它們：

| 變數 | 值 |
|---|---|
| `WEBAUTHN_ORIGIN` | 使用者開啟入口網站所用的位址，例如 `https://accounts.example.com` |
| `WEBAUTHN_RP_ID` | 通行密鑰綁定的網域：該位址的主機或其父網域 |

覆寫值若無法運作，伺服器不會啟動，紀錄中會指出需要更正的值。使用 IP 位址或純 HTTP 時，瀏覽器不提供通行密鑰；伺服器會在沒有設定檔儲存空間的情況下執行，並在紀錄中說明原因。

日後變更網域會使現有的通行密鑰無法使用。成員須用復原套件重新登入設定檔儲存空間，並新增通行密鑰。

## 更新

| 元件 | 指令 |
|---|---|
| CLI | `rdc update` |
| 機器上的 Rediacc 代理程式 | `rdc machine setup <machine>` |
| 伺服器映像檔與範本 | `rdc server upgrade <domain>` |

`rdc server upgrade` 會先分叉儲存庫作為回復點，放入新映像檔，在內建範本較新時重新套用範本，然後重新啟動。它與安裝指令一樣接受 `--image`、`--image-file` 與 `--local-image`。

## 遠端 MCP 端點


伺服器也在 `/mcp` 下提供[遠端 MCP 端點](/zh-Hant/docs/ai-agents-mcp-remote)，因此代理程式連線到伺服器自身網域上的 `/mcp/g/<grantId>`，而不是 `mcp.<region>.rediacc.cloud` 位址。這裡執行的處理常式與雲端相同，使用伺服器自己的資料庫，限制也相同：每個代理程式授權每分鐘 60 次呼叫、同時進行中 5 次呼叫。

工具呼叫在組織掌控的常駐程式上執行，以 `rdc serve --mode daemon` 啟動，並將 `REDIACC_TOKEN` 設為具有 `proxy:exec` 與 `audit:write` 權限範圍、由擁有者或管理員建立的權杖（請參閱 [Proxy 與執行器](/zh-Hant/docs/proxy-and-executor)）。伺服器透過它的 `EXECUTOR_URL` 設定連到常駐程式；若一套安裝服務多個組織，則透過儲存在組織上的執行器 URL。URL 必須是 HTTPS，僅回送位址可使用 HTTP；儲存的 CA 憑證用來固定信任該常駐程式的憑證。沒有可用常駐程式的組織會收到 `EXECUTOR_NOT_MAPPED` 或 `EXECUTOR_ENDPOINT_REFUSED`，而不是改用其他組織的常駐程式。指令所需的授權會以呼叫者本人的名義核發。

與雲端的差異：

- 路徑中沒有 Cloudflare。雲端以 Worker 機密保存的內容，在這裡是伺服器主機上的環境變數或設定，因此該主機的存取權取代了 Worker 機密的防護邊界。
- 兩把請求簽署金鑰在每個處理程序中各自隨機產生。重新啟動時正在進行中的登入或確認會要求重做。
- 透過中繼資料文件註冊的 OAuth 用戶端需要伺服器去擷取該文件，因此無法連網的主機不能註冊它們。代理程式的 bearer 權杖仍可使用。

## 相關內容

- [地端部署授權](/zh-Hant/docs/on-premise-licensing)：委派憑證與續期
- [地端部署的離線安裝與 CLI](/zh-Hant/docs/on-premise-offline)：實體隔離安裝與從伺服器取得 CLI
- [授權鏈與委派](/zh-Hant/docs/license-chain)
- [發行通道](/zh-Hant/docs/release-channels)
