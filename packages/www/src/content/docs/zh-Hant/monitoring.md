---
title: "監控"
description: "從 CLI 檢查機器健康狀態、儲存庫健康狀態、容器、服務與儲存空間，並執行診斷。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9
language: zh-Hant
sourceHash: "3f198cf606092ff9"
---

# 監控

CLI 會回報機器、其儲存庫、容器與服務以及本機環境的健康狀態。每項檢查都是唯讀的並傳回結束代碼，因此同一組指令可以手動執行，也可以用在 CI 中。

## 機器健康狀態

```bash
rdc machine health server-1
```

報告涵蓋系統資源、容器、systemd 服務、磁碟健康狀態、儲存庫掛載與用量、備份、授權、過舊的 Rediacc 代理程式處理程序、儲存庫健康狀態與代理伺服器憑證。每一項發現都有代碼、嚴重程度（`info`、`warning`、`error` 或 `critical`）、對象與詳情。有安全修復方式的發現另附 `fix`。

| 結束代碼 | 意義 |
|---|---|
| `0` | 沒有發現 |
| `1` | 警告 |
| `2` | 錯誤 |
| `3` | 嚴重：磁碟出現故障，或容器或服務陷入重新啟動迴圈 |

加上 `--output json` 可取得完整報告，包含 `findings`，以及每個儲存庫一筆 `repo_health` 項目。

距到期不到 21 天的憑證會引發 `cert.expiry.near`（警告；不到 7 天時為錯誤）。代理伺服器會提前 30 天續期，因此出現警示表示續期已經連續失敗好幾天。`acme.challenge.cname-shared` 標示出會讓續期互相衝突的 DNS 紀錄。兩者都可透過[修復](/zh-Hant/docs/monitoring-repair)解決。

## 儲存庫健康狀態

Rediaccfile 可以定義 `health()` 函式：結束代碼 `0` 代表正常，`1` 為警告，`2` 為錯誤（[服務](/zh-Hant/docs/services)）。

```bash
rdc repo health my-app@server-1
```

沒有 `health()` 檢查的儲存庫會印出 **no check** 並以 `0` 結束；它絕不會被回報為健康。逾時、遭終止或無法連到機器的檢查視為錯誤。`rdc machine health` 會執行每個已掛載儲存庫的檢查，並把最差的等級併入自己的結束代碼。

## 容器、服務與儲存庫

`rdc machine status` 每種檢視各有一個旗標。每種檢視都接受 `--output json`。

| 指令 | 顯示內容 |
|---|---|
| `rdc machine status server-1` | 主機、記憶體、磁碟、資料儲存區與各儲存庫總覽 |
| `rdc machine status server-1 --containers` | 容器狀態、健康狀態、CPU、記憶體與所屬儲存庫 |
| `rdc machine status server-1 --services` | systemd 單元、狀態與重新啟動次數 |
| `rdc machine status server-1 --repositories` | 大小、掛載狀態、Docker 常駐程式、容器與磁碟用量 |

`--health-check` 加入主動的容器檢查。`--stability-check` 標示失敗的單元，以及重新啟動超過 3 次的單元。`--search <text>` 依名稱或掛載路徑篩選儲存庫。

## 儲存空間健康狀態

`rdc machine status server-1 --storage-health` 回報每個儲存庫的配額、配置量、獨有與共用資料及可回收空間，外加儲存池摘要。請參閱[儲存空間健康狀態與檔案系統檢查](/zh-Hant/docs/monitoring-storage)。

## 修復

`rdc machine repair` 套用健康檢查發現項目的安全修復，然後重新檢查。修復類別、維護時段、儲存庫修復與 ACME 錨點的說明請見[修復](/zh-Hant/docs/monitoring-repair)。

## 診斷

```bash
rdc doctor
```

`rdc doctor` 會檢查 CLI、Node.js、Rediacc 代理程式、Docker、使用中的設定檔、SSH 金鑰與本機虛擬機器支援。每項檢查回報 OK、Warning 或 Error，對應的結束代碼為 `0`、`1` 或 `2`。任何操作失敗時，請先執行它。

## 部署期間的服務就緒狀態

在 `repo up` 期間，Docker 回報健康的服務會立即視為就緒。其他 HTTP 服務會透過 TCP 探測，最多 15 秒。為啟動緩慢的服務加上 [Docker health check](https://docs.docker.com/reference/dockerfile/#healthcheck)，可以讓部署取得明確的就緒訊號。

## 相關內容

- [監控：修復](/zh-Hant/docs/monitoring-repair)
- [監控：儲存空間健康狀態與檔案系統檢查](/zh-Hant/docs/monitoring-storage)
- [疑難排解](/zh-Hant/docs/troubleshooting)
- [服務](/zh-Hant/docs/services)
- [SIEM 整合](/zh-Hant/docs/siem-integration)
