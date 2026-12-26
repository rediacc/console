---
title: "監控：修復"
description: "對機器與儲存庫的健康狀況發現套用安全修正、設定維護時段，並修正 ACME 挑戰衝突。"
category: "Guides"
tags:
  - operations
subcategory: operations
order: 9.1
language: zh-Hant
sourceHash: "c839e2225723c3cc"
---

# 監控：修復

`rdc machine health` 只回報。`rdc machine repair` 會處理有安全修正方式的發現，然後重新檢查機器。每個修正會先確認該發現仍然存在，因此第二次執行會回報沒有需要處理的項目。

## 執行修復

```bash
rdc machine repair server-1 --dry-run
rdc machine repair server-1
rdc machine repair server-1 --code cert.expiry.near
```

1. 加上 `--dry-run` 執行，列出將會執行的內容。
2. 不加該旗標執行，套用預設允許的修正。
3. 閱讀最後的重新檢查結果。沒有遺留項目時結束代碼為 `0`，仍有警告或僅限操作人員的項目時為 `1`，仍有錯誤或嚴重發現或某項修正失敗時為 `2`。修復絕不以 `3` 結束。

每個動作都會以 `rediacc-repair` 標籤寫入機器的系統紀錄，並列在 `--output json` 的 `actions` 陣列中。

## 修正類別

| 類別 | 行為 |
|---|---|
| `auto-safe` | 預設執行 |
| `auto-with-backup` | 只在加上 `--with-backup` 且快照成功後執行；快照失敗會取消修正 |
| `operator-only` | 絕不執行。指令會顯示需要手動執行的內容 |

任何會刪除具名資料或花費金錢的操作都屬於 `operator-only`。

| 發現 | 修正 |
|---|---|
| `datastore.usage.high`、`repo.disk.high` | 先 trim，再清理已停止的容器、懸置的磁碟區與未使用的映像檔 |
| `container.unhealthy`、`container.restart-loop` | 重新啟動容器 |
| 某個 Rediacc 服務仍在執行已被取代的版本（代碼以 `.binary.replaced` 結尾） | 重新啟動受影響的儲存庫服務（僅限維護時段） |
| `cert.expiry.near` | 重新啟動代理伺服器，讓它重試續期 |
| `acme.challenge.cname-shared` | 新增 ACME 錨點紀錄（見下文） |
| `repo.health.warning`、`repo.health.error` | 執行儲存庫的 `repair()` |
| `repo.unmounted`、`service.failed`、`service.restart-loop`、`backup.*`、`license.*` | 顯示為需要執行的指令 |

沒有修正方式的發現（例如 SMART 故障、溫度、記憶體與備份驗證失敗）只會回報。清理作業絕不動到 hub 使用者的家目錄。

## 維護時段

部分修正只在機器的維護時段內執行，時段以 UTC 的 `HH:MM-HH:MM` 表示（可跨越午夜）。沒有設定時段的機器絕不會自行執行這些修正。

```bash
rdc machine repair server-1 --set-window 00:00-03:00
rdc machine repair server-1 --set-window off
```

`--window-override` 可手動執行僅限時段的修正。

## 儲存庫修復

```bash
rdc repo repair my-app@server-1 --dry-run
rdc repo repair my-app@server-1
```

這個指令執行 Rediaccfile 宣告的 `repair()` 函式（[服務](/zh-Hant/docs/services)），類別相同。沒有宣告類別的 `repair()` 屬於 `operator-only`，只在出現提示確認後或加上 `--yes` 時執行。之後會再檢查一次健康狀況，結束代碼依最終層級而定：`0` 正常或沒有檢查，`1` 警告，`2` 錯誤或修復失敗。

## ACME 挑戰衝突

本身是 CNAME 的萬用字元 DNS 紀錄，會讓每個 `_acme-challenge.<host>` 名稱都跟著它，使憑證續期互相衝突。修正方式是用代理伺服器的 Cloudflare 權杖，在每個衝突的名稱上新增值為 `rediacc-acme-anchor` 的 TXT 紀錄，然後重新啟動代理伺服器。現有紀錄絕不會被更改。`rdc machine infra push` 期間也會執行此修正。

若是刻意的委派（例如 `_acme-challenge.mail.example.com` 指向另一個區域），請在代理伺服器的 `config.env` 中把憑證名稱列入 `ACME_DELEGATED_NAMES`。列入的名稱絕不會加上錨點，也不會回報。沒有可用的 Cloudflare 權杖時，委派會讓該發現保持 `operator-only`。檢查無法解析某個名稱時，會以警告回報 `acme.challenge.unknown`。

## 相關內容

- [監控](/zh-Hant/docs/monitoring)
- [服務](/zh-Hant/docs/services)
- [儲存庫](/zh-Hant/docs/repositories)
