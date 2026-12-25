---
title: Proxy 與執行器
description: 瀏覽器與精簡用戶端的指令如何透過指令服務執行；在向該服務傳送任何內容之前，它會先證明自己的身分
category: Concepts
tags:
  - security
  - networking
subcategory: architecture
order: 4
language: zh-Hant
sourceHash: "72d84669efb947f6"
---

# Proxy 與執行器

預設情況下，`rdc` 在操作人員的機器上，使用其設定檔與 SSH 金鑰直接連到伺服器。Proxy 模式將此分成兩部分：精簡用戶端，以及執行工作的**指令服務**（執行器）。[網頁主控台](/zh-Hant/docs/web-console)的「執行」按鈕與 CLI 的 `--proxy` 旗標都是精簡用戶端，使用相同的協定。

## 指令意圖

精簡用戶端傳送指令的識別碼（它在 CLI 契約中的路徑，例如 `repo up`）及其參數。指令服務在同一份契約中解析指令，並透過自己的 SSH 連線執行。輸出以串流傳回用戶端。

指令服務是以 `rdc serve` 啟動為伺服器的 CLI，有兩種部署方式：

- **`--mode daemon`** 在組織控制的主機上執行，並像任何 CLI 一樣註冊（請參閱[註冊與同步](/zh-Hant/docs/config-storage-sync)）。SSH 絕不離開組織的網路，任何 Rediacc 系統都看不到機密。它需要將 `REDIACC_TOKEN` 設為帶有 `proxy:exec` 與 `audit:write` 權限範圍的帳戶權杖（由擁有者或管理員建立），並監聽 `127.0.0.1`，除非 `--host` 另有指定。除非提供 `--tls-cert` 與 `--tls-key`，否則拒絕非 loopback 位址；提供時常駐程式以 HTTPS 提供服務，因此 bearer 權杖絕不以明文通過網路。
- **`--mode container`** 在 Rediacc 於各區域代管的容器中執行，每個組織各有一個獨立的容器。它不儲存任何設定檔金鑰。它在運作期間，會在其工作記憶體中開啟設定檔的部分內容：[它開啟什麼、持續多久](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)。

## 代管工作階段

代管的指令服務絕不會收到組織金鑰。

1. **身分經過證明。** 服務簽署其工作階段提議，瀏覽器或 CLI 以內建於用戶端的金鑰檢查簽章。遭改寫的提議無法通過檢查，也不會向它傳送任何內容。
2. **工作階段綁定。** 為某個工作階段、組織與目標傳送的資料，無法在另一個中開啟。
3. **設定檔各部分的金鑰。** 用戶端為每個指令傳送指令本身、其核准，以及服務為該指令開啟之設定檔部分的金鑰。服務持有這些部分，直到指令結束。AI 聊天、排程執行與遠端 MCP 有[各自的規則](/zh-Hant/docs/security-model-console#what-the-hosted-command-service-opens-and-for-how-long)。
4. **輸出密封。** 輸出以加密形式傳回，因此帳戶伺服器與邊緣節點只傳遞密文。
5. **限制。** 工作階段在閒置 30 分鐘後、最長 8 小時後，以及瀏覽器中的設定檔鎖定時結束。

一個工作階段屬於一份存取授權與一個團隊。屬於兩個團隊的使用者會有兩個工作階段與兩個設定檔，一個團隊的設定檔絕不會提供給另一個。存取授權自最後一次使用起持續 30 分鐘。當執行器不再認得某個工作階段時（`EXECUTOR_SESSION_UNKNOWN`，例如重新啟動後），CLI 會開啟新的工作階段並重試指令一次。

危險指令附帶成員核准金鑰針對該指令本身簽署的核准，服務對每個核准只執行一次。排程例行工作與代理程式授權等無人值守工作，會收到為其核准的機器與儲存庫，以及設定檔的 SSH 金鑰、設定與狀態部分。

## 設定檔變更

將儲存庫新增到設定檔的指令（例如 `repo create` 或 `repo fork`）會在動到機器之前，先將變更儲存到設定檔儲存區。`repo delete` 則先在機器上作業，之後才變更設定檔。如果該變更無法儲存，項目會保留，再執行一次不帶 `--proxy` 的 `rdc repo delete` 即可處理完成。代管服務不持有任何可以儲存設定檔的金鑰。它傳回變更，由瀏覽器或 `rdc` 在成員團隊可變更的範圍內檢查並儲存。來自其他裝置的並行變更會合併後重試。透過遠端 MCP 所做的變更會以密封形式等待，直到有人在瀏覽器中核准。當新的儲存庫無法儲存時，指令會在任何機器作業之前停止，並回報 `CONFIG_WRITE_UNAVAILABLE` 或 `CONFIG_WRITE_FAILED`，因此不會出現沒有設定檔項目的磁碟區或分叉。逾時或串流中斷絕不會移除工作可能仍在執行中的儲存庫項目。當稽核事件無法送達時，會變更資料的指令也會以 `AUDIT_UNAVAILABLE` 失敗。

## 哪些指令可以透過 Proxy 執行

契約中的每個指令都帶有 `proxyCapable` 旗標，不論用戶端送來什麼，指令服務都會依此旗標強制把關。

| 指令種類 | 可透過 Proxy |
|---|:---:|
| 機器層、非互動式（部署、備份、狀態、紀錄） | 是 |
| 設定層，在契約中標記為可遠端使用（例如 `config show`、`config set`、`machine add`） | 是 |
| 設定層，未標記（例如 `config edit`；網頁主控台將這些指令送到自己的設定檔編輯器） | 否 |
| 互動式（終端機、VS Code 工作階段） | 否，沒有 TTY |
| `rdc repo sync` 等用戶端傳輸 | 否，執行器無法存取用戶端的檔案 |

網頁主控台讀取同一旗標，決定指令是否顯示「執行」按鈕。

## 已知機器與存取

指令服務拒絕沒有已記錄主機身分的機器（`SSH_HOST_KEY_UNPINNED`）。請用 `rdc machine scan-keys <machine>` 記錄一次，或在網頁主控台確認指紋。機器通行憑證、來源位址限制及其錯誤請參閱[執行器存取與機器通行憑證](/zh-Hant/docs/proxy-and-executor-access)。

## 工作

每個機器層指令都以機器上的工作執行，因此連線中斷絕不會讓工作停止。短工作在同一個請求中傳回結果，較長的工作傳回工作 ID，供輪詢或等待。請參閱[工作、票證與輪詢](/zh-Hant/docs/proxy-and-executor-jobs)。

## 相關內容

- [網頁主控台](/zh-Hant/docs/web-console)
- [設定檔儲存空間](/zh-Hant/docs/config-storage)
- [安全模型](/zh-Hant/docs/security-model)
